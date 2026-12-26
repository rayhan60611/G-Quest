"""Authenticated EXP01 demo shared by file and database factories."""
from secrets import compare_digest

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from ml.api import Prediction, invalid_input
from ml.artifacts import LIMIT, SCHEMA
from ml.contract_v1 import InferenceRequest
from .demo import EXAMPLES, example
from .research_bundle import PATH, VERSION, decode

DIGEST = "66fea4a5042b3783c93deb174767851fa2eb7c329bdbe17963617e40a55f7f99"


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

    return app
