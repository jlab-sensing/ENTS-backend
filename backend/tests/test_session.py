def test_session_without_login_is_unauthorized(init_database):
    """
    GIVEN a client with no login session
    WHEN the session endpoint is requested
    THEN check a 401 is returned
    """
    resp = init_database.get("/api/session")

    assert resp.status_code == 401
    assert resp.get_json() == {"message": "Unauthorized"}
