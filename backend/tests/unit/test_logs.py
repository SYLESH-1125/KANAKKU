import logging

from app.core.logs import HideLinks


def test_a_customer_link_is_not_written_to_the_access_log():
    args = ("127.0.0.1:5", "GET", "/c/claim/secret-Token_1", "1.1", 200)
    record = logging.LogRecord("x", 20, "", 0, '%s - "%s %s HTTP/%s" %d', args, None)
    HideLinks().filter(record)
    assert record.getMessage() == '127.0.0.1:5 - "GET /c/... HTTP/1.1" 200'


def test_the_whatsapp_verify_token_is_not_written_to_the_access_log():
    path = "/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=s3cret-T&hub.challenge=9"
    args = ("127.0.0.1:5", "GET", path, "1.1", 200)
    record = logging.LogRecord("x", 20, "", 0, '%s - "%s %s HTTP/%s" %d', args, None)
    HideLinks().filter(record)
    assert "s3cret" not in record.getMessage()
    assert "hub.verify_token=...&hub.challenge=9" in record.getMessage()


def test_underscore_spelling_of_the_whatsapp_verify_token_is_also_hidden():
    path = "/api/v1/whatsapp/webhook?hub_verify_token=private-value&hub_mode=subscribe"
    args = ("127.0.0.1:5", "GET", path, "1.1", 200)
    record = logging.LogRecord("x", 20, "", 0, '%s - "%s %s HTTP/%s" %d', args, None)
    HideLinks().filter(record)
    assert "private-value" not in record.getMessage()
    assert "hub_verify_token=..." in record.getMessage()
