"""A narrow localhost ingress for exposing only Meta's webhook through a Quick Tunnel.

The full API must remain bound to loopback. This proxy accepts exactly the Meta webhook route,
checks Meta's GET challenge or POST HMAC signature, then forwards that request to the same route
on the local API. The API validates the request again before processing it.
"""

import hmac

import httpx
from fastapi import FastAPI, Request, Response

from app.core.config import Settings, get_settings
from app.core.errors import Problem, add_error_handlers
from app.core.logs import hide_links_in_access_log
from app.services.whatsapp import check_signature

WEBHOOK_PATH = "/api/v1/whatsapp/webhook"
BACKEND_URL = f"http://127.0.0.1:8000{WEBHOOK_PATH}"
MAX_BODY_BYTES = 1_000_000


def create_app(
    settings: Settings | None = None, transport: httpx.AsyncBaseTransport | None = None
) -> FastAPI:
    app = FastAPI(
        title="KANAKKU WhatsApp webhook ingress", docs_url=None, redoc_url=None, openapi_url=None
    )
    hide_links_in_access_log()
    app.state.settings = settings or get_settings()
    app.state.transport = transport
    add_error_handlers(app)

    @app.api_route(WEBHOOK_PATH, methods=["GET", "POST"])
    async def webhook(request: Request) -> Response:
        config: Settings = request.app.state.settings
        if not config.whatsapp_ready:
            raise Problem(503, "WHATSAPP_OFF", "WhatsApp webhook is not enabled.")

        if request.method == "GET":
            query = request.query_params
            token = query.get("hub.verify_token", "")
            if (
                query.get("hub.mode") != "subscribe"
                or not token
                or not hmac.compare_digest(token, config.whatsapp_verify_token)
            ):
                raise Problem(403, "FORBIDDEN", "Wrong verify token.")
            body = b""
        else:
            declared_length = request.headers.get("content-length", "")
            if declared_length.isdigit() and int(declared_length) > MAX_BODY_BYTES:
                raise Problem(413, "TOO_LARGE", "Webhook payload is too large.")
            chunks = []
            size = 0
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_BODY_BYTES:
                    raise Problem(413, "TOO_LARGE", "Webhook payload is too large.")
                chunks.append(chunk)
            body = b"".join(chunks)
            check_signature(
                config.whatsapp_app_secret,
                body,
                request.headers.get("x-hub-signature-256"),
            )

        target = BACKEND_URL
        if request.method == "GET" and request.url.query:
            target += "?" + request.url.query
        headers = {}
        if content_type := request.headers.get("content-type"):
            headers["content-type"] = content_type
        if signature := request.headers.get("x-hub-signature-256"):
            headers["x-hub-signature-256"] = signature

        async with httpx.AsyncClient(
            transport=request.app.state.transport,
            timeout=httpx.Timeout(10.0, connect=2.0),
        ) as client:
            try:
                upstream = await client.request(
                    request.method,
                    target,
                    content=body,
                    headers=headers,
                )
            except httpx.HTTPError as error:
                raise Problem(
                    502, "WEBHOOK_UPSTREAM_UNAVAILABLE", "Local webhook service is unavailable."
                ) from error
        return Response(
            content=upstream.content,
            status_code=upstream.status_code,
            headers={
                key: value
                for key, value in upstream.headers.items()
                if key.lower() in {"content-type", "cache-control"}
            },
        )

    return app


app = create_app()
