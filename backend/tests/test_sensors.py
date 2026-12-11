def test_list_sensors_authenticated(client, auth_headers):
    response = client.get("/api/v1/sensors", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) >= 1
    sensor = data[0]
    assert "name" in sensor
    assert "metric" in sensor
    assert "status" in sensor
    assert "zoneName" in sensor

def test_get_sensor_by_id(client, auth_headers):
    response = client.get("/api/v1/sensors/s-1", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == "s-1"
    assert data["metric"] == "temperature"

def test_get_nonexistent_sensor(client, auth_headers):
    response = client.get("/api/v1/sensors/s-nonexistent", headers=auth_headers)
    assert response.status_code == 404

def test_create_sensor(client, auth_headers):
    payload = {
        "name": "CO2 Sensor",
        "type": "MG811",
        "metric": "temperature",
        "zoneId": "z-1",
        "status": "active",
        "batteryLevel": 95,
    }
    response = client.post("/api/v1/sensors", headers=auth_headers, json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "CO2 Sensor"
    assert data["type"] == "MG811"
    assert data["batteryLevel"] == 95


def test_sensor_heartbeat_and_offline_timeout(client, auth_headers):
    from app.core.config import settings
    from app.db.session import db
    from app.core.security import derive_device_key

    sensor_id = "s-test-heartbeat"
    device_headers = {"X-Device-Key": derive_device_key(sensor_id)}
    orig_timeout = settings.SENSOR_OFFLINE_TIMEOUT_SECONDS
    db.record_heartbeat(sensor_id=sensor_id, farm_id="farm-1", zone_id="z-1")  # paired device
    try:
        resp = client.post(f"/api/v1/sensors/{sensor_id}/heartbeat", headers=device_headers)
        assert resp.status_code == 200
        assert resp.json()["status"] == "active"

        # Simulate elapsed time past timeout
        db.sensors[sensor_id].last_seen_ts -= (orig_timeout + 5.0)
        check = client.get(f"/api/v1/sensors/{sensor_id}", headers=auth_headers)
        assert check.status_code == 200
        assert check.json()["status"] == "offline"

        # Reconnect via heartbeat
        rec = client.post(f"/api/v1/sensors/{sensor_id}/heartbeat", headers=device_headers)
        assert rec.status_code == 200
        assert rec.json()["status"] == "active"
    finally:
        db.sensors.pop(sensor_id, None)
