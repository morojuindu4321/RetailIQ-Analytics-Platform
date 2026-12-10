"""Verification tests for RetailIQ sample data, schema, and SQLite integration."""

import csv
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE_CSV = ROOT / "data" / "sample_retail_sales.csv"
SCHEMA_SQL = ROOT / "retailiq" / "schema.sql"


class TestRetailIQArtifacts(unittest.TestCase):
    def test_sample_csv_exists_and_has_required_headers(self) -> None:
        self.assertTrue(SAMPLE_CSV.exists(), "Sample CSV file must exist.")
        with SAMPLE_CSV.open("r", encoding="utf-8") as handle:
            reader = list(csv.reader(handle))
        self.assertGreater(len(reader), 400)
        expected = [
            "Order ID",
            "Order Date",
            "Customer ID",
            "Product ID",
            "Product Name",
            "Category",
            "Region",
            "Quantity",
            "Unit Price",
            "Discount",
        ]
        self.assertEqual(reader[0], expected)

    def test_sqlite_schema_executes_cleanly(self) -> None:
        sql = SCHEMA_SQL.read_text(encoding="utf-8")
        conn = sqlite3.connect(":memory:")
        conn.executescript(sql)
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
            ).fetchall()
        }
        conn.close()
        self.assertIn("retail_orders", tables)
        self.assertIn("v_monthly_revenue", tables)
        self.assertIn("v_category_performance", tables)
        self.assertIn("v_region_performance", tables)


if __name__ == "__main__":
    unittest.main()
