import os
import subprocess
import sys

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.config import settings
from app.core.security import derive_device_key
from app.db.session import db
from app.services.mqtt_service import mqtt_service
from app.services.realtime_service import realtime_service

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def device_headers(sensor_id):
    return {"X-Device-Key": derive_device_key(sensor_id)}


# 1. Heartbeat requires the sensor's device key and an existing pairing
def test_heartbeat_rejects_missing_or_foreign_device_key(client):
    assert client.post("/api/v1/sensors/s-1/heartbeat").status_code == 401
    assert client.post("/api/v1/sensors/s-1/heartbeat", headers=device_headers("s-2")).status_code == 401
    assert client.post("/api/v1/sensors/s-1/heartbeat", headers=device_headers("s-1")).status_code == 200


def test_heartbeat_cannot_create_unpaired_sensor(client):
    resp = client.post("/api/v1/sensors/s-rogue/heartbeat?farmId=farm-1", headers=device_headers("s-rogue"))
    assert resp.status_code == 404
    assert "s-rogue" not in db.sensors


# 2. HTTP ingestion requires device auth and uses the registered farm
def test_ingest_requires_device_key(client):
    payload = {"sensorId": "s-1", "metric": "temperature", "value": 24.0}
    assert client.post("/api/v1/telemetry/ingest", json=payload).status_code == 401
    assert client.post("/api/v1/telemetry/ingest", json=payload, headers=device_headers("s-2")).status_code == 401


def test_ingest_rejects_foreign_farm_and_unpaired_sensor(client):
    mqtt_service.dedup.clear()
    spoofed = {"sensorId": "s-1", "metric": "temperature", "value": 24.0, "farmId": "farm-2"}
    assert client.post("/api/v1/telemetry/ingest", json=spoofed, headers=device_headers("s-1")).status_code == 403

    unpaired = {"sensorId": "s-rogue", "metric": "temperature", "value": 24.0, "farmId": "farm-1"}
    assert client.post("/api/v1/telemetry/ingest", json=unpaired, headers=device_headers("s-rogue")).status_code == 404

    implicit = {"sensorId": "s-1", "metric": "temperature", "value": 24.1}
    resp = client.post("/api/v1/telemetry/ingest", json=implicit, headers=device_headers("s-1"))
    assert resp.status_code == 201
    assert resp.json()["farmId"] == "farm-1"


# 3. WebSocket requires a session token and filters by authorized farms
def test_websocket_rejects_unauthenticated(client):
    for url in ("/api/v1/telemetry/ws", "/api/v1/telemetry/ws?token=not-a-jwt"):
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(url) as ws:
                ws.receive_json()


def test_websocket_only_streams_authorized_farms(client, auth_headers):
    token = auth_headers["Authorization"].split(" ")[1]
    with client.websocket_connect(f"/api/v1/telemetry/ws?token={token}") as ws:
        assert ws.receive_json()["type"] == "connection_established"
        realtime_service.broadcast_sync("telemetry_reading", {"id": "foreign", "farmId": "farm-someone-else"})
        realtime_service.broadcast_sync("telemetry_reading", {"id": "mine", "farmId": "farm-1"})
        assert ws.receive_json()["data"]["id"] == "mine"


# 4. Passwordless email auth and dev tokens only in explicit dev mode
def test_email_auth_and_dev_tokens_disabled_outside_dev_mode(client, monkeypatch):
    monkeypatch.setattr(settings, "ALLOW_DEV_AUTH", False)
    assert client.post("/api/v1/auth/login", json={"email": "attacker@example.com"}).status_code == 403
    signup = {"name": "X", "email": "x@example.com", "password": "pw"}
    assert client.post("/api/v1/auth/signup", json=signup).status_code == 403
    assert client.get("/api/v1/farms", headers={"Authorization": "Bearer test-token"}).status_code == 401


# 5. Secrets are deployment-provided outside dev mode
def _import_config(env_overrides):
    env = {k: v for k, v in os.environ.items() if k not in ("ALLOW_DEV_AUTH", "JWT_SECRET", "DEVICE_SECRET")}
    env.update(env_overrides)
    code = "from app.core.config import settings; print(settings.JWT_SECRET)"
    return subprocess.run([sys.executable, "-c", code], cwd=BACKEND_DIR, env=env, capture_output=True, text=True)


def test_startup_fails_without_secrets_outside_dev_mode():
    result = _import_config({})
    assert result.returncode != 0
    assert "JWT_SECRET and DEVICE_SECRET must be set" in result.stderr


def test_startup_uses_deployment_secrets():
    result = _import_config({"JWT_SECRET": "deploy-jwt", "DEVICE_SECRET": "deploy-device"})
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "deploy-jwt"
