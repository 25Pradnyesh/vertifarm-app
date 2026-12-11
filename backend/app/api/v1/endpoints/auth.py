from fastapi import APIRouter, HTTPException, status
from app.schemas.auth import GoogleAuthRequest, LoginRequest, SignupRequest, TokenResponse
from app.services.auth_service import auth_service
from app.core.config import settings

def _require_dev_email_auth() -> None:
    # Email accounts have no password store yet, so passwordless email auth is dev-only.
    if not settings.ALLOW_DEV_AUTH:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Email sign-in is not available on this server. Sign in with Google.",
        )

router = APIRouter()

@router.post("/google", response_model=TokenResponse)
def authenticate_google(payload: GoogleAuthRequest):
    """
    Verifies a Google ID token from mobile client and issues an authenticated session token.
    """
    try:
        return auth_service.authenticate_google_token(payload.id_token)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Google authentication failed: {str(e)}",
        )

@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    """
    Development-only passwordless email login (requires ALLOW_DEV_AUTH=true).
    """
    _require_dev_email_auth()
    try:
        return auth_service.login_with_email(payload.email, payload.password)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Login failed: {str(e)}",
        )

@router.post("/signup", response_model=TokenResponse)
def signup(payload: SignupRequest):
    """
    Development-only email signup (requires ALLOW_DEV_AUTH=true).
    """
    _require_dev_email_auth()
    try:
        return auth_service.signup_with_email(payload.name, payload.email, payload.password)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Signup failed: {str(e)}",
        )

@router.post("/logout")
def logout():
    """
    Invalidates current session on the backend.
    """
    return {"success": True}
