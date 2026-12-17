from typing import Literal

from pydantic import BaseModel


class Health(BaseModel):
    server: Literal["ok"] = "ok"
    database: Literal["ok", "unavailable"]
