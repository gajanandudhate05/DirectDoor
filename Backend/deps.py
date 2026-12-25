from fastapi import Depends, HTTPException, Request, status

from db import get_db
from security import ACCESS_COOKIE, decode_access_token


def get_current_user(request: Request) -> dict:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    payload = decode_access_token(token)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, full_name, email, phone, auth_provider, role, token_version, is_active
                FROM users WHERE id = %s
                """,
                (int(payload["sub"]),),
            )
            user = cur.fetchone()
    if not user or not user["is_active"] or user["token_version"] != payload["ver"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    return user


def require_role(*allowed_roles: str):
    def _check(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions.")
        return user

    return _check


def get_optional_user(request: Request) -> dict | None:
    try:
        return get_current_user(request)
    except HTTPException:
        return None


def get_active_paid_subscription(user_id: int) -> dict | None:
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT s.id, p.code, p.name, s.starts_at, s.expires_at
                FROM subscriptions s
                JOIN plans p ON p.id = s.plan_id
                WHERE s.user_id = %s
                  AND p.price_paise > 0
                  AND s.status = 'active'
                  AND s.starts_at <= UTC_TIMESTAMP()
                  AND s.expires_at > UTC_TIMESTAMP()
                ORDER BY s.expires_at DESC
                LIMIT 1
                """,
                (user_id,),
            )
            return cur.fetchone()


def require_paid_tenant(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "tenant":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tenant access required.")
    if not get_active_paid_subscription(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active paid tenant subscription required.",
        )
    return user
