import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Filter,
  LayoutDashboard,
  Menu,
  Package,
  RotateCcw,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import sampleCsvRaw from '../data/sample_retail_sales.csv?raw';
import schemaSqlRaw from '../retailiq/schema.sql?raw';
import {
  buildCleanedCsvExport,
  buildMarkdownReportExport,
  buildSqliteInsertScript,
  buildSummaryCsvExport,
  cleanRetailData,
  computeCategoryMetrics,
  computeDailyTrend,
  computeDiscountSensitivity,
  computeKpis,
  computeMonthlyTrend,
  computeProductMetrics,
  computeRegionMetrics,
  computeRfmAnalysis,
  generateBusinessInsights,
  inspectCsvData,
} from './lib/retailEngine';
import {
  CleaningOptions,
  NavSection,
  REQUIRED_COLUMNS,
  RFMSegment,
} from './lib/types';
import {
  CategoryRevenueChart,
  DailySalesChart,
  DiscountSensitivityChart,
  FrequencyHistogramChart,
  MonthlyRevenueChart,
  ProductRankChart,
  ProductVolumeVsRevenueScatter,
  RegionRevenueChart,
  RfmSegmentsChart,
} from './components/Charts';

function formatCurrency(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Business Overview', icon: LayoutDashboard },
  { id: 'sales', label: 'Sales Analysis', icon: BarChart3 },
  { id: 'customers', label: 'Customer Insights', icon: Users },
  { id: 'products', label: 'Product Performance', icon: Package },
  { id: 'cleaning', label: 'Data Upload & Cleaning', icon: FileSpreadsheet },
  { id: 'export', label: 'SQLite & Export', icon: Database },
];

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Raw CSV state — never mutated during cleaning
  const [csvText, setCsvText] = useState<string>(sampleCsvRaw);
  const [sourceName, setSourceName] = useState<string>(
    'sample_retail_sales.csv'
  );
  const [isSampleDataset, setIsSampleDataset] = useState<boolean>(true);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Cleaning pipeline toggles
  const [cleaningOptions, setCleaningOptions] = useState<CleaningOptions>({
    removeDuplicates: true,
    imputeMissingDiscount: true,
    imputeMissingDimensions: true,
  });

  // Inspection & Cleaning computation
  const { rawRows, inspection } = useMemo(
    () => inspectCsvData(csvText),
    [csvText]
  );

  const { cleaned: baseCleaned, summary: cleaningSummary } = useMemo(() => {
    if (!inspection.isValid) {
      return {
        cleaned: [],
        summary: {
          originalRows: inspection.rowCount,
          cleanedRows: 0,
          rowsRemoved: inspection.rowCount,
          duplicatesDetected: inspection.duplicateRows,
          duplicatesRemoved: 0,
          invalidDatesRemoved: 0,
          invalidNumericRowsRemoved: 0,
          missingKeysRemoved: 0,
          discountsImputed: 0,
          discountsNormalizedFromPct: 0,
          dimensionsImputed: 0,
          operations: [],
        },
      };
    }
    return cleanRetailData(rawRows, cleaningOptions);
  }, [rawRows, inspection, cleaningOptions]);

  // Baseline RFM so Customer Segment is available as a global filter
  const { enrichedRecords, availableCategories, availableRegions, availableSegments, dateBounds } =
    useMemo(() => {
      if (baseCleaned.length === 0) {
        return {
          enrichedRecords: [],
          availableCategories: [] as string[],
          availableRegions: [] as string[],
          availableSegments: [] as RFMSegment[],
          dateBounds: { min: '', max: '' },
        };
      }
      const baseRfm = computeRfmAnalysis(baseCleaned);
      const segLookup = new Map<string, RFMSegment>();
      for (const c of baseRfm.customers) {
        segLookup.set(c.customerId, c.segment);
      }

      const enriched = baseCleaned.map((r) => ({
        ...r,
        customerSegment: segLookup.get(r.customerId) ?? 'Hibernating',
      }));

      const cats = Array.from(new Set(enriched.map((r) => r.category))).sort();
      const regs = Array.from(new Set(enriched.map((r) => r.region))).sort();
      const segs = Array.from(
        new Set(enriched.map((r) => r.customerSegment!))
      ).sort() as RFMSegment[];

      return {
        enrichedRecords: enriched,
        availableCategories: cats,
        availableRegions: regs,
        availableSegments: segs,
        dateBounds: {
          min: enriched[0].orderDate,
          max: enriched[enriched.length - 1].orderDate,
        },
      };
    }, [baseCleaned]);

  // Filter state
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedCategories, setSelectedCategories] = useState<string[] | null>(null);
  const [selectedRegions, setSelectedRegions] = useState<string[] | null>(null);
  const [selectedSegments, setSelectedSegments] = useState<RFMSegment[] | null>(null);

  const effectiveStartDate =
    startDate && startDate >= dateBounds.min && startDate <= dateBounds.max
      ? startDate
      : dateBounds.min;
  const effectiveEndDate =
    endDate && endDate >= dateBounds.min && endDate <= dateBounds.max
      ? endDate
      : dateBounds.max;

  const activeCategories = selectedCategories ?? availableCategories;
  const activeRegions = selectedRegions ?? availableRegions;
  const activeSegments = selectedSegments ?? availableSegments;

  const resetFilters = () => {
    setStartDate(dateBounds.min);
    setEndDate(dateBounds.max);
    setSelectedCategories(null);
    setSelectedRegions(null);
    setSelectedSegments(null);
  };

  // Apply dynamic filters
  const filteredRecords = useMemo(() => {
    if (enrichedRecords.length === 0) return [];
    const catSet = new Set(activeCategories);
    const regSet = new Set(activeRegions);
    const segSet = new Set(activeSegments);

    return enrichedRecords.filter(
      (r) =>
        (!effectiveStartDate || r.orderDate >= effectiveStartDate) &&
        (!effectiveEndDate || r.orderDate <= effectiveEndDate) &&
        catSet.has(r.category) &&
        regSet.has(r.region) &&
        segSet.has(r.customerSegment!)
    );
  }, [
    enrichedRecords,
    effectiveStartDate,
    effectiveEndDate,
    activeCategories,
    activeRegions,
    activeSegments,
  ]);

  // Dynamic Analytics Calculations
  const kpis = useMemo(() => computeKpis(filteredRecords), [filteredRecords]);
  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(filteredRecords),
    [filteredRecords]
  );
  const dailyTrend = useMemo(
    () => computeDailyTrend(filteredRecords),
    [filteredRecords]
  );
  const categoryMetrics = useMemo(
    () => computeCategoryMetrics(filteredRecords),
    [filteredRecords]
  );
  const regionMetrics = useMemo(
    () => computeRegionMetrics(filteredRecords),
    [filteredRecords]
  );
  const productMetrics = useMemo(
    () => computeProductMetrics(filteredRecords),
    [filteredRecords]
  );
  const top10Products = useMemo(
    () => productMetrics.slice(0, 10),
    [productMetrics]
  );
  const low10Products = useMemo(
    () =>
      [...productMetrics]
        .sort((a, b) => a.revenue - b.revenue || a.quantity - b.quantity)
        .slice(0, 10),
    [productMetrics]
  );
  const rfmResult = useMemo(
    () => computeRfmAnalysis(filteredRecords),
    [filteredRecords]
  );
  const discountSensitivity = useMemo(
    () => computeDiscountSensitivity(filteredRecords),
    [filteredRecords]
  );
  const insights = useMemo(
    () => generateBusinessInsights(filteredRecords, rfmResult.segments),
    [filteredRecords, rfmResult.segments]
  );

  // Preview tab state inside Data Upload & Cleaning
  const [previewMode, setPreviewMode] = useState<'cleaned' | 'raw'>('cleaned');

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setUploadError(
        `Unsupported file format (${file.name}). Please upload a .csv file.`
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(text);
      setSourceName(file.name);
      setIsSampleDataset(false);
      setStartDate('');
      setEndDate('');
      setSelectedCategories(null);
      setSelectedRegions(null);
      setSelectedSegments(null);
      setActiveSection('cleaning');
    };
    reader.onerror = () => {
      setUploadError('Failed to read the selected CSV file.');
    };
    reader.readAsText(file);
  };

  const handleLoadSample = () => {
    setUploadError(null);
    setCsvText(sampleCsvRaw);
    setSourceName('sample_retail_sales.csv');
    setIsSampleDataset(true);
    setStartDate('');
    setEndDate('');
    setSelectedCategories(null);
    setSelectedRegions(null);
    setSelectedSegments(null);
  };

  const toggleSelection = <T extends string>(
    item: T,
    current: T[],
    allItems: T[],
    setter: (next: T[] | null) => void
  ) => {
    const exists = current.includes(item);
    const next = exists
      ? current.filter((x) => x !== item)
      : [...current, item];
    if (next.length === allItems.length) {
      setter(null);
    } else {
      setter(next);
    }
  };

  const activeScopeText = `${isSampleDataset ? 'Synthetic Demo Dataset' : sourceName} · ${effectiveStartDate || '—'} to ${effectiveEndDate || '—'} · ${filteredRecords.length.toLocaleString()} of ${enrichedRecords.length.toLocaleString()} records`;

  const currentNavTitle =
    NAV_ITEMS.find((n) => n.id === activeSection)?.label ?? 'Business Overview';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          handleFileUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Enterprise Sidebar Navigation & Global Filters */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-72 bg-white border-r border-slate-200 flex flex-col overflow-y-auto transition-transform duration-150 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              RetailIQ
            </span>
            <p className="text-xs text-slate-500">
              Retail Analytics Platform
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1 border-b border-slate-200">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Dataset Source Selector */}
        <div className="p-4 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Active Dataset
            </span>
            <span className="text-xs text-slate-500 font-mono-tabular">
              {inspection.isValid ? `${inspection.rowCount} rows` : 'Invalid'}
            </span>
          </div>
          <p className="text-xs text-slate-600 truncate" title={sourceName}>
            {sourceName}
          </p>
          {isSampleDataset && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
              Synthetic demonstration data active. Upload a CSV to analyze your own retail records.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload CSV</span>
            </button>
            {!isSampleDataset && (
              <button
                type="button"
                onClick={handleLoadSample}
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap cursor-pointer"
              >
                Demo CSV
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Global Filters */}
        {inspection.isValid && enrichedRecords.length > 0 && (
          <div className="p-4 space-y-4 flex-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Filter className="w-3.5 h-3.5" />
                <span>Filters</span>
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Date Range */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">
                Order Date Range
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={effectiveStartDate}
                  min={dateBounds.min}
                  max={effectiveEndDate || dateBounds.max}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono-tabular text-slate-800"
                />
                <input
                  type="date"
                  value={effectiveEndDate}
                  min={effectiveStartDate || dateBounds.min}
                  max={dateBounds.max}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono-tabular text-slate-800"
                />
              </div>
            </div>

            {/* Product Categories */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Product Category
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategories(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  All
                </button>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                {availableCategories.map((cat) => (
                  <label
                    key={cat}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={activeCategories.includes(cat)}
                      onChange={() =>
                        toggleSelection(
                          cat,
                          activeCategories,
                          availableCategories,
                          setSelectedCategories
                        )
                      }
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="truncate">{cat}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Regions */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Region</span>
                <button
                  type="button"
                  onClick={() => setSelectedRegions(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  All
                </button>
              </div>
              <div className="space-y-1">
                {availableRegions.map((reg) => (
                  <label
                    key={reg}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={activeRegions.includes(reg)}
                      onChange={() =>
                        toggleSelection(
                          reg,
                          activeRegions,
                          availableRegions,
                          setSelectedRegions
                        )
                      }
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="truncate">{reg}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Customer Segments */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Customer Segment
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSegments(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  All
                </button>
              </div>
              <div className="space-y-1">
                {availableSegments.map((seg) => (
                  <label
                    key={seg}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={activeSegments.includes(seg)}
                      onChange={() =>
                        toggleSelection(
                          seg,
                          activeSegments,
                          availableSegments,
                          setSelectedSegments
                        )
                      }
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="truncate">{seg}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Single Primary Action on Right */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <span className="font-medium text-slate-900 whitespace-nowrap">
                  RetailIQ
                </span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{currentNavTitle}</span>
              </div>
              <p className="text-xs text-slate-500 truncate font-mono-tabular mt-0.5">
                {activeScopeText}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  buildMarkdownReportExport(
                    kpis,
                    insights,
                    categoryMetrics,
                    regionMetrics,
                    rfmResult.segments,
                    activeScopeText
                  ),
                  'retailiq_executive_report.md',
                  'text/markdown'
                )
              }
              disabled={filteredRecords.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Report</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Upload / Validation Errors */}
          {(uploadError || !inspection.isValid) && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-5 space-y-2">
              <div className="flex items-center gap-2 text-red-800 font-semibold text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Dataset Validation Error</span>
              </div>
              <p className="text-sm text-red-700">
                {uploadError ?? inspection.errorMessage}
              </p>
              <p className="text-xs text-red-700">
                Required columns: {REQUIRED_COLUMNS.join(', ')}
              </p>
              {inspection.columns.length > 0 && (
                <p className="text-xs text-slate-700 font-mono-tabular">
                  Detected columns: {inspection.columns.join(', ')}
                </p>
              )}
              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
                >
                  Choose Another CSV
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Restore Synthetic Demo Data
                </button>
              </div>
            </div>
          )}

          {/* Empty Filter Warning */}
          {inspection.isValid &&
            filteredRecords.length === 0 &&
            activeSection !== 'cleaning' &&
            activeSection !== 'export' && (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  No transactions match the active filters
                </p>
                <p className="text-xs text-slate-500">
                  Adjust the date range, product category, region, or customer segment filters in the sidebar.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  Reset All Filters
                </button>
              </div>
            )}

          {/* SECTION 1: BUSINESS OVERVIEW */}
          {inspection.isValid &&
            filteredRecords.length > 0 &&
            activeSection === 'overview' && (
              <>
                <section className="space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h1 className="text-xl font-semibold text-slate-900">
                      Business Overview
                    </h1>
                    <span className="text-xs text-slate-500 font-mono-tabular">
                      {kpis.totalOrders.toLocaleString()} distinct orders ·{' '}
                      {filteredRecords.length.toLocaleString()} line items
                    </span>
                  </div>

                  {/* 6 Dynamic KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                      {
                        label: 'Total Revenue',
                        value: formatCurrency(kpis.totalRevenue),
                        sub: 'Net revenue after discounts',
                      },
                      {
                        label: 'Total Orders',
                        value: kpis.totalOrders.toLocaleString(),
                        sub: 'Unique order transactions',
                      },
                      {
                        label: 'Total Quantity Sold',
                        value: kpis.totalQuantitySold.toLocaleString(),
                        sub: 'Aggregate units shipped',
                      },
                      {
                        label: 'Average Order Value',
                        value: formatCurrency(kpis.averageOrderValue),
                        sub: 'Total revenue / total orders',
                      },
                      {
                        label: 'Total Customers',
                        value: kpis.totalCustomers.toLocaleString(),
                        sub: 'Unique purchasing accounts',
                      },
                      {
                        label: 'Avg Revenue per Customer',
                        value: formatCurrency(kpis.averageRevenuePerCustomer),
                        sub: 'Total revenue / total customers',
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="bg-white border border-slate-200 rounded-lg p-5"
                      >
                        <p className="text-xs font-medium text-slate-500">
                          {kpi.label}
                        </p>
                        <p className="text-2xl font-semibold text-slate-900 font-mono-tabular mt-1.5">
                          {kpi.value}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">{kpi.sub}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Primary Visuals */}
                <section className="grid grid-cols-1 xl:grid-cols-5 gap-5">
                  <div className="xl:col-span-3">
                    <MonthlyRevenueChart data={monthlyTrend} />
                  </div>
                  <div className="xl:col-span-2">
                    <CategoryRevenueChart data={categoryMetrics} />
                  </div>
                </section>

                {/* Automated Evidence-Based Business Insights */}
                <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-700" />
                      <h2 className="text-base font-semibold text-slate-900">
                        Automated Business Insights
                      </h2>
                    </div>
                    <span className="text-xs text-slate-500">
                      Calculated directly from active filtered records
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
                    {insights.map((ins) => (
                      <div
                        key={ins.title}
                        className="pb-4 border-b border-slate-100 last:border-b-0"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-sm font-semibold text-slate-900">
                            {ins.title}
                          </h3>
                          <span className="text-xs font-mono-tabular font-medium text-blue-700 shrink-0">
                            {ins.metricHighlight}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ins.category}
                        </p>
                        <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                          {ins.narrative}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

          {/* SECTION 2: SALES ANALYSIS */}
          {inspection.isValid &&
            filteredRecords.length > 0 &&
            activeSection === 'sales' && (
              <>
                <div className="flex items-baseline justify-between">
                  <h1 className="text-xl font-semibold text-slate-900">
                    Sales Analysis
                  </h1>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {monthlyTrend.length} active month(s) · {dailyTrend.length} active day(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <MonthlyRevenueChart data={monthlyTrend} />
                  <DailySalesChart data={dailyTrend} />
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <CategoryRevenueChart data={categoryMetrics} />
                  <RegionRevenueChart data={regionMetrics} />
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <ProductRankChart
                    title="Top 10 Products by Revenue"
                    subtitle="Highest revenue-generating SKUs in active scope"
                    filename="retailiq_top_10_products.svg"
                    data={top10Products}
                    barColor="#1D4ED8"
                  />
                  <ProductRankChart
                    title="Low-Performing Products"
                    subtitle="Bottom 10 SKUs by net revenue in active scope"
                    filename="retailiq_low_performing_products.svg"
                    data={low10Products}
                    barColor="#D97706"
                  />
                </div>

                {/* Discount Sensitivity Analysis */}
                <section className="space-y-4 pt-2">
                  <div className="flex items-baseline justify-between border-t border-slate-200 pt-5">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        Discount Sensitivity Analysis
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Net revenue and unit volume performance segmented by applied discount tier
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 font-mono-tabular">
                      Total discount given: {formatCurrency(discountSensitivity.kpis.totalDiscountGiven)}
                    </span>
                  </div>

                  {/* Discount Sensitivity KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Effective Discount Rate
                      </p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {discountSensitivity.kpis.effectiveDiscountRatePct.toFixed(2)}%
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-1">
                        {formatCurrency(discountSensitivity.kpis.totalDiscountGiven)} off gross sales
                      </p>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Full-Price Revenue Share
                      </p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {discountSensitivity.kpis.fullPriceRevenueSharePct.toFixed(1)}%
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-1">
                        {formatCurrency(discountSensitivity.kpis.fullPriceRevenue)} at 0% discount
                      </p>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Discounted Order Share
                      </p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {discountSensitivity.kpis.discountedOrderSharePct.toFixed(1)}%
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-1">
                        {discountSensitivity.kpis.discountedOrders.toLocaleString()} of{' '}
                        {discountSensitivity.kpis.totalOrders.toLocaleString()} orders
                      </p>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Peak Revenue Discount Tier
                      </p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {discountSensitivity.kpis.topRevenueTier}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular mt-1">
                        {formatCurrency(discountSensitivity.kpis.topRevenueTierAmount)} · Top volume: {discountSensitivity.kpis.topVolumeTier}
                      </p>
                    </div>
                  </div>

                  {/* Dual-Axis Chart + Tier Breakdown Table */}
                  <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
                    <div className="xl:col-span-3">
                      <DiscountSensitivityChart data={discountSensitivity.tiers} />
                    </div>
                    <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
                      <div className="px-5 py-4 border-b border-slate-200">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Discount Tier Comparison
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Net revenue, unit volume, and margin cost by tier
                        </p>
                      </div>
                      <div className="overflow-x-auto flex-1">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                            <tr>
                              <th className="text-left px-3 py-2.5">Tier</th>
                              <th className="text-right px-3 py-2.5">Net Revenue</th>
                              <th className="text-right px-3 py-2.5">Rev %</th>
                              <th className="text-right px-3 py-2.5">Volume</th>
                              <th className="text-right px-3 py-2.5">Vol %</th>
                              <th className="text-right px-3 py-2.5">Orders</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono-tabular">
                            {discountSensitivity.tiers.map((row) => (
                              <tr key={row.tier} className="hover:bg-slate-50">
                                <td className="px-3 py-2.5 font-medium text-slate-900">
                                  {row.tier}
                                </td>
                                <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                                  {formatCurrency(row.netRevenue)}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-600">
                                  {row.revenueSharePct.toFixed(1)}%
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  {row.quantity.toLocaleString()}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-600">
                                  {row.volumeSharePct.toFixed(1)}%
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  {row.orders.toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </section>
              </>
            )}

          {/* SECTION 3: CUSTOMER INSIGHTS & RFM */}
          {inspection.isValid &&
            filteredRecords.length > 0 &&
            activeSection === 'customers' && (
              <>
                <div className="flex items-baseline justify-between">
                  <h1 className="text-xl font-semibold text-slate-900">
                    Customer Insights & RFM Segmentation
                  </h1>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {rfmResult.customers.length.toLocaleString()} scored customers
                  </span>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <RfmSegmentsChart data={rfmResult.segments} />
                  <FrequencyHistogramChart data={rfmResult.frequencyDistribution} />
                </div>

                {/* RFM Segment Summary Table */}
                <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      RFM Segment Breakdown
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Quintile-scored Recency (days since last order), Frequency (orders), and Monetary (net spend)
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="text-left px-4 py-2.5">Segment</th>
                          <th className="text-right px-4 py-2.5">Customers</th>
                          <th className="text-right px-4 py-2.5">Customer %</th>
                          <th className="text-right px-4 py-2.5">Total Revenue</th>
                          <th className="text-right px-4 py-2.5">Revenue %</th>
                          <th className="text-right px-4 py-2.5">Avg Monetary</th>
                          <th className="text-right px-4 py-2.5">Avg Frequency</th>
                          <th className="text-right px-4 py-2.5">Avg Recency (d)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-tabular text-xs">
                        {rfmResult.segments.map((seg) => (
                          <tr key={seg.segment} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                              {seg.segment}
                            </td>
                            <td className="px-4 py-2.5 text-right">{seg.customers}</td>
                            <td className="px-4 py-2.5 text-right">
                              {seg.customerSharePct.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                              {formatCurrency(seg.totalRevenue)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {seg.revenueSharePct.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {formatCurrency(seg.avgMonetary)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {seg.avgFrequency.toFixed(2)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {seg.avgRecencyDays.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Top Customers by Revenue */}
                <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Top 20 Customers by Revenue Contribution
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Individual revenue share and cumulative Pareto contribution
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="text-left px-4 py-2.5">Customer ID</th>
                          <th className="text-left px-4 py-2.5">RFM Segment</th>
                          <th className="text-right px-4 py-2.5">RFM Score</th>
                          <th className="text-right px-4 py-2.5">Recency (d)</th>
                          <th className="text-right px-4 py-2.5">Orders</th>
                          <th className="text-right px-4 py-2.5">Revenue</th>
                          <th className="text-right px-4 py-2.5">Share %</th>
                          <th className="text-right px-4 py-2.5">Cumulative %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-tabular text-xs">
                        {rfmResult.customers.slice(0, 20).map((c) => (
                          <tr key={c.customerId} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {c.customerId}
                            </td>
                            <td className="px-4 py-2.5 font-sans text-slate-700">
                              {c.segment}
                            </td>
                            <td className="px-4 py-2.5 text-right">{c.rfmScore}</td>
                            <td className="px-4 py-2.5 text-right">{c.recencyDays}</td>
                            <td className="px-4 py-2.5 text-right">{c.frequency}</td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                              {formatCurrency(c.monetary)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {c.revenueSharePct.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {c.cumulativeSharePct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}

          {/* SECTION 4: PRODUCT PERFORMANCE */}
          {inspection.isValid &&
            filteredRecords.length > 0 &&
            activeSection === 'products' && (
              <>
                <div className="flex items-baseline justify-between">
                  <h1 className="text-xl font-semibold text-slate-900">
                    Product Performance
                  </h1>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {productMetrics.length} active SKUs
                  </span>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  <ProductRankChart
                    title="Best-Selling Products by Revenue"
                    subtitle="Top 10 products ranked by net revenue"
                    filename="retailiq_best_selling_products.svg"
                    data={top10Products}
                    barColor="#0F766E"
                  />
                  <ProductVolumeVsRevenueScatter data={productMetrics} />
                </div>

                {/* Quantity Sold by Category Table */}
                <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Quantity Sold & Revenue by Category
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="text-left px-4 py-2.5">Category</th>
                          <th className="text-right px-4 py-2.5">Orders</th>
                          <th className="text-right px-4 py-2.5">Quantity Sold</th>
                          <th className="text-right px-4 py-2.5">Net Revenue</th>
                          <th className="text-right px-4 py-2.5">Revenue Share %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-tabular text-xs">
                        {categoryMetrics.map((cat) => (
                          <tr key={cat.category} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                              {cat.category}
                            </td>
                            <td className="px-4 py-2.5 text-right">{cat.orders}</td>
                            <td className="px-4 py-2.5 text-right">{cat.quantity}</td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                              {formatCurrency(cat.revenue)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {cat.revenueSharePct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Complete Product Performance Table */}
                <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Complete Product Performance Matrix
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="text-left px-4 py-2.5">Product ID</th>
                          <th className="text-left px-4 py-2.5">Product Name</th>
                          <th className="text-left px-4 py-2.5">Category</th>
                          <th className="text-right px-4 py-2.5">Quantity</th>
                          <th className="text-right px-4 py-2.5">Orders</th>
                          <th className="text-right px-4 py-2.5">Avg Unit Price</th>
                          <th className="text-right px-4 py-2.5">Avg Discount</th>
                          <th className="text-right px-4 py-2.5">Revenue</th>
                          <th className="text-right px-4 py-2.5">Share %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono-tabular text-xs">
                        {productMetrics.map((p) => (
                          <tr key={p.productId} className="hover:bg-slate-50">
                            <td className="px-4 py-2.5 text-slate-600">{p.productId}</td>
                            <td className="px-4 py-2.5 font-sans font-medium text-slate-900">
                              {p.productName}
                            </td>
                            <td className="px-4 py-2.5 font-sans text-slate-600">
                              {p.category}
                            </td>
                            <td className="px-4 py-2.5 text-right">{p.quantity}</td>
                            <td className="px-4 py-2.5 text-right">{p.orders}</td>
                            <td className="px-4 py-2.5 text-right">
                              {formatCurrency(p.avgUnitPrice)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {p.avgDiscountPct.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                              {formatCurrency(p.revenue)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {p.revenueSharePct.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}

          {/* SECTION 5: DATA UPLOAD & CLEANING */}
          {activeSection === 'cleaning' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900">
                    Data Upload & Non-Destructive Cleaning
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Original uploaded files remain untouched; transformations execute on an isolated working copy.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload New CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Load Synthetic Demo CSV
                  </button>
                </div>
              </div>

              {inspection.isValid && (
                <>
                  {/* Raw Inspection Stats */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs text-slate-500">Raw Row Count</p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {inspection.rowCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs text-slate-500">Columns Detected</p>
                      <p className="text-xl font-semibold text-slate-900 font-mono-tabular mt-1">
                        {inspection.columnCount}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs text-slate-500">Missing Values Found</p>
                      <p className="text-xl font-semibold text-amber-700 font-mono-tabular mt-1">
                        {inspection.totalMissingValues}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-4">
                      <p className="text-xs text-slate-500">Duplicate Records Found</p>
                      <p className="text-xl font-semibold text-amber-700 font-mono-tabular mt-1">
                        {inspection.duplicateRows}
                      </p>
                    </div>
                  </div>

                  {/* Cleaning Options + Audit Summary */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Cleaning Pipeline Controls
                      </h2>
                      <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cleaningOptions.removeDuplicates}
                          onChange={(e) =>
                            setCleaningOptions((prev) => ({
                              ...prev,
                              removeDuplicates: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <strong className="block text-slate-900">
                            Deduplicate exact rows
                          </strong>
                          Removes identical repeated order line records.
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cleaningOptions.imputeMissingDiscount}
                          onChange={(e) =>
                            setCleaningOptions((prev) => ({
                              ...prev,
                              imputeMissingDiscount: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <strong className="block text-slate-900">
                            Impute blank Discount as 0.00
                          </strong>
                          Preserves valid transactions missing a discount value.
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cleaningOptions.imputeMissingDimensions}
                          onChange={(e) =>
                            setCleaningOptions((prev) => ({
                              ...prev,
                              imputeMissingDimensions: e.target.checked,
                            }))
                          }
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <strong className="block text-slate-900">
                            Impute missing Product Name / Region / Category
                          </strong>
                          Recovers Product Name via Product ID lookup or labels Unspecified.
                        </span>
                      </label>

                      <div className="pt-3 border-t border-slate-100">
                        <h3 className="text-xs font-semibold text-slate-700 mb-2">
                          Missing Values by Column (Raw)
                        </h3>
                        <div className="space-y-1 text-xs font-mono-tabular">
                          {Object.entries(inspection.missingValuesByColumn).map(
                            ([col, count]) => (
                              <div
                                key={col}
                                className="flex items-center justify-between text-slate-600"
                              >
                                <span className="font-sans">{col}</span>
                                <span
                                  className={
                                    count > 0
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-slate-400'
                                  }
                                >
                                  {count}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Cleaning Operations Summary
                        </h2>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {cleaningSummary.cleanedRows.toLocaleString()} clean rows ready
                          </span>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                          <span className="text-slate-500 block">Cleaned Rows</span>
                          <span className="text-base font-semibold font-mono-tabular text-slate-900">
                            {cleaningSummary.cleanedRows}
                          </span>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                          <span className="text-slate-500 block">Rows Removed</span>
                          <span className="text-base font-semibold font-mono-tabular text-slate-900">
                            {cleaningSummary.rowsRemoved}
                          </span>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                          <span className="text-slate-500 block">Duplicates Dropped</span>
                          <span className="text-base font-semibold font-mono-tabular text-slate-900">
                            {cleaningSummary.duplicatesRemoved}
                          </span>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                          <span className="text-slate-500 block">Values Imputed</span>
                          <span className="text-base font-semibold font-mono-tabular text-slate-900">
                            {cleaningSummary.discountsImputed +
                              cleaningSummary.dimensionsImputed}
                          </span>
                        </div>
                      </div>

                      <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-5">
                        {cleaningSummary.operations.map((op, idx) => (
                          <li key={idx}>{op}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Raw vs Cleaned Dataset Preview */}
                  <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          Dataset Preview (First 50 Rows)
                        </h2>
                        <p className="text-xs text-slate-500">
                          Compare unmodified raw CSV records with cleaned analytical records
                        </p>
                      </div>
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('cleaned')}
                          className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                            previewMode === 'cleaned'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Cleaned ({baseCleaned.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('raw')}
                          className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                            previewMode === 'raw'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Original Raw ({rawRows.length})
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto max-h-96">
                      {previewMode === 'cleaned' ? (
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                            <tr>
                              <th className="text-left px-3 py-2">Order ID</th>
                              <th className="text-left px-3 py-2">Order Date</th>
                              <th className="text-left px-3 py-2">Customer ID</th>
                              <th className="text-left px-3 py-2">Product Name</th>
                              <th className="text-left px-3 py-2">Category</th>
                              <th className="text-left px-3 py-2">Region</th>
                              <th className="text-right px-3 py-2">Qty</th>
                              <th className="text-right px-3 py-2">Unit Price</th>
                              <th className="text-right px-3 py-2">Discount</th>
                              <th className="text-right px-3 py-2">Net Revenue</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono-tabular">
                            {baseCleaned.slice(0, 50).map((r, i) => (
                              <tr key={`${r.orderId}-${r.productId}-${i}`} className="hover:bg-slate-50">
                                <td className="px-3 py-2">{r.orderId}</td>
                                <td className="px-3 py-2">{r.orderDate}</td>
                                <td className="px-3 py-2">{r.customerId}</td>
                                <td className="px-3 py-2 font-sans">{r.productName}</td>
                                <td className="px-3 py-2 font-sans">{r.category}</td>
                                <td className="px-3 py-2 font-sans">{r.region}</td>
                                <td className="px-3 py-2 text-right">{r.quantity}</td>
                                <td className="px-3 py-2 text-right">
                                  {formatCurrency(r.unitPrice)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  {(r.discount * 100).toFixed(0)}%
                                </td>
                                <td className="px-3 py-2 text-right font-medium text-slate-900">
                                  {formatCurrency(r.netRevenue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                            <tr>
                              {inspection.columns.map((col) => (
                                <th key={col} className="text-left px-3 py-2 whitespace-nowrap">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono-tabular">
                            {rawRows.slice(0, 50).map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                {inspection.columns.map((col) => (
                                  <td
                                    key={col}
                                    className={`px-3 py-2 whitespace-nowrap ${
                                      row[col] === ''
                                        ? 'bg-amber-50 text-amber-800 italic'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    {row[col] === '' ? '(missing)' : row[col]}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {/* SECTION 6: SQLITE & EXPORT */}
          {inspection.isValid && activeSection === 'export' && (
            <>
              <div className="flex items-baseline justify-between">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900">
                    SQLite Schema & Analytical Exports
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Download cleaned CSV records, executive reports, or SQLite-ready DDL and INSERT scripts.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Cleaned Dataset (CSV)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Exports {filteredRecords.length.toLocaleString()} cleaned, filtered rows with Gross Amount, Discount Amount, Net Revenue, and RFM Segment.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={filteredRecords.length === 0}
                    onClick={() =>
                      triggerDownload(
                        buildCleanedCsvExport(filteredRecords),
                        'retailiq_cleaned_data.csv',
                        'text/csv'
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:bg-slate-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Cleaned CSV</span>
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Analytical Summary (CSV)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Structured rollup of KPIs, category performance, regional totals, and RFM cohort metrics.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={filteredRecords.length === 0}
                    onClick={() =>
                      triggerDownload(
                        buildSummaryCsvExport(
                          kpis,
                          categoryMetrics,
                          regionMetrics,
                          rfmResult.segments
                        ),
                        'retailiq_summary_metrics.csv',
                        'text/csv'
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:bg-slate-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Summary CSV</span>
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Executive Report (Markdown)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Complete narrative summary including KPIs, automated insights, and formatted analytical tables.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={filteredRecords.length === 0}
                    onClick={() =>
                      triggerDownload(
                        buildMarkdownReportExport(
                          kpis,
                          insights,
                          categoryMetrics,
                          regionMetrics,
                          rfmResult.segments,
                          activeScopeText
                        ),
                        'retailiq_executive_report.md',
                        'text/markdown'
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:bg-slate-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Report (.md)</span>
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      SQLite Database Script (.sql)
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      ANSI/SQLite DDL schema, analytical views, and transactional INSERT statements for all cleaned records.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={filteredRecords.length === 0}
                    onClick={() =>
                      triggerDownload(
                        buildSqliteInsertScript(schemaSqlRaw, filteredRecords),
                        'retailiq_sqlite_export.sql',
                        'text/sql'
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 disabled:bg-slate-300 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download SQL Script</span>
                  </button>
                </div>
              </div>

              {/* SQL Schema Preview & Local Python Execution Info */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    SQL-Ready Schema (retailiq/schema.sql)
                  </h2>
                  <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono-tabular overflow-x-auto max-h-80 leading-relaxed">
                    {schemaSqlRaw}
                  </pre>
                </section>

                <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Local Python & Streamlit Execution
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    The complete Python codebase (Pandas, NumPy, Streamlit, Plotly, and SQLite) is included in this repository (`app.py`, `retailiq/`, `requirements.txt`, `data/sample_retail_sales.csv`). Run locally with:
                  </p>
                  <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono-tabular overflow-x-auto leading-relaxed">
{`pip install -r requirements.txt
streamlit run app.py`}
                  </pre>
                  <p className="text-xs text-slate-500">
                    Individual charts across Sales Analysis, Customer Insights, and Product Performance can also be exported directly as vector `.svg` files using the SVG button on each chart card.
                  </p>
                </section>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
