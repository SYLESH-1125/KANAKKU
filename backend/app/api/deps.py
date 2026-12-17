from collections.abc import Iterator
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg import Connection

from app.core.config import Settings, get_settings
from app.core.errors import Problem
from app.services import auth


def get_connection(request: Request) -> Iterator[Connection]:
    with request.app.state.pool.connection() as connection:
        # Each service function decides what is one transaction.
        connection.autocommit = True
        try:
            yield connection
        finally:
            connection.autocommit = False


Db = Annotated[Connection, Depends(get_connection)]
AppSettings = Annotated[Settings, Depends(get_settings)]
bearer = HTTPBearer(auto_error=False)
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def get_token(credentials: Credentials) -> str:
    if credentials is None:
        raise Problem(401, "SIGN_IN", "Sign in first.")
    return credentials.credentials


Token = Annotated[str, Depends(get_token)]


def get_worker(connection: Db, token: Token) -> UUID:
    worker = auth.find_worker(connection, token)
    if worker is None:
        raise Problem(401, "SIGN_IN", "Sign in again.")
    return worker


Worker = Annotated[UUID, Depends(get_worker)]
