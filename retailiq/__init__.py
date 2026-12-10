"""RetailIQ — Retail Sales & Customer Insights Analytics Engine."""

from .loader import REQUIRED_COLUMNS, DatasetInspection, load_and_inspect_csv
from .cleaner import CleaningSummary, clean_retail_dataframe
from .analytics import (
    BusinessKPIs,
    DiscountSensitivityKPIs,
    compute_kpis,
    compute_discount_sensitivity,
    monthly_revenue_trend,
    daily_sales_trend,
    revenue_by_category,
    revenue_by_region,
    top_products,
    low_performing_products,
    product_performance_table,
)
from .rfm import compute_rfm_analysis, purchase_frequency_distribution, top_customers_by_revenue
from .insights import BusinessInsight, generate_business_insights
from .database import init_sqlite_db, persist_cleaned_data, query_sqlite_summary, get_schema_sql
from .exporter import export_cleaned_csv, export_analytical_summary_markdown, export_analytical_summary_csv

__all__ = [
    "REQUIRED_COLUMNS",
    "DatasetInspection",
    "load_and_inspect_csv",
    "CleaningSummary",
    "clean_retail_dataframe",
    "BusinessKPIs",
    "DiscountSensitivityKPIs",
    "compute_kpis",
    "compute_discount_sensitivity",
    "monthly_revenue_trend",
    "daily_sales_trend",
    "revenue_by_category",
    "revenue_by_region",
    "top_products",
    "low_performing_products",
    "product_performance_table",
    "compute_rfm_analysis",
    "purchase_frequency_distribution",
    "top_customers_by_revenue",
    "BusinessInsight",
    "generate_business_insights",
    "init_sqlite_db",
    "persist_cleaned_data",
    "query_sqlite_summary",
    "get_schema_sql",
    "export_cleaned_csv",
    "export_analytical_summary_markdown",
    "export_analytical_summary_csv",
]
