from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from db import get_db
from deps import require_role
from security import verify_csrf_origin

router = APIRouter(prefix="/api/admin", tags=["admin"])


class PlanUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    price_paise: int | None = Field(default=None, ge=0, le=10000000)
    duration_days: int | None = Field(default=None, ge=1, le=3650)
    is_active: bool | None = None


@router.get("/overview")
def admin_overview(user: dict = Depends(require_role("admin"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'tenant'")
            total_tenants = cur.fetchone()["cnt"]

            cur.execute(
                """
                SELECT COUNT(DISTINCT s.user_id) AS cnt
                FROM subscriptions s
                JOIN plans p ON p.id = s.plan_id
                WHERE p.price_paise > 0
                  AND s.status = 'active'
                  AND s.starts_at <= UTC_TIMESTAMP()
                  AND s.expires_at > UTC_TIMESTAMP()
                """
            )
            active_paid_tenants = cur.fetchone()["cnt"]

            cur.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'owner'")
            total_owners = cur.fetchone()["cnt"]

            cur.execute("SELECT COUNT(*) AS cnt FROM properties WHERE status = 'pending'")
            pending_properties = cur.fetchone()["cnt"]

            cur.execute(
                "SELECT COUNT(*) AS cnt FROM assistance_requests WHERE status IN ('submitted', 'in_progress')"
            )
            open_assistance_requests = cur.fetchone()["cnt"]

            cur.execute(
                "SELECT COUNT(*) AS cnt FROM complaints WHERE status IN ('open', 'in_review')"
            )
            open_complaints = cur.fetchone()["cnt"]

    return {
        "total_tenants": total_tenants,
        "active_paid_tenants": active_paid_tenants,
        "total_owners": total_owners,
        "pending_properties": pending_properties,
        "open_assistance_requests": open_assistance_requests,
        "open_complaints": open_complaints,
    }


@router.get("/owners")
def admin_list_owners(
    q: str | None = Query(default=None, max_length=120),
    user: dict = Depends(require_role("admin")),
):
    where = ["u.role = 'owner'"]
    params: list = []
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        where.append("(LOWER(u.full_name) LIKE %s OR LOWER(u.email) LIKE %s OR COALESCE(u.phone, '') LIKE %s)")
        params.extend([like, like, f"%{q.strip()}%"])

    sql = f"""
        SELECT u.id, u.full_name, u.email, u.phone, u.auth_provider, u.is_active, u.created_at,
               COUNT(p.id) AS total_properties,
               COALESCE(SUM(CASE WHEN p.status = 'approved' THEN 1 ELSE 0 END), 0) AS approved_properties,
               COALESCE(SUM(CASE WHEN p.status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_properties
        FROM users u
        LEFT JOIN properties p ON p.owner_id = u.id
        WHERE {" AND ".join(where)}
        GROUP BY u.id, u.full_name, u.email, u.phone, u.auth_provider, u.is_active, u.created_at
        ORDER BY u.id DESC
    """
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()
    return {"owners": rows}


@router.get("/owners/{owner_id}/properties")
def admin_owner_properties(owner_id: int, user: dict = Depends(require_role("admin"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, full_name, email, phone, is_active, created_at
                FROM users
                WHERE id = %s AND role = 'owner'
                """,
                (owner_id,),
            )
            owner = cur.fetchone()
            if not owner:
                raise HTTPException(status_code=404, detail="Owner not found.")
            cur.execute(
                "SELECT * FROM properties WHERE owner_id = %s ORDER BY id DESC",
                (owner_id,),
            )
            props = cur.fetchall()
    return {"owner": owner, "properties": props}


@router.get("/plans")
def admin_list_plans(user: dict = Depends(require_role("admin"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, code, name, price_paise, duration_days, is_active, created_at
                FROM plans
                ORDER BY price_paise ASC, id ASC
                """
            )
            rows = cur.fetchall()
    return {"plans": rows}


@router.patch("/plans/{plan_id}")
def admin_update_plan(
    plan_id: int,
    request: Request,
    body: PlanUpdateIn,
    user: dict = Depends(require_role("admin")),
):
    verify_csrf_origin(request)
    updates: list[str] = []
    params: list = []

    if body.name is not None:
        cleaned_name = body.name.strip()
        if len(cleaned_name) < 2:
            raise HTTPException(status_code=400, detail="Plan name must be at least 2 characters.")
        updates.append("name = %s")
        params.append(cleaned_name)
    if body.price_paise is not None:
        updates.append("price_paise = %s")
        params.append(body.price_paise)
    if body.duration_days is not None:
        updates.append("duration_days = %s")
        params.append(body.duration_days)
    if body.is_active is not None:
        updates.append("is_active = %s")
        params.append(int(body.is_active))

    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided to update.")

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, code FROM plans WHERE id = %s", (plan_id,))
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Plan not found.")
            params.append(plan_id)
            cur.execute(f"UPDATE plans SET {', '.join(updates)} WHERE id = %s", params)
            cur.execute(
                """
                SELECT id, code, name, price_paise, duration_days, is_active, created_at
                FROM plans
                WHERE id = %s
                """,
                (plan_id,),
            )
            updated = cur.fetchone()
    return {"plan": updated}


@router.get("/subscriptions")
def admin_list_subscriptions(
    limit: int = Query(default=50, ge=1, le=200),
    user: dict = Depends(require_role("admin")),
):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT s.id, s.user_id, u.full_name AS tenant_name, u.email AS tenant_email,
                       s.plan_id, p.code AS plan_code, p.name AS plan_name, p.price_paise,
                       s.status, s.starts_at, s.expires_at, s.created_at
                FROM subscriptions s
                JOIN users u ON u.id = s.user_id
                JOIN plans p ON p.id = s.plan_id
                ORDER BY s.id DESC
                LIMIT %s
                """,
                (limit,),
            )
            rows = cur.fetchall()
    return {"subscriptions": rows}
