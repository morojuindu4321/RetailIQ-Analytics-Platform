# RetailIQ — Retail Sales & Customer Insights Analytics Platform

RetailIQ is an enterprise-ready retail analytics platform built for ingesting transactional CSV files, auditing and cleaning raw records non-destructively, computing dynamic KPIs, performing RFM customer segmentation, generating verifiable business insights, and exporting SQLite-ready datasets and reports.

## Project Structure

```
.
├── app.py                        # Streamlit BI dashboard entry point
├── requirements.txt              # Python dependencies
├── README.md                     # Documentation and setup guide
├── data/
│   └── sample_retail_sales.csv   # Synthetic demonstration dataset (516 rows)
├── retailiq/
│   ├── __init__.py
│   ├── loader.py                 # CSV ingestion, schema validation, quality inspection
│   ├── cleaner.py                # Non-destructive cleaning & derived financial metrics
│   ├── analytics.py              # Dynamic KPIs, trends, category/region/product metrics
│   ├── rfm.py                    # Recency, Frequency, Monetary segmentation engine
│   ├── insights.py               # Automated evidence-backed observations
│   ├── charts.py                 # Interactive Plotly chart builders
│   ├── database.py               # SQLite persistence and analytical SQL view queries
│   ├── exporter.py               # CSV, Markdown report, and HTML chart exports
│   └── schema.sql                # SQLite / ANSI SQL DDL and views
└── tests/
    └── test_retailiq.py          # Automated verification tests
```

## Features

1. **CSV Upload & Schema Validation**: Validates required columns, counts rows/columns, detects missing cells and duplicate records, and protects the original uploaded file from mutation.
2. **Non-Destructive Data Cleaning**: Trims strings, deduplicates records, parses dates robustly, validates numeric quantities/prices/discounts, normalizes percentage discounts, and logs every transformation.
3. **Business Overview KPIs**: Dynamically computes Total Revenue, Total Orders, Total Quantity Sold, Average Order Value, Total Customers, and Average Revenue per Customer.
4. **Interactive Sales & Product Analysis**: Monthly and daily revenue trends with 7-day moving average, category and region breakdowns, top 10 and bottom 10 products, and volume-vs-revenue comparisons.
5. **Customer Insights & RFM Segmentation**: Purchase frequency distribution, top customers with cumulative Pareto share, and quintile-scored RFM segments (*Champions*, *Loyal Customers*, *Potential Loyalists*, *At Risk*, *Hibernating*).
6. **Global Dynamic Filters**: Date range, Product Category, Region, and Customer Segment filters dynamically recalculate every KPI, chart, table, and insight.
7. **Automated Business Insights**: Generates observations strictly from observed values (top category, peak month, top region, leading RFM segment, declining SKUs, and discount impact).
8. **SQL-Ready Structure & Exports**: Built-in SQLite schema (`retailiq/schema.sql`), SQL view verification, and downloads for cleaned CSV, summary CSV, Markdown executive report, and standalone HTML charts.

## Installation & Local Execution

```bash
pip install -r requirements.txt
streamlit run app.py
```

## Dataset Schema

Uploaded CSV files must include the following columns (header matching is whitespace- and case-tolerant):

| Column | Type | Description |
| :--- | :--- | :--- |
| `Order ID` | String | Unique order identifier |
| `Order Date` | Date | Transaction date (`YYYY-MM-DD` or `MM/DD/YYYY`) |
| `Customer ID` | String | Unique customer identifier |
| `Product ID` | String | SKU / product identifier |
| `Product Name` | String | Human-readable product title |
| `Category` | String | Product category |
| `Region` | String | Sales region |
| `Quantity` | Integer | Units purchased (`> 0`) |
| `Unit Price` | Float | Unit list price (`>= 0`) |
| `Discount` | Float | Fractional discount (`0.0` to `1.0`) or percentage (`0` to `100`) |

> **Note on Sample Data**: `data/sample_retail_sales.csv` contains synthetic demonstration data including intentional duplicate rows and missing fields to demonstrate the cleaning pipeline.

## Screenshots

- **Executive Overview**: Dynamic KPI cards, monthly revenue trajectory, category share breakdown, and automated insights.
- **Customer RFM View**: Segment revenue contribution chart, purchase frequency histogram, and top-customer Pareto table.
- **Data Cleaning Audit**: Raw vs. cleaned dataset comparison and step-by-step transformation summary.
