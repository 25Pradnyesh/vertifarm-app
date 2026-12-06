from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class SchemaBase(BaseModel):
    model_config = ConfigDict(populate_by_name=True, from_attributes=True)


class PredictionDetail(SchemaBase):
    class_name: str
    crop: str
    disease: str
    is_healthy: bool
    confidence: float


class AIScan(SchemaBase):
    id: str
    plantType: str
    diseaseName: str
    isHealthy: bool
    confidence: float
    imageUrl: str
    timestamp: str
    recommendations: List[str] = []
    isLeaf: bool = Field(default=True, alias="isLeaf")
    status: Optional[str] = Field(default="diagnosed", alias="status")
    rejectionReason: Optional[str] = Field(default=None, alias="rejectionReason")
    gatekeeperConfidence: Optional[float] = Field(default=None, alias="gatekeeperConfidence")
    cropName: Optional[str] = Field(default=None, alias="cropName")
    cropConfidence: Optional[float] = Field(default=None, alias="cropConfidence")
    cropStatus: Optional[str] = Field(default="accepted", alias="cropStatus")
    modelVersion: Optional[str] = Field(default=None, alias="modelVersion")
    requestId: Optional[str] = Field(default=None, alias="requestId")
    imageId: Optional[str] = Field(default=None, alias="imageId")
    inferenceMs: Optional[float] = Field(default=None, alias="inferenceMs")


class ScanDiagnosisResponse(AIScan):
    predictedCrop: str
    predictedDisease: str
    rawClass: str
    isUncertain: bool = False
    uncertaintyMessage: Optional[str] = None
    topPredictions: List[PredictionDetail] = []
    thresholdApplied: float = 0.60
    isLeaf: bool = Field(default=True, alias="isLeaf")
    status: Optional[str] = Field(default="diagnosed", alias="status")
    rejectionReason: Optional[str] = Field(default=None, alias="rejectionReason")
    gatekeeperConfidence: Optional[float] = Field(default=None, alias="gatekeeperConfidence")
    cropName: Optional[str] = Field(default=None, alias="cropName")
    cropConfidence: Optional[float] = Field(default=None, alias="cropConfidence")
    cropStatus: Optional[str] = Field(default="accepted", alias="cropStatus")
    timingBreakdown: Optional[Dict[str, Any]] = Field(default=None, alias="timingBreakdown")


class ScanDiagnoseJsonRequest(SchemaBase):
    imageBase64: Optional[str] = None
    filePath: Optional[str] = None
    imageUrl: Optional[str] = None
    farmId: Optional[str] = "farm-1"


class CameraCapture(SchemaBase):
    id: str
    cameraId: str
    zoneName: str
    imageUrl: str
    timestamp: str
    isLive: bool = True
    nextCaptureIn: str = "04:52"
