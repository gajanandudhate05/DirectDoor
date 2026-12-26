from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from db import get_db
from deps import require_paid_tenant, require_role
from security import verify_csrf_origin

router = APIRouter(prefix="/api", tags=["enquiries"])


class EnquiryCreateIn(BaseModel):
    property_id: int = Field(gt=0)
    message: str = Field(min_length=5, max_length=2000)


class EnquiryReplyIn(BaseModel):
    reply: str = Field(min_length=2, max_length=2000)
    close: bool = False


class VisitCreateIn(BaseModel):
    property_id: int = Field(gt=0)
    preferred_slot: datetime
    note: str | None = Field(default=None, max_length=500)


class VisitOwnerUpdateIn(BaseModel):
    status: Literal["accepted", "declined", "rescheduled"]
    preferred_slot: datetime | None = None
    owner_note: str | None = Field(default=None, max_length=500)


def _to_future_utc_naive(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        slot = dt.astimezone(timezone.utc).replace(tzinfo=None)
    else:
        slot = dt
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    if slot <= now_utc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Preferred visit slot must be in the future (UTC).",
        )
    return slot


def _get_approved_property(cur, property_id: int) -> dict:
    cur.execute(
        """
        SELECT id, owner_id
        FROM properties
        WHERE id = %s AND status = 'approved' AND is_available = 1
        """,
        (property_id,),
    )
    prop = cur.fetchone()
    if not prop:
        raise HTTPException(status_code=404, detail="Approved available property not found.")
    return prop


@router.post("/enquiries", status_code=status.HTTP_201_CREATED)
def create_enquiry(
    request: Request,
    body: EnquiryCreateIn,
    user: dict = Depends(require_paid_tenant),
):
    verify_csrf_origin(request)
    message = body.message.strip()
    if len(message) < 5:
        raise HTTPException(status_code=400, detail="Message must be at least 5 characters.")
    with get_db() as conn:
        with conn.cursor() as cur:
            prop = _get_approved_property(cur, body.property_id)
            cur.execute(
                """
                INSERT INTO enquiries (property_id, tenant_id, owner_id, message, status)
                VALUES (%s, %s, %s, %s, 'open')
                """,
                (prop["id"], user["id"], prop["owner_id"], message),
            )
            enquiry_id = cur.lastrowid
    return {"id": enquiry_id, "property_id": body.property_id, "status": "open"}


@router.get("/tenant/enquiries")
def list_tenant_enquiries(user: dict = Depends(require_paid_tenant)):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT e.id, e.property_id, p.title AS property_title, p.locality, p.city,
                       u.full_name AS owner_name, u.phone AS owner_phone, u.email AS owner_email,
                       e.message, e.owner_reply, e.status, e.created_at, e.updated_at
                FROM enquiries e
                JOIN properties p ON p.id = e.property_id
                JOIN users u ON u.id = e.owner_id
                WHERE e.tenant_id = %s
                ORDER BY e.id DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"enquiries": rows}


@router.post("/visits", status_code=status.HTTP_201_CREATED)
def create_visit(
    request: Request,
    body: VisitCreateIn,
    user: dict = Depends(require_paid_tenant),
):
    verify_csrf_origin(request)
    slot_utc = _to_future_utc_naive(body.preferred_slot)
    note = body.note.strip() if body.note and body.note.strip() else None
    with get_db() as conn:
        with conn.cursor() as cur:
            prop = _get_approved_property(cur, body.property_id)
            cur.execute(
                """
                INSERT INTO visit_requests (property_id, tenant_id, owner_id, preferred_slot, note, status)
                VALUES (%s, %s, %s, %s, %s, 'pending')
                """,
                (prop["id"], user["id"], prop["owner_id"], slot_utc, note),
            )
            visit_id = cur.lastrowid
    return {"id": visit_id, "property_id": body.property_id, "preferred_slot": slot_utc, "status": "pending"}


@router.get("/tenant/visits")
def list_tenant_visits(user: dict = Depends(require_paid_tenant)):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT v.id, v.property_id, p.title AS property_title, p.locality, p.city,
                       u.full_name AS owner_name, u.phone AS owner_phone, u.email AS owner_email,
                       v.preferred_slot, v.note, v.status, v.owner_note, v.created_at, v.updated_at
                FROM visit_requests v
                JOIN properties p ON p.id = v.property_id
                JOIN users u ON u.id = v.owner_id
                WHERE v.tenant_id = %s
                ORDER BY v.id DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"visits": rows}


@router.patch("/tenant/visits/{visit_id}/cancel")
def cancel_tenant_visit(
    visit_id: int,
    request: Request,
    user: dict = Depends(require_paid_tenant),
):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, status FROM visit_requests WHERE id = %s AND tenant_id = %s",
                (visit_id, user["id"]),
            )
            visit = cur.fetchone()
            if not visit:
                raise HTTPException(status_code=404, detail="Visit request not found.")
            if visit["status"] in ("cancelled", "declined"):
                raise HTTPException(status_code=409, detail=f"Visit is already {visit['status']}.")
            cur.execute(
                """
                UPDATE visit_requests
                SET status = 'cancelled', updated_at = UTC_TIMESTAMP()
                WHERE id = %s AND tenant_id = %s
                """,
                (visit_id, user["id"]),
            )
    return {"id": visit_id, "status": "cancelled"}


@router.get("/owner/enquiries")
def list_owner_enquiries(user: dict = Depends(require_role("owner"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT e.id, e.property_id, p.title AS property_title, p.locality,
                       u.full_name AS tenant_name, u.phone AS tenant_phone, u.email AS tenant_email,
                       e.message, e.owner_reply, e.status, e.created_at, e.updated_at
                FROM enquiries e
                JOIN properties p ON p.id = e.property_id
                JOIN users u ON u.id = e.tenant_id
                WHERE e.owner_id = %s
                ORDER BY e.id DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"enquiries": rows}


@router.post("/owner/enquiries/{enquiry_id}/reply")
def reply_owner_enquiry(
    enquiry_id: int,
    request: Request,
    body: EnquiryReplyIn,
    user: dict = Depends(require_role("owner")),
):
    verify_csrf_origin(request)
    reply_text = body.reply.strip()
    if len(reply_text) < 2:
        raise HTTPException(status_code=400, detail="Reply must be at least 2 characters.")
    new_status = "closed" if body.close else "replied"
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE enquiries
                SET owner_reply = %s, status = %s, updated_at = UTC_TIMESTAMP()
                WHERE id = %s AND owner_id = %s
                """,
                (reply_text, new_status, enquiry_id, user["id"]),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Enquiry not found.")
    return {"id": enquiry_id, "status": new_status, "owner_reply": reply_text}


@router.get("/owner/visits")
def list_owner_visits(user: dict = Depends(require_role("owner"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT v.id, v.property_id, p.title AS property_title, p.locality,
                       u.full_name AS tenant_name, u.phone AS tenant_phone, u.email AS tenant_email,
                       v.preferred_slot, v.note, v.status, v.owner_note, v.created_at, v.updated_at
                FROM visit_requests v
                JOIN properties p ON p.id = v.property_id
                JOIN users u ON u.id = v.tenant_id
                WHERE v.owner_id = %s
                ORDER BY v.preferred_slot ASC, v.id DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"visits": rows}


@router.patch("/owner/visits/{visit_id}")
def update_owner_visit(
    visit_id: int,
    request: Request,
    body: VisitOwnerUpdateIn,
    user: dict = Depends(require_role("owner")),
):
    verify_csrf_origin(request)
    owner_note = body.owner_note.strip() if body.owner_note and body.owner_note.strip() else None
    new_slot = None
    if body.status == "rescheduled":
        if body.preferred_slot is None:
            raise HTTPException(
                status_code=400,
                detail="A new preferred_slot (UTC) is required when rescheduling.",
            )
        new_slot = _to_future_utc_naive(body.preferred_slot)
    elif body.preferred_slot is not None:
        new_slot = _to_future_utc_naive(body.preferred_slot)

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, status, preferred_slot FROM visit_requests WHERE id = %s AND owner_id = %s",
                (visit_id, user["id"]),
            )
            visit = cur.fetchone()
            if not visit:
                raise HTTPException(status_code=404, detail="Visit request not found.")
            if visit["status"] == "cancelled":
                raise HTTPException(status_code=409, detail="Cannot update a cancelled visit request.")
            slot_to_save = new_slot if new_slot is not None else visit["preferred_slot"]
            cur.execute(
                """
                UPDATE visit_requests
                SET status = %s, preferred_slot = %s, owner_note = %s, updated_at = UTC_TIMESTAMP()
                WHERE id = %s AND owner_id = %s
                """,
                (body.status, slot_to_save, owner_note, visit_id, user["id"]),
            )
    return {
        "id": visit_id,
        "status": body.status,
        "preferred_slot": slot_to_save,
        "owner_note": owner_note,
    }
