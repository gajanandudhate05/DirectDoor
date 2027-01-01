import hashlib
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import HTTPException, Request, Response, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

JWT_ALGORITHM = "HS256"
JWT_ISSUER = os.getenv("JWT_ISSUER", "directdoor-api")
JWT_AUDIENCE = os.getenv("JWT_AUDIENCE", "directdoor-web")
ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "15"))
REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "14"))
PASSWORD_RESET_MINUTES = int(os.getenv("PASSWORD_RESET_MINUTES", "15"))
ALLOW_DEV_PASSWORD_RESET = os.getenv("ALLOW_DEV_PASSWORD_RESET", "false").lower() == "true"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
APP_ORIGINS = {
    o.strip().rstrip("/")
    for o in os.getenv("APP_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000").split(",")
    if o.strip()
}

ACCESS_COOKIE = "dd_access"
REFRESH_COOKIE = "dd_refresh"
GOOGLE_ISSUERS = {"https://accounts.google.com", "accounts.google.com"}

# Used when a user does not exist or has no local password (timing defense).
DUMMY_BCRYPT_HASH = bcrypt.hashpw(b"dummy-timing-check-secret", bcrypt.gensalt())


def _get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be set in Backend/.env (at least 32 chars).")
    return secret


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, stored_hash: str | None) -> bool:
    target = stored_hash.encode("utf-8") if stored_hash else DUMMY_BCRYPT_HASH
    ok = bcrypt.checkpw(password.encode("utf-8"), target)
    return bool(stored_hash) and ok


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_refresh_token() -> tuple[str, str, datetime]:
    raw = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_DAYS)
    return raw, hash_token(raw), expires_at.replace(tzinfo=None)


def generate_password_reset_token() -> tuple[str, str, datetime]:
    raw = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=PASSWORD_RESET_MINUTES)
    return raw, hash_token(raw), expires_at.replace(tzinfo=None)


def create_access_token(user_id: int, role: str, token_version: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "sub": str(user_id),
        "role": role,
        "ver": token_version,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ACCESS_TOKEN_MINUTES)).timestamp()),
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        return jwt.decode(
            token,
            _get_jwt_secret(),
            algorithms=[JWT_ALGORITHM],
            audience=JWT_AUDIENCE,
            issuer=JWT_ISSUER,
            leeway=30,
            options={"require": ["iss", "aud", "sub", "iat", "exp", "jti", "ver"]},
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        key=ACCESS_COOKIE,
        value=access_token,
        max_age=ACCESS_TOKEN_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE,
        value=refresh_token,
        max_age=REFRESH_TOKEN_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/auth",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/auth")


def verify_csrf_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin:
        if origin.rstrip("/") not in APP_ORIGINS:
            raise HTTPException(status_code=403, detail="Invalid request origin.")
        return
    referer = request.headers.get("referer")
    if referer:
        parsed = urlparse(referer)
        ref_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
        if ref_origin not in APP_ORIGINS:
            raise HTTPException(status_code=403, detail="Invalid request origin.")
        return
    raise HTTPException(status_code=403, detail="Missing request origin.")


def verify_google_credential(credential: str) -> dict:
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="Google Sign-In is not configured.")
    try:
        payload = google_id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            GOOGLE_CLIENT_ID,
            clock_skew_in_seconds=30,
        )
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Google credential.")
    if (
        payload.get("aud") != GOOGLE_CLIENT_ID
        or payload.get("iss") not in GOOGLE_ISSUERS
        or payload.get("email_verified") is not True
        or not payload.get("sub")
        or not payload.get("email")
    ):
        raise HTTPException(status_code=401, detail="Google account could not be verified.")
    return payload
