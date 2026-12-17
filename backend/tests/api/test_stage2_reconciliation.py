from datetime import UTC, date, datetime
from uuid import uuid4

from psycopg.types.json import Jsonb

from app.ingestion.documents.receipt_file import Line
from app.services import stage2
from scripts.seed_stage1_demo import repair_arun_platform_gross
from scripts.seed_stage1_demo import stable as demo_id


def test_committed_stage1_work_is_consumed_into_snapshot_and_evidence_actions(client, log_in, db, monkeypatch):
    headers = log_in("+919876543219")
    stream = client.post("/api/v1/stage1/income-streams", json={"occupationCode":"TAILOR","label":"Tailoring"}, headers=headers)
    assert stream.status_code == 201, stream.text
    assert db.execute("select id from workers where phone=%s", ("+919876543219",)).fetchone()
    stream_id = stream.json()["id"]
    work_id, line_id, payment_id = uuid4(), uuid4(), uuid4()
    saved = client.post("/api/v1/stage1/captures/work", headers=headers, json={
        "envelope":{"clientRequestId":str(uuid4()),"sourceType":"MANUAL","capturedAt":datetime.now(UTC).isoformat(),"contentText":"Lakshmi blouse total 1500 received 500 cash"},
        "incomeStreamId":stream_id,"workEventId":str(work_id),"counterparty":{"displayName":"Lakshmi"},
        "lineItems":[{"id":str(line_id),"serviceLabel":"Blouse stitching","quantity":3,"agreedAmountPaise":150000}],
        "payments":[{"id":str(payment_id),"amountPaise":50000,"paymentMethod":"CASH"}],
        "allocations":[{"paymentClaimId":str(payment_id),"workLineItemId":str(line_id),"allocatedPaise":50000}],
    })
    assert saved.status_code == 201, saved.text

    # Run the evidence and customer acknowledgement through the same saved claim version.
    monkeypatch.setattr(stage2,"read_lines",lambda _: [Line("Payment received UPI INR 400.00",20),Line("UTR 123456789012",10)])
    upload=client.post("/api/v1/stage1/evidence",headers=headers,
        data={"target_type":"PAYMENT_CLAIM","target_id":str(payment_id),"claim_version":"1","assertion":"synthetic receipt"},
        files={"file":("demo.png",b"\x89PNG\r\n\x1a\nsynthetic receipt fixture","image/png")})
    assert upload.status_code==200,upload.text
    link=client.post(f"/api/v1/stage1/work-events/{work_id}/confirmation-links",headers=headers,json={"language":"en"})
    assert link.status_code==201,link.text
    customer_page=client.get(link.json()["path"])
    assert customer_page.status_code==200
    customer_reply=client.post(link.json()["path"],data={"response":"DISPUTED","note":"Amount differs from my record"})
    assert customer_reply.status_code==200

    # Call the same durable consumer used by the server; no mocked database or service result.
    for _ in range(12):
        if not stage2.process_one(db, client.app.state.settings.files_dir):
            break
    snapshot_response = client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot", headers=headers)
    assert snapshot_response.status_code == 200, snapshot_response.text
    snapshot = snapshot_response.json()
    assert snapshot["work_value_paise"] == 150000
    assert snapshot["reported_received_paise"] == 50000
    assert snapshot["outstanding_paise"] == 100000
    assert snapshot["payment_claims"][0]["evidence_dimensions"]["support_status"] == "CONFLICTED"
    assert snapshot["payment_claims"][0]["evidence_observations"][0]["amount_paise"] == 40000
    assert snapshot["assessment_status"] == "ASSESSED_WITH_LIMITATIONS"
    bridge = client.get("/api/v1/stage2/financial-profile", headers=headers)
    assert bridge.status_code == 200, bridge.text
    assert bridge.json()["access_scope"] == "WORKER_SELF_ONLY"
    assert bridge.json()["work_value_paise"] == 150000
    assert bridge.json()["reported_received_paise"] == 50000
    assert bridge.json()["outstanding_paise"] == 100000
    graph_list = client.get("/api/v1/stage2/graph", headers=headers)
    assert graph_list.status_code == 200, graph_list.text
    assert any(item["work_event_id"] == str(work_id) for item in graph_list.json())
    graph = client.get(f"/api/v1/stage2/graph/{work_id}", headers=headers)
    assert graph.status_code == 200, graph.text
    assert {node["type"] for node in graph.json()["nodes"]} >= {"WORK_EVENT", "PAYMENT_CLAIM", "OCCUPATION", "INCOME_STREAM", "COUNTERPARTY"}
    assert any(edge["relationship"] == "ALLOCATED_PAYMENT" for edge in graph.json()["edges"])
    other_worker = client.get(f"/api/v1/stage2/graph/{work_id}", headers=log_in("+919876543218"))
    assert other_worker.status_code == 404
    worker_id=db.execute("select id from workers where phone=%s",("+919876543219",)).fetchone()[0]
    event=db.execute("select payload from stage2_outbox_events where event_id=%s",(saved.json()["outboxEventId"],)).fetchone()[0]
    duplicate_event_id=uuid4()
    db.execute("""insert into stage2_outbox_events(event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
        values (%s,%s,'financial.claim.committed',1,'WORK_EVENT',%s,%s)""",(duplicate_event_id,worker_id,work_id,Jsonb(event)))
    assert stage2.process_one(db,client.app.state.settings.files_dir)
    assert db.execute("select count(*) from stage2_payment_claim_links where worker_id=%s and payment_claim_id=%s",(worker_id,payment_id)).fetchone()[0]==1
    assert db.execute("select count(*) from stage2_payment_identities where worker_id=%s",(worker_id,)).fetchone()[0]==1
    assert db.execute("select count(*) from stage2_assessments where worker_id=%s and aggregate_id=%s",(worker_id,work_id)).fetchone()[0]==1
    inbox = client.get("/api/v1/stage2/inbox", headers=headers)
    assert inbox.status_code == 200
    action=next(item for item in inbox.json() if item["reason_code"] == "EVIDENCE_AMOUNT_MISMATCH")
    response=client.post(f"/api/v1/stage2/inbox/{action['id']}/responses",headers=headers,json={
        "clientRequestId":str(uuid4()),"relatedVersion":action["related_version"],"choice":"KEEP_DECLARATION","note":"Cash received"})
    assert response.status_code==200,response.text
    assert response.json()["claim_changed"] is False
    assert db.execute("select status from income_inbox_actions where id=%s",(action["id"],)).fetchone()[0]=="RESOLVED"
    reassessed = client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot", headers=headers)
    assert reassessed.status_code == 200
    assert reassessed.json()["worker_review_responses"][0]["choice"] == "KEEP_DECLARATION"
    revised_graph = client.get(f"/api/v1/stage2/graph/{work_id}", headers=headers).json()
    assert any(node["type"] == "WORKER_RESPONSE" for node in revised_graph["nodes"])
    assert db.execute("select count(*) from stage2_outbox_events where worker_id=%s and event_type='financial.reconciliation.updated' and payload->>'trigger'='worker_inbox_response'",(worker_id,)).fetchone()[0] == 1
    assert db.execute("select status from stage2_outbox_events where event_id=%s", (saved.json()["outboxEventId"],)).fetchone()[0] == "DELIVERED"
    assert any(row["event_type"]=="financial.reconciliation.updated" for row in client.get("/api/v1/stage2/outbox",headers=headers).json())


def test_rbi_household_fixture_is_persisted_without_counting_internal_transfer(client, log_in, db):
    headers = log_in("+919876543218")
    body = {
        "lenderCategory":"NBFC_MFI", "consentStatus":"SELF_ONLY", "periodStart":"2025-01-01", "periodEnd":"2025-12-31",
        "monthlyProposedRepaymentPaise":500000,"monthlyExpensePaise":1400000,
        "members":[
            {"relationship":"SELF","earningStatus":"EARNING","consentStatus":"SELF","incomeSources":[
                {"category":"BUSINESS","occupation":"Tailoring","sector":"SERVICES","employmentNature":"SEASONAL","frequency":"MONTHLY","activeMonths":8,"historicalMonthlyAmountPaise":1500000,"knownStatus":"KNOWN"}]},
            {"relationship":"SPOUSE","earningStatus":"EARNING","consentStatus":"CONSENTED","incomeSources":[
                {"category":"WAGES","occupation":"Work","frequency":"MONTHLY","activeMonths":12,"historicalMonthlyAmountPaise":800000,"knownStatus":"KNOWN"},
                {"category":"RENT","frequency":"MONTHLY","activeMonths":12,"historicalMonthlyAmountPaise":200000,"knownStatus":"KNOWN"},
                {"category":"INTERNAL_TRANSFER","frequency":"MONTHLY","activeMonths":12,"historicalMonthlyAmountPaise":500000,"knownStatus":"KNOWN","internalTransferGroup":"second-earner-remittance"}]}
        ],
        "debts":[{"status":"KNOWN","monthlyPrincipalPaise":250000,"monthlyInterestPaise":50000}],
        "expenses":[{"category":"HOUSEHOLD","regularMonthlyPaise":1400000,"irregularAnnualPaise":0}]
    }
    response=client.post("/api/v1/stage2/household-assessments",headers=headers,json=body)
    assert response.status_code == 201, response.text
    result=response.json()
    assert result["annual_income_paise"] == 24000000
    assert result["monthly_income_denominator_paise"] == 2000000
    assert result["monthly_combined_repayment_paise"] == 800000
    assert result["repayment_ratio"] == "0.4"
    assert result["residual_after_expenses_and_debt_paise"] == -200000
    assert result["decision"] == "INFORMATIONAL_SCREEN_ONLY_NOT_LOAN_APPROVAL"
    assert db.execute("select count(*) from household_profiles").fetchone()[0] == 1
    assert db.execute("select count(*) from household_income_declarations where category='INTERNAL_TRANSFER'").fetchone()[0] == 1
    profile=client.get("/api/v1/stage2/financial-profile",headers=headers)
    assert profile.status_code==200
    assert profile.json()["household_assessment"]["annual_income_paise"]==24000000
    assert profile.json()["household_assessment"]["monthly_income_denominator_paise"]==2000000
    assert profile.json()["household_assessment"]["repayment_policy_result"]=="WITHIN_LIMIT"


def test_household_linked_member_without_consent_is_rejected(client, log_in):
    headers=log_in("+919876543217")
    response=client.post("/api/v1/stage2/household-assessments",headers=headers,json={
        "members":[{"relationship":"SPOUSE","linkedWorkerId":str(uuid4()),"earningStatus":"EARNING","consentStatus":"NOT_CONSENTED"}]
    })
    assert response.status_code == 422


def test_unreported_household_debts_remain_unknown_in_policy_screen(client, log_in):
    headers = log_in("+919876543210")
    response = client.post("/api/v1/stage2/household-assessments", headers=headers, json={
        "monthlyProposedRepaymentPaise": 100000,
        "members": [{"relationship": "SELF", "earningStatus": "UNKNOWN", "incomeSources": []}],
        "debts": [],
    })
    assert response.status_code == 201, response.text
    result = response.json()
    assert result["monthly_existing_repayment_paise"] is None
    assert result["monthly_combined_repayment_paise"] is None
    assert result["repayment_policy_result"] == "UNKNOWN"


def test_cash_deposit_origin_is_bounded_and_never_added_as_income(client, log_in, db):
    headers=log_in("+919876543216")
    stream=client.post("/api/v1/stage1/income-streams",headers=headers,json={"occupationCode":"TAILOR","label":"Tailoring"}).json()
    work_id,line_id,payment_id=uuid4(),uuid4(),uuid4()
    work=client.post("/api/v1/stage1/captures/work",headers=headers,json={
        "envelope":{"clientRequestId":str(uuid4()),"capturedAt":datetime.now(UTC).isoformat(),"contentText":"₹500 cash received"},
        "incomeStreamId":stream["id"],"workEventId":str(work_id),"lineItems":[{"id":str(line_id),"serviceLabel":"Alteration","agreedAmountPaise":50000}],
        "payments":[{"id":str(payment_id),"amountPaise":50000,"paymentMethod":"CASH"}],
        "allocations":[{"paymentClaimId":str(payment_id),"workLineItemId":str(line_id),"allocatedPaise":50000}],
    })
    assert work.status_code==201,work.text
    movement=client.post("/api/v1/stage1/captures/movement",headers=headers,json={
        "envelope":{"clientRequestId":str(uuid4()),"capturedAt":datetime.now(UTC).isoformat(),"contentText":"Cash deposited"},
        "direction":"IN","amountPaise":50000,"category":"CASH_DEPOSIT","description":"Cash deposit"})
    assert movement.status_code==201,movement.text
    deposit_id=movement.json()["recordId"]
    request_id=uuid4()
    proposal_body={"clientRequestId":str(request_id),"depositMovementId":deposit_id,
        "allocations":[{"paymentClaimId":str(payment_id),"amountPaise":50000}]}
    proposal=client.post("/api/v1/stage2/cash-origin/proposals",headers=headers,json=proposal_body)
    assert proposal.status_code==201,proposal.text
    retry=client.post("/api/v1/stage2/cash-origin/proposals",headers=headers,json=proposal_body)
    assert retry.status_code==201 and retry.json()["proposal_id"]==proposal.json()["proposal_id"]
    overflow=client.post("/api/v1/stage2/cash-origin/proposals",headers=headers,json={
        "clientRequestId":str(uuid4()),"depositMovementId":deposit_id,
        "allocations":[{"paymentClaimId":str(payment_id),"amountPaise":1}]})
    assert overflow.status_code==422
    for _ in range(20):
        if not stage2.process_one(db,client.app.state.settings.files_dir): break
    snapshot=client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot",headers=headers).json()
    assert snapshot["reported_received_paise"]==50000
    assert db.execute("select count(*) from stage2_relationships where relationship='PROPOSED_ORIGIN_OF'").fetchone()[0]==1


def test_ocr_observation_is_persisted_and_amount_mismatch_creates_action(client, log_in, db, monkeypatch):
    headers=log_in("+919876543215")
    stream=client.post("/api/v1/stage1/income-streams",headers=headers,json={"occupationCode":"TAILOR","label":"Tailoring"}).json()
    work_id,line_id,payment_id=uuid4(),uuid4(),uuid4()
    saved=client.post("/api/v1/stage1/captures/work",headers=headers,json={
        "envelope":{"clientRequestId":str(uuid4()),"capturedAt":datetime.now(UTC).isoformat()},"incomeStreamId":stream["id"],"workEventId":str(work_id),
        "lineItems":[{"id":str(line_id),"serviceLabel":"Blouse stitching","agreedAmountPaise":50000}],
        "payments":[{"id":str(payment_id),"amountPaise":50000,"paymentMethod":"UPI"}],
        "allocations":[{"paymentClaimId":str(payment_id),"workLineItemId":str(line_id),"allocatedPaise":50000}]})
    assert saved.status_code==201,saved.text
    raw=b"\x89PNG\r\n\x1a\n"+b"synthetic demo image"
    uploaded=client.post("/api/v1/stage1/evidence",headers=headers,data={"target_type":"PAYMENT_CLAIM","target_id":str(payment_id),"claim_version":"1","assertion":"payment receipt"},files={"file":("demo.png",raw,"image/png")})
    assert uploaded.status_code==200,uploaded.text
    monkeypatch.setattr(stage2,"read_lines",lambda _: [Line("Payment received UPI INR 400.00",20),Line("UTR 123456789012",10)])
    for _ in range(20):
        if not stage2.process_one(db,client.app.state.settings.files_dir): break
    evidence=db.execute("select amount_paise,transaction_reference,discrepancies from stage2_evidence_observations where worker_id=(select id from workers where phone=%s)",("+919876543215",)).fetchone()
    assert evidence[0]==40000 and evidence[1]=="123456789012"
    assert evidence[2][0]["field"]=="amount_paise"
    inbox=client.get("/api/v1/stage2/inbox",headers=headers).json()
    assert any(item["reason_code"]=="EVIDENCE_AMOUNT_MISMATCH" for item in inbox)


def test_delivery_platform_components_are_typed_and_net_receipt_is_counted_once(client, log_in, db):
    headers=log_in("+919876543214")
    stream=client.post("/api/v1/stage1/income-streams",headers=headers,json={"occupationCode":"DELIVERY","label":"Platform delivery"}).json()
    work_id,line_id,payment_id=uuid4(),uuid4(),uuid4()
    body={"envelope":{"clientRequestId":str(uuid4()),"capturedAt":datetime.now(UTC).isoformat(),"contentText":"platform payout"},
        "incomeStreamId":stream["id"],"workEventId":str(work_id),"lineItems":[{"id":str(line_id),"serviceLabel":"Platform gross earnings","agreedAmountPaise":430000}],
        "payments":[{"id":str(payment_id),"amountPaise":400000,"paymentMethod":"PLATFORM"}],
        "allocations":[{"paymentClaimId":str(payment_id),"workLineItemId":str(line_id),"allocatedPaise":400000}],
        "platformSettlement":{"baseEarningsPaise":350000,"incentivesPaise":80000,"grossEarningsPaise":430000,"deductionsPaise":30000,"netSettlementPaise":400000}}
    saved=client.post("/api/v1/stage1/captures/work",headers=headers,json=body)
    assert saved.status_code==201,saved.text
    assert saved.json()["agreedAmountPaise"]==430000
    assert saved.json()["reportedReceivedPaise"]==400000
    assert saved.json()["outstandingPaise"]==0
    receivables=client.get("/api/v1/stage1/receivables",headers=headers)
    assert receivables.status_code==200 and receivables.json()==[]
    for _ in range(8):
        if not stage2.process_one(db,client.app.state.settings.files_dir):break
    snapshot=client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot",headers=headers).json()
    assert snapshot["platform_settlement"]=={"base_earnings_paise":350000,"incentives_paise":80000,"gross_earnings_paise":430000,"deductions_paise":30000,"net_settlement_paise":400000,"counted_receipt_basis":"NET_SETTLEMENT_ONLY"}
    assert snapshot["reported_received_paise"]==400000
    assert snapshot["work_value_paise"]==430000
    assert snapshot["net_work_value_paise"]==400000
    assert snapshot["outstanding_paise"]==0
    assert snapshot["platform_settlement"]["gross_earnings_paise"]+snapshot["reported_received_paise"]!=snapshot["reported_received_paise"]
    profile=client.get("/api/v1/stage2/financial-profile",headers=headers)
    assert profile.status_code==200
    assert profile.json()["platform_gross_earnings_paise"]==430000
    assert profile.json()["platform_deductions_paise"]==30000
    assert profile.json()["platform_net_settlement_paise"]==400000
    assert profile.json()["unique_received_claims_paise"]==400000
    assert profile.json()["unique_received_claim_count"]==1
    assert profile.json()["established_canonical_receipts_paise"]==0
    assert profile.json()["unresolved_payment_identity_count"]==1
    body["platformSettlement"]["grossEarningsPaise"]=440000
    invalid=client.post("/api/v1/stage1/captures/work",headers=headers,json=body)
    assert invalid.status_code==422


def test_synthetic_arun_platform_repair_is_versioned_and_idempotent(client, log_in, db):
    headers=log_in("+919000000002")
    db.execute("update workers set demo_synthetic=true,profile=jsonb_set(profile,'{name}','\"Arun\"') where phone=%s",("+919000000002",))
    stream=client.post("/api/v1/stage1/income-streams",headers=headers,json={"occupationCode":"DELIVERY","label":"Platform delivery"}).json()
    body={"envelope":{"clientRequestId":str(demo_id("arun-platform:capture")),"capturedAt":datetime.now(UTC).isoformat()},
        "incomeStreamId":stream["id"],"workEventId":str(demo_id("arun-platform:work")),
        "lineItems":[{"id":str(demo_id("arun-platform:line")),"serviceLabel":"Platform settlement","agreedAmountPaise":430000}],
        "payments":[{"id":str(demo_id("arun-platform:payment:0")),"amountPaise":400000,"paymentMethod":"PLATFORM"}],
        "allocations":[{"id":str(demo_id("arun-platform:allocation:0")),"paymentClaimId":str(demo_id("arun-platform:payment:0")),
            "workLineItemId":str(demo_id("arun-platform:line")),"allocatedPaise":400000}],
        "platformSettlement":{"baseEarningsPaise":350000,"incentivesPaise":80000,"grossEarningsPaise":430000,"deductionsPaise":30000,"netSettlementPaise":400000}}
    saved=client.post("/api/v1/stage1/captures/work",headers=headers,json=body)
    assert saved.status_code==201,saved.text
    # Reproduce the prior demo fixture's incorrect net-as-work-value line.
    db.execute("update work_line_items set agreed_amount_paise=400000 where id=%s",(demo_id("arun-platform:line"),))
    db.execute("""update work_events set platform_base_earnings_paise=null,platform_incentives_paise=null,
        platform_gross_earnings_paise=null,platform_deductions_paise=null,platform_net_settlement_paise=null
        where id=%s""",(demo_id("arun-platform:work"),))
    db.execute("update source_observations set content_text=%s where id=(select source_observation_id from work_events where id=%s)",
        ("Synthetic platform statement: base ₹3,500; incentives ₹800; gross ₹4,300; deductions ₹300; net settlement ₹4,000.",demo_id("arun-platform:work")))
    assert db.execute("select l.agreed_amount_paise,w.platform_gross_earnings_paise,w.platform_net_settlement_paise,so.content_text from work_events w join work_line_items l on l.worker_id=w.worker_id and l.work_event_id=w.id join source_observations so on so.worker_id=w.worker_id and so.id=w.source_observation_id where w.id=%s",(demo_id("arun-platform:work"),)).fetchone()==(400000,None,None,"Synthetic platform statement: base ₹3,500; incentives ₹800; gross ₹4,300; deductions ₹300; net settlement ₹4,000.")
    assert "Corrected synthetic Arun" in repair_arun_platform_gross(db)
    assert "already gross" in repair_arun_platform_gross(db)
    line=db.execute("select agreed_amount_paise from work_line_items where id=%s",(demo_id("arun-platform:line"),)).fetchone()
    assert line==(430000,)
    assert db.execute("select version from work_events where id=%s",(demo_id("arun-platform:work"),)).fetchone()==(2,)
    revision=db.execute("select snapshot->>'work_value_paise' from claim_revisions where target_id=%s and target_type='WORK_EVENT'",(demo_id("arun-platform:work"),)).fetchone()
    assert revision==("400000",)
    assert db.execute("select count(*) from stage2_outbox_events where event_type='financial.claim.corrected' and aggregate_id=%s",(demo_id("arun-platform:work"),)).fetchone()==(1,)
    assert db.execute("select sum(amount_paise) from payment_claims where id=%s",(demo_id("arun-platform:payment:0"),)).fetchone()==(400000,)


def test_csv_rows_are_normalized_with_provenance_but_remain_unclassified(client, log_in, db):
    headers = log_in("+919876543213")
    request_id = uuid4()
    response = client.post("/api/v1/stage1/imports/csv", headers=headers,
        data={"client_request_id": str(request_id), "source_name": "Synthetic statement"},
        files={"file": ("statement.csv", b"date,description,amount,direction,reference\n2026-11-02,Customer transfer,25.00,CREDIT,REF-42\n", "text/csv")})
    assert response.status_code == 201, response.text
    observation_id = response.json()["observationIds"][0]
    for _ in range(3):
        if not stage2.process_one(db, client.app.state.settings.files_dir):
            break
    normalized = db.execute("""select source_provider,source_type,environment,source_reference,
        amount_paise,direction,occurred_at::date from stage2_normalized_observations
        where source_observation_id=%s""", (observation_id,)).fetchone()
    assert normalized == ("CSV_IMPORT", "CSV", "USER_SUPPLIED", "REF-42", 2500, "IN", date(2026, 11, 2))
    action = db.execute("select reason_code from income_inbox_actions where related_id=%s", (observation_id,)).fetchone()
    assert action == ("IMPORT_NEEDS_REVIEW",)


def test_dairy_quantity_rate_mismatch_creates_explainable_review(client, log_in, db):
    headers = log_in("+919876543212")
    stream = client.post("/api/v1/stage1/income-streams", headers=headers,
        json={"occupationCode": "DAIRY", "label": "Milk supply"}).json()
    work_id, line_id = uuid4(), uuid4()
    saved = client.post("/api/v1/stage1/captures/work", headers=headers, json={
        "envelope": {"clientRequestId": str(uuid4()), "capturedAt": datetime.now(UTC).isoformat()},
        "incomeStreamId": stream["id"], "workEventId": str(work_id),
        "lineItems": [{"id": str(line_id), "serviceLabel": "Morning milk", "quantity": 50,
            "unit": "litres", "unitRatePaise": 4000, "agreedAmountPaise": 190000}],
        "payments": [], "allocations": []})
    assert saved.status_code == 201, saved.text
    for _ in range(6):
        if not stage2.process_one(db, client.app.state.settings.files_dir):
            break
    snapshot = client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot", headers=headers).json()
    assert snapshot["work_lines"][0]["unit_rate_paise"] == 4000
    assert any(item["reason_code"] == "DAIRY_QUANTITY_RATE_MISMATCH" for item in snapshot["findings"])
    assert any(item["reason_code"] == "DAIRY_QUANTITY_RATE_MISMATCH" for item in client.get("/api/v1/stage2/inbox", headers=headers).json())
