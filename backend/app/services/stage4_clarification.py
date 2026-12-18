"""Clarification exchange bound to a Stage 4 consent grant.

The caller must authorize the reviewer grant before calling reviewer functions.
Worker functions enforce ownership in their SQL statements.
"""
from __future__ import annotations

from uuid import UUID, uuid4

from psycopg import Connection
from psycopg.rows import dict_row

from app.core.errors import Problem


def _rows(db: Connection, query: str, params: tuple) -> list[dict]:
    with db.cursor(row_factory=dict_row) as cursor:
        return list(cursor.execute(query, params).fetchall())


def request_clarification(db: Connection, grant_id: UUID, question: str) -> dict:
    question = question.strip()
    if not 1 <= len(question) <= 1000:
        raise Problem(422, "INVALID_QUESTION", "Enter a question of up to 1,000 characters.")
    with db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(
            """insert into stage4_clarifications(id, grant_id, question)
               values (%s, %s, %s) returning id, question, status, created_at""",
            (uuid4(), grant_id, question),
        ).fetchone()
    return dict(row)


def list_for_grant(db: Connection, grant_id: UUID) -> list[dict]:
    return _rows(db,
        """select id, question, response, status, created_at, responded_at
           from stage4_clarifications where grant_id=%s order by created_at desc""",
        (grant_id,))


def list_for_worker(db: Connection, worker_id: UUID) -> list[dict]:
    return _rows(db,
        """select c.id, c.question, c.response, c.status, c.created_at, c.responded_at,
                  g.recipient, g.purpose, g.id as grant_id
           from stage4_clarifications c join stage4_grants g on g.id=c.grant_id
           where g.worker_id=%s order by c.created_at desc""",
        (worker_id,))


def answer_clarification(db: Connection, worker_id: UUID, clarification_id: UUID,
                         response: str | None = None, decline: bool = False) -> dict:
    response = (response or "").strip()
    if not decline and not 1 <= len(response) <= 2000:
        raise Problem(422, "INVALID_RESPONSE", "Enter a response of up to 2,000 characters.")
    with db.cursor(row_factory=dict_row) as cursor:
        row = cursor.execute(
            """update stage4_clarifications c
               set status=%s, response=%s, responded_at=now()
               from stage4_grants g
               where c.grant_id=g.id and g.worker_id=%s and c.id=%s and c.status='PENDING'
               returning c.id, c.question, c.response, c.status, c.created_at, c.responded_at""",
            ("DECLINED" if decline else "ANSWERED", None if decline else response,
             worker_id, clarification_id),
        ).fetchone()
    if row is None:
        raise Problem(404, "CLARIFICATION_NOT_FOUND", "This pending request was not found.")
    return dict(row)
