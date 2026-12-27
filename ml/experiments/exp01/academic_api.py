"""Authenticated EXP01 demo shared by file and database factories."""
import json
from secrets import compare_digest

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ml.api import Prediction, invalid_input
from ml.artifacts import LIMIT, SCHEMA
from ml.contract_v1 import InferenceRequest
from .demo import EXAMPLES, example
from .research_bundle import PATH, VERSION, decode

DIGEST = "66fea4a5042b3783c93deb174767851fa2eb7c329bdbe17963617e40a55f7f99"


async def require_hybrid_scenario(request: Request):
    # Preserve key pairs so a duplicate scenario_id cannot shadow an invalid one.
    if (request.query_params or
            request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json"):
        raise HTTPException(422, "Scenario only")
    try:
        pairs = json.loads(await request.body(), object_pairs_hook=list)
    except (ValueError, RecursionError):
        raise HTTPException(422, "Invalid scenario") from None
    if pairs != [("scenario_id", "hybrid-academic-v1")]:
        raise HTTPException(422, "Invalid scenario")


def create_demo(token: str):
    with PATH.open("rb") as stream:
        model = decode(stream.read(LIMIT + 1), DIGEST)
    return authenticated_demo(token, model)


def authenticated_demo(token: str, model):
    if not token.isascii() or not token.isprintable() or " " in token or len(token) < 32:
        raise ValueError("Supply a fresh private demo token")
    expected = f"Bearer {token}".encode()
    allowed = tuple(example(key) for key in EXAMPLES)
    app = FastAPI(openapi_url=None)
    app.add_exception_handler(RequestValidationError, invalid_input)

    @app.middleware("http")
    async def authenticate(request: Request, call_next):
        headers = request.headers.getlist("authorization")
        if len(headers) != 1 or not compare_digest(headers[0].encode(), expected):
            return JSONResponse({"detail": "Unauthorized"}, status_code=401,
                                headers={"WWW-Authenticate": "Bearer"})
        return await call_next(request)

    @app.get("/health")
    def health():
        return dict(status="ready", schema_version=SCHEMA, model_version=VERSION)

    @app.post("/api/recommendations")
    def predict(item: InferenceRequest) -> Prediction:
        if item not in allowed:
            raise HTTPException(422, "Fictional examples only")
        return Prediction(challenge_id=item.challenge_id, schema_version=SCHEMA,
                          model_version=VERSION, probabilities=model.probabilities(item))

    hybrid = tuple(
        InferenceRequest(version=SCHEMA, challenge_id=key,
                         available_minutes_day=dict(state="answered", value=25),
                         corresponding_habit=dict(state="answered", value=habit))
        for key, habit in (("plant-based-meal", True), ("energy-saver", False),
                           ("zero-food-waste", False))
    )

    @app.post("/api/academic/hybrid-demo", dependencies=[Depends(require_hybrid_scenario)])
    def hybrid_demo() -> list[Prediction]:
        try:
            return [Prediction(challenge_id=item.challenge_id, schema_version=SCHEMA,
                               model_version=VERSION, probabilities=model.probabilities(item))
                    for item in hybrid]
        except Exception:
            raise HTTPException(503, "Prediction unavailable") from None

    return app
