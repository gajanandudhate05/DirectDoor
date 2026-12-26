import hashlib
import hmac
import json
import os
import uuid
from datetime import datetime, timedelta, timezone

import pymysql
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from db import get_db
from deps import get_active_paid_subscription, get_current_user, require_role
from security import verify_csrf_origin

router = APIRouter(prefix="/api", tags=["subscriptions"])


class DevActivateIn(BaseModel):
    order_id: str = Field(min_length=4, max_length=120)


def _activate_payment_row(cur, pay: dict) -> datetime:
    cur.execute("UPDATE payments SET status = 'paid' WHERE id = %s", (pay["id"],))
    cur.execute(
        """
        SELECT id, expires_at FROM subscriptions
        WHERE user_id = %s AND status = 'active' AND expires_at > UTC_TIMESTAMP()
        ORDER BY expires_at DESC LIMIT 1 FOR UPDATE
        """,
        (pay["user_id"],),
    )
    existing = cur.fetchone()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    starts_at = existing["expires_at"] if existing else now_utc
    expires_at = starts_at + timedelta(days=pay["duration_days"])
    cur.execute(
        """
        INSERT INTO subscriptions (user_id, plan_id, status, starts_at, expires_at)
        VALUES (%s, %s, 'active', %s, %s)
        """,
        (pay["user_id"], pay["plan_id"], starts_at, expires_at),
    )
    return expires_at


@router.get("/plans")
def list_plans():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, code, name, price_paise, duration_days
                FROM plans WHERE is_active = 1 ORDER BY price_paise ASC
                """
            )
            rows = cur.fetchall()
    return {"plans": rows}


@router.get("/subscriptions/me")
def my_subscription(user: dict = Depends(get_current_user)):
    if user["role"] == "owner":
        return {"role": "owner", "subscription_required": False, "active_plan": None}
    sub = get_active_paid_subscription(user["id"])
    return {
        "role": user["role"],
        "subscription_required": user["role"] == "tenant",
        "is_paid": bool(sub),
        "active_plan": sub,
    }


@router.post("/subscriptions/checkout")
def create_checkout(request: Request, user: dict = Depends(require_role("tenant"))):
    verify_csrf_origin(request)
    # Server-side pricing: always fetch the single active paid plan from MySQL.
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, code, name, price_paise, duration_days
                FROM plans WHERE code = 'paid' AND price_paise > 0 AND is_active = 1
                LIMIT 1
                """
            )
            plan = cur.fetchone()
            if not plan:
                raise HTTPException(status_code=503, detail="Paid plan is not available.")
            order_id = f"ord_{uuid.uuid4().hex}"
            cur.execute(
                """
                INSERT INTO payments (user_id, plan_id, provider, provider_payment_id, amount_paise, status)
                VALUES (%s, %s, 'gateway', %s, %s, 'pending')
                """,
                (user["id"], plan["id"], order_id, plan["price_paise"]),
            )
    return {
        "order_id": order_id,
        "plan": plan,
        "amount_paise": plan["price_paise"],
        "currency": "INR",
    }


@router.post("/subscriptions/webhook")
async def payment_webhook(request: Request):
    secret = os.getenv("PAYMENT_WEBHOOK_SECRET", "")
    if not secret:
        raise HTTPException(status_code=503, detail="Webhook secret is not configured.")
    raw_body = await request.body()
    sig = request.headers.get("x-webhook-signature", "")
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    try:
        event = json.loads(raw_body.decode("utf-8"))
        event_id = str(event["event_id"])
        provider_payment_id = str(event["payment_id"])
        amount_paise = int(event["amount_paise"])
    except (ValueError, KeyError, TypeError):
        raise HTTPException(status_code=400, detail="Invalid webhook payload.")

    with get_db() as conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO webhook_events (provider, provider_event_id) VALUES ('gateway', %s)",
                    (event_id,),
                )
        except pymysql.err.IntegrityError:
            return {"status": "duplicate_ignored"}

        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.user_id, p.plan_id, p.amount_paise, p.status, pl.duration_days
                FROM payments p JOIN plans pl ON pl.id = p.plan_id
                WHERE p.provider = 'gateway' AND p.provider_payment_id = %s
                FOR UPDATE
                """,
                (provider_payment_id,),
            )
            pay = cur.fetchone()
            if not pay:
                raise HTTPException(status_code=404, detail="Payment not found.")
            if pay["status"] == "paid":
                return {"status": "already_paid"}
            if amount_paise != pay["amount_paise"]:
                raise HTTPException(status_code=400, detail="Amount mismatch.")
            _activate_payment_row(cur, pay)
    return {"status": "activated"}


@router.post("/subscriptions/dev-activate")
def dev_activate_payment(
    request: Request, body: DevActivateIn, user: dict = Depends(require_role("tenant"))
):
    """Local demo/viva helper only. Disabled unless ALLOW_DEV_PAYMENTS=true in .env."""
    verify_csrf_origin(request)
    if os.getenv("ALLOW_DEV_PAYMENTS", "false").lower() != "true":
        raise HTTPException(
            status_code=403,
            detail="Dev payment activation is disabled. Set ALLOW_DEV_PAYMENTS=true in Backend/.env for local testing.",
        )
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.id, p.user_id, p.plan_id, p.amount_paise, p.status, pl.duration_days
                FROM payments p JOIN plans pl ON pl.id = p.plan_id
                WHERE p.provider = 'gateway'
                  AND p.provider_payment_id = %s
                  AND p.user_id = %s
                FOR UPDATE
                """,
                (body.order_id, user["id"]),
            )
            pay = cur.fetchone()
            if not pay:
                raise HTTPException(status_code=404, detail="Order not found.")
            if pay["status"] == "paid":
                return {"status": "already_paid"}
            expires_at = _activate_payment_row(cur, pay)
    return {"status": "activated", "expires_at": expires_at}
