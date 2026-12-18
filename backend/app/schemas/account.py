from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints

from app.schemas.base import Model

Phone = Annotated[str, StringConstraints(pattern=r"^\+91[6-9]\d{9}$")]

NOTICE_VERSION = "2026-12-14"


class CodeRequest(Model):
    phone: Phone


class CodeSent(Model):
    challenge_id: UUID
    expires_in_seconds: int
    test_code: str | None
    """Only in development, where no message is sent."""


class CodeCheck(Model):
    challenge_id: UUID
    code: Annotated[str, StringConstraints(pattern=r"^\d{6}$")]
    # The worker ticks both. The server refuses an account without them.
    agreed_to_notice: Literal["2026-12-14"]
    is_adult: Literal[True]


class LoggedIn(Model):
    token: str
    worker_id: UUID
    phone: Phone
    is_new: bool


class Account(Model):
    phone: Phone
    created_at: datetime
    record_count: int
    demo_synthetic: bool = False


ShortText = Annotated[str, Field(max_length=60)]


class Profile(Model):
    """The same answers as in the app. Anything else is refused."""

    name: ShortText = ""
    birth_year: Annotated[str, Field(pattern=r"^(\d{0,4})$")] = ""
    state: ShortText = ""
    district: ShortText = ""
    place: ShortText = ""
    occupations: list[ShortText] = Field(default_factory=list, max_length=20)
    experience: ShortText | None = None
    workplace: ShortText | None = None
    earnings: ShortText | None = None
    orders: ShortText | None = None
    repeat_customers: ShortText | None = None
    income_sources: list[ShortText] = Field(default_factory=list, max_length=20)
    privacy_read_at: ShortText | None = None


class AccountProfile(Model):
    worker_id: UUID
    demo_synthetic: bool
    profile: Profile
    profile_updated_at: datetime | None
