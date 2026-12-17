from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class Problem(Exception):
    """An error the app understands. The code is for the app, the message is for a developer."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def problem(_: Request, error: Problem) -> JSONResponse:
        return JSONResponse(
            {"error": {"code": error.code, "message": error.message}}, status_code=error.status
        )

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        # Says which fields are wrong, but never repeats what was sent: it may be personal.
        fields = [".".join(str(part) for part in one["loc"]) for one in error.errors()]
        return JSONResponse(
            {"error": {"code": "INVALID", "message": "Check these fields", "details": fields}},
            status_code=422,
        )
