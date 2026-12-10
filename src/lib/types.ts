export const REQUIRED_COLUMNS = [
  'Order ID',
  'Order Date',
  'Customer ID',
  'Product ID',
  'Product Name',
  'Category',
  'Region',
  'Quantity',
  'Unit Price',
  'Discount',
] as const;

export type RequiredColumn = (typeof REQUIRED_COLUMNS)[number];

export type RawRow = Record<string, string>;

export interface DatasetInspection {
  isValid: boolean;
  errorMessage: string | null;
  rowCount: number;
  columnCount: number;
  columns: string[];
  missingColumns: string[];
  missingValuesByColumn: Record<string, number>;
  totalMissingValues: number;
  duplicateRows: number;
}

export interface CleaningOptions {
  removeDuplicates: boolean;
  imputeMissingDiscount: boolean;
  imputeMissingDimensions: boolean;
}

export interface CleaningSummary {
  originalRows: number;
  cleanedRows: number;
  rowsRemoved: number;
  duplicatesDetected: number;
  duplicatesRemoved: number;
  invalidDatesRemoved: number;
  invalidNumericRowsRemoved: number;
  missingKeysRemoved: number;
  discountsImputed: number;
  discountsNormalizedFromPct: number;
  dimensionsImputed: number;
  operations: string[];
}

export interface CleanedRecord {
  orderId: string;
  orderDate: string; // YYYY-MM-DD
  orderDateMs: number;
  orderMonth: string; // YYYY-MM
  customerId: string;
  productId: string;
  productName: string;
  category: string;
  region: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  grossAmount: number;
  discountAmount: number;
  netRevenue: number;
  customerSegment?: RFMSegment;
}

export interface BusinessKPIs {
  totalRevenue: number;
  totalOrders: number;
  totalQuantitySold: number;
  averageOrderValue: number;
  totalCustomers: number;
  averageRevenuePerCustomer: number;
}

export interface MonthlyPoint {
  month: string;
  revenue: number;
  orders: number;
  quantity: number;
  momChangePct: number | null;
}

export interface DailyPoint {
  day: string;
  revenue: number;
  orders: number;
  quantity: number;
  rolling7dAvg: number;
}

export interface CategoryMetric {
  category: string;
  revenue: number;
  quantity: number;
  orders: number;
  revenueSharePct: number;
}

export interface RegionMetric {
  region: string;
  revenue: number;
  orders: number;
  customers: number;
  quantity: number;
  revenueSharePct: number;
}

export interface ProductMetric {
  productId: string;
  productName: string;
  category: string;
  revenue: number;
  quantity: number;
  orders: number;
  avgUnitPrice: number;
  avgDiscountPct: number;
  revenueSharePct: number;
}

export type RFMSegment =
  | 'Champions'
  | 'Loyal Customers'
  | 'Potential Loyalists'
  | 'At Risk'
  | 'Hibernating';

export interface CustomerRFM {
  customerId: string;
  recencyDays: number;
  frequency: number;
  monetary: number;
  rScore: number;
  fScore: number;
  mScore: number;
  rfmScore: string;
  segment: RFMSegment;
  revenueSharePct: number;
  cumulativeSharePct: number;
}

export interface SegmentSummary {
  segment: RFMSegment;
  customers: number;
  customerSharePct: number;
  totalRevenue: number;
  revenueSharePct: number;
  avgMonetary: number;
  avgFrequency: number;
  avgRecencyDays: number;
}

export interface FrequencyBucket {
  orderCount: number;
  customerCount: number;
}

export interface BusinessInsight {
  title: string;
  metricHighlight: string;
  narrative: string;
  category: string;
}

export interface FilterState {
  startDate: string;
  endDate: string;
  categories: string[];
  regions: string[];
  segments: RFMSegment[];
}

export type DiscountTierLabel = '0%' | '1%–10%' | '11%–20%' | '21%–30%' | '30%+';

export interface DiscountTierMetric {
  tier: DiscountTierLabel;
  netRevenue: number;
  grossAmount: number;
  discountGiven: number;
  quantity: number;
  orders: number;
  revenueSharePct: number;
  volumeSharePct: number;
}

export interface DiscountSensitivityKPIs {
  effectiveDiscountRatePct: number;
  totalDiscountGiven: number;
  fullPriceRevenue: number;
  fullPriceRevenueSharePct: number;
  discountedOrders: number;
  totalOrders: number;
  discountedOrderSharePct: number;
  topRevenueTier: DiscountTierLabel;
  topRevenueTierAmount: number;
  topVolumeTier: DiscountTierLabel;
  topVolumeTierUnits: number;
}

export type NavSection =
  | 'overview'
  | 'sales'
  | 'customers'
  | 'products'
  | 'cleaning'
  | 'export';
