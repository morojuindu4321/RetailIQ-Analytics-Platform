"""Interactive Plotly chart builders with clean enterprise styling."""

from __future__ import annotations

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go

PALETTE = ["#1D4ED8", "#0F766E", "#D97706", "#475569", "#7C3AED", "#DC2626"]


def _apply_layout(fig: go.Figure, title: str, xaxis_title: str = "", yaxis_title: str = "") -> go.Figure:
    fig.update_layout(
        title=dict(text=title, font=dict(size=16, color="#0F172A")),
        paper_bgcolor="#FFFFFF",
        plot_bgcolor="#FFFFFF",
        font=dict(family="Public Sans, Plus Jakarta Sans, sans-serif", size=12, color="#334155"),
        margin=dict(l=48, r=24, t=52, b=44),
        xaxis=dict(title=xaxis_title, showgrid=False, linecolor="#CBD5E1", tickfont=dict(color="#475569")),
        yaxis=dict(title=yaxis_title, gridcolor="#F1F5F9", linecolor="#CBD5E1", tickfont=dict(color="#475569")),
        hoverlabel=dict(bgcolor="#0F172A", font_color="#FFFFFF", font_size=12),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1),
    )
    return fig


def chart_monthly_revenue(monthly_df: pd.DataFrame) -> go.Figure:
    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=monthly_df["Order Month"],
            y=monthly_df["Revenue"],
            mode="lines+markers",
            name="Net Revenue",
            line=dict(color="#1D4ED8", width=2.5),
            marker=dict(size=7, color="#1D4ED8"),
            hovertemplate="<b>%{x}</b><br>Revenue: $%{y:,.2f}<extra></extra>",
        )
    )
    return _apply_layout(fig, "Monthly Revenue Trend", "Month", "Net Revenue ($)")


def chart_daily_sales(daily_df: pd.DataFrame) -> go.Figure:
    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            x=daily_df["Order Day"],
            y=daily_df["Revenue"],
            name="Daily Revenue",
            marker_color="#93C5FD",
            hovertemplate="<b>%{x}</b><br>Daily Revenue: $%{y:,.2f}<extra></extra>",
        )
    )
    fig.add_trace(
        go.Scatter(
            x=daily_df["Order Day"],
            y=daily_df["Rolling 7D Avg"],
            mode="lines",
            name="7-Day Moving Avg",
            line=dict(color="#1E3A8A", width=2),
            hovertemplate="<b>%{x}</b><br>7D Avg: $%{y:,.2f}<extra></extra>",
        )
    )
    return _apply_layout(fig, "Daily Sales Trend & 7-Day Moving Average", "Date", "Net Revenue ($)")


def chart_revenue_by_category(cat_df: pd.DataFrame) -> go.Figure:
    ordered = cat_df.sort_values("Revenue", ascending=True)
    fig = go.Figure(
        go.Bar(
            x=ordered["Revenue"],
            y=ordered["Category"],
            orientation="h",
            marker_color="#0F766E",
            text=ordered["Revenue Share %"].map(lambda v: f"{v:.1f}%"),
            textposition="outside",
            hovertemplate="<b>%{y}</b><br>Revenue: $%{x:,.2f}<extra></extra>",
        )
    )
    return _apply_layout(fig, "Revenue by Product Category", "Net Revenue ($)", "")


def chart_revenue_by_region(reg_df: pd.DataFrame) -> go.Figure:
    fig = px.bar(
        reg_df,
        x="Region",
        y="Revenue",
        color="Region",
        color_discrete_sequence=PALETTE,
        text=reg_df["Revenue Share %"].map(lambda v: f"{v:.1f}%"),
    )
    fig.update_traces(textposition="outside", showlegend=False)
    return _apply_layout(fig, "Revenue by Region", "Region", "Net Revenue ($)")


def chart_top_products(top_df: pd.DataFrame, title: str = "Top 10 Products by Revenue") -> go.Figure:
    ordered = top_df.sort_values("Revenue", ascending=True)
    fig = go.Figure(
        go.Bar(
            x=ordered["Revenue"],
            y=ordered["Product Name"],
            orientation="h",
            marker_color="#1D4ED8",
            hovertemplate="<b>%{y}</b><br>Revenue: $%{x:,.2f}<extra></extra>",
        )
    )
    return _apply_layout(fig, title, "Net Revenue ($)", "")


def chart_low_products(low_df: pd.DataFrame) -> go.Figure:
    ordered = low_df.sort_values("Revenue", ascending=False)
    fig = go.Figure(
        go.Bar(
            x=ordered["Revenue"],
            y=ordered["Product Name"],
            orientation="h",
            marker_color="#D97706",
            hovertemplate="<b>%{y}</b><br>Revenue: $%{x:,.2f}<extra></extra>",
        )
    )
    return _apply_layout(fig, "Lowest-Performing Products by Revenue", "Net Revenue ($)", "")


def chart_purchase_frequency(freq_df: pd.DataFrame) -> go.Figure:
    fig = go.Figure(
        go.Bar(
            x=freq_df["Order Count"],
            y=freq_df["Customer Count"],
            marker_color="#334155",
            hovertemplate="Orders: %{x}<br>Customers: %{y}<extra></extra>",
        )
    )
    return _apply_layout(fig, "Customer Purchase Frequency Distribution", "Number of Orders", "Customers")


def chart_rfm_segments(seg_df: pd.DataFrame) -> go.Figure:
    fig = px.bar(
        seg_df,
        x="Segment",
        y="Total Revenue",
        color="Segment",
        color_discrete_sequence=PALETTE,
        text=seg_df["Revenue Share %"].map(lambda v: f"{v:.1f}%"),
    )
    fig.update_traces(textposition="outside", showlegend=False)
    return _apply_layout(fig, "Revenue Contribution by RFM Customer Segment", "Segment", "Net Revenue ($)")


def chart_product_comparison_scatter(prod_df: pd.DataFrame) -> go.Figure:
    fig = px.scatter(
        prod_df,
        x="Quantity",
        y="Revenue",
        size="Orders",
        color="Category",
        hover_name="Product Name",
        color_discrete_sequence=PALETTE,
    )
    return _apply_layout(fig, "Product Volume vs. Revenue Comparison", "Total Quantity Sold", "Net Revenue ($)")


def chart_discount_sensitivity(disc_df: pd.DataFrame) -> go.Figure:
    """Dual-axis chart comparing Net Revenue (bars) and Unit Volume (line) across discount tiers."""
    from plotly.subplots import make_subplots

    fig = make_subplots(specs=[[{"secondary_y": True}]])
    fig.add_trace(
        go.Bar(
            x=disc_df["Discount Tier"],
            y=disc_df["Net Revenue"],
            name="Net Revenue ($)",
            marker_color="#1D4ED8",
            hovertemplate="<b>%{x}</b><br>Net Revenue: $%{y:,.2f}<extra></extra>",
        ),
        secondary_y=False,
    )
    fig.add_trace(
        go.Scatter(
            x=disc_df["Discount Tier"],
            y=disc_df["Quantity"],
            name="Volume (Units Sold)",
            mode="lines+markers",
            line=dict(color="#0F766E", width=2.5),
            marker=dict(size=8, color="#0F766E"),
            hovertemplate="<b>%{x}</b><br>Volume: %{y:,} units<extra></extra>",
        ),
        secondary_y=True,
    )
    _apply_layout(fig, "Discount Sensitivity: Net Revenue vs. Volume by Tier", "Discount Tier", "Net Revenue ($)")
    fig.update_yaxes(title_text="Net Revenue ($)", secondary_y=False, gridcolor="#F1F5F9")
    fig.update_yaxes(title_text="Volume (Units Sold)", secondary_y=True, showgrid=False)
    return fig

