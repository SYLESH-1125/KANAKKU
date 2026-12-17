import pytest

from app.core.errors import Problem
from app.services.stage1_imports import parse_csv_for_test


def test_csv_import_keeps_credit_deposit_unknown_and_expense_as_unclassified_observations():
    parsed = parse_csv_for_test(
        b"date,description,amount,direction,reference\n"
        b"2026-12-01,Customer cash deposit,1200.00,credit,ref-1\n"
        b"2026-12-02,Personal transfer,500,credit,ref-2\n"
        b"2026-12-03,Fuel,200,debit,ref-3\n"
        b",Unknown credit,75.25,,\n"
    )
    assert len(parsed) == 4
    assert parsed[0]["amount_paise"] == 120000
    assert parsed[0]["direction"] == "IN"
    assert parsed[0]["classification"] == "UNCLASSIFIED"
    assert parsed[2]["direction"] == "OUT"
    assert parsed[3]["direction"] == "UNKNOWN"
    assert all(row["source_type"] == "CSV" for row in parsed)


@pytest.mark.parametrize(
    "data,code",
    [
        (b"", "CSV_HEADERS"),
        (b"description,amount\nNo amount,abc\n", "CSV_ROW_INVALID"),
        (b"description,amount\nNegative,-2\n", "CSV_ROW_INVALID"),
        (b"date,description,amount\nnot-a-date,Date test,12\n", "CSV_ROW_INVALID"),
        (b"other,value\nX,10\n", "CSV_HEADERS"),
        (b"description,amount\nMissing,\n", "CSV_ROW_INVALID"),
    ],
)
def test_csv_import_rejects_invalid_records(data: bytes, code: str):
    with pytest.raises(Problem) as caught:
        parse_csv_for_test(data)
    assert caught.value.code == code


def test_csv_import_accepts_utf8_bom_and_number_grouping():
    rows = parse_csv_for_test("\ufeffdate,description,amount\n2026-12-01,Stitching,1,500".replace(",1,500", ',"1,500"').encode())
    assert rows[0]["amount_paise"] == 150000
