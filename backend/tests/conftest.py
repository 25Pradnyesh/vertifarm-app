import sys
import os
import pytest
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient
from starlette.routing import Mount

# Ensure backend package is in python search path
backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

# Tests run in explicit dev mode; production-mode behavior is covered by monkeypatching settings.
os.environ.setdefault("ALLOW_DEV_AUTH", "true")

from app.main import app
from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import db

@pytest.fixture(scope="session")
def client(tmp_path_factory):
    uploads = tmp_path_factory.mktemp("uploads")
    mount = next(route for route in app.routes if isinstance(route, Mount) and route.name == "camera_uploads")
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(settings, "CAMERA_UPLOAD_DIR", uploads)
        patch.setattr(mount, "app", StaticFiles(directory=uploads))
        yield TestClient(app)

@pytest.fixture(scope="session")
def test_user():
    return db.users["usr-default"]

@pytest.fixture(scope="session")
def auth_headers(test_user):
    token = create_access_token({
        "sub": test_user.id,
        "email": test_user.email,
        "name": test_user.name,
        "role": test_user.role,
    })
    return {"Authorization": f"Bearer {token}"}

@pytest.fixture
def other_user():
    return db.get_or_create_user({
        "id": "usr-other-grower",
        "email": "other@vertifarm.io",
        "name": "Other Grower",
        "role": "Farm Owner",
        "farm_name": "Other Greenhouse",
    })

@pytest.fixture
def other_auth_headers(other_user):
    token = create_access_token({
        "sub": other_user.id,
        "email": other_user.email,
        "name": other_user.name,
        "role": other_user.role,
    })
    return {"Authorization": f"Bearer {token}"}
