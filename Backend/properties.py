from pathlib import Path
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field

from db import get_db
from deps import get_active_paid_subscription, get_optional_user, require_paid_tenant, require_role
from security import verify_csrf_origin

router = APIRouter(prefix="/api", tags=["properties"])
UPLOADS_DIR = Path(__file__).resolve().parent.parent / "Frontend" / "Uploads"
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def _detect_image_ext(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    return None


def _clean_image_url(url: str | None) -> str | None:
    if not url:
        return None
    cleaned = url.strip()
    if cleaned.startswith(("/Uploads/", "https://", "http://")):
        return cleaned[:500]
    return None


class PropertyIn(BaseModel):
    title: str = Field(min_length=4, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    property_type: Literal["flat", "house", "pg", "shared"]
    furnishing: Literal["furnished", "semi", "unfurnished"] = "unfurnished"
    locality: str = Field(min_length=2, max_length=100)
    city: str = Field(default="Pune", min_length=2, max_length=80)
    address: str = Field(min_length=4, max_length=255)
    rent_monthly: int = Field(gt=0, le=500000)
    deposit: int = Field(default=0, ge=0, le=5000000)
    facilities: list[str] = Field(default_factory=list, max_length=15)
    image_url: str | None = Field(default=None, max_length=500)


class AvailabilityIn(BaseModel):
    is_available: bool


class ModerateIn(BaseModel):
    decision: Literal["approved", "rejected"]
    rejection_reason: str | None = Field(default=None, max_length=255)


def _clean_facilities(items: list[str]) -> str:
    return ",".join(sorted({i.strip().lower() for i in items if i.strip()}))[:255]


def _serialize_public(row: dict) -> dict:
    return {
        "id": row["id"],
        "title": row["title"],
        "description": row.get("description"),
        "property_type": row["property_type"],
        "furnishing": row["furnishing"],
        "locality": row["locality"],
        "city": row["city"],
        "rent_monthly": row["rent_monthly"],
        "deposit": row["deposit"],
        "facilities": [f for f in (row.get("facilities") or "").split(",") if f],
        "image_url": row.get("image_url"),
        "is_available": bool(row["is_available"]),
        "created_at": row["created_at"],
    }


@router.get("/properties")
def search_properties(
    locality: str | None = Query(default=None, max_length=100),
    city: str | None = Query(default=None, max_length=80),
    property_type: Literal["flat", "house", "pg", "shared"] | None = None,
    max_rent: int | None = Query(default=None, gt=0),
    facilities: str | None = Query(default=None, max_length=255),
    sort: Literal["newest", "rent_asc"] = "newest",
):
    where = ["status = 'approved'", "is_available = 1"]
    params: list = []
    if locality:
        where.append("LOWER(locality) LIKE %s")
        params.append(f"%{locality.strip().lower()}%")
    if city:
        where.append("LOWER(city) LIKE %s")
        params.append(f"%{city.strip().lower()}%")
    if property_type:
        where.append("property_type = %s")
        params.append(property_type)
    if max_rent is not None:
        where.append("rent_monthly <= %s")
        params.append(max_rent)
    if facilities:
        for f in [x.strip().lower() for x in facilities.split(",") if x.strip()]:
            where.append("FIND_IN_SET(%s, facilities) > 0")
            params.append(f)

    order_by = "rent_monthly ASC, id DESC" if sort == "rent_asc" else "id DESC"
    sql = f"""
        SELECT id, title, description, property_type, furnishing, locality, city,
               rent_monthly, deposit, facilities, image_url, is_available, created_at
        FROM properties
        WHERE {" AND ".join(where)}
        ORDER BY {order_by}
        LIMIT 100
    """
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()
    return {"properties": [_serialize_public(r) for r in rows]}


@router.get("/properties/{property_id}")
def get_property(property_id: int, user: dict | None = Depends(get_optional_user)):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.*, u.full_name AS owner_name, u.phone AS owner_phone, u.email AS owner_email
                FROM properties p
                JOIN users u ON u.id = p.owner_id
                WHERE p.id = %s
                """,
                (property_id,),
            )
            row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Property not found.")

    is_owner = bool(user and user["id"] == row["owner_id"])
    is_admin = bool(user and user["role"] == "admin")
    if row["status"] != "approved" and not (is_owner or is_admin):
        raise HTTPException(status_code=404, detail="Property not found.")

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in and upgrade to Direct Door Plus to view full property details.",
        )

    is_paid_tenant = bool(
        user["role"] == "tenant" and get_active_paid_subscription(user["id"])
    )
    if not (is_owner or is_admin or is_paid_tenant):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active paid tenant subscription required to view full property details.",
        )

    data = _serialize_public(row)
    data["contact_locked"] = False
    data["address"] = row["address"]
    data["owner_contact"] = {
        "full_name": row["owner_name"],
        "phone": row["owner_phone"],
        "email": row["owner_email"],
    }
    return {"property": data}


@router.get("/owner/properties")
def list_owner_properties(user: dict = Depends(require_role("owner"))):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM properties WHERE owner_id = %s ORDER BY id DESC", (user["id"],))
            rows = cur.fetchall()
    return {"properties": rows}


@router.post("/owner/properties/upload-image")
async def upload_property_image(request: Request, user: dict = Depends(require_role("owner"))):
    verify_csrf_origin(request)
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="No image file received.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    ext = _detect_image_ext(data)
    if not ext:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, or WEBP images are supported.")
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    (UPLOADS_DIR / filename).write_bytes(data)
    return {"image_url": f"/Uploads/{filename}"}


@router.post("/owner/properties", status_code=status.HTTP_201_CREATED)
def create_property(request: Request, body: PropertyIn, user: dict = Depends(require_role("owner"))):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO properties (
                    owner_id, title, description, property_type, furnishing,
                    locality, city, address, rent_monthly, deposit, facilities, image_url, status
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending')
                """,
                (
                    user["id"], body.title.strip(), body.description, body.property_type,
                    body.furnishing, body.locality.strip(), body.city.strip(),
                    body.address.strip(), body.rent_monthly, body.deposit,
                    _clean_facilities(body.facilities), _clean_image_url(body.image_url),
                ),
            )
            prop_id = cur.lastrowid
    return {"id": prop_id, "status": "pending"}


@router.put("/owner/properties/{property_id}")
def update_property(
    property_id: int, request: Request, body: PropertyIn, user: dict = Depends(require_role("owner"))
):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id FROM properties WHERE id=%s AND owner_id=%s",
                (property_id, user["id"]),
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Property not found.")
            cur.execute(
                """
                UPDATE properties
                SET title=%s, description=%s, property_type=%s, furnishing=%s,
                    locality=%s, city=%s, address=%s, rent_monthly=%s, deposit=%s,
                    facilities=%s, image_url=%s, status='pending', rejection_reason=NULL
                WHERE id=%s AND owner_id=%s
                """,
                (
                    body.title.strip(), body.description, body.property_type, body.furnishing,
                    body.locality.strip(), body.city.strip(), body.address.strip(),
                    body.rent_monthly, body.deposit, _clean_facilities(body.facilities),
                    _clean_image_url(body.image_url), property_id, user["id"],
                ),
            )
    return {"id": property_id, "status": "pending"}


@router.patch("/owner/properties/{property_id}/availability")
def toggle_availability(
    property_id: int, request: Request, body: AvailabilityIn, user: dict = Depends(require_role("owner"))
):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE properties SET is_available=%s WHERE id=%s AND owner_id=%s",
                (int(body.is_available), property_id, user["id"]),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Property not found.")
    return {"id": property_id, "is_available": body.is_available}


@router.get("/admin/properties")
def admin_list_properties(
    status_filter: Literal["pending", "approved", "rejected"] | None = Query(default=None, alias="status"),
    user: dict = Depends(require_role("admin")),
):
    with get_db() as conn:
        with conn.cursor() as cur:
            if status_filter:
                cur.execute(
                    """
                    SELECT p.*, u.full_name AS owner_name, u.email AS owner_email
                    FROM properties p JOIN users u ON u.id = p.owner_id
                    WHERE p.status = %s ORDER BY p.id DESC
                    """,
                    (status_filter,),
                )
            else:
                cur.execute(
                    """
                    SELECT p.*, u.full_name AS owner_name, u.email AS owner_email
                    FROM properties p JOIN users u ON u.id = p.owner_id
                    ORDER BY p.id DESC
                    """
                )
            rows = cur.fetchall()
    return {"properties": rows}


@router.post("/admin/properties/{property_id}/moderate")
def moderate_property(
    property_id: int, request: Request, body: ModerateIn, user: dict = Depends(require_role("admin"))
):
    verify_csrf_origin(request)
    if body.decision == "rejected" and not (body.rejection_reason and body.rejection_reason.strip()):
        raise HTTPException(status_code=400, detail="Rejection reason is required.")
    reason = body.rejection_reason.strip() if body.decision == "rejected" else None
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE properties SET status=%s, rejection_reason=%s WHERE id=%s",
                (body.decision, reason, property_id),
            )
            if cur.rowcount == 0:
                raise HTTPException(status_code=404, detail="Property not found.")
    return {"id": property_id, "status": body.decision}


@router.get("/saved")
def list_saved_properties(user: dict = Depends(require_paid_tenant)):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.title, p.description, p.property_type, p.furnishing,
                       p.locality, p.city, p.rent_monthly, p.deposit, p.facilities,
                       p.image_url, p.is_available, p.created_at
                FROM saved_properties sp
                JOIN properties p ON p.id = sp.property_id
                WHERE sp.user_id = %s AND p.status = 'approved'
                ORDER BY sp.created_at DESC
                """,
                (user["id"],),
            )
            rows = cur.fetchall()
    return {"properties": [_serialize_public(r) for r in rows]}


@router.post("/saved/{property_id}", status_code=status.HTTP_201_CREATED)
def save_property(property_id: int, request: Request, user: dict = Depends(require_paid_tenant)):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM properties WHERE id=%s AND status='approved'", (property_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Property not found.")
            cur.execute(
                "INSERT IGNORE INTO saved_properties (user_id, property_id) VALUES (%s, %s)",
                (user["id"], property_id),
            )
    return {"saved": True, "property_id": property_id}


@router.delete("/saved/{property_id}")
def unsave_property(property_id: int, request: Request, user: dict = Depends(require_paid_tenant)):
    verify_csrf_origin(request)
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM saved_properties WHERE user_id=%s AND property_id=%s",
                (user["id"], property_id),
            )
    return {"saved": False, "property_id": property_id}
