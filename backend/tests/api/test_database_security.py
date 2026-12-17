def test_every_table_is_closed_to_the_supabase_web_api(db):
    open_tables = db.execute(
        "select tablename from pg_tables where schemaname = 'public' and not rowsecurity"
    ).fetchall()

    assert [row[0] for row in open_tables] == []
