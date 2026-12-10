"""Non-destructive data cleaning and normalization pipeline for RetailIQ."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd


@dataclass
class CleaningSummary:
    """Audit log summarizing all cleaning transformations applied to a copy of raw data."""

    original_rows: int
    cleaned_rows: int
    rows_removed: int
    duplicates_detected: int
    duplicates_removed: int
    invalid_dates_removed: int
    invalid_numeric_rows_removed: int
    missing_keys_removed: int
    discounts_imputed: int
    discounts_normalized_from_pct: int
    dimensions_imputed: int
    operations: list[str] = field(default_factory=list)


def _strip_object_columns(df: pd.DataFrame) -> pd.DataFrame:
    string_cols = ["Order ID", "Customer ID", "Product ID", "Product Name", "Category", "Region"]
    for col in string_cols:
        if col in df.columns:
            series = df[col].astype("string").str.strip()
            df[col] = series.replace({"": pd.NA, "nan": pd.NA, "None": pd.NA, "NULL": pd.NA})
    return df


def clean_retail_dataframe(
    raw_df: pd.DataFrame,
    remove_duplicates: bool = True,
    impute_missing_discount: bool = True,
    impute_missing_dimensions: bool = True,
) -> tuple[pd.DataFrame, CleaningSummary]:
    """Clean a copy of the validated retail DataFrame without mutating raw_df."""
    df = raw_df.copy(deep=True)
    original_rows = int(len(df))
    operations: list[str] = []

    # 1. Strip whitespace and normalize empty strings to NA
    df = _strip_object_columns(df)
    operations.append("Trimmed whitespace and normalized blank cells to null across text fields.")

    # 2. Detect & optionally drop exact duplicate rows
    duplicates_detected = int(df.duplicated().sum())
    duplicates_removed = 0
    if remove_duplicates and duplicates_detected > 0:
        df = df.drop_duplicates().reset_index(drop=True)
        duplicates_removed = duplicates_detected
        operations.append(f"Removed {duplicates_removed} exact duplicate record(s).")

    # 3. Validate critical identifier keys (Order ID, Customer ID, Product ID)
    before_keys = len(df)
    df = df.dropna(subset=["Order ID", "Customer ID", "Product ID"]).copy()
    missing_keys_removed = int(before_keys - len(df))
    if missing_keys_removed > 0:
        operations.append(
            f"Dropped {missing_keys_removed} row(s) missing critical identifiers (Order ID, Customer ID, or Product ID)."
        )

    # 4. Impute descriptive dimension attributes if missing
    dimensions_imputed = 0
    if impute_missing_dimensions:
        # Infer missing Product Name from known Product ID mappings first
        known_names = (
            df.dropna(subset=["Product Name"])
            .drop_duplicates(subset=["Product ID"])
            .set_index("Product ID")["Product Name"]
            .to_dict()
        )
        missing_pname_mask = df["Product Name"].isna()
        if missing_pname_mask.any():
            count = int(missing_pname_mask.sum())
            df.loc[missing_pname_mask, "Product Name"] = (
                df.loc[missing_pname_mask, "Product ID"]
                .map(known_names)
                .fillna("Unknown Product")
            )
            dimensions_imputed += count

        for col, fallback in (("Category", "Uncategorized"), ("Region", "Unspecified")):
            mask = df[col].isna()
            if mask.any():
                count = int(mask.sum())
                df.loc[mask, col] = fallback
                dimensions_imputed += count

        if dimensions_imputed > 0:
            operations.append(
                f"Imputed {dimensions_imputed} missing descriptive value(s) (Product Name, Category, Region)."
            )

    # 5. Parse Order Date safely
    before_date = len(df)
    parsed_dates = pd.to_datetime(df["Order Date"], format="mixed", errors="coerce")
    df["Order Date"] = parsed_dates
    df = df.dropna(subset=["Order Date"]).copy()
    invalid_dates_removed = int(before_date - len(df))
    if invalid_dates_removed > 0:
        operations.append(f"Removed {invalid_dates_removed} row(s) with unparseable Order Date values.")
    else:
        operations.append("Parsed all Order Date values to standardized datetime format.")

    # 6. Validate and coerce numeric columns (Quantity, Unit Price, Discount)
    for col in ("Quantity", "Unit Price", "Discount"):
        # Strip currency symbols or commas if present in raw CSV text
        if df[col].dtype == object or str(df[col].dtype) == "string":
            cleaned_num = df[col].astype(str).str.replace(r"[$,%\s]", "", regex=True)
            df[col] = pd.to_numeric(cleaned_num, errors="coerce")
        else:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    discounts_imputed = 0
    if impute_missing_discount:
        missing_disc = df["Discount"].isna()
        if missing_disc.any():
            discounts_imputed = int(missing_disc.sum())
            df.loc[missing_disc, "Discount"] = 0.0
            operations.append(f"Imputed {discounts_imputed} missing Discount value(s) with 0.00.")

    # Normalize percentage-formatted discounts (e.g. 15 -> 0.15) if values fall in (1, 100]
    discounts_normalized_from_pct = 0
    pct_mask = (df["Discount"] > 1.0) & (df["Discount"] <= 100.0)
    if pct_mask.any():
        discounts_normalized_from_pct = int(pct_mask.sum())
        df.loc[pct_mask, "Discount"] = df.loc[pct_mask, "Discount"] / 100.0
        operations.append(
            f"Normalized {discounts_normalized_from_pct} Discount value(s) from percentage scale (0–100) to decimal (0–1)."
        )

    before_numeric = len(df)
    valid_numeric_mask = (
        df["Quantity"].notna()
        & df["Unit Price"].notna()
        & df["Discount"].notna()
        & (df["Quantity"] > 0)
        & (df["Unit Price"] >= 0)
        & (df["Discount"] >= 0)
        & (df["Discount"] <= 1.0)
    )
    df = df.loc[valid_numeric_mask].copy()
    invalid_numeric_rows_removed = int(before_numeric - len(df))
    if invalid_numeric_rows_removed > 0:
        operations.append(
            f"Removed {invalid_numeric_rows_removed} row(s) with invalid or out-of-range numeric values."
        )

    # 7. Cast final types and compute derived financial metrics
    df["Quantity"] = np.round(df["Quantity"]).astype(int)
    df["Unit Price"] = df["Unit Price"].astype(float).round(2)
    df["Discount"] = df["Discount"].astype(float).round(4)
    df["Gross Amount"] = (df["Quantity"] * df["Unit Price"]).round(2)
    df["Discount Amount"] = (df["Gross Amount"] * df["Discount"]).round(2)
    df["Net Revenue"] = (df["Gross Amount"] - df["Discount Amount"]).round(2)
    df["Order Month"] = df["Order Date"].dt.to_period("M").astype(str)
    df["Order Day"] = df["Order Date"].dt.date

    df = df.sort_values(["Order Date", "Order ID"]).reset_index(drop=True)
    operations.append("Computed Gross Amount, Discount Amount, Net Revenue, and Order Month columns.")

    cleaned_rows = int(len(df))
    summary = CleaningSummary(
        original_rows=original_rows,
        cleaned_rows=cleaned_rows,
        rows_removed=original_rows - cleaned_rows,
        duplicates_detected=duplicates_detected,
        duplicates_removed=duplicates_removed,
        invalid_dates_removed=invalid_dates_removed,
        invalid_numeric_rows_removed=invalid_numeric_rows_removed,
        missing_keys_removed=missing_keys_removed,
        discounts_imputed=discounts_imputed,
        discounts_normalized_from_pct=discounts_normalized_from_pct,
        dimensions_imputed=dimensions_imputed,
        operations=operations,
    )
    return df, summary
