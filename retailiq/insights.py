"""Evidence-based automated business insights derived strictly from active calculations."""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

from .analytics import monthly_revenue_trend, revenue_by_category, revenue_by_region


@dataclass
class BusinessInsight:
    """A single verifiable analytical observation backed by computed metrics."""

    title: str
    metric_highlight: str
    narrative: str
    category: str


def generate_business_insights(
    df: pd.DataFrame,
    segment_summary: pd.DataFrame,
) -> list[BusinessInsight]:
    """Generate factual insights strictly from observed values in the filtered dataset."""
    if df.empty:
        return [
            BusinessInsight(
                title="No Matching Records",
                metric_highlight="0 rows",
                narrative="Current filter selections return zero transactions. Widen the date range or dimension filters to generate insights.",
                category="Data Coverage",
            )
        ]

    insights: list[BusinessInsight] = []
    total_revenue = float(df["Net Revenue"].sum())

    # 1. Best-performing category
    cat_df = revenue_by_category(df)
    if not cat_df.empty:
        top_cat = cat_df.iloc[0]
        insights.append(
            BusinessInsight(
                title="Best-Performing Category",
                metric_highlight=f"{top_cat['Category']} (${top_cat['Revenue']:,.2f})",
                narrative=(
                    f"{top_cat['Category']} leads all product categories with ${top_cat['Revenue']:,.2f} "
                    f"in net revenue ({top_cat['Revenue Share %']:.1f}% of total revenue) across "
                    f"{int(top_cat['Orders']):,} orders and {int(top_cat['Quantity']):,} units sold."
                ),
                category="Category Performance",
            )
        )

    # 2. Highest revenue month
    monthly_df = monthly_revenue_trend(df)
    if not monthly_df.empty:
        peak_row = monthly_df.loc[monthly_df["Revenue"].idxmax()]
        avg_monthly = float(monthly_df["Revenue"].mean())
        lift_pct = ((float(peak_row["Revenue"]) - avg_monthly) / avg_monthly * 100.0) if avg_monthly > 0 else 0.0
        insights.append(
            BusinessInsight(
                title="Highest Revenue Month",
                metric_highlight=f"{peak_row['Order Month']} (${peak_row['Revenue']:,.2f})",
                narrative=(
                    f"{peak_row['Order Month']} recorded the highest monthly sales at ${peak_row['Revenue']:,.2f} "
                    f"across {int(peak_row['Orders']):,} orders, outperforming the period monthly average "
                    f"(${avg_monthly:,.2f}) by {lift_pct:+.1f}%."
                ),
                category="Seasonality",
            )
        )

    # 3. Top-performing region
    reg_df = revenue_by_region(df)
    if not reg_df.empty:
        top_reg = reg_df.iloc[0]
        insights.append(
            BusinessInsight(
                title="Top-Performing Region",
                metric_highlight=f"{top_reg['Region']} ({top_reg['Revenue Share %']:.1f}% share)",
                narrative=(
                    f"{top_reg['Region']} generated ${top_reg['Revenue']:,.2f} from "
                    f"{int(top_reg['Customers']):,} unique customers and {int(top_reg['Orders']):,} orders, "
                    f"accounting for {top_reg['Revenue Share %']:.1f}% of filtered revenue."
                ),
                category="Regional Performance",
            )
        )

    # 4. Top revenue-contributing customer segment
    if not segment_summary.empty:
        top_seg = segment_summary.iloc[0]
        insights.append(
            BusinessInsight(
                title="Primary Revenue Customer Segment",
                metric_highlight=f"{top_seg['Segment']} ({top_seg['Revenue Share %']:.1f}%)",
                narrative=(
                    f"The {top_seg['Segment']} segment ({int(top_seg['Customers']):,} customers, "
                    f"{top_seg['Customer Share %']:.1f}% of customer base) contributed "
                    f"${top_seg['Total Revenue']:,.2f} ({top_seg['Revenue Share %']:.1f}% of total revenue), "
                    f"averaging ${top_seg['Avg Monetary']:,.2f} per customer."
                ),
                category="Customer Segmentation",
            )
        )

    # 5. Products with declining sales (compare second half vs first half of active date window)
    min_date = df["Order Date"].min()
    max_date = df["Order Date"].max()
    span_days = int((max_date - min_date).days)
    if span_days >= 14:
        midpoint = min_date + pd.Timedelta(days=span_days // 2)
        h1 = (
            df[df["Order Date"] <= midpoint]
            .groupby(["Product ID", "Product Name"], as_index=False)["Net Revenue"]
            .sum()
            .rename(columns={"Net Revenue": "H1_Revenue"})
        )
        h2 = (
            df[df["Order Date"] > midpoint]
            .groupby(["Product ID", "Product Name"], as_index=False)["Net Revenue"]
            .sum()
            .rename(columns={"Net Revenue": "H2_Revenue"})
        )
        merged = h1.merge(h2, on=["Product ID", "Product Name"], how="left").fillna({"H2_Revenue": 0.0})
        merged["Delta"] = merged["H2_Revenue"] - merged["H1_Revenue"]
        merged["Change %"] = (merged["Delta"] / merged["H1_Revenue"]) * 100.0
        declining = merged[merged["Delta"] < 0].sort_values("Delta", ascending=True)

        if not declining.empty:
            top_decliners = declining.head(3)
            items_desc = "; ".join(
                f"{row['Product Name']} ({row['Change %']:.1f}%, ${row['H1_Revenue']:,.0f} to ${row['H2_Revenue']:,.0f})"
                for _, row in top_decliners.iterrows()
            )
            insights.append(
                BusinessInsight(
                    title="Products with Declining Sales",
                    metric_highlight=f"{len(declining)} declining SKUs",
                    narrative=(
                        f"Comparing the second half of the active window (after {midpoint.strftime('%Y-%m-%d')}) "
                        f"against the first half, {len(declining)} product(s) experienced revenue declines. "
                        f"Largest drops: {items_desc}."
                    ),
                    category="Product Risk",
                )
            )
        else:
            insights.append(
                BusinessInsight(
                    title="Products with Declining Sales",
                    metric_highlight="0 declining SKUs",
                    narrative=(
                        f"No products recorded lower revenue in the second half of the active period "
                        f"(after {midpoint.strftime('%Y-%m-%d')}) compared to the first half."
                    ),
                    category="Product Risk",
                )
            )
    else:
        insights.append(
            BusinessInsight(
                title="Period-over-Period Product Trend",
                metric_highlight=f"{span_days}-day window",
                narrative=(
                    "At least 14 days of transaction history are required to compare first-half vs. "
                    "second-half product momentum reliably."
                ),
                category="Product Risk",
            )
        )

    # 6. Discount impact summary (purely observed)
    discounted_orders = int((df["Discount"] > 0).sum())
    discount_total = float(df["Discount Amount"].sum())
    gross_total = float(df["Gross Amount"].sum())
    eff_rate = (discount_total / gross_total * 100.0) if gross_total > 0 else 0.0
    insights.append(
        BusinessInsight(
            title="Promotional Discount Impact",
            metric_highlight=f"{eff_rate:.1f}% effective rate",
            narrative=(
                f"{discounted_orders:,} of {len(df):,} line items ({discounted_orders / len(df) * 100:.1f}%) "
                f"included a discount, reducing gross sales (${gross_total:,.2f}) by ${discount_total:,.2f} "
                f"to ${total_revenue:,.2f} net revenue."
            ),
            category="Pricing & Margin",
        )
    )

    return insights
