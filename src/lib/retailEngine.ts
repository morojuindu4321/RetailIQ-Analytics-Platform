import {
  BusinessInsight,
  BusinessKPIs,
  CategoryMetric,
  CleanedRecord,
  CleaningOptions,
  CleaningSummary,
  CustomerRFM,
  DailyPoint,
  DatasetInspection,
  DiscountSensitivityKPIs,
  DiscountTierLabel,
  DiscountTierMetric,
  FrequencyBucket,
  MonthlyPoint,
  ProductMetric,
  RawRow,
  RegionMetric,
  REQUIRED_COLUMNS,
  RFMSegment,
  SegmentSummary,
} from './types';

function normalizeHeader(col: string): string {
  return col.replace(/^\uFEFF/, '').trim().replace(/\s+/g, ' ');
}

function canonicalHeaderMap(headers: string[]): Record<string, string> {
  const lookup = new Map<string, string>();
  for (const req of REQUIRED_COLUMNS) {
    lookup.set(req.toLowerCase().replace(/_/g, ' '), req);
  }
  const map: Record<string, string> = {};
  for (const h of headers) {
    const cleaned = normalizeHeader(h);
    const key = cleaned.toLowerCase().replace(/_/g, ' ');
    map[h] = lookup.get(key) ?? cleaned;
  }
  return map;
}

/**
 * RFC-4180 compliant CSV parser handling quoted commas, escaped quotes, and CRLF/LF.
 */
export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        records.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        records.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  const nonEmptyRecords = records.filter(
    (r) => !(r.length === 1 && r[0].trim() === '')
  );
  if (nonEmptyRecords.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmptyRecords[0];
  const rows = nonEmptyRecords.slice(1);
  return { headers, rows };
}

export function inspectCsvData(csvText: string): {
  rawRows: RawRow[];
  inspection: DatasetInspection;
} {
  if (!csvText || !csvText.trim()) {
    return {
      rawRows: [],
      inspection: {
        isValid: false,
        errorMessage: 'The uploaded CSV file is empty.',
        rowCount: 0,
        columnCount: 0,
        columns: [],
        missingColumns: [...REQUIRED_COLUMNS],
        missingValuesByColumn: {},
        totalMissingValues: 0,
        duplicateRows: 0,
      },
    };
  }

  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0) {
    return {
      rawRows: [],
      inspection: {
        isValid: false,
        errorMessage: 'No header columns were detected in the CSV file.',
        rowCount: 0,
        columnCount: 0,
        columns: [],
        missingColumns: [...REQUIRED_COLUMNS],
        missingValuesByColumn: {},
        totalMissingValues: 0,
        duplicateRows: 0,
      },
    };
  }

  const hMap = canonicalHeaderMap(headers);
  const canonicalHeaders = headers.map((h) => hMap[h]);
  const missingColumns = REQUIRED_COLUMNS.filter(
    (req) => !canonicalHeaders.includes(req)
  );

  const missingValuesByColumn: Record<string, number> = {};
  for (const col of canonicalHeaders) {
    missingValuesByColumn[col] = 0;
  }

  const rawRows: RawRow[] = [];
  const seenSignatures = new Set<string>();
  let duplicateRows = 0;

  for (const rawCells of rows) {
    const record: RawRow = {};
    const sigParts: string[] = [];
    for (let idx = 0; idx < canonicalHeaders.length; idx++) {
      const colName = canonicalHeaders[idx];
      const val = (rawCells[idx] ?? '').trim();
      record[colName] = val;
      if (val === '' || val.toLowerCase() === 'null' || val.toLowerCase() === 'nan') {
        missingValuesByColumn[colName] = (missingValuesByColumn[colName] ?? 0) + 1;
      }
      sigParts.push(val);
    }
    const sig = sigParts.join('\u0001');
    if (seenSignatures.has(sig)) {
      duplicateRows++;
    } else {
      seenSignatures.add(sig);
    }
    rawRows.push(record);
  }

  const totalMissingValues = Object.values(missingValuesByColumn).reduce(
    (acc, n) => acc + n,
    0
  );

  if (missingColumns.length > 0) {
    return {
      rawRows,
      inspection: {
        isValid: false,
        errorMessage: `Missing required columns: ${missingColumns.join(', ')}`,
        rowCount: rawRows.length,
        columnCount: canonicalHeaders.length,
        columns: canonicalHeaders,
        missingColumns,
        missingValuesByColumn,
        totalMissingValues,
        duplicateRows,
      },
    };
  }

  if (rawRows.length === 0) {
    return {
      rawRows: [],
      inspection: {
        isValid: false,
        errorMessage: 'The CSV contains valid headers but 0 data rows.',
        rowCount: 0,
        columnCount: canonicalHeaders.length,
        columns: canonicalHeaders,
        missingColumns: [],
        missingValuesByColumn,
        totalMissingValues: 0,
        duplicateRows: 0,
      },
    };
  }

  return {
    rawRows,
    inspection: {
      isValid: true,
      errorMessage: null,
      rowCount: rawRows.length,
      columnCount: canonicalHeaders.length,
      columns: canonicalHeaders,
      missingColumns: [],
      missingValuesByColumn,
      totalMissingValues,
      duplicateRows,
    },
  };
}

function parseFlexibleDate(value: string): { iso: string; ms: number } | null {
  const s = value.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return { iso: `${y}-${mm}-${dd}`, ms: dt.getTime() };
    }
    return null;
  }

  // MM/DD/YYYY or MM-DD-YYYY
  const usMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (usMatch) {
    const a = Number(usMatch[1]);
    const b = Number(usMatch[2]);
    const y = Number(usMatch[3]);
    const m = a > 12 ? b : a;
    const d = a > 12 ? a : b;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      const mm = String(m).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      return { iso: `${y}-${mm}-${dd}`, ms: dt.getTime() };
    }
    return null;
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    return {
      iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      ms: Date.UTC(y, m - 1, d),
    };
  }
  return null;
}

function parseNumeric(val: string): number | null {
  const cleaned = val.replace(/[$,%\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isBlank(val: string | undefined): boolean {
  if (!val) return true;
  const t = val.trim().toLowerCase();
  return t === '' || t === 'nan' || t === 'null' || t === 'none';
}

export function cleanRetailData(
  rawRows: RawRow[],
  options: CleaningOptions
): { cleaned: CleanedRecord[]; summary: CleaningSummary } {
  const originalRows = rawRows.length;
  const operations: string[] = [
    'Trimmed whitespace and normalized blank tokens across text fields.',
  ];

  // Build product name lookup for missing name inference
  const productLookup = new Map<string, string>();
  for (const r of rawRows) {
    const pid = (r['Product ID'] ?? '').trim();
    const pname = (r['Product Name'] ?? '').trim();
    if (pid && !isBlank(pname) && !productLookup.has(pid)) {
      productLookup.set(pid, pname);
    }
  }

  // 1. Duplicate detection & removal on copy
  const seen = new Set<string>();
  let duplicatesDetected = 0;
  let duplicatesRemoved = 0;
  const workingRows: RawRow[] = [];

  for (const row of rawRows) {
    const copy: RawRow = {};
    const sigParts: string[] = [];
    for (const k of Object.keys(row)) {
      const v = (row[k] ?? '').trim();
      copy[k] = v;
      sigParts.push(v);
    }
    const sig = sigParts.join('\u0001');
    if (seen.has(sig)) {
      duplicatesDetected++;
      if (options.removeDuplicates) {
        duplicatesRemoved++;
        continue;
      }
    } else {
      seen.add(sig);
    }
    workingRows.push(copy);
  }

  if (duplicatesRemoved > 0) {
    operations.push(`Removed ${duplicatesRemoved} exact duplicate record(s).`);
  }

  let missingKeysRemoved = 0;
  let invalidDatesRemoved = 0;
  let invalidNumericRowsRemoved = 0;
  let discountsImputed = 0;
  let discountsNormalizedFromPct = 0;
  let dimensionsImputed = 0;

  const cleaned: CleanedRecord[] = [];

  for (const row of workingRows) {
    const orderId = row['Order ID'];
    const customerId = row['Customer ID'];
    const productId = row['Product ID'];

    if (isBlank(orderId) || isBlank(customerId) || isBlank(productId)) {
      missingKeysRemoved++;
      continue;
    }

    const parsedDate = parseFlexibleDate(row['Order Date'] ?? '');
    if (!parsedDate) {
      invalidDatesRemoved++;
      continue;
    }

    const qty = parseNumeric(row['Quantity'] ?? '');
    const unitPrice = parseNumeric(row['Unit Price'] ?? '');
    let discount = parseNumeric(row['Discount'] ?? '');

    if (discount === null && options.imputeMissingDiscount) {
      discount = 0;
      discountsImputed++;
    }

    if (discount !== null && discount > 1 && discount <= 100) {
      discount = discount / 100;
      discountsNormalizedFromPct++;
    }

    if (
      qty === null ||
      unitPrice === null ||
      discount === null ||
      qty <= 0 ||
      unitPrice < 0 ||
      discount < 0 ||
      discount > 1
    ) {
      invalidNumericRowsRemoved++;
      continue;
    }

    let productName = row['Product Name'] ?? '';
    let category = row['Category'] ?? '';
    let region = row['Region'] ?? '';

    if (options.imputeMissingDimensions) {
      if (isBlank(productName)) {
        productName = productLookup.get(productId) ?? 'Unknown Product';
        dimensionsImputed++;
      }
      if (isBlank(category)) {
        category = 'Uncategorized';
        dimensionsImputed++;
      }
      if (isBlank(region)) {
        region = 'Unspecified';
        dimensionsImputed++;
      }
    } else {
      if (isBlank(productName) || isBlank(category) || isBlank(region)) {
        dimensionsImputed++;
      }
    }

    const roundedQty = Math.round(qty);
    const roundedPrice = Math.round(unitPrice * 100) / 100;
    const roundedDisc = Math.round(discount * 10000) / 10000;
    const grossAmount = Math.round(roundedQty * roundedPrice * 100) / 100;
    const discountAmount = Math.round(grossAmount * roundedDisc * 100) / 100;
    const netRevenue = Math.round((grossAmount - discountAmount) * 100) / 100;

    cleaned.push({
      orderId,
      orderDate: parsedDate.iso,
      orderDateMs: parsedDate.ms,
      orderMonth: parsedDate.iso.slice(0, 7),
      customerId,
      productId,
      productName,
      category,
      region,
      quantity: roundedQty,
      unitPrice: roundedPrice,
      discount: roundedDisc,
      grossAmount,
      discountAmount,
      netRevenue,
    });
  }

  if (missingKeysRemoved > 0) {
    operations.push(
      `Dropped ${missingKeysRemoved} row(s) missing critical keys (Order ID, Customer ID, or Product ID).`
    );
  }
  if (dimensionsImputed > 0 && options.imputeMissingDimensions) {
    operations.push(
      `Imputed ${dimensionsImputed} missing descriptive field(s) (Product Name, Category, Region).`
    );
  }
  if (invalidDatesRemoved > 0) {
    operations.push(
      `Removed ${invalidDatesRemoved} row(s) with unparseable Order Date values.`
    );
  } else {
    operations.push('Parsed all Order Date values into standardized ISO-8601 dates.');
  }
  if (discountsImputed > 0) {
    operations.push(`Imputed ${discountsImputed} missing Discount value(s) with 0.00.`);
  }
  if (discountsNormalizedFromPct > 0) {
    operations.push(
      `Normalized ${discountsNormalizedFromPct} percentage-scale discount(s) to decimal (0–1).`
    );
  }
  if (invalidNumericRowsRemoved > 0) {
    operations.push(
      `Removed ${invalidNumericRowsRemoved} row(s) with invalid or out-of-range numeric values.`
    );
  }

  cleaned.sort((a, b) =>
    a.orderDateMs !== b.orderDateMs
      ? a.orderDateMs - b.orderDateMs
      : a.orderId.localeCompare(b.orderId)
  );
  operations.push(
    'Computed Gross Amount, Discount Amount, Net Revenue, and Order Month columns.'
  );

  return {
    cleaned,
    summary: {
      originalRows,
      cleanedRows: cleaned.length,
      rowsRemoved: originalRows - cleaned.length,
      duplicatesDetected,
      duplicatesRemoved,
      invalidDatesRemoved,
      invalidNumericRowsRemoved,
      missingKeysRemoved,
      discountsImputed,
      discountsNormalizedFromPct,
      dimensionsImputed,
      operations,
    },
  };
}

export function computeKpis(records: CleanedRecord[]): BusinessKPIs {
  if (records.length === 0) {
    return {
      totalRevenue: 0,
      totalOrders: 0,
      totalQuantitySold: 0,
      averageOrderValue: 0,
      totalCustomers: 0,
      averageRevenuePerCustomer: 0,
    };
  }

  let totalRevenue = 0;
  let totalQuantitySold = 0;
  const orders = new Set<string>();
  const customers = new Set<string>();

  for (const r of records) {
    totalRevenue += r.netRevenue;
    totalQuantitySold += r.quantity;
    orders.add(r.orderId);
    customers.add(r.customerId);
  }

  const totalOrders = orders.size;
  const totalCustomers = customers.size;
  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalOrders,
    totalQuantitySold,
    averageOrderValue:
      totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0,
    totalCustomers,
    averageRevenuePerCustomer:
      totalCustomers > 0
        ? Math.round((totalRevenue / totalCustomers) * 100) / 100
        : 0,
  };
}

export function computeMonthlyTrend(records: CleanedRecord[]): MonthlyPoint[] {
  const map = new Map<
    string,
    { revenue: number; orders: Set<string>; quantity: number }
  >();

  for (const r of records) {
    let entry = map.get(r.orderMonth);
    if (!entry) {
      entry = { revenue: 0, orders: new Set(), quantity: 0 };
      map.set(r.orderMonth, entry);
    }
    entry.revenue += r.netRevenue;
    entry.orders.add(r.orderId);
    entry.quantity += r.quantity;
  }

  const sortedMonths = Array.from(map.keys()).sort();
  return sortedMonths.map((month, idx) => {
    const cur = map.get(month)!;
    const rev = Math.round(cur.revenue * 100) / 100;
    let momChangePct: number | null = null;
    if (idx > 0) {
      const prevRev = map.get(sortedMonths[idx - 1])!.revenue;
      if (prevRev > 0) {
        momChangePct = Math.round(((rev - prevRev) / prevRev) * 1000) / 10;
      }
    }
    return {
      month,
      revenue: rev,
      orders: cur.orders.size,
      quantity: cur.quantity,
      momChangePct,
    };
  });
}

export function computeDailyTrend(records: CleanedRecord[]): DailyPoint[] {
  const map = new Map<
    string,
    { revenue: number; orders: Set<string>; quantity: number }
  >();

  for (const r of records) {
    let entry = map.get(r.orderDate);
    if (!entry) {
      entry = { revenue: 0, orders: new Set(), quantity: 0 };
      map.set(r.orderDate, entry);
    }
    entry.revenue += r.netRevenue;
    entry.orders.add(r.orderId);
    entry.quantity += r.quantity;
  }

  const sortedDays = Array.from(map.keys()).sort();
  const revenues: number[] = [];
  return sortedDays.map((day, idx) => {
    const cur = map.get(day)!;
    const rev = Math.round(cur.revenue * 100) / 100;
    revenues.push(rev);
    const windowStart = Math.max(0, idx - 6);
    const slice = revenues.slice(windowStart, idx + 1);
    const avg =
      Math.round((slice.reduce((a, b) => a + b, 0) / slice.length) * 100) / 100;
    return {
      day,
      revenue: rev,
      orders: cur.orders.size,
      quantity: cur.quantity,
      rolling7dAvg: avg,
    };
  });
}

export function computeCategoryMetrics(records: CleanedRecord[]): CategoryMetric[] {
  const map = new Map<
    string,
    { revenue: number; quantity: number; orders: Set<string> }
  >();
  let total = 0;

  for (const r of records) {
    total += r.netRevenue;
    let entry = map.get(r.category);
    if (!entry) {
      entry = { revenue: 0, quantity: 0, orders: new Set() };
      map.set(r.category, entry);
    }
    entry.revenue += r.netRevenue;
    entry.quantity += r.quantity;
    entry.orders.add(r.orderId);
  }

  return Array.from(map.entries())
    .map(([category, v]) => ({
      category,
      revenue: Math.round(v.revenue * 100) / 100,
      quantity: v.quantity,
      orders: v.orders.size,
      revenueSharePct: total > 0 ? Math.round((v.revenue / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

export function computeRegionMetrics(records: CleanedRecord[]): RegionMetric[] {
  const map = new Map<
    string,
    { revenue: number; quantity: number; orders: Set<string>; customers: Set<string> }
  >();
  let total = 0;

  for (const r of records) {
    total += r.netRevenue;
    let entry = map.get(r.region);
    if (!entry) {
      entry = { revenue: 0, quantity: 0, orders: new Set(), customers: new Set() };
      map.set(r.region, entry);
    }
    entry.revenue += r.netRevenue;
    entry.quantity += r.quantity;
    entry.orders.add(r.orderId);
    entry.customers.add(r.customerId);
  }

  return Array.from(map.entries())
    .map(([region, v]) => ({
      region,
      revenue: Math.round(v.revenue * 100) / 100,
      orders: v.orders.size,
      customers: v.customers.size,
      quantity: v.quantity,
      revenueSharePct: total > 0 ? Math.round((v.revenue / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

export function computeProductMetrics(records: CleanedRecord[]): ProductMetric[] {
  const map = new Map<
    string,
    {
      productId: string;
      productName: string;
      category: string;
      revenue: number;
      quantity: number;
      orders: Set<string>;
      priceSum: number;
      discountSum: number;
      count: number;
    }
  >();
  let total = 0;

  for (const r of records) {
    total += r.netRevenue;
    const key = `${r.productId}::${r.productName}::${r.category}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        productId: r.productId,
        productName: r.productName,
        category: r.category,
        revenue: 0,
        quantity: 0,
        orders: new Set(),
        priceSum: 0,
        discountSum: 0,
        count: 0,
      };
      map.set(key, entry);
    }
    entry.revenue += r.netRevenue;
    entry.quantity += r.quantity;
    entry.orders.add(r.orderId);
    entry.priceSum += r.unitPrice;
    entry.discountSum += r.discount;
    entry.count++;
  }

  return Array.from(map.values())
    .map((v) => ({
      productId: v.productId,
      productName: v.productName,
      category: v.category,
      revenue: Math.round(v.revenue * 100) / 100,
      quantity: v.quantity,
      orders: v.orders.size,
      avgUnitPrice: Math.round((v.priceSum / v.count) * 100) / 100,
      avgDiscountPct: Math.round((v.discountSum / v.count) * 1000) / 10,
      revenueSharePct: total > 0 ? Math.round((v.revenue / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

const DISCOUNT_TIERS: DiscountTierLabel[] = [
  '0%',
  '1%–10%',
  '11%–20%',
  '21%–30%',
  '30%+',
];

function classifyDiscountTier(discount: number): DiscountTierLabel {
  if (discount <= 0) return '0%';
  if (discount <= 0.1) return '1%–10%';
  if (discount <= 0.2) return '11%–20%';
  if (discount <= 0.3) return '21%–30%';
  return '30%+';
}

export function computeDiscountSensitivity(records: CleanedRecord[]): {
  tiers: DiscountTierMetric[];
  kpis: DiscountSensitivityKPIs;
} {
  const buckets = new Map<
    DiscountTierLabel,
    {
      netRevenue: number;
      grossAmount: number;
      discountGiven: number;
      quantity: number;
      orders: Set<string>;
    }
  >();
  for (const t of DISCOUNT_TIERS) {
    buckets.set(t, {
      netRevenue: 0,
      grossAmount: 0,
      discountGiven: 0,
      quantity: 0,
      orders: new Set(),
    });
  }

  let totalNet = 0;
  let totalGross = 0;
  let totalDisc = 0;
  let totalQty = 0;
  const allOrders = new Set<string>();
  const discountedOrderIds = new Set<string>();

  for (const r of records) {
    const tier = classifyDiscountTier(r.discount);
    const b = buckets.get(tier)!;
    b.netRevenue += r.netRevenue;
    b.grossAmount += r.grossAmount;
    b.discountGiven += r.discountAmount;
    b.quantity += r.quantity;
    b.orders.add(r.orderId);

    totalNet += r.netRevenue;
    totalGross += r.grossAmount;
    totalDisc += r.discountAmount;
    totalQty += r.quantity;
    allOrders.add(r.orderId);
    if (r.discount > 0) discountedOrderIds.add(r.orderId);
  }

  const tiers: DiscountTierMetric[] = DISCOUNT_TIERS.map((tier) => {
    const b = buckets.get(tier)!;
    const net = Math.round(b.netRevenue * 100) / 100;
    return {
      tier,
      netRevenue: net,
      grossAmount: Math.round(b.grossAmount * 100) / 100,
      discountGiven: Math.round(b.discountGiven * 100) / 100,
      quantity: b.quantity,
      orders: b.orders.size,
      revenueSharePct:
        totalNet > 0 ? Math.round((b.netRevenue / totalNet) * 1000) / 10 : 0,
      volumeSharePct:
        totalQty > 0 ? Math.round((b.quantity / totalQty) * 1000) / 10 : 0,
    };
  });

  const fullPrice = tiers[0];
  const topRevTier = tiers.reduce((best, cur) =>
    cur.netRevenue > best.netRevenue ? cur : best
  );
  const topVolTier = tiers.reduce((best, cur) =>
    cur.quantity > best.quantity ? cur : best
  );

  return {
    tiers,
    kpis: {
      effectiveDiscountRatePct:
        totalGross > 0 ? Math.round((totalDisc / totalGross) * 10000) / 100 : 0,
      totalDiscountGiven: Math.round(totalDisc * 100) / 100,
      fullPriceRevenue: fullPrice.netRevenue,
      fullPriceRevenueSharePct: fullPrice.revenueSharePct,
      discountedOrders: discountedOrderIds.size,
      totalOrders: allOrders.size,
      discountedOrderSharePct:
        allOrders.size > 0
          ? Math.round((discountedOrderIds.size / allOrders.size) * 1000) / 10
          : 0,
      topRevenueTier: topRevTier.tier,
      topRevenueTierAmount: topRevTier.netRevenue,
      topVolumeTier: topVolTier.tier,
      topVolumeTierUnits: topVolTier.quantity,
    },
  };
}

function assignQuintileScores(values: number[], reverse = false): number[] {
  const n = values.length;
  if (n === 0) return [];
  const uniqueCount = new Set(values).size;
  if (uniqueCount === 1) return values.map(() => 3);

  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const scores = new Array<number>(n);
  const bins = Math.min(5, n);
  for (let rank = 0; rank < n; rank++) {
    const bin = Math.min(bins, Math.floor((rank * bins) / n) + 1);
    const score = reverse ? bins + 1 - bin : bin;
    scores[indexed[rank].i] = score;
  }
  return scores;
}

function labelSegment(r: number, f: number, m: number): RFMSegment {
  if (r >= 4 && f >= 4 && m >= 4) return 'Champions';
  if (f >= 3 && m >= 3 && r >= 3) return 'Loyal Customers';
  if (r >= 4 && (f <= 3 || m <= 3)) return 'Potential Loyalists';
  if (r <= 2 && (f >= 3 || m >= 3)) return 'At Risk';
  return 'Hibernating';
}

export function computeRfmAnalysis(records: CleanedRecord[]): {
  customers: CustomerRFM[];
  segments: SegmentSummary[];
  frequencyDistribution: FrequencyBucket[];
} {
  if (records.length === 0) {
    return { customers: [], segments: [], frequencyDistribution: [] };
  }

  let maxDateMs = records[0].orderDateMs;
  const custMap = new Map<
    string,
    { lastMs: number; orders: Set<string>; monetary: number }
  >();

  for (const r of records) {
    if (r.orderDateMs > maxDateMs) maxDateMs = r.orderDateMs;
    let entry = custMap.get(r.customerId);
    if (!entry) {
      entry = { lastMs: r.orderDateMs, orders: new Set(), monetary: 0 };
      custMap.set(r.customerId, entry);
    }
    if (r.orderDateMs > entry.lastMs) entry.lastMs = r.orderDateMs;
    entry.orders.add(r.orderId);
    entry.monetary += r.netRevenue;
  }

  const refMs = maxDateMs + 86_400_000;
  const rawList = Array.from(custMap.entries()).map(([customerId, v]) => ({
    customerId,
    recencyDays: Math.max(1, Math.round((refMs - v.lastMs) / 86_400_000)),
    frequency: v.orders.size,
    monetary: Math.round(v.monetary * 100) / 100,
  }));

  const rScores = assignQuintileScores(
    rawList.map((c) => c.recencyDays),
    true
  );
  const fScores = assignQuintileScores(
    rawList.map((c) => c.frequency),
    false
  );
  const mScores = assignQuintileScores(
    rawList.map((c) => c.monetary),
    false
  );

  const totalRev = rawList.reduce((acc, c) => acc + c.monetary, 0);

  const scored: CustomerRFM[] = rawList
    .map((c, idx) => {
      const r = rScores[idx];
      const f = fScores[idx];
      const m = mScores[idx];
      return {
        ...c,
        rScore: r,
        fScore: f,
        mScore: m,
        rfmScore: `${r}${f}${m}`,
        segment: labelSegment(r, f, m),
        revenueSharePct:
          totalRev > 0 ? Math.round((c.monetary / totalRev) * 1000) / 10 : 0,
        cumulativeSharePct: 0,
      };
    })
    .sort((a, b) => b.monetary - a.monetary);

  let running = 0;
  for (const c of scored) {
    running += c.monetary;
    c.cumulativeSharePct =
      totalRev > 0 ? Math.round((running / totalRev) * 1000) / 10 : 0;
  }

  // Segment summary
  const segMap = new Map<
    RFMSegment,
    { count: number; rev: number; freqSum: number; recSum: number }
  >();
  for (const c of scored) {
    let entry = segMap.get(c.segment);
    if (!entry) {
      entry = { count: 0, rev: 0, freqSum: 0, recSum: 0 };
      segMap.set(c.segment, entry);
    }
    entry.count++;
    entry.rev += c.monetary;
    entry.freqSum += c.frequency;
    entry.recSum += c.recencyDays;
  }

  const totalCust = scored.length;
  const segments: SegmentSummary[] = Array.from(segMap.entries())
    .map(([segment, s]) => ({
      segment,
      customers: s.count,
      customerSharePct:
        totalCust > 0 ? Math.round((s.count / totalCust) * 1000) / 10 : 0,
      totalRevenue: Math.round(s.rev * 100) / 100,
      revenueSharePct:
        totalRev > 0 ? Math.round((s.rev / totalRev) * 1000) / 10 : 0,
      avgMonetary: Math.round((s.rev / s.count) * 100) / 100,
      avgFrequency: Math.round((s.freqSum / s.count) * 100) / 100,
      avgRecencyDays: Math.round((s.recSum / s.count) * 10) / 10,
    }))
    .sort((a, b) => b.totalRevenue - a.totalRevenue);

  // Purchase frequency histogram
  const freqMap = new Map<number, number>();
  for (const c of scored) {
    freqMap.set(c.frequency, (freqMap.get(c.frequency) ?? 0) + 1);
  }
  const frequencyDistribution: FrequencyBucket[] = Array.from(freqMap.entries())
    .map(([orderCount, customerCount]) => ({ orderCount, customerCount }))
    .sort((a, b) => a.orderCount - b.orderCount);

  return { customers: scored, segments, frequencyDistribution };
}

export function generateBusinessInsights(
  records: CleanedRecord[],
  segments: SegmentSummary[]
): BusinessInsight[] {
  if (records.length === 0) {
    return [
      {
        title: 'No Matching Records',
        metricHighlight: '0 rows',
        narrative:
          'Active filter selections return zero transactions. Widen the date range or dimension filters to inspect insights.',
        category: 'Data Coverage',
      },
    ];
  }

  const insights: BusinessInsight[] = [];
  const totalRevenue = records.reduce((s, r) => s + r.netRevenue, 0);

  // 1. Best-performing category
  const cats = computeCategoryMetrics(records);
  if (cats.length > 0) {
    const top = cats[0];
    insights.push({
      title: 'Best-Performing Category',
      metricHighlight: `${top.category} ($${top.revenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
      narrative: `${top.category} leads all product categories with $${top.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} in net revenue (${top.revenueSharePct.toFixed(1)}% share) across ${top.orders.toLocaleString()} orders and ${top.quantity.toLocaleString()} units sold.`,
      category: 'Category Performance',
    });
  }

  // 2. Highest revenue month
  const monthly = computeMonthlyTrend(records);
  if (monthly.length > 0) {
    const peak = monthly.reduce((best, cur) =>
      cur.revenue > best.revenue ? cur : best
    );
    const avgMonthly =
      monthly.reduce((s, m) => s + m.revenue, 0) / monthly.length;
    const liftPct =
      avgMonthly > 0 ? ((peak.revenue - avgMonthly) / avgMonthly) * 100 : 0;
    insights.push({
      title: 'Highest Revenue Month',
      metricHighlight: `${peak.month} ($${peak.revenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`,
      narrative: `${peak.month} recorded peak monthly revenue of $${peak.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} across ${peak.orders.toLocaleString()} orders, outperforming the period monthly average ($${avgMonthly.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) by ${liftPct >= 0 ? '+' : ''}${liftPct.toFixed(1)}%.`,
      category: 'Seasonality',
    });
  }

  // 3. Top-performing region
  const regs = computeRegionMetrics(records);
  if (regs.length > 0) {
    const top = regs[0];
    insights.push({
      title: 'Top-Performing Region',
      metricHighlight: `${top.region} (${top.revenueSharePct.toFixed(1)}% share)`,
      narrative: `${top.region} generated $${top.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} from ${top.customers.toLocaleString()} unique customers and ${top.orders.toLocaleString()} orders, accounting for ${top.revenueSharePct.toFixed(1)}% of active revenue.`,
      category: 'Regional Performance',
    });
  }

  // 4. Customer segments contributing most revenue
  if (segments.length > 0) {
    const top = segments[0];
    insights.push({
      title: 'Primary Revenue Customer Segment',
      metricHighlight: `${top.segment} (${top.revenueSharePct.toFixed(1)}%)`,
      narrative: `The ${top.segment} segment (${top.customers.toLocaleString()} customers, ${top.customerSharePct.toFixed(1)}% of customer base) contributed $${top.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} (${top.revenueSharePct.toFixed(1)}% of total revenue), averaging $${top.avgMonetary.toLocaleString('en-US', { minimumFractionDigits: 2 })} per customer.`,
      category: 'Customer Segmentation',
    });
  }

  // 5. Products with declining sales (H2 vs H1 of filtered date window)
  const minMs = records[0].orderDateMs;
  const maxMs = records[records.length - 1].orderDateMs;
  const spanDays = Math.round((maxMs - minMs) / 86_400_000);
  if (spanDays >= 14) {
    const midMs = minMs + Math.floor((maxMs - minMs) / 2);
    const midIso = new Date(midMs).toISOString().slice(0, 10);
    const prodPeriod = new Map<
      string,
      { name: string; h1: number; h2: number }
    >();
    for (const r of records) {
      let entry = prodPeriod.get(r.productId);
      if (!entry) {
        entry = { name: r.productName, h1: 0, h2: 0 };
        prodPeriod.set(r.productId, entry);
      }
      if (r.orderDateMs <= midMs) {
        entry.h1 += r.netRevenue;
      } else {
        entry.h2 += r.netRevenue;
      }
    }
    const declining = Array.from(prodPeriod.values())
      .filter((p) => p.h1 > 0 && p.h2 < p.h1)
      .map((p) => ({
        ...p,
        delta: p.h2 - p.h1,
        pct: ((p.h2 - p.h1) / p.h1) * 100,
      }))
      .sort((a, b) => a.delta - b.delta);

    if (declining.length > 0) {
      const topDecliners = declining
        .slice(0, 3)
        .map(
          (d) =>
            `${d.name} (${d.pct.toFixed(1)}%, $${Math.round(d.h1).toLocaleString()} to $${Math.round(d.h2).toLocaleString()})`
        )
        .join('; ');
      insights.push({
        title: 'Products with Declining Sales',
        metricHighlight: `${declining.length} declining SKU(s)`,
        narrative: `Comparing the second half of the active window (after ${midIso}) against the first half, ${declining.length} product(s) recorded lower revenue. Largest drops: ${topDecliners}.`,
        category: 'Product Risk',
      });
    } else {
      insights.push({
        title: 'Products with Declining Sales',
        metricHighlight: '0 declining SKUs',
        narrative: `No products experienced a revenue decline between the first and second halves of the active period (split at ${midIso}).`,
        category: 'Product Risk',
      });
    }
  } else {
    insights.push({
      title: 'Period-over-Period Product Trend',
      metricHighlight: `${spanDays}-day span`,
      narrative:
        'At least 14 days of transaction history are required to compare first-half vs. second-half product revenue momentum.',
      category: 'Product Risk',
    });
  }

  // 6. Discount impact
  let discountedLines = 0;
  let grossTotal = 0;
  let discountTotal = 0;
  for (const r of records) {
    if (r.discount > 0) discountedLines++;
    grossTotal += r.grossAmount;
    discountTotal += r.discountAmount;
  }
  const effRate = grossTotal > 0 ? (discountTotal / grossTotal) * 100 : 0;
  insights.push({
    title: 'Promotional Discount Impact',
    metricHighlight: `${effRate.toFixed(1)}% effective rate`,
    narrative: `${discountedLines.toLocaleString()} of ${records.length.toLocaleString()} line items (${((discountedLines / records.length) * 100).toFixed(1)}%) applied a discount, reducing gross sales ($${grossTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}) by $${discountTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} to $${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} net revenue.`,
    category: 'Pricing & Margin',
  });

  return insights;
}

export function buildCleanedCsvExport(records: CleanedRecord[]): string {
  const header = [
    'Order ID',
    'Order Date',
    'Order Month',
    'Customer ID',
    'Customer Segment',
    'Product ID',
    'Product Name',
    'Category',
    'Region',
    'Quantity',
    'Unit Price',
    'Discount',
    'Gross Amount',
    'Discount Amount',
    'Net Revenue',
  ];
  const esc = (v: string | number) => {
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const lines = [header.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.orderId,
        r.orderDate,
        r.orderMonth,
        r.customerId,
        r.customerSegment ?? '',
        r.productId,
        r.productName,
        r.category,
        r.region,
        r.quantity,
        r.unitPrice.toFixed(2),
        r.discount.toFixed(4),
        r.grossAmount.toFixed(2),
        r.discountAmount.toFixed(2),
        r.netRevenue.toFixed(2),
      ]
        .map(esc)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function buildSummaryCsvExport(
  kpis: BusinessKPIs,
  categories: CategoryMetric[],
  regions: RegionMetric[],
  segments: SegmentSummary[]
): string {
  const lines = ['Section,Metric_or_Dimension,Value_1,Value_2,Value_3'];
  lines.push(`KPI,Total Revenue,${kpis.totalRevenue.toFixed(2)},,`);
  lines.push(`KPI,Total Orders,${kpis.totalOrders},,`);
  lines.push(`KPI,Total Quantity Sold,${kpis.totalQuantitySold},,`);
  lines.push(`KPI,Average Order Value,${kpis.averageOrderValue.toFixed(2)},,`);
  lines.push(`KPI,Total Customers,${kpis.totalCustomers},,`);
  lines.push(
    `KPI,Average Revenue per Customer,${kpis.averageRevenuePerCustomer.toFixed(2)},,`
  );
  for (const c of categories) {
    lines.push(
      `Category,"${c.category}",${c.revenue.toFixed(2)},${c.quantity},${c.revenueSharePct.toFixed(1)}%`
    );
  }
  for (const r of regions) {
    lines.push(
      `Region,"${r.region}",${r.revenue.toFixed(2)},${r.orders},${r.revenueSharePct.toFixed(1)}%`
    );
  }
  for (const s of segments) {
    lines.push(
      `RFM Segment,"${s.segment}",${s.totalRevenue.toFixed(2)},${s.customers},${s.revenueSharePct.toFixed(1)}%`
    );
  }
  return lines.join('\n');
}

export function buildMarkdownReportExport(
  kpis: BusinessKPIs,
  insights: BusinessInsight[],
  categories: CategoryMetric[],
  regions: RegionMetric[],
  segments: SegmentSummary[],
  scopeLabel: string
): string {
  const lines: string[] = [
    '# RetailIQ Analytical Summary Report',
    `- Generated: ${new Date().toISOString()}`,
    `- Active Scope: ${scopeLabel}`,
    '',
    '## Executive KPIs',
    `- **Total Revenue**: $${kpis.totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    `- **Total Orders**: ${kpis.totalOrders.toLocaleString()}`,
    `- **Total Quantity Sold**: ${kpis.totalQuantitySold.toLocaleString()}`,
    `- **Average Order Value**: $${kpis.averageOrderValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    `- **Total Customers**: ${kpis.totalCustomers.toLocaleString()}`,
    `- **Average Revenue per Customer**: $${kpis.averageRevenuePerCustomer.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    '',
    '## Automated Business Insights',
    ...insights.map(
      (i) => `- **${i.title}** (${i.metricHighlight}): ${i.narrative}`
    ),
    '',
    '## Category Performance',
    '| Category | Revenue | Orders | Quantity | Share % |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...categories.map(
      (c) =>
        `| ${c.category} | $${c.revenue.toFixed(2)} | ${c.orders} | ${c.quantity} | ${c.revenueSharePct.toFixed(1)}% |`
    ),
    '',
    '## Regional Performance',
    '| Region | Revenue | Orders | Customers | Share % |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...regions.map(
      (r) =>
        `| ${r.region} | $${r.revenue.toFixed(2)} | ${r.orders} | ${r.customers} | ${r.revenueSharePct.toFixed(1)}% |`
    ),
    '',
    '## RFM Customer Segments',
    '| Segment | Customers | Total Revenue | Avg Monetary | Share % |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...segments.map(
      (s) =>
        `| ${s.segment} | ${s.customers} | $${s.totalRevenue.toFixed(2)} | $${s.avgMonetary.toFixed(2)} | ${s.revenueSharePct.toFixed(1)}% |`
    ),
  ];
  return lines.join('\n');
}

export function buildSqliteInsertScript(
  schemaSql: string,
  records: CleanedRecord[]
): string {
  const escSql = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const inserts = records.map(
    (r) =>
      `INSERT INTO retail_orders (order_id, order_date, order_month, customer_id, product_id, product_name, category, region, quantity, unit_price, discount, gross_amount, discount_amount, net_revenue) VALUES (${escSql(r.orderId)}, ${escSql(r.orderDate)}, ${escSql(r.orderMonth)}, ${escSql(r.customerId)}, ${escSql(r.productId)}, ${escSql(r.productName)}, ${escSql(r.category)}, ${escSql(r.region)}, ${r.quantity}, ${r.unitPrice.toFixed(2)}, ${r.discount.toFixed(4)}, ${r.grossAmount.toFixed(2)}, ${r.discountAmount.toFixed(2)}, ${r.netRevenue.toFixed(2)});`
  );
  return `${schemaSql}\n\nBEGIN TRANSACTION;\nDELETE FROM retail_orders;\n${inserts.join('\n')}\nCOMMIT;\n`;
}
