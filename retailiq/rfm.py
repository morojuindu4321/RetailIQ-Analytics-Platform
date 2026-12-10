"""RFM (Recency, Frequency, Monetary) customer segmentation and contribution analysis."""

from __future__ import annotations

import numpy as np
import pandas as pd


def _assign_quantile_scores(series: pd.Series, reverse: bool = False) -> pd.Series:
    """Assign 1–5 integer scores robustly even with small samples or tied values."""
    if series.empty:
        return pd.Series(dtype=int)
    if series.nunique() == 1:
        return pd.Series([3] * len(series), index=series.index, dtype=int)

    ranked = series.rank(method="first", ascending=True)
    bins = min(5, int(ranked.nunique()))
    labels = list(range(bins, 0, -1)) if reverse else list(range(1, bins + 1))
    scores = pd.qcut(ranked, q=bins, labels=labels)
    return scores.astype(int)


def _label_rfm_segment(row: pd.Series) -> str:
    r, f, m = int(row["R_Score"]), int(row["F_Score"]), int(row["M_Score"])
    if r >= 4 and f >= 4 and m >= 4:
        return "Champions"
    if f >= 3 and m >= 3 and r >= 3:
        return "Loyal Customers"
    if r >= 4 and (f <= 3 or m <= 3):
        return "Potential Loyalists"
    if r <= 2 and (f >= 3 or m >= 3):
        return "At Risk"
    return "Hibernating"


def compute_rfm_analysis(
    df: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Compute customer-level RFM metrics, scores, segments, and segment summary."""
    if df.empty:
        empty_rfm = pd.DataFrame(
            columns=[
                "Customer ID",
                "Recency Days",
                "Frequency",
                "Monetary",
                "R_Score",
                "F_Score",
                "M_Score",
                "RFM_Score",
                "Segment",
                "Revenue Share %",
            ]
        )
        empty_seg = pd.DataFrame(
            columns=[
                "Segment",
                "Customers",
                "Customer Share %",
                "Total Revenue",
                "Revenue Share %",
                "Avg Monetary",
                "Avg Frequency",
                "Avg Recency Days",
            ]
        )
        return empty_rfm, empty_seg

    reference_date = df["Order Date"].max() + pd.Timedelta(days=1)

    rfm = (
        df.groupby("Customer ID", as_index=False)
        .agg(
            Last_Order=("Order Date", "max"),
            Frequency=("Order ID", "nunique"),
            Monetary=("Net Revenue", "sum"),
        )
    )
    rfm["Recency Days"] = (reference_date - rfm["Last_Order"]).dt.days.astype(int)
    rfm["Monetary"] = rfm["Monetary"].round(2)

    rfm["R_Score"] = _assign_quantile_scores(rfm["Recency Days"], reverse=True)
    rfm["F_Score"] = _assign_quantile_scores(rfm["Frequency"], reverse=False)
    rfm["M_Score"] = _assign_quantile_scores(rfm["Monetary"], reverse=False)
    rfm["RFM_Score"] = (
        rfm["R_Score"].astype(str)
        + rfm["F_Score"].astype(str)
        + rfm["M_Score"].astype(str)
    )
    rfm["Segment"] = rfm.apply(_label_rfm_segment, axis=1)

    total_rev = rfm["Monetary"].sum()
    rfm["Revenue Share %"] = (
        (rfm["Monetary"] / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    rfm = (
        rfm.drop(columns=["Last_Order"])
        .sort_values("Monetary", ascending=False)
        .reset_index(drop=True)
    )

    seg_summary = (
        rfm.groupby("Segment", as_index=False)
        .agg(
            Customers=("Customer ID", "count"),
            Total_Revenue=("Monetary", "sum"),
            Avg_Monetary=("Monetary", "mean"),
            Avg_Frequency=("Frequency", "mean"),
            Avg_Recency=("Recency Days", "mean"),
        )
        .sort_values("Total_Revenue", ascending=False)
        .reset_index(drop=True)
    )
    total_cust = seg_summary["Customers"].sum()
    seg_summary["Total Revenue"] = seg_summary["Total_Revenue"].round(2)
    seg_summary["Customer Share %"] = (
        (seg_summary["Customers"] / total_cust * 100).round(2) if total_cust > 0 else 0.0
    )
    seg_summary["Revenue Share %"] = (
        (seg_summary["Total Revenue"] / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    seg_summary["Avg Monetary"] = seg_summary["Avg_Monetary"].round(2)
    seg_summary["Avg Frequency"] = seg_summary["Avg_Frequency"].round(2)
    seg_summary["Avg Recency Days"] = seg_summary["Avg_Recency"].round(1)
    seg_summary = seg_summary[
        [
            "Segment",
            "Customers",
            "Customer Share %",
            "Total Revenue",
            "Revenue Share %",
            "Avg Monetary",
            "Avg Frequency",
            "Avg Recency Days",
        ]
    ]

    return rfm, seg_summary


def purchase_frequency_distribution(rfm_df: pd.DataFrame) -> pd.DataFrame:
    """Return distribution of order counts across customers."""
    if rfm_df.empty:
        return pd.DataFrame(columns=["Order Count", "Customer Count"])

    dist = (
        rfm_df.groupby("Frequency", as_index=False)
        .agg(**{"Customer Count": ("Customer ID", "count")})
        .rename(columns={"Frequency": "Order Count"})
        .sort_values("Order Count")
        .reset_index(drop=True)
    )
    return dist


def top_customers_by_revenue(rfm_df: pd.DataFrame, n: int = 15) -> pd.DataFrame:
    """Return top N customers ranked by total Monetary contribution plus cumulative %."""
    if rfm_df.empty:
        return pd.DataFrame()
    top = rfm_df.sort_values("Monetary", ascending=False).head(n).copy()
    total_rev = rfm_df["Monetary"].sum()
    top["Cumulative Share %"] = (
        (top["Monetary"].cumsum() / total_rev * 100).round(2) if total_rev > 0 else 0.0
    )
    return top.reset_index(drop=True)
