"""CSV ingestion, schema validation, and non-destructive dataset inspection."""

from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO, StringIO
from pathlib import Path
from typing import IO, Union

import pandas as pd

REQUIRED_COLUMNS: list[str] = [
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


@dataclass
class DatasetInspection:
    """Summary of raw dataset structure and quality prior to cleaning."""

    is_valid: bool
    error_message: str | None
    row_count: int
    column_count: int
    columns: list[str]
    missing_columns: list[str]
    missing_values_by_column: dict[str, int]
    total_missing_values: int
    duplicate_rows: int


def _normalize_col_name(col: str) -> str:
    return " ".join(str(col).strip().split())


def _canonical_header_map(columns: list[str]) -> dict[str, str]:
    """Map case-insensitive/underscored column headers to canonical REQUIRED_COLUMNS."""
    canonical_lookup = {
        c.lower().replace("_", " "): c for c in REQUIRED_COLUMNS
    }
    rename_map: dict[str, str] = {}
    for col in columns:
        cleaned = _normalize_col_name(col)
        key = cleaned.lower().replace("_", " ")
        rename_map[col] = canonical_lookup.get(key, cleaned)
    return rename_map


def load_and_inspect_csv(
    source: Union[str, Path, bytes, IO[bytes], IO[str]],
) -> tuple[pd.DataFrame | None, DatasetInspection]:
    """Read a CSV file safely without mutating the source and inspect schema/quality."""
    raw_bytes: bytes | None = None

    try:
        if isinstance(source, (str, Path)):
            path = Path(source)
            if not path.exists():
                return None, DatasetInspection(
                    is_valid=False,
                    error_message=f"File not found: {path}",
                    row_count=0,
                    column_count=0,
                    columns=[],
                    missing_columns=list(REQUIRED_COLUMNS),
                    missing_values_by_column={},
                    total_missing_values=0,
                    duplicate_rows=0,
                )
            raw_bytes = path.read_bytes()
        elif isinstance(source, bytes):
            raw_bytes = source
        else:
            if hasattr(source, "seek"):
                source.seek(0)
            content = source.read()
            raw_bytes = content.encode("utf-8") if isinstance(content, str) else content
    except Exception as exc:
        return None, DatasetInspection(
            is_valid=False,
            error_message=f"Unable to read CSV source: {exc}",
            row_count=0,
            column_count=0,
            columns=[],
            missing_columns=list(REQUIRED_COLUMNS),
            missing_values_by_column={},
            total_missing_values=0,
            duplicate_rows=0,
        )

    if not raw_bytes or not raw_bytes.strip():
        return None, DatasetInspection(
            is_valid=False,
            error_message="The uploaded CSV file is empty.",
            row_count=0,
            column_count=0,
            columns=[],
            missing_columns=list(REQUIRED_COLUMNS),
            missing_values_by_column={},
            total_missing_values=0,
            duplicate_rows=0,
        )

    df: pd.DataFrame | None = None
    last_error: Exception | None = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            df = pd.read_csv(StringIO(text), keep_default_na=True)
            break
        except Exception as exc:
            last_error = exc

    if df is None:
        return None, DatasetInspection(
            is_valid=False,
            error_message=f"Failed to parse CSV file: {last_error}",
            row_count=0,
            column_count=0,
            columns=[],
            missing_columns=list(REQUIRED_COLUMNS),
            missing_values_by_column={},
            total_missing_values=0,
            duplicate_rows=0,
        )

    if df.empty and len(df.columns) == 0:
        return None, DatasetInspection(
            is_valid=False,
            error_message="No columns or rows were detected in the CSV file.",
            row_count=0,
            column_count=0,
            columns=[],
            missing_columns=list(REQUIRED_COLUMNS),
            missing_values_by_column={},
            total_missing_values=0,
            duplicate_rows=0,
        )

    # Standardize column headers onto a fresh copy
    df = df.copy()
    df.rename(columns=_canonical_header_map(list(df.columns)), inplace=True)

    missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]
    missing_by_col = {str(col): int(df[col].isna().sum()) for col in df.columns}
    total_missing = int(sum(missing_by_col.values()))
    duplicate_count = int(df.duplicated().sum())

    if missing_cols:
        return df, DatasetInspection(
            is_valid=False,
            error_message=(
                "Missing required columns: " + ", ".join(missing_cols)
            ),
            row_count=int(len(df)),
            column_count=int(len(df.columns)),
            columns=[str(c) for c in df.columns],
            missing_columns=missing_cols,
            missing_values_by_column=missing_by_col,
            total_missing_values=total_missing,
            duplicate_rows=duplicate_count,
        )

    if len(df) == 0:
        return df, DatasetInspection(
            is_valid=False,
            error_message="The CSV contains valid headers but 0 data rows.",
            row_count=0,
            column_count=int(len(df.columns)),
            columns=[str(c) for c in df.columns],
            missing_columns=[],
            missing_values_by_column=missing_by_col,
            total_missing_values=0,
            duplicate_rows=0,
        )

    return df, DatasetInspection(
        is_valid=True,
        error_message=None,
        row_count=int(len(df)),
        column_count=int(len(df.columns)),
        columns=[str(c) for c in df.columns],
        missing_columns=[],
        missing_values_by_column=missing_by_col,
        total_missing_values=total_missing,
        duplicate_rows=duplicate_count,
    )
