"""Stateless, single and batch difficulty inference."""
import os
from contextlib import asynccontextmanager

from pydantic import Field, field_validator
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

if __package__:
    from . import suitability, suitability_release
    from .artifacts import SCHEMA, load_release
    from .contract_v1 import Challenge, InferenceRequest, Record
else:
    import suitability, suitability_release
    from artifacts import SCHEMA, load_release
    from contract_v1 import Challenge, InferenceRequest, Record


class Candidates(Record):
    candidates: list[InferenceRequest] = Field(min_length=1, max_length=6)

    @field_validator("candidates")
    @classmethod
    def unique(cls, items):
        if len({item.challenge_id for item in items}) != len(items):
            raise ValueError("Duplicate candidate")
        return items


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
        app.state.suitability = suitability_release.load(os.getenv("GQUEST_SUITABILITY_PATH"))
    except Exception:
        app.state.suitability = None
    try:
        yield
    finally:
        app.state.suitability = None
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
def recommendations(request: InferenceRequest | Candidates) -> Prediction | list[Prediction]:
    release = app.state.release
    if release is None:
        raise HTTPException(503, "Model unavailable")
    version, model = release
    def predict(item: InferenceRequest) -> Prediction:
        return Prediction(challenge_id=item.challenge_id, probabilities=model.probabilities(item),
                          schema_version=SCHEMA, model_version=version)

    try:
        if isinstance(request, Candidates):
            return [predict(item) for item in request.candidates]
        return predict(request)
    except Exception:
        raise HTTPException(503, "Prediction unavailable") from None


class SuitabilityBatch(Candidates):
    schema_version: str
    feature_version: str


@app.post("/api/suitability")
def suitability_scores(request: SuitabilityBatch):
    if (request.schema_version != suitability.SCHEMA or
            request.feature_version != suitability.LAYOUT):
        raise HTTPException(422, "Incompatible suitability contract")
    release = app.state.suitability
    if release is None:
        raise HTTPException(503, "Suitability unavailable")
    try:
        version, estimator = release
        scores = suitability.probabilities(estimator, request.candidates)
        return [dict(challenge_id=item.challenge_id, schema_version=suitability.SCHEMA,
                     feature_version=suitability.LAYOUT, model_version=version,
                     probabilities={"suitable": p, "unsuitable": 1-p})
                for item, p in zip(request.candidates, scores, strict=True)]
    except Exception:
        raise HTTPException(503, "Suitability unavailable") from None
