from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field

from db import get_db
from deps import get_current_user, require_paid_tenant, require_role
from security import verify_csrf_origin

router = APIRouter(prefix="/api", tags=["assistance"])

ServiceType = Literal[
    "shortlisting",
    "rent_agreement",
    "police_verification",
    "packers_movers",
    "deposit_advisory",
    "other",
]


class AssistanceCreateIn(BaseModel):
    service_type: ServiceType
    details: str = Field(min_length=10, max_length=2000)


class AssistanceAdminUpdateIn(BaseModel):
    status: Literal["submitted", "in_progress", "resolved"]
    admin_note: str | None = Field(default=None, max_length=500)


class ComplaintCreateIn(BaseModel):
    property_id: int | None = Field(default=None, gt=0)
    subject: str = Field(min_length=4, max_length=160)
    details: str = Field(min_length=10, max_length=2000)


class ComplaintAdminUpdateIn(BaseModel):
    status: Literal["open", "in_review", "resolved"]
    admin_note: str | None = Field(default=None, max_length=500)


@router.post("/assistance", status_code=status.HTTP_201_CREATED)
def create_assistance_request(
    request: Request,
    body: AssistanceCreateIn,
    user: dict = Depends(require_paid_tenant),
):
    verify_csrf_origin(request)
    details = body.details.strip()
    if len(details) < 10:
        raise HTTPException(status_code=400, detail="Details must be at least 10 characters.")
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO assistance_requests (tenant_id, service_type, details, status)
                VALUES (%s, %s, %s, 'submitted')
                """,
                (user["id"], body.service_type, details),
            )
            req_id = cur.lastrowid
    return {"id": req_id, "service_type": body.service_type, "status": "submitted"}


@router.get("/assistance/me")
def list_my_assistance_requests(user: dict = Depends(require_paid_tenant)):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, service_type, details, status, admin_note, created_at, updated_at
                FROM assistance_requests
                WHERE tenant_id = %s
                ORDER BY id DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"requests": rows}


@router.patch("/assistance/{req_id}/cancel")
def cancel_assistance_request(
    req_id: int,
    request: Request,
    user: dict = Depends(require_paid_tenant),
):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, status FROM assistance_requests WHERE id = %s AND tenant_id = %s",
                (req_id, user["id"]),
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Assistance request not found.")
            if row["status"] != "submitted":
                raise HTTPException(
                    status_code=409,
                    detail="Only submitted requests can be cancelled.",
                )
            cur.execute(
                """
                UPDATE assistance_requests
                SET status = 'cancelled', updated_at = UTC_TIMESTAMP()
                WHERE id = %s AND tenant_id = %s
                """,
                (req_id, user["id"]),
            )
    return {"id": req_id, "status": "cancelled"}


@router.post("/complaints", status_code=status.HTTP_201_CREATED)
def create_complaint(
    request: Request,
    body: ComplaintCreateIn,
    user: dict = Depends(get_current_user),
):
    verify_csrf_origin(request)
    subject = body.subject.strip()
    details = body.details.strip()
    if len(subject) < 4:
        raise HTTPException(status_code=400, detail="Subject must be at least 4 characters.")
    if len(details) < 10:
        raise HTTPException(status_code=400, detail="Details must be at least 10 characters.")
    with get_db() as conn:
        with conn.cursor() as cur:
            if body.property_id is not None:
                cur.execute("SELECT id FROM properties WHERE id = %s", (body.property_id,))
                if not cur.fetchone():
                    raise HTTPException(status_code=404, detail="Property not found.")
            cur.execute(
                """
                INSERT INTO complaints (reporter_id, property_id, subject, details, status)
                VALUES (%s, %s, %s, %s, 'open')
                """,
                (user["id"], body.property_id, subject, details),
            )
            complaint_id = cur.lastrowid
    return {"id": complaint_id, "property_id": body.property_id, "status": "open"}


@router.get("/admin/assistance")
def admin_list_assistance(
    status_filter: Literal["submitted", "in_progress", "resolved", "cancelled"] | None = Query(
        default=None, alias="status"
    ),
    user: dict = Depends(require_role("admin")),
):
    with get_db() as conn:
        with conn.cursor() as cur:
            base_sql = """
                SELECT a.id, a.tenant_id, u.full_name AS tenant_name,
                       u.email AS tenant_email, u.phone AS tenant_phone,
                       a.service_type, a.details, a.status, a.admin_note,
                       a.created_at, a.updated_at
                FROM assistance_requests a
                JOIN users u ON u.id = a.tenant_id
            """
            if status_filter:
                cur.execute(f"{base_sql} WHERE a.status = %s ORDER BY a.id DESC", (status_filter,))
            else:
                cur.execute(f"{base_sql} ORDER BY a.id DESC")
            rows = cur.fetchall()
    return {"requests": rows}


@router.patch("/admin/assistance/{req_id}")
def admin_update_assistance(
    req_id: int,
    request: Request,
    body: AssistanceAdminUpdateIn,
    user: dict = Depends(require_role("admin")),
):
    verify_csrf_origin(request)
    admin_note = body.admin_note.strip() if body.admin_note and body.admin_note.strip() else None
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, status FROM assistance_requests WHERE id = %s", (req_id,))
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Assistance request not found.")
            if row["status"] == "cancelled":
                raise HTTPException(
                    status_code=409,
                    detail="Cannot update a cancelled assistance request.",
                )
            cur.execute(
                """
                UPDATE assistance_requests
                SET status = %s, admin_note = %s, updated_at = UTC_TIMESTAMP()
                WHERE id = %s
                """,
                (body.status, admin_note, req_id),
            )
    return {"id": req_id, "status": body.status, "admin_note": admin_note}


@router.get("/admin/complaints")
def admin_list_complaints(
    status_filter: Literal["open", "in_review", "resolved"] | None = Query(
        default=None, alias="status"
    ),
    user: dict = Depends(require_role("admin")),
):
    with get_db() as conn:
        with conn.cursor() as cur:
            base_sql = """
                SELECT c.id, c.reporter_id, u.full_name AS reporter_name,
                       u.email AS reporter_email, u.role AS reporter_role,
                       c.property_id, p.title AS property_title, p.locality,
                       c.subject, c.details, c.status, c.admin_note,
                       c.created_at, c.updated_at
                FROM complaints c
                JOIN users u ON u.id = c.reporter_id
                LEFT JOIN properties p ON p.id = c.property_id
            """
            if status_filter:
                cur.execute(f"{base_sql} WHERE c.status = %s ORDER BY c.id DESC", (status_filter,))
            else:
                cur.execute(f"{base_sql} ORDER BY c.id DESC")
            rows = cur.fetchall()
    return {"complaints": rows}


@router.patch("/admin/complaints/{complaint_id}")
def admin_update_complaint(
    complaint_id: int,
    request: Request,
    body: ComplaintAdminUpdateIn,
    user: dict = Depends(require_role("admin")),
):
    verify_csrf_origin(request)
    admin_note = body.admin_note.strip() if body.admin_note and body.admin_note.strip() else None
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE complaints
                SET status = %s, admin_note = %s, updated_at = UTC_TIMESTAMP()
                WHERE id = %s
                """,
                (body.status, admin_note, complaint_id),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Complaint not found.")
    return {"id": complaint_id, "status": body.status, "admin_note": admin_note}
