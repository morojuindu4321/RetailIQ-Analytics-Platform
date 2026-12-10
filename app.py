"""RetailIQ — Retail Sales & Customer Insights Analytics Platform (Streamlit App)."""

from __future__ import annotations

from pathlib import Path

import pandas as pd
import streamlit as st

from retailiq import (
    REQUIRED_COLUMNS,
    clean_retail_dataframe,
    compute_discount_sensitivity,
    compute_kpis,
    compute_rfm_analysis,
    export_analytical_summary_csv,
    export_analytical_summary_markdown,
    export_cleaned_csv,
    generate_business_insights,
    get_schema_sql,
    init_sqlite_db,
    load_and_inspect_csv,
    low_performing_products,
    monthly_revenue_trend,
    daily_sales_trend,
    persist_cleaned_data,
    product_performance_table,
    purchase_frequency_distribution,
    query_sqlite_summary,
    revenue_by_category,
    revenue_by_region,
    top_customers_by_revenue,
    top_products,
)
from retailiq.charts import (
    chart_daily_sales,
    chart_discount_sensitivity,
    chart_low_products,
    chart_monthly_revenue,
    chart_product_comparison_scatter,
    chart_purchase_frequency,
    chart_revenue_by_category,
    chart_revenue_by_region,
    chart_rfm_segments,
    chart_top_products,
)

SAMPLE_DATA_PATH = Path(__file__).parent / "data" / "sample_retail_sales.csv"

st.set_page_config(
    page_title="RetailIQ — Retail Sales & Customer Insights",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Clean enterprise typography and subtle flat border styling
st.markdown(
    """
    <style>
    .block-container { padding-top: 1.5rem; padding-bottom: 2rem; }
    div[data-testid="stMetric"] {
        background-color: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 8px;
        padding: 14px 16px;
    }
    div[data-testid="stMetricValue"] {
        font-variant-numeric: tabular-nums;
        color: #0F172A;
    }
    </style>
    """,
    unsafe_allow_html=True,
)


def _render_sidebar_source_selector() -> tuple[pd.DataFrame | None, object | None, str]:
    st.sidebar.title("RetailIQ")
    st.sidebar.caption("Retail Sales & Customer Insights")
    st.sidebar.divider()

    source_mode = st.sidebar.radio(
        "Dataset Source",
        options=["Upload CSV File", "Synthetic Sample Data (Demo)"],
        index=1,
    )

    if source_mode == "Upload CSV File":
        uploaded = st.sidebar.file_uploader(
            "Upload Retail Transactions CSV",
            type=["csv"],
            help="Required columns: " + ", ".join(REQUIRED_COLUMNS),
        )
        if uploaded is None:
            return None, None, "No file uploaded"
        raw_df, inspection = load_and_inspect_csv(uploaded)
        return raw_df, inspection, f"Uploaded: {uploaded.name}"

    if not SAMPLE_DATA_PATH.exists():
        st.sidebar.error("Sample CSV not found at data/sample_retail_sales.csv")
        return None, None, "Missing sample dataset"

    raw_df, inspection = load_and_inspect_csv(SAMPLE_DATA_PATH)
    st.sidebar.info(
        "Active dataset: Synthetic Demonstration Data (data/sample_retail_sales.csv). "
        "Switch to 'Upload CSV File' to analyze your own retail records."
    )
    return raw_df, inspection, "Synthetic Sample Dataset (Demo)"


def main() -> None:
    raw_df, inspection, source_label = _render_sidebar_source_selector()

    if inspection is None:
        st.title("RetailIQ Analytics Platform")
        st.info("Upload a CSV file from the sidebar or select the Synthetic Sample Data to begin.")
        st.markdown("**Expected CSV Schema:** `" + "`, `".join(REQUIRED_COLUMNS) + "`")
        return

    if not inspection.is_valid or raw_df is None:
        st.title("Dataset Validation Error")
        st.error(inspection.error_message or "The provided CSV could not be validated.")
        st.markdown("**Required Columns:** `" + "`, `".join(REQUIRED_COLUMNS) + "`")
        if inspection.columns:
            st.markdown("**Detected Columns:** `" + "`, `".join(inspection.columns) + "`")
        return

    # Cleaning configuration in sidebar
    st.sidebar.subheader("Cleaning Options")
    opt_dedup = st.sidebar.checkbox("Remove exact duplicate rows", value=True)
    opt_imp_disc = st.sidebar.checkbox("Impute missing Discount as 0.0", value=True)
    opt_imp_dims = st.sidebar.checkbox("Impute missing Category/Region/Name", value=True)

    cleaned_df, cleaning_summary = clean_retail_dataframe(
        raw_df,
        remove_duplicates=opt_dedup,
        impute_missing_discount=opt_imp_disc,
        impute_missing_dimensions=opt_imp_dims,
    )

    if cleaned_df.empty:
        st.error("All rows were removed during validation/cleaning. Check date and numeric columns.")
        return

    # Compute baseline RFM before segment filter so Customer Segment acts as a true global filter
    base_rfm_df, _ = compute_rfm_analysis(cleaned_df)
    cust_to_segment = base_rfm_df.set_index("Customer ID")["Segment"].to_dict()
    cleaned_df["Customer Segment"] = cleaned_df["Customer ID"].map(cust_to_segment).fillna("Hibernating")

    # Sidebar Navigation
    st.sidebar.divider()
    section = st.sidebar.radio(
        "Navigation",
        options=[
            "Business Overview",
            "Sales Analysis",
            "Customer Insights & RFM",
            "Product Performance",
            "Data Upload & Cleaning",
            "SQLite & Export",
        ],
    )

    # Global Dynamic Filters
    st.sidebar.divider()
    st.sidebar.subheader("Analytics Filters")
    min_dt = cleaned_df["Order Date"].min().date()
    max_dt = cleaned_df["Order Date"].max().date()
    date_range = st.sidebar.date_input(
        "Order Date Range",
        value=(min_dt, max_dt),
        min_value=min_dt,
        max_value=max_dt,
    )
    if isinstance(date_range, (tuple, list)) and len(date_range) == 2:
        start_dt, end_dt = date_range[0], date_range[1]
    else:
        start_dt, end_dt = min_dt, max_dt

    all_categories = sorted(cleaned_df["Category"].unique().tolist())
    selected_categories = st.sidebar.multiselect("Product Category", all_categories, default=all_categories)

    all_regions = sorted(cleaned_df["Region"].unique().tolist())
    selected_regions = st.sidebar.multiselect("Region", all_regions, default=all_regions)

    all_segments = sorted(cleaned_df["Customer Segment"].unique().tolist())
    selected_segments = st.sidebar.multiselect("Customer Segment", all_segments, default=all_segments)

    filtered_df = cleaned_df[
        (cleaned_df["Order Date"].dt.date >= start_dt)
        & (cleaned_df["Order Date"].dt.date <= end_dt)
        & (cleaned_df["Category"].isin(selected_categories))
        & (cleaned_df["Region"].isin(selected_regions))
        & (cleaned_df["Customer Segment"].isin(selected_segments))
    ].copy()

    # Core dynamic analytics on filtered scope
    kpis = compute_kpis(filtered_df)
    monthly_df = monthly_revenue_trend(filtered_df)
    daily_df = daily_sales_trend(filtered_df)
    cat_df = revenue_by_category(filtered_df)
    reg_df = revenue_by_region(filtered_df)
    top_prod_df = top_products(filtered_df, n=10)
    low_prod_df = low_performing_products(filtered_df, n=10)
    all_prod_df = product_performance_table(filtered_df)
    rfm_df, seg_summary_df = compute_rfm_analysis(filtered_df)
    freq_dist_df = purchase_frequency_distribution(rfm_df)
    top_cust_df = top_customers_by_revenue(rfm_df, n=15)
    disc_df, disc_kpis = compute_discount_sensitivity(filtered_df)
    insights = generate_business_insights(filtered_df, seg_summary_df)

    filter_scope_text = (
        f"{source_label} | {start_dt} to {end_dt} | "
        f"{len(filtered_df):,} of {len(cleaned_df):,} cleaned rows"
    )

    st.title("RetailIQ — Retail Sales & Customer Insights")
    st.caption(filter_scope_text)

    if filtered_df.empty and section not in ("Data Upload & Cleaning", "SQLite & Export"):
        st.warning("No records match your active filter criteria. Adjust filters in the sidebar.")
        return

    # ------------------------------------------------------------------
    # SECTION 1: BUSINESS OVERVIEW
    # ------------------------------------------------------------------
    if section == "Business Overview":
        st.subheader("Executive KPIs")
        c1, c2, c3 = st.columns(3)
        c1.metric("Total Revenue", f"${kpis.total_revenue:,.2f}")
        c2.metric("Total Orders", f"{kpis.total_orders:,}")
        c3.metric("Total Quantity Sold", f"{kpis.total_quantity_sold:,}")

        c4, c5, c6 = st.columns(3)
        c4.metric("Average Order Value", f"${kpis.average_order_value:,.2f}")
        c5.metric("Total Customers", f"{kpis.total_customers:,}")
        c6.metric("Avg Revenue per Customer", f"${kpis.average_revenue_per_customer:,.2f}")

        st.divider()
        col_left, col_right = st.columns([3, 2])
        with col_left:
            st.plotly_chart(chart_monthly_revenue(monthly_df), use_container_width=True)
        with col_right:
            st.plotly_chart(chart_revenue_by_category(cat_df), use_container_width=True)

        st.subheader("Automated Business Insights")
        for ins in insights:
            st.markdown(f"**{ins.title}** — `{ins.metric_highlight}`  \n{ins.narrative}")

    # ------------------------------------------------------------------
    # SECTION 2: SALES ANALYSIS
    # ------------------------------------------------------------------
    elif section == "Sales Analysis":
        st.subheader("Revenue & Sales Trends")
        t1, t2 = st.columns(2)
        with t1:
            fig_m = chart_monthly_revenue(monthly_df)
            st.plotly_chart(fig_m, use_container_width=True)
            st.download_button(
                "Download Monthly Chart (HTML)",
                data=fig_m.to_html(include_plotlyjs="cdn").encode("utf-8"),
                file_name="retailiq_monthly_revenue.html",
                mime="text/html",
            )
        with t2:
            fig_d = chart_daily_sales(daily_df)
            st.plotly_chart(fig_d, use_container_width=True)

        b1, b2 = st.columns(2)
        with b1:
            st.plotly_chart(chart_revenue_by_category(cat_df), use_container_width=True)
        with b2:
            st.plotly_chart(chart_revenue_by_region(reg_df), use_container_width=True)

        p1, p2 = st.columns(2)
        with p1:
            st.plotly_chart(chart_top_products(top_prod_df), use_container_width=True)
        with p2:
            st.plotly_chart(chart_low_products(low_prod_df), use_container_width=True)

        st.divider()
        st.subheader("Discount Sensitivity Analysis")
        dk1, dk2, dk3, dk4 = st.columns(4)
        dk1.metric(
            "Effective Discount Rate",
            f"{disc_kpis.effective_discount_rate_pct:.2f}%",
            delta=f"-${disc_kpis.total_discount_given:,.2f} total discount",
            delta_color="off",
        )
        dk2.metric(
            "Full-Price Revenue Share",
            f"{disc_kpis.full_price_revenue_share_pct:.1f}%",
            delta=f"${disc_kpis.full_price_revenue:,.2f} at 0%",
            delta_color="off",
        )
        dk3.metric(
            "Discounted Order Share",
            f"{disc_kpis.discounted_order_share_pct:.1f}%",
            delta=f"{disc_kpis.discounted_orders:,} of {disc_kpis.total_orders:,} orders",
            delta_color="off",
        )
        dk4.metric(
            "Peak Revenue Tier",
            disc_kpis.top_revenue_tier,
            delta=f"${disc_kpis.top_revenue_tier_amount:,.2f} net rev",
            delta_color="off",
        )

        dc1, dc2 = st.columns([3, 2])
        with dc1:
            st.plotly_chart(chart_discount_sensitivity(disc_df), use_container_width=True)
        with dc2:
            st.markdown("**Discount Tier Breakdown**")
            st.dataframe(disc_df, use_container_width=True, hide_index=True)

    # ------------------------------------------------------------------
    # SECTION 3: CUSTOMER INSIGHTS & RFM
    # ------------------------------------------------------------------
    elif section == "Customer Insights & RFM":
        st.subheader("RFM Segmentation & Customer Value")
        r1, r2 = st.columns(2)
        with r1:
            st.plotly_chart(chart_rfm_segments(seg_summary_df), use_container_width=True)
        with r2:
            st.plotly_chart(chart_purchase_frequency(freq_dist_df), use_container_width=True)

        st.subheader("Segment Breakdown")
        st.dataframe(seg_summary_df, use_container_width=True, hide_index=True)

        st.subheader("Top Customers by Revenue & Cumulative Contribution")
        st.dataframe(top_cust_df, use_container_width=True, hide_index=True)

    # ------------------------------------------------------------------
    # SECTION 4: PRODUCT PERFORMANCE
    # ------------------------------------------------------------------
    elif section == "Product Performance":
        st.subheader("Product Portfolio Performance")
        c1, c2 = st.columns(2)
        with c1:
            st.plotly_chart(chart_top_products(top_prod_df, "Best-Selling Products by Revenue"), use_container_width=True)
        with c2:
            st.plotly_chart(chart_product_comparison_scatter(all_prod_df), use_container_width=True)

        st.subheader("Quantity Sold & Revenue by Category")
        st.dataframe(cat_df, use_container_width=True, hide_index=True)

        st.subheader("Complete Product Performance Matrix")
        st.dataframe(all_prod_df, use_container_width=True, hide_index=True)

    # ------------------------------------------------------------------
    # SECTION 5: DATA UPLOAD & CLEANING
    # ------------------------------------------------------------------
    elif section == "Data Upload & Cleaning":
        st.subheader("Raw Dataset Inspection (Original Unmodified Snapshot)")
        m1, m2, m3, m4 = st.columns(4)
        m1.metric("Raw Rows", f"{inspection.row_count:,}")
        m2.metric("Columns", f"{inspection.column_count:,}")
        m3.metric("Missing Cells", f"{inspection.total_missing_values:,}")
        m4.metric("Duplicate Rows", f"{inspection.duplicate_rows:,}")

        st.markdown("**Missing Values per Column**")
        miss_df = pd.DataFrame(
            list(inspection.missing_values_by_column.items()),
            columns=["Column", "Missing Values"],
        )
        st.dataframe(miss_df, use_container_width=True, hide_index=True)

        st.subheader("Cleaning Operations Summary")
        cm1, cm2, cm3, cm4 = st.columns(4)
        cm1.metric("Cleaned Rows", f"{cleaning_summary.cleaned_rows:,}")
        cm2.metric("Rows Removed", f"{cleaning_summary.rows_removed:,}")
        cm3.metric("Duplicates Removed", f"{cleaning_summary.duplicates_removed:,}")
        cm4.metric("Values Imputed", f"{cleaning_summary.discounts_imputed + cleaning_summary.dimensions_imputed:,}")

        for op in cleaning_summary.operations:
            st.markdown(f"- {op}")

        tab_clean, tab_raw = st.tabs(["Cleaned Data Preview", "Original Raw Preview"])
        with tab_clean:
            st.dataframe(cleaned_df.head(100), use_container_width=True, hide_index=True)
        with tab_raw:
            st.dataframe(raw_df.head(100), use_container_width=True, hide_index=True)

    # ------------------------------------------------------------------
    # SECTION 6: SQLITE & EXPORT
    # ------------------------------------------------------------------
    elif section == "SQLite & Export":
        st.subheader("Export Data & Analytical Reports")
        ex1, ex2, ex3 = st.columns(3)
        with ex1:
            st.download_button(
                "Download Cleaned Dataset (CSV)",
                data=export_cleaned_csv(filtered_df),
                file_name="retailiq_cleaned_data.csv",
                mime="text/csv",
                use_container_width=True,
            )
        with ex2:
            st.download_button(
                "Download Summary Metrics (CSV)",
                data=export_analytical_summary_csv(kpis, cat_df, reg_df, seg_summary_df),
                file_name="retailiq_summary_metrics.csv",
                mime="text/csv",
                use_container_width=True,
            )
        with ex3:
            st.download_button(
                "Download Executive Report (MD)",
                data=export_analytical_summary_markdown(
                    kpis, insights, cat_df, reg_df, seg_summary_df, filter_scope_text
                ),
                file_name="retailiq_executive_report.md",
                mime="text/markdown",
                use_container_width=True,
            )

        st.divider()
        st.subheader("SQL-Ready Schema & Live SQLite Verification")
        conn = init_sqlite_db(":memory:")
        inserted = persist_cleaned_data(conn, filtered_df)
        sql_views = query_sqlite_summary(conn)
        conn.close()

        st.success(f"Loaded {inserted:,} cleaned records into SQLite `retail_orders` table and verified analytical views.")
        st.markdown("**SQL View: `v_category_performance`**")
        st.dataframe(sql_views["category"], use_container_width=True, hide_index=True)
        with st.expander("View SQL Schema (retailiq/schema.sql)"):
            st.code(get_schema_sql(), language="sql")


if __name__ == "__main__":
    main()
