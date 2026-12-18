from app.core.logs import _hide


def test_mock_authorization_code_and_state_are_hidden_from_access_logs():
    line = 'GET /api/v1/verification/digilocker/callback?session_id=abc&state=secret-state&code=secret-code HTTP/1.1'
    hidden = _hide(line)
    assert "secret-state" not in hidden
    assert "secret-code" not in hidden
    assert "callback?redacted" in hidden
