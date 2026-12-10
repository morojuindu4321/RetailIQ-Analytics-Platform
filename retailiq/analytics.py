"""Core KPI, sales trend, category, region, and product analytics calculations."""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd


@dataclass
class BusinessKPIs:
    """Dynamically calculated executive retail KPIs."""

    total_revenue: float
    total_orders: int
    total_quantity_sold: int
    average_order_value: float
    total_customers: int
    average_revenue_per_customer: float


def compute_kpis(df: pd.DataFrame) -> BusinessKPIs:
    """Calculate core KPIs directly from the active (possibly filtered) DataFrame."""
    if df.empty:
        return BusinessKPIs(
            total_revenue=0.0,
            total_orders=0,
            total_quantity_sold=0,
            average_order_value=0.0,
            total_customers=0,
            average_revenue_per_customer=0.0,
        )

    total_revenue = float(df["Net Revenue"].sum())
    total_orders = int(df["Order ID"].nunique())
    total_quantity = int(df["Quantity"].sum())
    total_customers = int(df["Customer ID"].nunique())
    aov = total_revenue / total_orders if total_orders > 0 else 0.0
    arpc = total_revenue / total_customers if total_customers > 0 else 0.0

    return BusinessKPIs(
        total_revenue=round(total_revenue, 2),
        total_orders=total_orders,
        total_quantity_sold=total_quantity,
        average_order_value=round(aov, 2),
        total_customers=total_customers,
        average_revenue_per_customer=round(arpc, 2),
    )


def monthly_revenue_trend(df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate monthly revenue, order volume, and units sold."""
    if df.empty:
        return pd.DataFrame(
            columns=["Order Month", "Revenue", "Orders", "Quantity", "MoM Change %"]
        )

    grouped = (
        df.groupby("Order Month", as_index=False)
        .agg(
            Revenue=("Net Revenue", "sum"),
            Orders=("Order ID", "nunique"),
            Quantity=("Quantity", "sum"),
        )
        .sort_values("Order Month")
        .reset_index(drop=True)
    )
    grouped["Revenue"] = grouped["Revenue"].round(2)
    grouped["MoM Change %"] = (grouped["Revenue"].pct_change() * 100).round(2)
    return grouped


def daily_sales_trend(df: pd.DataFrame) -> pd.DataFrame:
    """Aggregate daily revenue, orders, and rolling 7-day average."""
    if df.empty:
        return pd.DataFrame(
            columns=["Order Day", "Revenue", "Orders", "Quantity", "Rolling 7D Avg"]
        )

    grouped = (
        df.groupby("Order Day", as_index=False)
        .agg(
            Revenue=("Net Revenue", "sum"),
            Orders=("Order ID", "nunique"),
            Quantity=("Quantity", "sum"),
        )
        .sort_values("Order Day")
        .reset_index(drop=True)
    )
    grouped["Revenue"] = grouped["Revenue"].round(2)
    grouped["Rolling 7D Avg"] = (
        grouped["Revenue"].rolling(window=7, min_periods=1).mean().round(2)
    )
    return grouped


def revenue_by_category(df: pd.DataFrame) -> pd.DataFrame:
    """Calculate revenue, units, orders, and share % by product category."""
    if df.empty:
        return pd.DataFrame(
            columns=["Category", "Revenue", "Quantity", "Orders", "Revenue Share %"]
        )

    grouped = (
        df.groupby("Category", as_index=False)
        .agg(
            Revenue=("Net Revenue", "sum"),
            Quantity=("Quantity", "sum"),
            Orders=("Order ID", "nunique"),
        )
        .sort_values("Revenue", ascending=False)
        .reset_index(drop=True)
    )
    total_rev = grouped["Revenue"].sum()
    grouped["Revenue"] = grouped["Revenue"].round(2)
    grouped["Revenue Share %"] = (
        (grouped["Revenue"] / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    return grouped


def revenue_by_region(df: pd.DataFrame) -> pd.DataFrame:
    """Calculate revenue, customers, orders, and share % by region."""
    if df.empty:
        return pd.DataFrame(
            columns=["Region", "Revenue", "Orders", "Customers", "Quantity", "Revenue Share %"]
        )

    grouped = (
        df.groupby("Region", as_index=False)
        .agg(
            Revenue=("Net Revenue", "sum"),
            Orders=("Order ID", "nunique"),
            Customers=("Customer ID", "nunique"),
            Quantity=("Quantity", "sum"),
        )
        .sort_values("Revenue", ascending=False)
        .reset_index(drop=True)
    )
    total_rev = grouped["Revenue"].sum()
    grouped["Revenue"] = grouped["Revenue"].round(2)
    grouped["Revenue Share %"] = (
        (grouped["Revenue"] / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    return grouped


def product_performance_table(df: pd.DataFrame) -> pd.DataFrame:
    """Build complete per-product performance table sorted by revenue descending."""
    if df.empty:
        return pd.DataFrame(
            columns=[
                "Product ID",
                "Product Name",
                "Category",
                "Revenue",
                "Quantity",
                "Orders",
                "Avg Unit Price",
                "Avg Discount %",
                "Revenue Share %",
            ]
        )

    grouped = (
        df.groupby(["Product ID", "Product Name", "Category"], as_index=False)
        .agg(
            Revenue=("Net Revenue", "sum"),
            Quantity=("Quantity", "sum"),
            Orders=("Order ID", "nunique"),
            Avg_Unit_Price=("Unit Price", "mean"),
            Avg_Discount=("Discount", "mean"),
        )
        .sort_values("Revenue", ascending=False)
        .reset_index(drop=True)
    )
    total_rev = grouped["Revenue"].sum()
    grouped["Revenue"] = grouped["Revenue"].round(2)
    grouped["Avg Unit Price"] = grouped["Avg_Unit_Price"].round(2)
    grouped["Avg Discount %"] = (grouped["Avg_Discount"] * 100).round(2)
    grouped["Revenue Share %"] = (
        (grouped["Revenue"] / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    return grouped.drop(columns=["Avg_Unit_Price", "Avg_Discount"])


def top_products(df: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    """Return top N products ranked by Net Revenue."""
    table = product_performance_table(df)
    return table.head(n).reset_index(drop=True)


def low_performing_products(df: pd.DataFrame, n: int = 10) -> pd.DataFrame:
    """Return bottom N products ranked by Net Revenue ascending."""
    table = product_performance_table(df)
    return table.sort_values(["Revenue", "Quantity"], ascending=[True, True]).head(n).reset_index(drop=True)


DISCOUNT_TIER_ORDER: list[str] = ["0%", "1%–10%", "11%–20%", "21%–30%", "30%+"]


@dataclass
class DiscountSensitivityKPIs:
    """KPIs summarizing promotional discount sensitivity across filtered sales."""

    effective_discount_rate_pct: float
    total_discount_given: float
    full_price_revenue: float
    full_price_revenue_share_pct: float
    discounted_orders: int
    total_orders: int
    discounted_order_share_pct: float
    top_revenue_tier: str
    top_revenue_tier_amount: float
    top_volume_tier: str
    top_volume_tier_units: int


def _classify_discount_tier(discount: float) -> str:
    if discount <= 0.0:
        return "0%"
    if discount <= 0.10:
        return "1%–10%"
    if discount <= 0.20:
        return "11%–20%"
    if discount <= 0.30:
        return "21%–30%"
    return "30%+"


def compute_discount_sensitivity(
    df: pd.DataFrame,
) -> tuple[pd.DataFrame, DiscountSensitivityKPIs]:
    """Compare net revenue, unit volume, orders, and discount cost across discount tiers."""
    columns = [
        "Discount Tier",
        "Net Revenue",
        "Gross Amount",
        "Discount Given",
        "Quantity",
        "Orders",
        "Revenue Share %",
        "Volume Share %",
    ]
    if df.empty:
        empty_df = pd.DataFrame(
            [
                {
                    "Discount Tier": tier,
                    "Net Revenue": 0.0,
                    "Gross Amount": 0.0,
                    "Discount Given": 0.0,
                    "Quantity": 0,
                    "Orders": 0,
                    "Revenue Share %": 0.0,
                    "Volume Share %": 0.0,
                }
                for tier in DISCOUNT_TIER_ORDER
            ],
            columns=columns,
        )
        return empty_df, DiscountSensitivityKPIs(
            effective_discount_rate_pct=0.0,
            total_discount_given=0.0,
            full_price_revenue=0.0,
            full_price_revenue_share_pct=0.0,
            discounted_orders=0,
            total_orders=0,
            discounted_order_share_pct=0.0,
            top_revenue_tier="0%",
            top_revenue_tier_amount=0.0,
            top_volume_tier="0%",
            top_volume_tier_units=0,
        )

    working = df.copy()
    working["Discount Tier"] = working["Discount"].apply(_classify_discount_tier)

    grouped = (
        working.groupby("Discount Tier", as_index=False)
        .agg(
            **{
                "Net Revenue": ("Net Revenue", "sum"),
                "Gross Amount": ("Gross Amount", "sum"),
                "Discount Given": ("Discount Amount", "sum"),
                "Quantity": ("Quantity", "sum"),
                "Orders": ("Order ID", "nunique"),
            }
        )
    )

    # Ensure all 5 ordered tiers are present for consistent sensitivity curve rendering
    template = pd.DataFrame({"Discount Tier": DISCOUNT_TIER_ORDER})
    merged = template.merge(grouped, on="Discount Tier", how="left").fillna(0)
    merged["Net Revenue"] = merged["Net Revenue"].astype(float).round(2)
    merged["Gross Amount"] = merged["Gross Amount"].astype(float).round(2)
    merged["Discount Given"] = merged["Discount Given"].astype(float).round(2)
    merged["Quantity"] = merged["Quantity"].astype(int)
    merged["Orders"] = merged["Orders"].astype(int)

    total_net = float(merged["Net Revenue"].sum())
    total_gross = float(merged["Gross Amount"].sum())
    total_disc = float(merged["Discount Given"].sum())
    total_qty = int(merged["Quantity"].sum())

    merged["Revenue Share %"] = (
        (merged["Net Revenue"] / total_net * 100).round(2) if total_net > 0 else 0.0
    )
    merged["Volume Share %"] = (
        (merged["Quantity"] / total_qty * 100).round(2) if total_qty > 0 else 0.0
    )

    full_price_row = merged.loc[merged["Discount Tier"] == "0%"].iloc[0]
    full_price_rev = float(full_price_row["Net Revenue"])
    full_price_share = float(full_price_row["Revenue Share %"])

    total_orders = int(working["Order ID"].nunique())
    discounted_orders = int(working.loc[working["Discount"] > 0, "Order ID"].nunique())
    discounted_order_share = (
        round(discounted_orders / total_orders * 100, 2) if total_orders > 0 else 0.0
    )
    eff_rate = round(total_disc / total_gross * 100, 2) if total_gross > 0 else 0.0

    top_rev_row = merged.loc[merged["Net Revenue"].idxmax()]
    top_vol_row = merged.loc[merged["Quantity"].idxmax()]

    kpis = DiscountSensitivityKPIs(
        effective_discount_rate_pct=eff_rate,
        total_discount_given=round(total_disc, 2),
        full_price_revenue=round(full_price_rev, 2),
        full_price_revenue_share_pct=round(full_price_share, 2),
        discounted_orders=discounted_orders,
        total_orders=total_orders,
        discounted_order_share_pct=discounted_order_share,
        top_revenue_tier=str(top_rev_row["Discount Tier"]),
        top_revenue_tier_amount=float(top_rev_row["Net Revenue"]),
        top_volume_tier=str(top_vol_row["Discount Tier"]),
        top_volume_tier_units=int(top_vol_row["Quantity"]),
    )

    return merged[columns], kpis

