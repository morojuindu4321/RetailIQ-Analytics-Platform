-- RetailIQ SQL-Ready Relational Schema (SQLite / ANSI SQL Compatible)

CREATE TABLE IF NOT EXISTS retail_orders (
    line_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    order_date DATE NOT NULL,
    order_month TEXT NOT NULL,
    customer_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    category TEXT NOT NULL,
    region TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL CHECK (unit_price >= 0),
    discount REAL NOT NULL CHECK (discount >= 0 AND discount <= 1),
    gross_amount REAL NOT NULL,
    discount_amount REAL NOT NULL,
    net_revenue REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_date ON retail_orders (order_date);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON retail_orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_category ON retail_orders (category);
CREATE INDEX IF NOT EXISTS idx_orders_region ON retail_orders (region);
CREATE INDEX IF NOT EXISTS idx_orders_product ON retail_orders (product_id);

CREATE VIEW IF NOT EXISTS v_monthly_revenue AS
SELECT
    order_month,
    COUNT(DISTINCT order_id) AS total_orders,
    COUNT(DISTINCT customer_id) AS active_customers,
    SUM(quantity) AS total_quantity,
    ROUND(SUM(net_revenue), 2) AS total_revenue
FROM retail_orders
GROUP BY order_month
ORDER BY order_month;

CREATE VIEW IF NOT EXISTS v_category_performance AS
SELECT
    category,
    COUNT(DISTINCT order_id) AS total_orders,
    SUM(quantity) AS total_quantity,
    ROUND(SUM(net_revenue), 2) AS total_revenue,
    ROUND(AVG(discount) * 100.0, 2) AS avg_discount_pct
FROM retail_orders
GROUP BY category
ORDER BY total_revenue DESC;

CREATE VIEW IF NOT EXISTS v_region_performance AS
SELECT
    region,
    COUNT(DISTINCT order_id) AS total_orders,
    COUNT(DISTINCT customer_id) AS total_customers,
    SUM(quantity) AS total_quantity,
    ROUND(SUM(net_revenue), 2) AS total_revenue
FROM retail_orders
GROUP BY region
ORDER BY total_revenue DESC;
