from datetime import datetime, timezone
import io
from pathlib import Path
from urllib.parse import urlsplit

from fastapi.staticfiles import StaticFiles
from PIL import Image
import pytest
from starlette.routing import Mount

from app.core.config import settings
from app.core.security import derive_device_key
from app.db.session import db
from app.main import app


UPLOAD_URL = "/api/v1/camera/upload"
CAMERA_ID = "s-6"


@pytest.fixture
def upload_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "CAMERA_UPLOAD_DIR", tmp_path)
    mount = next(route for route in app.routes if isinstance(route, Mount) and route.name == "camera_uploads")
    monkeypatch.setattr(mount, "app", StaticFiles(directory=tmp_path))
    monkeypatch.setattr(db, "scans", db.scans.copy())
    monkeypatch.setattr(db, "camera_captures", db.camera_captures.copy())
    return tmp_path


@pytest.fixture
def camera_headers():
    return {
        "Content-Type": "image/jpeg",
        "X-Camera-Id": CAMERA_ID,
        "X-Device-Key": derive_device_key(CAMERA_ID),
    }


@pytest.fixture
def jpeg():
    buffer = io.BytesIO()
    Image.new("RGB", (224, 224), color="forestgreen").save(buffer, format="JPEG")
    return buffer.getvalue()


def test_camera_upload_stores_scan_and_reports_latest_capture(
    client, auth_headers, other_auth_headers, upload_dir, camera_headers, jpeg,
):
    started_at = datetime.now(timezone.utc)
    first = client.post(UPLOAD_URL, headers=camera_headers, content=jpeg)
    assert first.status_code == 200

    response = client.post(UPLOAD_URL, headers=camera_headers, content=jpeg)
    assert response.status_code == 200
    diagnosis = response.json()
    image_url = diagnosis["imageUrl"]
    assert image_url != first.json()["imageUrl"]

    stored_scan = db.scans[diagnosis["id"]]
    assert stored_scan.farm_id == db.sensors[CAMERA_ID].farm_id
    assert stored_scan.user_id == db.farms[stored_scan.farm_id].owner_id
    assert stored_scan.image_url == image_url

    image_path = urlsplit(image_url).path
    assert (upload_dir / Path(image_path).name).read_bytes() == jpeg
    served_image = client.get(image_url)
    assert served_image.status_code == 200
    assert served_image.headers["Content-Type"] == "image/jpeg"
    assert served_image.content == jpeg

    camera = client.get("/api/v1/camera/status", headers=auth_headers).json()
    assert camera["cameraId"] == CAMERA_ID
    assert camera["zoneName"] == db.sensors[CAMERA_ID].zone_name
    assert camera["imageUrl"] == image_url
    assert started_at <= datetime.fromisoformat(camera["timestamp"]) <= datetime.now(timezone.utc)
    assert db.camera_captures[camera["id"]].timestamp == camera["timestamp"]
    assert client.get("/api/v1/ai/camera/status", headers=auth_headers).json() == camera
    assert client.get("/api/v1/camera/status", headers=other_auth_headers).json()["imageUrl"] != image_url


def test_camera_upload_rejects_bad_key(client, camera_headers, jpeg):
    headers = {**camera_headers, "X-Device-Key": "invalid"}
    assert client.post(UPLOAD_URL, headers=headers, content=jpeg).status_code == 401


def test_camera_upload_requires_registered_sensor(client, camera_headers, jpeg):
    camera_id = "unregistered-camera"
    headers = {**camera_headers, "X-Camera-Id": camera_id, "X-Device-Key": derive_device_key(camera_id)}
    assert client.post(UPLOAD_URL, headers=headers, content=jpeg).status_code == 404


@pytest.mark.parametrize("contents", [b"this is not a JPEG image", b"\xff\xd8\xff" + bytes(12)])
def test_camera_upload_rejects_invalid_image(client, upload_dir, camera_headers, contents):
    assert client.post(UPLOAD_URL, headers=camera_headers, content=contents).status_code == 400
    assert list(upload_dir.iterdir()) == []


def test_camera_upload_rejects_oversize_image(client, upload_dir, camera_headers, jpeg, monkeypatch):
    monkeypatch.setattr(settings, "AI_MAX_UPLOAD_SIZE_BYTES", len(jpeg) - 1)
    assert client.post(UPLOAD_URL, headers=camera_headers, content=jpeg).status_code == 413
    assert list(upload_dir.iterdir()) == []
