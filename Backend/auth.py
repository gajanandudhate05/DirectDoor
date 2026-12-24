from typing import Literal

import pymysql
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from db import get_db
from deps import get_current_user
from security import (
    GOOGLE_CLIENT_ID,
    REFRESH_COOKIE,
    clear_auth_cookies,
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_token,
    set_auth_cookies,
    verify_csrf_origin,
    verify_google_credential,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])
limiter = Limiter(key_func=get_remote_address)

GENERIC_LOGIN_ERROR = "Invalid email or password."
REDIRECTS = {
    "tenant": "/Pages/browse.html",
    "owner": "/Pages/ownerDeshbord.html",
    "admin": "/Pages/adminDeshboard.html",
}


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(pattern=r"^[0-9]{10}$")
    password: str = Field(min_length=8, max_length=72)
    role: Literal["tenant", "owner"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)
    role: Literal["tenant", "owner", "admin"]


class GoogleAuthIn(BaseModel):
    credential: str = Field(min_length=10)
    mode: Literal["login", "register"]
    role: Literal["tenant", "owner", "admin"] | None = None


class GoogleLinkIn(BaseModel):
    credential: str = Field(min_length=10)
    password: str = Field(min_length=1, max_length=72)


def _public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "phone": user.get("phone"),
        "role": user["role"],
        "auth_provider": user["auth_provider"],
        "redirect": REDIRECTS[user["role"]],
    }


def _issue_session(conn, response: Response, user: dict) -> dict:
    access = create_access_token(user["id"], user["role"], user["token_version"])
    raw_refresh, refresh_hash, expires_at = generate_refresh_token()
    with conn.cursor() as cur:
        cur.execute(
            "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (%s, %s, %s)",
            (user["id"], refresh_hash, expires_at),
        )
    set_auth_cookies(response, access, raw_refresh)
    return {"user": _public_user(user)}


@router.post("/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register(request: Request, body: RegisterIn, response: Response):
    verify_csrf_origin(request)
    email = body.email.lower().strip()
    pw_hash = hash_password(body.password)
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (full_name, email, phone, password_hash, auth_provider, role)
                    VALUES (%s, %s, %s, %s, 'local', %s)
                    """,
                    (body.full_name.strip(), email, body.phone, pw_hash, body.role),
                )
                user = {
                    "id": cur.lastrowid,
                    "full_name": body.full_name.strip(),
                    "email": email,
                    "phone": body.phone,
                    "auth_provider": "local",
                    "role": body.role,
                    "token_version": 1,
                }
            return _issue_session(conn, response, user)
    except pymysql.err.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")


@router.post("/login")
@limiter.limit("10/minute")
def login(request: Request, body: LoginIn, response: Response):
    verify_csrf_origin(request)
    email = body.email.lower().strip()
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM users WHERE email = %s", (email,))
            user = cur.fetchone()
        pw_ok = verify_password(body.password, user["password_hash"] if user else None)
        if not user or not user["is_active"] or not pw_ok or user["role"] != body.role:
            raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)
        return _issue_session(conn, response, user)


@router.post("/google")
@limiter.limit("10/minute")
def google_auth(request: Request, body: GoogleAuthIn, response: Response):
    verify_csrf_origin(request)
    payload = verify_google_credential(body.credential)
    google_sub = payload["sub"]
    email = payload["email"].lower().strip()
    full_name = (payload.get("name") or email.split("@")[0])[:120]

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM users WHERE google_sub = %s", (google_sub,))
            user = cur.fetchone()
            if user:
                if not user["is_active"] or (body.role and user["role"] != body.role):
                    raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)
                return _issue_session(conn, response, user)

            cur.execute("SELECT id FROM users WHERE email = %s", (email,))
            if cur.fetchone():
                raise HTTPException(
                    status_code=409,
                    detail="An account with this email already exists. Sign in with your password to link Google.",
                )

            if body.mode == "login":
                raise HTTPException(status_code=404, detail="No account found. Please register first.")
            if body.role not in ("tenant", "owner"):
                raise HTTPException(status_code=400, detail="Select Tenant or Owner to register.")

            cur.execute(
                """
                INSERT INTO users (full_name, email, phone, password_hash, auth_provider, google_sub, role)
                VALUES (%s, %s, NULL, NULL, 'google', %s, %s)
                """,
                (full_name, email, google_sub, body.role),
            )
            new_user = {
                "id": cur.lastrowid,
                "full_name": full_name,
                "email": email,
                "phone": None,
                "auth_provider": "google",
                "role": body.role,
                "token_version": 1,
            }
            return _issue_session(conn, response, new_user)


@router.post("/google/link")
@limiter.limit("5/minute")
def link_google(request: Request, body: GoogleLinkIn, user: dict = Depends(get_current_user)):
    verify_csrf_origin(request)
    payload = verify_google_credential(body.credential)
    google_sub = payload["sub"]
    google_email = payload["email"].lower().strip()

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT password_hash, email FROM users WHERE id = %s FOR UPDATE", (user["id"],))
            row = cur.fetchone()
            if not row or not verify_password(body.password, row["password_hash"]):
                raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)
            if google_email != row["email"].lower():
                raise HTTPException(status_code=400, detail="Google email must match your account email.")
            cur.execute("SELECT id FROM users WHERE google_sub = %s AND id != %s", (google_sub, user["id"]))
            if cur.fetchone():
                raise HTTPException(status_code=409, detail="This Google account is linked to another user.")
            cur.execute(
                "UPDATE users SET google_sub = %s, auth_provider = 'both' WHERE id = %s",
                (google_sub, user["id"]),
            )
    return {"message": "Google account linked."}


@router.post("/refresh")
@limiter.limit("20/minute")
def refresh(request: Request, response: Response):
    verify_csrf_origin(request)
    raw = request.cookies.get(REFRESH_COOKIE)
    if not raw:
        raise HTTPException(status_code=401, detail="Authentication required.")
    token_hash = hash_token(raw)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT rt.id AS rt_id, u.id, u.full_name, u.email, u.phone,
                       u.auth_provider, u.role, u.token_version, u.is_active
                FROM refresh_tokens rt
                JOIN users u ON u.id = rt.user_id
                WHERE rt.token_hash = %s
                  AND rt.revoked_at IS NULL
                  AND rt.expires_at > UTC_TIMESTAMP()
                FOR UPDATE
                """,
                (token_hash,),
            )
            row = cur.fetchone()
            if not row or not row["is_active"]:
                clear_auth_cookies(response)
                raise HTTPException(status_code=401, detail="Authentication required.")
            cur.execute("UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE id = %s", (row["rt_id"],))
        return _issue_session(conn, response, row)


@router.post("/logout")
def logout(request: Request, response: Response):
    verify_csrf_origin(request)
    raw = request.cookies.get(REFRESH_COOKIE)
    if raw:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE token_hash = %s",
                    (hash_token(raw),),
                )
    clear_auth_cookies(response)
    return {"message": "Logged out."}


@router.get("/config")
def auth_config():
    return {"google_client_id": GOOGLE_CLIENT_ID}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {"user": _public_user(user)}
