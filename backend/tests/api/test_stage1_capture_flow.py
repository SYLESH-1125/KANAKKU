from datetime import UTC, datetime
from uuid import uuid4


def test_work_split_payment_settlement_and_customer_acknowledgment(client, log_in, db):
    headers = log_in("+919876543211")
    stream = client.post(
        "/api/v1/stage1/income-streams",
        json={"occupationCode": "TAILOR", "label": "Tailoring"},
        headers=headers,
    )
    assert stream.status_code == 201, stream.text
    stream_id = stream.json()["id"]

    line_id, work_id = uuid4(), uuid4()
    cash_id, upi_id = uuid4(), uuid4()
    cash_allocation_id, upi_allocation_id = uuid4(), uuid4()
    request_id = uuid4()
    body = {
        "envelope": {
            "clientRequestId": str(request_id),
            "sourceType": "MANUAL",
            "capturedAt": datetime.now(UTC).isoformat(),
            "contentText": "Lakshmi three blouses, total 1500, received 500 cash and 400 UPI",
        },
        "incomeStreamId": stream_id,
        "workEventId": str(work_id),
        "counterparty": {"displayName": "Lakshmi"},
        "completionStatus": "COMPLETED",
        "lineItems": [
            {
                "id": str(line_id),
                "serviceLabel": "Blouse stitching",
                "quantity": 3,
                "agreedAmountPaise": 150000,
            }
        ],
        "payments": [
            {"id": str(cash_id), "amountPaise": 50000, "paymentMethod": "CASH"},
            {"id": str(upi_id), "amountPaise": 40000, "paymentMethod": "UPI"},
        ],
        "allocations": [
            {
                "id": str(cash_allocation_id),
                "paymentClaimId": str(cash_id),
                "workLineItemId": str(line_id),
                "allocatedPaise": 50000,
            },
            {
                "id": str(upi_allocation_id),
                "paymentClaimId": str(upi_id),
                "workLineItemId": str(line_id),
                "allocatedPaise": 40000,
            },
        ],
    }

    saved = client.post("/api/v1/stage1/captures/work", json=body, headers=headers)
    assert saved.status_code == 201, saved.text
    result = saved.json()
    assert result["reportedReceivedPaise"] == 90000
    assert result["outstandingPaise"] == 60000
    assert len(result["paymentClaimIds"]) == 2
    assert len(result["allocationClaimIds"]) == 2
    assert result["handoffStatus"] == "AWAITING_ASSESSMENT"

    # A retry of the exact request is idempotent and returns the original work and event.
    duplicate = client.post("/api/v1/stage1/captures/work", json=body, headers=headers)
    assert duplicate.status_code == 201, duplicate.text
    assert duplicate.json()["workEventId"] == result["workEventId"]
    assert duplicate.json()["outboxEventId"] == result["outboxEventId"]

    later = client.post(
        f"/api/v1/stage1/work-events/{work_id}/payments",
        json={
            "envelope": {
                "clientRequestId": str(uuid4()),
                "sourceType": "MANUAL",
                "capturedAt": datetime.now(UTC).isoformat(),
                "contentText": "Received remaining 600 cash",
            },
            "payment": {
                "id": str(uuid4()),
                "amountPaise": 60000,
                "paymentMethod": "CASH",
            },
            "allocatedPaise": 60000,
            "workLineItemId": str(line_id),
        },
        headers=headers,
    )
    assert later.status_code == 201, later.text
    assert later.json()["workEventId"] == str(work_id)
    assert later.json()["outstandingPaise"] == 0

    history = client.get("/api/v1/stage1/history", headers=headers)
    assert history.status_code == 200, history.text
    assert len(history.json()) == 1
    work = history.json()[0]
    assert (work["work_value_paise"], work["received_paise"], work["pending_paise"]) == (
        150000, 150000, 0,
    )
    assert work["counterparty"] == "Lakshmi"
    assert set(work["payment_methods"]) == {"CASH", "UPI"}
    assert work["evidence_count"] == 0
    detail = client.get(f"/api/v1/stage1/work-events/{work_id}/detail", headers=headers)
    assert detail.status_code == 200, detail.text
    assert sorted(payment["allocated_paise"] for payment in detail.json()["payments"]) == [
        40000, 50000, 60000,
    ]
    other_worker = log_in("+919876543212")
    assert client.get(f"/api/v1/stage1/work-events/{work_id}/detail", headers=other_worker).status_code == 404
    assert client.get("/api/v1/stage1/history", headers=other_worker).json() == []

    link = client.post(
        f"/api/v1/stage1/work-events/{work_id}/confirmation-links",
        json={"language": "en"},
        headers=headers,
    )
    assert link.status_code == 201, link.text
    public_path = link.json()["path"]
    page = client.get(public_path)
    assert page.status_code == 200
    assert "Blouse stitching" in page.text
    response = client.post(public_path, data={"response": "CONFIRMED", "note": "Looks right"})
    assert response.status_code == 200
    status = client.get(
        f"/api/v1/stage1/work-events/{work_id}/confirmation-status", headers=headers
    )
    assert status.status_code == 200
    assert status.json()["status"] == "RESPONDED"
    assert status.json()["response"] == "CONFIRMED"

    payment_id = detail.json()["payments"][0]["id"]
    scoped = f"/api/v1/stage1/work-events/{work_id}/payments/{payment_id}"
    payment_link = client.post(f"{scoped}/confirmation-links", json={"language": "en"}, headers=headers)
    assert payment_link.status_code == 201
    duplicate = client.post(f"{scoped}/confirmation-links", json={"language": "en"}, headers=headers)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFIRMATION_PENDING"
    assert client.get(payment_link.json()["path"]).status_code == 200
    pending = client.get(f"{scoped}/confirmation-status", headers=headers).json()
    assert pending["status"] == "AWAITING_RESPONSE" and pending["expiresAt"]
    answered = client.post(payment_link.json()["path"], data={"response": "DISPUTED"})
    assert answered.status_code == 200
    assert client.get(payment_link.json()["path"]).status_code == 410
    resolved = client.get(f"{scoped}/confirmation-status", headers=headers).json()
    assert resolved["status"] == "RESPONDED" and resolved["response"] == "DISPUTED"
    repeated = client.post(f"{scoped}/confirmation-links", json={"language": "en"}, headers=headers)
    assert repeated.status_code == 409
    assert repeated.json()["error"]["code"] == "CONFIRMATION_ALREADY_RESPONDED"
    assert client.get(f"{scoped}/confirmation-status", headers=other_worker).status_code == 404

    another_payment = detail.json()["payments"][1]["id"]
    another_scope = f"/api/v1/stage1/work-events/{work_id}/payments/{another_payment}"
    first = client.post(f"{another_scope}/confirmation-links", json={"language": "en"}, headers=headers)
    replacement = client.post(f"{another_scope}/confirmation-links",
                              json={"language": "en", "replacePending": True}, headers=headers)
    assert first.status_code == replacement.status_code == 201
    assert client.get(first.json()["path"]).status_code == 410
    assert client.get(replacement.json()["path"]).status_code == 200

    with db.cursor() as cursor:
        assert cursor.execute(
            "select count(*) from work_events where id = %s",
            (result["workEventId"],),
        ).fetchone()[0] == 1
        assert cursor.execute(
            "select count(*) from stage2_outbox_events where aggregate_id = %s",
            (result["workEventId"],),
        ).fetchone()[0] >= 3
