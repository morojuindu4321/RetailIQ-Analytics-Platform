"""Export helpers for cleaned CSVs, analytical summaries, and Markdown/HTML reports."""

from __future__ import annotations

from datetime import datetime, timezone

import pandas as pd

from .analytics import BusinessKPIs
from .insights import BusinessInsight


def export_cleaned_csv(df: pd.DataFrame) -> bytes:
    """Serialize cleaned DataFrame to UTF-8 CSV bytes."""
    export_df = df.copy()
    if "Order Date" in export_df.columns:
        export_df["Order Date"] = pd.to_datetime(export_df["Order Date"]).dt.strftime("%Y-%m-%d")
    return export_df.to_csv(index=False).encode("utf-8")


def export_analytical_summary_csv(
    kpis: BusinessKPIs,
    category_df: pd.DataFrame,
    region_df: pd.DataFrame,
    segment_df: pd.DataFrame,
) -> bytes:
    """Build a structured multi-section CSV summarizing key analytical tables."""
    lines: list[str] = ["Section,Metric_or_Dimension,Value_1,Value_2,Value_3"]
    lines.append(f"KPI,Total Revenue,{kpis.total_revenue:.2f},,")
    lines.append(f"KPI,Total Orders,{kpis.total_orders},,")
    lines.append(f"KPI,Total Quantity Sold,{kpis.total_quantity_sold},,")
    lines.append(f"KPI,Average Order Value,{kpis.average_order_value:.2f},,")
    lines.append(f"KPI,Total Customers,{kpis.total_customers},,")
    lines.append(f"KPI,Average Revenue per Customer,{kpis.average_revenue_per_customer:.2f},,")

    for _, row in category_df.iterrows():
        lines.append(
            f"Category,{row['Category']},{row['Revenue']:.2f},{row['Quantity']},{row['Revenue Share %']:.2f}%"
        )
    for _, row in region_df.iterrows():
        lines.append(
            f"Region,{row['Region']},{row['Revenue']:.2f},{row['Orders']},{row['Revenue Share %']:.2f}%"
        )
    for _, row in segment_df.iterrows():
        lines.append(
            f"RFM Segment,{row['Segment']},{row['Total Revenue']:.2f},{row['Customers']},{row['Revenue Share %']:.2f}%"
        )
    return "\n".join(lines).encode("utf-8")


def export_analytical_summary_markdown(
    kpis: BusinessKPIs,
    insights: list[BusinessInsight],
    category_df: pd.DataFrame,
    region_df: pd.DataFrame,
    segment_df: pd.DataFrame,
    filter_description: str,
) -> bytes:
    """Generate an executive Markdown analytical report from active metrics and insights."""
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    parts: list[str] = [
        "# RetailIQ Analytical Summary Report",
        f"- Generated: {timestamp}",
        f"- Active Scope: {filter_description}",
        "",
        "## Executive KPIs",
        f"- **Total Revenue**: ${kpis.total_revenue:,.2f}",
        f"- **Total Orders**: {kpis.total_orders:,}",
        f"- **Total Quantity Sold**: {kpis.total_quantity_sold:,}",
        f"- **Average Order Value**: ${kpis.average_order_value:,.2f}",
        f"- **Total Customers**: {kpis.total_customers:,}",
        f"- **Average Revenue per Customer**: ${kpis.average_revenue_per_customer:,.2f}",
        "",
        "## Automated Business Insights",
    ]
    for item in insights:
        parts.append(f"- **{item.title}** ({item.metric_highlight}): {item.narrative}")

    if not category_df.empty:
        parts.extend(["", "## Category Performance", category_df.to_markdown(index=False) if hasattr(category_df, "to_markdown") else category_df.to_string(index=False)])
    if not region_df.empty:
        parts.extend(["", "## Regional Performance", region_df.to_markdown(index=False) if hasattr(region_df, "to_markdown") else region_df.to_string(index=False)])
    if not segment_df.empty:
        parts.extend(["", "## RFM Customer Segments", segment_df.to_markdown(index=False) if hasattr(segment_df, "to_markdown") else segment_df.to_string(index=False)])

    return "\n".join(parts).encode("utf-8")
