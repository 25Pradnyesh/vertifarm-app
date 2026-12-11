import os
import json
from pathlib import Path
from typing import List
from dotenv import load_dotenv

# Load local environment if available
load_dotenv()
load_dotenv("../.env")

class Settings:
    PROJECT_NAME: str = "VertiFarm Backend API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development")
    
    # CORS
    _raw_cors = os.getenv("CORS_ORIGINS", '["http://localhost:8081","http://localhost:8082","http://localhost:19006","*"]')
    try:
        CORS_ORIGINS: List[str] = json.loads(_raw_cors) if isinstance(_raw_cors, str) else _raw_cors
    except Exception:
        CORS_ORIGINS: List[str] = ["*"]
        
    # Development Flags
    # Explicit opt-in: allows dev tokens, passwordless email login and built-in dev secrets
    ALLOW_DEV_AUTH: bool = os.getenv("ALLOW_DEV_AUTH", "false").lower() in ("true", "1", "yes")

    # JWT & Security: deployment-provided secrets are mandatory outside dev mode
    JWT_SECRET: str = os.getenv("JWT_SECRET") or ("vertifarm-dev-only-jwt-secret" if ALLOW_DEV_AUTH else "")
    # Per-device keys are HMAC-SHA256(DEVICE_SECRET, sensor_id), sent as X-Device-Key
    DEVICE_SECRET: str = os.getenv("DEVICE_SECRET") or ("vertifarm-dev-only-device-secret" if ALLOW_DEV_AUTH else "")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
    
    # Google OAuth credentials
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_WEB_CLIENT_ID: str = os.getenv("GOOGLE_WEB_CLIENT_ID", os.getenv("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", ""))
    GOOGLE_IOS_CLIENT_ID: str = os.getenv("GOOGLE_IOS_CLIENT_ID", os.getenv("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID", ""))
    GOOGLE_ANDROID_CLIENT_ID: str = os.getenv("GOOGLE_ANDROID_CLIENT_ID", os.getenv("EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID", ""))

    # Supabase / Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "")
    SUPABASE_SERVICE_ROLE_KEY: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    SUPABASE_CAMERA_BUCKET: str = os.getenv("SUPABASE_CAMERA_BUCKET", "esp32-images")
    SUPABASE_CAMERA_PREFIX: str = os.getenv("SUPABASE_CAMERA_PREFIX", "camera_01")
    SUPABASE_CAMERA_SENSOR_ID: str = os.getenv("SUPABASE_CAMERA_SENSOR_ID", "s-6")
    SUPABASE_SYNC_INTERVAL_SECONDS: int = int(os.getenv("SUPABASE_SYNC_INTERVAL_SECONDS", "10"))

    # MQTT Broker Configuration
    MQTT_ENABLED: bool = os.getenv("MQTT_ENABLED", "false").lower() in ("true", "1", "yes")
    MQTT_BROKER_HOST: str = os.getenv("MQTT_BROKER_HOST", "localhost")
    MQTT_BROKER_PORT: int = int(os.getenv("MQTT_BROKER_PORT", "1883"))
    MQTT_USERNAME: str = os.getenv("MQTT_USERNAME", "")
    MQTT_PASSWORD: str = os.getenv("MQTT_PASSWORD", "")
    MQTT_CLIENT_ID: str = os.getenv("MQTT_CLIENT_ID", "vertifarm-fastapi-backend")
    MQTT_KEEPALIVE: int = int(os.getenv("MQTT_KEEPALIVE", "60"))

    # Camera uploads (relative paths are resolved from the backend directory)
    CAMERA_UPLOAD_DIR: Path = Path(__file__).resolve().parents[2] / (os.getenv("CAMERA_UPLOAD_DIR") or "uploads")

    # AI Model Configuration
    _models_dir = Path(__file__).resolve().parent.parent.parent.parent / "models"
    _champion_model = _models_dir / "mobilenet_v3_small_class_weighted.pth"
    _baseline_model = _models_dir / "mobilenet_v3_small_plant_disease.pth"
    _champion_meta = _models_dir / "mobilenet_v3_small_class_weighted_model_metadata.json"
    _baseline_meta = _models_dir / "model_metadata.json"

    _default_model = str(_champion_model if _champion_model.exists() else _baseline_model)
    _default_metadata = str(_champion_meta if _champion_meta.exists() else _baseline_meta)

    AI_MODEL_PATH: str = os.getenv("AI_MODEL_PATH", _default_model)
    AI_METADATA_PATH: str = os.getenv("AI_METADATA_PATH", _default_metadata)
    AI_UNCERTAINTY_THRESHOLD: float = float(os.getenv("AI_UNCERTAINTY_THRESHOLD", "0.60"))

    # Leaf Gatekeeper Model Configuration
    _gatekeeper_model = _models_dir / "mobilenet_v3_small_leaf_gatekeeper.pth"
    _gatekeeper_meta = _models_dir / "mobilenet_v3_small_leaf_gatekeeper_metadata.json"

    AI_GATEKEEPER_MODEL_PATH: str = os.getenv("AI_GATEKEEPER_MODEL_PATH", str(_gatekeeper_model))
    AI_GATEKEEPER_METADATA_PATH: str = os.getenv("AI_GATEKEEPER_METADATA_PATH", str(_gatekeeper_meta))
    AI_GATEKEEPER_THRESHOLD: float = float(os.getenv("AI_GATEKEEPER_THRESHOLD", "0.75"))
    AI_GATEKEEPER_ENABLED: bool = os.getenv("AI_GATEKEEPER_ENABLED", "true").lower() in ("true", "1", "yes")

    # Crop Identifier Model Configuration (Stage 2)
    _crop_model = _models_dir / "mobilenet_v3_small_crop_identifier.pth"
    _crop_meta = _models_dir / "mobilenet_v3_small_crop_identifier_metadata.json"

    AI_CROP_MODEL_PATH: str = os.getenv("AI_CROP_MODEL_PATH", str(_crop_model))
    AI_CROP_METADATA_PATH: str = os.getenv("AI_CROP_METADATA_PATH", str(_crop_meta))
    AI_CROP_THRESHOLD: float = float(os.getenv("AI_CROP_THRESHOLD", "0.70"))
    AI_CROP_ENABLED: bool = os.getenv("AI_CROP_ENABLED", "true").lower() in ("true", "1", "yes")

    # Hardening & Reliability Controls
    AI_MAX_UPLOAD_SIZE_BYTES: int = int(os.getenv("AI_MAX_UPLOAD_SIZE_BYTES", str(10 * 1024 * 1024)))  # 10 MB
    SENSOR_OFFLINE_TIMEOUT_SECONDS: float = float(os.getenv("SENSOR_OFFLINE_TIMEOUT_SECONDS", "60.0"))

settings = Settings()

if not settings.JWT_SECRET or not settings.DEVICE_SECRET:
    raise RuntimeError(
        "JWT_SECRET and DEVICE_SECRET must be set. For local development only, set ALLOW_DEV_AUTH=true."
    )
