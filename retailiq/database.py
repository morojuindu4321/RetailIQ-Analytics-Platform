"""Optional SQLite database integration for SQL-ready analytics and queries."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pandas as pd

SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def get_schema_sql() -> str:
    """Return the SQL DDL script used to initialize the SQLite database."""
    return SCHEMA_PATH.read_text(encoding="utf-8")


def init_sqlite_db(db_path: str | Path = ":memory:") -> sqlite3.Connection:
    """Initialize a SQLite connection and execute schema.sql."""
    conn = sqlite3.connect(str(db_path))
    conn.executescript(get_schema_sql())
    conn.commit()
    return conn


def persist_cleaned_data(conn: sqlite3.Connection, cleaned_df: pd.DataFrame) -> int:
    """Replace contents of retail_orders with cleaned records and return inserted row count."""
    conn.execute("DELETE FROM retail_orders")
    if cleaned_df.empty:
        conn.commit()
        return 0

    sql_frame = pd.DataFrame(
        {
            "order_id": cleaned_df["Order ID"].astype(str),
            "order_date": pd.to_datetime(cleaned_df["Order Date"]).dt.strftime("%Y-%m-%d"),
            "order_month": cleaned_df["Order Month"].astype(str),
            "customer_id": cleaned_df["Customer ID"].astype(str),
            "product_id": cleaned_df["Product ID"].astype(str),
            "product_name": cleaned_df["Product Name"].astype(str),
            "category": cleaned_df["Category"].astype(str),
            "region": cleaned_df["Region"].astype(str),
            "quantity": cleaned_df["Quantity"].astype(int),
            "unit_price": cleaned_df["Unit Price"].astype(float),
            "discount": cleaned_df["Discount"].astype(float),
            "gross_amount": cleaned_df["Gross Amount"].astype(float),
            "discount_amount": cleaned_df["Discount Amount"].astype(float),
            "net_revenue": cleaned_df["Net Revenue"].astype(float),
        }
    )
    sql_frame.to_sql("retail_orders", conn, if_exists="append", index=False)
    conn.commit()
    return int(len(sql_frame))


def query_sqlite_summary(conn: sqlite3.Connection) -> dict[str, pd.DataFrame]:
    """Query pre-built SQL views for validation and SQL-backed reporting."""
    return {
        "monthly": pd.read_sql_query("SELECT * FROM v_monthly_revenue", conn),
        "category": pd.read_sql_query("SELECT * FROM v_category_performance", conn),
        "region": pd.read_sql_query("SELECT * FROM v_region_performance", conn),
    }
