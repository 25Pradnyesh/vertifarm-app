import asyncio
from datetime import datetime, timedelta, timezone
import io
from threading import Event
from unittest.mock import MagicMock, Mock

from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient
from PIL import Image
import pytest
import requests
from starlette.routing import Mount

from app.core.config import settings
from app.db.session import db
from app.main import app
from app.services import supabase_camera_sync as sync_module


SYNC_URL = "/api/v1/camera/sync"
OBJECT_URL = "https://example.supabase.co/storage/v1/object"
SERVICE_KEY = "test-service-role-key"
STORAGE_HEADERS = {"Authorization": f"Bearer {SERVICE_KEY}", "apikey": SERVICE_KEY}


@pytest.fixture
def storage(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://example.supabase.co/")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY)
    monkeypatch.setattr(settings, "SUPABASE_CAMERA_BUCKET", "esp32-images")
    monkeypatch.setattr(settings, "SUPABASE_CAMERA_PREFIX", "camera_01")
    monkeypatch.setattr(settings, "SUPABASE_CAMERA_SENSOR_ID", "s-6")
    sync = sync_module.SupabaseCameraSync()
    monkeypatch.setattr("app.api.v1.endpoints.scans.supabase_camera_sync", sync)

    buffer = io.BytesIO()
    Image.new("RGB", (224, 224), color="forestgreen").save(buffer, format="JPEG")
    jpeg = buffer.getvalue()
    list_response = Mock(status_code=200)
    list_response.json.return_value = [{"name": "leaf #01.JPG", "created_at": "2026-12-01T17:30:00+05:30"}]

    def download(*args, **kwargs):
        response = MagicMock(status_code=200)
        response.__enter__.return_value = response
        response.iter_content.return_value = iter([jpeg])
        return response

    post = Mock(return_value=list_response)
    get = Mock(side_effect=download)
    monkeypatch.setattr(requests, "post", post)
    monkeypatch.setattr(requests, "get", get)
    return sync, post, get, jpeg


@pytest.fixture
def capture_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "CAMERA_UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(db, "camera_captures", db.camera_captures.copy())
    monkeypatch.setattr(db, "scans", db.scans.copy())
    mount = next(route for route in app.routes if isinstance(route, Mount) and route.name == "camera_uploads")
    monkeypatch.setattr(mount, "app", StaticFiles(directory=tmp_path))
    return tmp_path


def test_sync_lists_downloads_and_diagnoses_new_image(client, auth_headers, other_auth_headers, storage, capture_dir):
    _, post, get, jpeg = storage
    response = client.post(SYNC_URL, headers=auth_headers)
    assert response.status_code == 200
    assert response.json() == {"processed": 1}
    post.assert_called_once_with(
        f"{OBJECT_URL}/list/esp32-images",
        json={"prefix": "camera_01", "limit": 100, "offset": 0, "sortBy": {"column": "created_at", "order": "desc"}},
        headers=STORAGE_HEADERS,
        timeout=10,
        allow_redirects=False,
    )
    get.assert_called_once_with(
        f"{OBJECT_URL}/esp32-images/camera_01/leaf%20%2301.JPG",
        headers=STORAGE_HEADERS,
        timeout=30,
        stream=True,
        allow_redirects=False,
    )

    capture = client.get("/api/v1/ai/camera/status", headers=auth_headers).json()
    assert capture["cameraId"] == "s-6"
    assert capture["zoneName"] == db.sensors["s-6"].zone_name
    assert datetime.fromisoformat(capture["timestamp"]) == datetime(2026, 12, 1, 12, tzinfo=timezone.utc)
    assert capture["timestamp"].endswith("+00:00")
    assert client.get(capture["imageUrl"]).content == jpeg

    scans = client.get("/api/v1/ai/scans", headers=auth_headers).json()
    scan = next(item for item in scans if item["imageUrl"] == capture["imageUrl"])
    assert scan["diseaseName"]
    stored_scan = db.scans[scan["id"]]
    assert stored_scan.farm_id == db.sensors["s-6"].farm_id
    assert stored_scan.user_id == db.farms[stored_scan.farm_id].owner_id
    assert client.get(f"/api/v1/ai/scans/{scan['id']}", headers=other_auth_headers).status_code == 404
    other_scans = client.get("/api/v1/ai/scans", headers=other_auth_headers).json()
    assert scan["id"] not in {item["id"] for item in other_scans}


def test_sync_skips_already_processed_image(storage, monkeypatch):
    sync, _, get, _ = storage
    diagnose = Mock()
    monkeypatch.setattr(sync_module, "save_and_diagnose_camera_image", diagnose)
    assert sync.sync_once() == 1
    assert sync.sync_once() == 0
    assert get.call_count == 1
    assert diagnose.call_count == 1


def test_sync_skips_non_images_and_folder_placeholders(storage):
    sync, post, get, _ = storage
    post.return_value.json.return_value = [
        {"name": "readme.txt", "created_at": "2026-12-01T12:00:00Z"},
        {"name": ".emptyFolderPlaceholder", "created_at": "2026-12-01T12:00:00Z"},
        {"name": "folder.jpg", "id": None, "created_at": None, "metadata": None},
    ]
    assert sync.sync_once() == 0
    get.assert_not_called()


def test_sync_recovers_from_list_error_without_logging_key(storage, monkeypatch, caplog):
    sync, post, get, _ = storage
    monkeypatch.setattr(sync_module, "save_and_diagnose_camera_image", Mock())
    post.side_effect = [requests.Timeout(SERVICE_KEY), post.return_value]
    assert sync.sync_once() == 0
    get.assert_not_called()
    assert "list failed (Timeout, HTTP None)" in caplog.text
    assert SERVICE_KEY not in caplog.text
    assert sync.sync_once() == 1


def test_sync_starts_with_latest_five_and_skips_older_backlog(storage, monkeypatch):
    sync, post, get, _ = storage
    monkeypatch.setattr(sync_module, "save_and_diagnose_camera_image", Mock())
    objects = [{"name": f"{day}.jpg", "created_at": f"2026-12-{day:02d}T00:00:00Z"} for day in range(7, 1, -1)]
    post.return_value.json.return_value = objects
    assert sync.sync_once() == 5
    assert [call.args[0].rsplit("/", 1)[-1] for call in get.call_args_list] == [f"{day}.jpg" for day in range(3, 8)]

    post.return_value.json.return_value = [
        {"name": "8.jpg", "created_at": "2026-12-08T00:00:00Z"},
        *objects,
        {"name": "1.jpg", "created_at": "2026-12-01T00:00:00Z"},
    ]
    assert sync.sync_once() == 1
    assert get.call_count == 6
    assert get.call_args.args[0].endswith("/8.jpg")


def test_sync_catches_up_across_pages_in_batches_of_twenty(storage, monkeypatch):
    sync, post, get, _ = storage
    monkeypatch.setattr(sync_module, "save_and_diagnose_camera_image", Mock())
    assert sync.sync_once() == 1
    get.reset_mock()

    start = datetime(2026, 12, 1, 12, tzinfo=timezone.utc)
    new_objects = [
        {"name": f"{n}.jpg", "created_at": (start + timedelta(seconds=n)).isoformat()}
        for n in range(1, 126)
    ]
    objects = new_objects[::-1] + [
        {"name": "same-time.jpg", "created_at": "2026-12-01T07:00:00-05:00"},
        *post.return_value.json.return_value,
        {"name": "older.jpg", "created_at": "2026-12-01T11:59:59Z"},
    ]

    def list_page(*args, json, **kwargs):
        offset, limit = json["offset"], json["limit"]
        response = Mock(status_code=200)
        response.json.return_value = objects[offset:offset + limit]
        return response

    post.side_effect = list_page
    post.reset_mock()
    assert sync.sync_once() == 20
    assert [call.kwargs["json"]["offset"] for call in post.call_args_list] == [0, 100]
    assert [sync.sync_once() for _ in range(7)] == [20, 20, 20, 20, 20, 6, 0]
    filenames = [call.args[0].rsplit("/", 1)[-1] for call in get.call_args_list]
    assert filenames == ["same-time.jpg", *(entry["name"] for entry in new_objects)]


def test_sync_retries_a_transient_error_before_advancing_cursor(storage, monkeypatch):
    sync, post, get, _ = storage
    download = get.side_effect
    get.side_effect = [requests.Timeout(), download(), download()]
    monkeypatch.setattr(sync_module, "save_and_diagnose_camera_image", Mock())
    post.return_value.json.return_value = [
        {"name": "newer.jpg", "created_at": "2026-12-01T12:00:10Z"},
        {"name": "first.jpg", "created_at": "2026-12-01T12:00:00Z"},
    ]

    assert sync.sync_once() == 0
    assert sync.sync_once() == 2
    assert sync.sync_once() == 0
    assert [call.args[0].rsplit("/", 1)[-1] for call in get.call_args_list] == [
        "first.jpg", "first.jpg", "newer.jpg",
    ]


@pytest.mark.parametrize("invalid_payload", ["unsupported", "corrupt", "oversized"])
def test_sync_rejects_invalid_payloads(storage, capture_dir, monkeypatch, invalid_payload):
    sync, post, get, jpeg = storage
    monkeypatch.setattr(settings, "AI_MAX_UPLOAD_SIZE_BYTES", len(jpeg))
    payloads = {
        "unsupported": b"invalid image data",
        "corrupt": b"\xff\xd8\xff" + bytes(12),
        "oversized": jpeg + b"\x00",
    }
    response = MagicMock(status_code=200)
    response.__enter__.return_value = response
    response.iter_content.return_value = iter([payloads[invalid_payload]])
    get.side_effect = [response, get.side_effect()]
    post.return_value.json.return_value.append(
        {"name": "newer.jpg", "created_at": "2026-12-01T12:00:10Z"}
    )
    assert sync.sync_once() == 1
    assert sync.sync_once() == 0
    assert get.call_count == 2
    assert len(list(capture_dir.iterdir())) == 1


@pytest.mark.parametrize("missing_setting", ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])
def test_sync_endpoint_returns_503_when_unconfigured(client, auth_headers, storage, monkeypatch, missing_setting):
    _, post, _, _ = storage
    monkeypatch.setattr(settings, missing_setting, "")
    assert client.post(SYNC_URL, headers=auth_headers).status_code == 503
    post.assert_not_called()


def test_sync_endpoint_requires_authentication(client, storage):
    _, post, _, _ = storage
    assert client.post(SYNC_URL).status_code == 401
    post.assert_not_called()


def test_poller_waits_for_the_completed_run_before_sleeping(storage, monkeypatch):
    sync, _, _, _ = storage
    finished = Event()

    def sync_once(stop):
        finished.set()
        return 0

    async def sleep(seconds):
        assert finished.is_set()
        assert seconds == 10
        raise asyncio.CancelledError

    monkeypatch.setattr(settings, "SUPABASE_SYNC_INTERVAL_SECONDS", 10)
    monkeypatch.setattr(sync, "sync_once", sync_once)
    monkeypatch.setattr(sync_module.asyncio, "sleep", sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(sync.poll())


def test_lifespan_stops_active_sync_worker(storage, monkeypatch):
    sync, _, _, _ = storage
    started = Event()
    stopped = Event()

    def sync_once(stop):
        started.set()
        if stop.wait(timeout=5):
            stopped.set()
        return 0

    monkeypatch.setattr(sync, "sync_once", sync_once)
    monkeypatch.setattr("app.main.supabase_camera_sync", sync)
    with TestClient(app):
        assert started.wait(timeout=5)
    assert stopped.is_set()
