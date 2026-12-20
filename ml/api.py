"""Stateless, single-challenge difficulty inference."""
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

if __package__:
    from .artifacts import SCHEMA, load_release
    from .contract_v1 import Challenge, InferenceRequest, Record
else:
    from artifacts import SCHEMA, load_release
    from contract_v1 import Challenge, InferenceRequest, Record


class Probabilities(Record):
    Easy: float
    Medium: float
    Hard: float


class Prediction(Record):
    model_config = {"protected_namespaces": ("model_validate", "model_dump")}
    challenge_id: Challenge
    probabilities: Probabilities
    schema_version: str
    model_version: str


@asynccontextmanager
async def lifespan(app):
    try:
        app.state.release = load_release(os.getenv("GQUEST_MODEL_PATH"))
    except Exception:
        # Keep liveness available without leaking paths or loader errors.
        app.state.release = None
    try:
        yield
    finally:
        app.state.release = None


app = FastAPI(lifespan=lifespan)


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": "Invalid recommendation request"})


@app.get("/health")
def health():
    release = app.state.release
    return {"status": "ready" if release else "unavailable", "schema_version": SCHEMA,
            "model_version": release[0] if release else None}


@app.post("/api/recommendations")
def recommendations(request: InferenceRequest) -> Prediction:
    release = app.state.release
    if release is None:
        raise HTTPException(503, "Model unavailable")
    version, model = release
    try:
        scores = model.probabilities(request)
        return Prediction(challenge_id=request.challenge_id, probabilities=scores,
                          schema_version=SCHEMA, model_version=version)
    except Exception:
        raise HTTPException(503, "Prediction unavailable") from None
