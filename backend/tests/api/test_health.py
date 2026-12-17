from fastapi.testclient import TestClient

from app.main import create_app


def test_health_reports_a_working_database():
    with TestClient(create_app()) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"server": "ok", "database": "ok"}


def test_health_still_answers_when_the_database_is_down():
    app = create_app()
    with TestClient(app) as client:
        app.state.pool.close()
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"server": "ok", "database": "unavailable"}
