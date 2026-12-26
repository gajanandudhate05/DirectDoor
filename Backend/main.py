from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from admin import router as admin_router
from assistance import router as assistance_router
from auth import limiter, router as auth_router
from enquiries import router as enquiries_router
from properties import router as properties_router
from subscriptions import router as subscriptions_router

app = FastAPI(title="Direct Door API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.include_router(admin_router)
app.include_router(assistance_router)
app.include_router(auth_router)
app.include_router(enquiries_router)
app.include_router(properties_router)
app.include_router(subscriptions_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return RedirectResponse(url="/Pages/index.html")


FRONTEND_DIR = Path(__file__).resolve().parent.parent / "Frontend"
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR)), name="frontend")
