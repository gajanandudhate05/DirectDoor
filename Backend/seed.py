"""Idempotent local development seed script for DirectDoor.

Run from Backend/ after applying schema.sql and schema_gajanan.sql:
    python seed.py
"""

import os
from datetime import datetime, timedelta, timezone

from db import get_db
from security import hash_password

# Local dev defaults only (override via Backend/.env for custom passwords).
ADMIN_EMAIL = os.getenv("SEED_ADMIN_EMAIL", "admin@directdoor.local").lower().strip()
ADMIN_PASSWORD = os.getenv("SEED_ADMIN_PASSWORD", "Admin@12345")
DEMO_PASSWORD = os.getenv("SEED_DEMO_PASSWORD", "DirectDoor@123")

SAMPLE_OWNERS = [
    ("Rajesh Kulkarni", "owner1@directdoor.local", "9876543210"),
    ("Sneha Deshmukh", "owner2@directdoor.local", "9876543211"),
]

SAMPLE_TENANT = ("Aarav Patil", "tenant1@directdoor.local", "9876543212")

SAMPLE_PROPERTIES = [
    {
        "owner_email": "owner1@directdoor.local",
        "title": "Sunlit 2BHK Flat in Kothrud",
        "description": "Spacious corner flat near Paud Road metro station with balcony and covered parking.",
        "property_type": "flat",
        "furnishing": "furnished",
        "locality": "Kothrud",
        "city": "Pune",
        "address": "Flat 402, Shivneri Residency, Paud Road, Kothrud, Pune",
        "rent_monthly": 24000,
        "deposit": 50000,
        "facilities": "ac,balcony,parking,wifi",
        "image_url": None,
        "status": "approved",
        "rejection_reason": None,
        "is_available": 1,
    },
    {
        "owner_email": "owner1@directdoor.local",
        "title": "Cozy 1BHK Near Wakad IT Park",
        "description": "Ideal for working professionals with easy access to Hinjewadi Phase 1.",
        "property_type": "flat",
        "furnishing": "semi",
        "locality": "Wakad",
        "city": "Pune",
        "address": "Flat 205, Greenview Towers, Datta Mandir Road, Wakad, Pune",
        "rent_monthly": 16500,
        "deposit": 35000,
        "facilities": "lift,parking,security",
        "image_url": None,
        "status": "approved",
        "rejection_reason": None,
        "is_available": 1,
    },
    {
        "owner_email": "owner2@directdoor.local",
        "title": "Girls PG with Meals in Viman Nagar",
        "description": "Safe, clean twin-sharing PG with Wi-Fi, housekeeping, and homestyle meals.",
        "property_type": "pg",
        "furnishing": "furnished",
        "locality": "Viman Nagar",
        "city": "Pune",
        "address": "Lane 6, Symbiosis Road, Viman Nagar, Pune",
        "rent_monthly": 11000,
        "deposit": 15000,
        "facilities": "meals,security,wifi",
        "image_url": None,
        "status": "approved",
        "rejection_reason": None,
        "is_available": 1,
    },
    {
        "owner_email": "owner2@directdoor.local",
        "title": "Shared 3BHK Room in Hinjewadi",
        "description": "Single private room in a 3BHK shared flat close to Phase 2 bus stop.",
        "property_type": "shared",
        "furnishing": "semi",
        "locality": "Hinjewadi",
        "city": "Pune",
        "address": "B-301, Sapphire Park, Hinjewadi Phase 2, Pune",
        "rent_monthly": 9500,
        "deposit": 20000,
        "facilities": "parking,washing_machine,wifi",
        "image_url": None,
        "status": "pending",
        "rejection_reason": None,
        "is_available": 1,
    },
    {
        "owner_email": "owner1@directdoor.local",
        "title": "Independent Row House in Baner",
        "description": "Gated 2BHK row house with private sit-out and solar water heater.",
        "property_type": "house",
        "furnishing": "unfurnished",
        "locality": "Baner",
        "city": "Pune",
        "address": "Plot 18, Orchid Lane, Baner, Pune",
        "rent_monthly": 32000,
        "deposit": 75000,
        "facilities": "garden,parking,water_supply",
        "image_url": None,
        "status": "pending",
        "rejection_reason": None,
        "is_available": 1,
    },
    {
        "owner_email": "owner2@directdoor.local",
        "title": "Studio Room in Shivajinagar",
        "description": "Compact studio near JM Road; awaiting corrected address proof.",
        "property_type": "flat",
        "furnishing": "unfurnished",
        "locality": "Shivajinagar",
        "city": "Pune",
        "address": "Shop Floor 2, Model Colony, Shivajinagar, Pune",
        "rent_monthly": 10000,
        "deposit": 20000,
        "facilities": "water_supply",
        "image_url": None,
        "status": "rejected",
        "rejection_reason": "Please upload clear address verification and updated rent details.",
        "is_available": 0,
    },
]


def _ensure_user(cur, full_name: str, email: str, phone: str, password: str, role: str) -> tuple[int, bool]:
    cur.execute("SELECT id FROM users WHERE email = %s", (email,))
    existing = cur.fetchone()
    if existing:
        return existing["id"], False
    cur.execute(
        """
        INSERT INTO users (full_name, email, phone, password_hash, auth_provider, role, is_active)
        VALUES (%s, %s, %s, %s, 'local', %s, 1)
        """,
        (full_name, email, phone, hash_password(password), role),
    )
    return cur.lastrowid, True


def _ensure_paid_subscription(cur, tenant_id: int) -> bool:
    cur.execute(
        """
        SELECT s.id
        FROM subscriptions s
        JOIN plans p ON p.id = s.plan_id
        WHERE s.user_id = %s
          AND p.price_paise > 0
          AND s.status = 'active'
          AND s.starts_at <= UTC_TIMESTAMP()
          AND s.expires_at > UTC_TIMESTAMP()
        LIMIT 1
        """,
        (tenant_id,),
    )
    if cur.fetchone():
        return False
    cur.execute(
        "SELECT id, duration_days FROM plans WHERE code = 'paid' AND price_paise > 0 AND is_active = 1 LIMIT 1"
    )
    plan = cur.fetchone()
    if not plan:
        print("Warning: active 'paid' plan not found — skipped tenant subscription seed.")
        return False
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    expires_at = now_utc + timedelta(days=plan["duration_days"])
    cur.execute(
        """
        INSERT INTO subscriptions (user_id, plan_id, status, starts_at, expires_at)
        VALUES (%s, %s, 'active', %s, %s)
        """,
        (tenant_id, plan["id"], now_utc, expires_at),
    )
    return True


def seed() -> None:
    created_users = 0
    created_props = 0
    with get_db() as conn:
        with conn.cursor() as cur:
            _, created = _ensure_user(
                cur, "DirectDoor Admin", ADMIN_EMAIL, "9000000000", ADMIN_PASSWORD, "admin"
            )
            created_users += int(created)

            owner_ids: dict[str, int] = {}
            for full_name, email, phone in SAMPLE_OWNERS:
                uid, created = _ensure_user(cur, full_name, email, phone, DEMO_PASSWORD, "owner")
                owner_ids[email] = uid
                created_users += int(created)

            t_name, t_email, t_phone = SAMPLE_TENANT
            tenant_id, created = _ensure_user(cur, t_name, t_email, t_phone, DEMO_PASSWORD, "tenant")
            created_users += int(created)
            sub_created = _ensure_paid_subscription(cur, tenant_id)

            for prop in SAMPLE_PROPERTIES:
                owner_id = owner_ids[prop["owner_email"]]
                cur.execute(
                    "SELECT id FROM properties WHERE owner_id = %s AND title = %s LIMIT 1",
                    (owner_id, prop["title"]),
                )
                if cur.fetchone():
                    continue
                cur.execute(
                    """
                    INSERT INTO properties (
                        owner_id, title, description, property_type, furnishing,
                        locality, city, address, rent_monthly, deposit, facilities,
                        image_url, status, rejection_reason, is_available
                    ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                    """,
                    (
                        owner_id, prop["title"], prop["description"], prop["property_type"],
                        prop["furnishing"], prop["locality"], prop["city"], prop["address"],
                        prop["rent_monthly"], prop["deposit"], prop["facilities"],
                        prop["image_url"], prop["status"], prop["rejection_reason"],
                        prop["is_available"],
                    ),
                )
                created_props += 1

    print(
        f"Seed complete: {created_users} user(s) created, "
        f"{created_props} property/properties created, "
        f"tenant paid subscription created={sub_created}."
    )
    print(f"Admin:  {ADMIN_EMAIL} (uses SEED_ADMIN_PASSWORD env or local dev default)")
    print(f"Owners: owner1@directdoor.local, owner2@directdoor.local (uses SEED_DEMO_PASSWORD env or local dev default)")
    print(f"Tenant: {SAMPLE_TENANT[1]} (paid plan active; uses SEED_DEMO_PASSWORD env or local dev default)")


if __name__ == "__main__":
    seed()
