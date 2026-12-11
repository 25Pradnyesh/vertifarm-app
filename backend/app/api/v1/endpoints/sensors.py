from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, status, Query
from app.api.deps import get_current_user, require_device_key
from app.models.domain import User
from app.schemas.sensor import SensorDevice, SensorCreate
from app.services.sensor_service import sensor_service

router = APIRouter()

@router.get("", response_model=List[SensorDevice])
def list_sensors(
    farm_id: Optional[str] = Query(None, alias="farmId"),
    user: User = Depends(get_current_user),
):
    """
    Returns inventory of hardware sensor devices across user's farms.
    """
    return sensor_service.get_sensors_for_user(user.id, farm_id)

@router.get("/{sensor_id}", response_model=SensorDevice)
def get_sensor(sensor_id: str, user: User = Depends(get_current_user)):
    """
    Retrieves health, metric, and status for a specific sensor device.
    """
    sensor = sensor_service.get_sensor_by_id(sensor_id, user.id)
    if not sensor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sensor device '{sensor_id}' not found.",
        )
    return sensor

@router.post("", response_model=SensorDevice, status_code=status.HTTP_201_CREATED)
def create_sensor(payload: SensorCreate, user: User = Depends(get_current_user)):
    """
    Pairs and registers a new sensor device.
    """
    return sensor_service.create_sensor(user.id, payload)


@router.post("/{sensor_id}/heartbeat", response_model=SensorDevice)
def record_sensor_heartbeat(
    sensor_id: str,
    x_device_key: Optional[str] = Header(None, alias="X-Device-Key"),
):
    """
    Records a device heartbeat and transitions offline sensors back to active.
    Requires the sensor's X-Device-Key; only sensors already paired via POST /sensors are accepted.
    """
    require_device_key(sensor_id, x_device_key)
    farm_id = sensor_service.get_registered_farm_id(sensor_id)
    sensor = sensor_service.record_heartbeat(sensor_id=sensor_id, farm_id=farm_id) if farm_id else None
    if not sensor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Sensor '{sensor_id}' is not registered. Pair it before sending heartbeats.",
        )
    return sensor
