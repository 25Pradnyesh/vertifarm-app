import asyncio
from datetime import datetime, timezone
import logging
from pathlib import PurePosixPath
from threading import Event, Lock
from urllib.parse import quote

from fastapi import HTTPException
import requests

from app.core.config import settings
from app.services.camera_service import (
    IMAGE_EXTENSIONS,
    get_camera_registration,
    save_and_diagnose_camera_image,
)

logger = logging.getLogger(__name__)

LIST_LIMIT = 100
STARTUP_LIMIT = 5
BATCH_LIMIT = 20


class SupabaseCameraSync:
    def __init__(self) -> None:
        self._lock = Lock()
        self._initialized = False
        self._last_created_at: str | None = None
        self._seen_at_cursor: set[str] = set()

    @property
    def is_configured(self) -> bool:
        return bool(settings.SUPABASE_URL.strip() and settings.SUPABASE_SERVICE_ROLE_KEY.strip())

    def _list_image_page(
        self, object_url: str, bucket: str, prefix: str, headers: dict[str, str], offset: int
    ) -> tuple[list[tuple[str, str]], int]:
        response = requests.post(
            f"{object_url}/list/{bucket}",
            json={
                "prefix": prefix, "limit": LIST_LIMIT, "offset": offset,
                "sortBy": {"column": "created_at", "order": "desc"},
            },
            headers=headers,
            timeout=10,
            allow_redirects=False,
        )
        if not 200 <= response.status_code < 300:
            raise requests.HTTPError(response=response)
        entries = response.json()
        if not isinstance(entries, list):
            raise ValueError("Expected a list of Storage objects")

        images = []
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            name = entry.get("name")
            created_at = entry.get("created_at")
            if (
                not isinstance(name, str)
                or "/" in name or "\\" in name
                or PurePosixPath(name).suffix.lower() not in IMAGE_EXTENSIONS
                or not isinstance(created_at, str)
            ):
                continue
            try:
                created = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                if created.tzinfo is None:
                    created = created.replace(tzinfo=timezone.utc)
                timestamp = created.astimezone(timezone.utc).isoformat(timespec="microseconds")
            except (ValueError, OverflowError):
                logger.warning("Supabase camera object has an invalid creation time")
                continue
            images.append((name, timestamp))
        return images, len(entries)

    def _list_images(
        self, object_url: str, bucket: str, prefix: str, headers: dict[str, str], stop: Event | None
    ) -> list[tuple[str, str]]:
        images: dict[str, str] = {}
        offset = 0
        while stop is None or not stop.is_set():
            page, page_size = self._list_image_page(object_url, bucket, prefix, headers, offset)
            crossed_cursor = False
            for name, timestamp in page:
                if self._last_created_at and timestamp < self._last_created_at:
                    crossed_cursor = True
                    continue
                if timestamp == self._last_created_at and name in self._seen_at_cursor:
                    continue
                images[name] = timestamp

            if crossed_cursor or page_size < LIST_LIMIT or (not self._initialized and len(images) >= STARTUP_LIMIT):
                break
            offset += page_size

        return sorted(images.items(), key=lambda image: (image[1], image[0]))

    def _download_image(self, url: str, headers: dict[str, str]) -> bytes:
        limit = settings.AI_MAX_UPLOAD_SIZE_BYTES + 1
        contents = bytearray()
        with requests.get(url, headers=headers, timeout=30, stream=True, allow_redirects=False) as response:
            if not 200 <= response.status_code < 300:
                raise requests.HTTPError(response=response)
            for chunk in response.iter_content(chunk_size=64 * 1024):
                contents.extend(chunk[:limit - len(contents)])
                if len(contents) == limit:
                    break
        return bytes(contents)

    def sync_once(self, stop: Event | None = None) -> int:
        if not self.is_configured:
            return 0

        # Serialize manual and scheduled syncs so each object is diagnosed once per process.
        with self._lock:
            if stop and stop.is_set():
                return 0

            base_url = settings.SUPABASE_URL.strip().rstrip("/")
            object_url = f"{base_url}/storage/v1/object"
            bucket = quote(settings.SUPABASE_CAMERA_BUCKET, safe="")
            prefix = settings.SUPABASE_CAMERA_PREFIX.strip("/")
            key = settings.SUPABASE_SERVICE_ROLE_KEY.strip()
            headers = {"Authorization": f"Bearer {key}", "apikey": key}
            try:
                sensor, farm = get_camera_registration(settings.SUPABASE_CAMERA_SENSOR_ID)
            except Exception as exc:
                logger.warning("Supabase camera registration unavailable (%s)", type(exc).__name__)
                return 0
            try:
                images = self._list_images(object_url, bucket, prefix, headers, stop)
            except Exception as exc:
                status_code = getattr(getattr(exc, "response", None), "status_code", None)
                logger.warning("Supabase camera list failed (%s, HTTP %s)", type(exc).__name__, status_code)
                return 0

            if stop and stop.is_set():
                return 0
            if not self._initialized:
                # Preserve the existing latest-five backfill when the process starts.
                images = images[-STARTUP_LIMIT:]
                if images:
                    self._last_created_at = images[0][1]
                self._initialized = True

            processed = 0
            for name, timestamp in images[:BATCH_LIMIT]:
                if stop and stop.is_set():
                    break

                path = f"{prefix}/{name}" if prefix else name
                try:
                    contents = self._download_image(f"{object_url}/{bucket}/{quote(path)}", headers)
                    if stop and stop.is_set():
                        break
                    save_and_diagnose_camera_image(contents, sensor, farm, timestamp)
                except HTTPException as exc:
                    logger.warning("Supabase camera object processing failed (HTTP %s)", exc.status_code)
                    if exc.status_code not in (400, 413):
                        break
                except ValueError:
                    # A corrupt image cannot be diagnosed on a retry.
                    logger.warning("Supabase camera object processing failed (invalid image)")
                except Exception as exc:
                    logger.warning("Supabase camera object processing failed (%s)", type(exc).__name__)
                    # Keep the cursor before this object so a retry preserves capture order.
                    break
                else:
                    processed += 1

                if timestamp != self._last_created_at:
                    self._last_created_at = timestamp
                    self._seen_at_cursor.clear()
                self._seen_at_cursor.add(name)

            return processed

    async def poll(self) -> None:
        stop = Event()
        while True:
            worker = asyncio.create_task(asyncio.to_thread(self.sync_once, stop))
            try:
                await asyncio.shield(worker)
            except asyncio.CancelledError:
                # A running thread cannot be cancelled. Let it stop before the next object.
                stop.set()
                await worker
                raise
            except Exception as exc:
                logger.warning("Supabase camera sync failed (%s)", type(exc).__name__)
            # Start the interval after the worker has finished, even on a failed run.
            await asyncio.sleep(max(1, settings.SUPABASE_SYNC_INTERVAL_SECONDS))


supabase_camera_sync = SupabaseCameraSync()
