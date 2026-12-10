import React, { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import {
  CategoryMetric,
  DailyPoint,
  DiscountTierMetric,
  FrequencyBucket,
  MonthlyPoint,
  ProductMetric,
  RegionMetric,
  SegmentSummary,
} from '../lib/types';

function formatCompactCurrency(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}k`;
  return `$${Math.round(val)}`;
}

function formatMoney(val: number): string {
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const serializer = new XMLSerializer();
  const source = serializer.serializeToString(clone);
  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface ChartFrameProps {
  title: string;
  subtitle?: string;
  filename: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  children: React.ReactNode;
}

const ChartFrame: React.FC<ChartFrameProps> = ({
  title,
  subtitle,
  filename,
  svgRef,
  children,
}) => (
  <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
    <div className="flex items-start justify-between gap-4 mb-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      <button
        type="button"
        onClick={() => downloadSvgElement(svgRef.current, filename)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Download chart as SVG"
      >
        <Download className="w-3.5 h-3.5" />
        <span>SVG</span>
      </button>
    </div>
    <div className="relative w-full overflow-hidden">{children}</div>
  </div>
);

export const MonthlyRevenueChart: React.FC<{ data: MonthlyPoint[] }> = ({
  data,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const w = 680;
  const h = 270;
  const pad = { top: 20, right: 24, bottom: 42, left: 62 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  if (data.length === 0) {
    return (
      <ChartFrame
        title="Monthly Revenue Trend"
        filename="retailiq_monthly_revenue.svg"
        svgRef={svgRef}
      >
        <div className="h-56 flex items-center justify-center text-sm text-slate-500">
          No monthly trend data in current filter scope.
        </div>
      </ChartFrame>
    );
  }

  const maxVal = Math.max(...data.map((d) => d.revenue), 1) * 1.1;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const getX = (idx: number) =>
    data.length === 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (data.length - 1)) * plotW;
  const getY = (val: number) => pad.top + plotH - (val / maxVal) * plotH;

  const linePath = data
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(d.revenue).toFixed(1)}`)
    .join(' ');
  const areaPath =
    data.length > 1
      ? `${linePath} L ${getX(data.length - 1).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <ChartFrame
      title="Monthly Revenue Trend"
      subtitle="Net revenue trajectory and month-over-month change"
      filename="retailiq_monthly_revenue.svg"
      svgRef={svgRef}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {ticks.map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={w - pad.right}
                y2={y}
                stroke="#F1F5F9"
                strokeWidth={1}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fill="#64748B"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatCompactCurrency(maxVal * t)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="#1D4ED8" fillOpacity={0.07} />}
        <path
          d={linePath}
          fill="none"
          stroke="#1D4ED8"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />

        {data.map((d, idx) => {
          const cx = getX(idx);
          const cy = getY(d.revenue);
          const showLabel =
            data.length <= 12 || idx % Math.ceil(data.length / 8) === 0;
          return (
            <g key={d.month}>
              {showLabel && (
                <text
                  x={cx}
                  y={h - 14}
                  textAnchor="middle"
                  fontSize={10.5}
                  fill="#64748B"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {d.month.slice(2)}
                </text>
              )}
              <circle
                cx={cx}
                cy={cy}
                r={hoveredIdx === idx ? 5.5 : 3.5}
                fill={hoveredIdx === idx ? '#1E3A8A' : '#1D4ED8'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
              <rect
                x={cx - Math.max(14, plotW / data.length / 2)}
                y={pad.top}
                width={Math.max(28, plotW / data.length)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono-tabular">
          <span className="font-semibold text-slate-900">{hovered.month}</span>
          <span>Revenue: {formatMoney(hovered.revenue)}</span>
          <span>Orders: {hovered.orders.toLocaleString()}</span>
          <span>Units: {hovered.quantity.toLocaleString()}</span>
          {hovered.momChangePct !== null && (
            <span
              className={
                hovered.momChangePct >= 0 ? 'text-emerald-700' : 'text-red-700'
              }
            >
              MoM: {hovered.momChangePct >= 0 ? '+' : ''}
              {hovered.momChangePct.toFixed(1)}%
            </span>
          )}
        </div>
      )}
    </ChartFrame>
  );
};

export const DailySalesChart: React.FC<{ data: DailyPoint[] }> = ({ data }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const w = 680;
  const h = 270;
  const pad = { top: 20, right: 24, bottom: 42, left: 62 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  if (data.length === 0) {
    return (
      <ChartFrame
        title="Daily Sales Trend"
        filename="retailiq_daily_sales.svg"
        svgRef={svgRef}
      >
        <div className="h-56 flex items-center justify-center text-sm text-slate-500">
          No daily sales records in current filter scope.
        </div>
      </ChartFrame>
    );
  }

  const maxVal =
    Math.max(...data.map((d) => Math.max(d.revenue, d.rolling7dAvg)), 1) * 1.1;
  const barW = Math.max(1.5, Math.min(14, (plotW / data.length) * 0.72));
  const getX = (idx: number) =>
    data.length === 1
      ? pad.left + plotW / 2
      : pad.left + (idx / (data.length - 1)) * plotW;
  const getY = (val: number) => pad.top + plotH - (val / maxVal) * plotH;

  const maPath = data
    .map(
      (d, i) =>
        `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(d.rolling7dAvg).toFixed(1)}`
    )
    .join(' ');

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <ChartFrame
      title="Daily Sales Trend & 7-Day Moving Average"
      subtitle="Daily net revenue bars with smoothed 7-day rolling baseline"
      filename="retailiq_daily_sales.svg"
      svgRef={svgRef}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {ticks.map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={w - pad.right}
                y2={y}
                stroke="#F1F5F9"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fill="#64748B"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatCompactCurrency(maxVal * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = getX(idx);
          const y = getY(d.revenue);
          const barH = Math.max(1, pad.top + plotH - y);
          const showTick =
            data.length <= 7 ||
            idx === 0 ||
            idx === data.length - 1 ||
            idx % Math.ceil(data.length / 6) === 0;
          return (
            <g key={d.day}>
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={barH}
                fill={hoveredIdx === idx ? '#3B82F6' : '#BFDBFE'}
                rx={1}
              />
              {showTick && (
                <text
                  x={cx}
                  y={h - 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill="#64748B"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {d.day.slice(5)}
                </text>
              )}
              <rect
                x={cx - Math.max(4, plotW / data.length / 2)}
                y={pad.top}
                width={Math.max(8, plotW / data.length)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}

        <path
          d={maPath}
          fill="none"
          stroke="#1E3A8A"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </svg>

      {hovered ? (
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono-tabular">
          <span className="font-semibold text-slate-900">{hovered.day}</span>
          <span>Daily: {formatMoney(hovered.revenue)}</span>
          <span>7D Avg: {formatMoney(hovered.rolling7dAvg)}</span>
          <span>Orders: {hovered.orders}</span>
        </div>
      ) : (
        <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-blue-200 inline-block rounded-xs" />
            Daily Revenue
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-blue-900 inline-block" />
            7-Day Moving Average
          </span>
        </div>
      )}
    </ChartFrame>
  );
};

interface HorizontalBarItem {
  label: string;
  value: number;
  secondary?: string;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  subtitle?: string;
  filename: string;
  items: HorizontalBarItem[];
  barColor?: string;
}> = ({ title, subtitle, filename, items, barColor = '#0F766E' }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (items.length === 0) {
    return (
      <ChartFrame title={title} subtitle={subtitle} filename={filename} svgRef={svgRef}>
        <div className="h-48 flex items-center justify-center text-sm text-slate-500">
          No records match the current filters.
        </div>
      </ChartFrame>
    );
  }

  const rowH = 30;
  const pad = { top: 10, right: 86, bottom: 16, left: 175 };
  const w = 620;
  const h = pad.top + pad.bottom + items.length * rowH;
  const plotW = w - pad.left - pad.right;
  const maxVal = Math.max(...items.map((i) => i.value), 1);

  return (
    <ChartFrame title={title} subtitle={subtitle} filename={filename} svgRef={svgRef}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {items.map((item, idx) => {
          const y = pad.top + idx * rowH;
          const bw = Math.max(2, (item.value / maxVal) * plotW);
          const truncLabel =
            item.label.length > 24 ? `${item.label.slice(0, 22)}...` : item.label;
          return (
            <g
              key={`${item.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={0}
                y={y}
                width={w}
                height={rowH}
                fill={hoveredIdx === idx ? '#F8FAFC' : 'transparent'}
              />
              <text
                x={pad.left - 10}
                y={y + rowH / 2 + 4}
                textAnchor="end"
                fontSize={11.5}
                fill="#334155"
              >
                {truncLabel}
              </text>
              <rect
                x={pad.left}
                y={y + 6}
                width={bw}
                height={rowH - 12}
                rx={3}
                fill={barColor}
                fillOpacity={hoveredIdx === idx ? 1 : 0.88}
              />
              <text
                x={pad.left + bw + 8}
                y={y + rowH / 2 + 4}
                fontSize={11}
                fill="#0F172A"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatCompactCurrency(item.value)}
                {item.secondary ? ` (${item.secondary})` : ''}
              </text>
            </g>
          );
        })}
      </svg>
      {hoveredIdx !== null && items[hoveredIdx] && (
        <div className="mt-2 pt-2 border-t border-slate-100 text-xs text-slate-600 font-mono-tabular flex justify-between">
          <span className="font-semibold text-slate-900">
            {items[hoveredIdx].label}
          </span>
          <span>
            {formatMoney(items[hoveredIdx].value)}
            {items[hoveredIdx].secondary ? ` · ${items[hoveredIdx].secondary}` : ''}
          </span>
        </div>
      )}
    </ChartFrame>
  );
};

export const CategoryRevenueChart: React.FC<{ data: CategoryMetric[] }> = ({
  data,
}) => (
  <HorizontalBarChart
    title="Revenue by Product Category"
    subtitle="Net revenue and percentage share across categories"
    filename="retailiq_category_revenue.svg"
    barColor="#0F766E"
    items={data.map((d) => ({
      label: d.category,
      value: d.revenue,
      secondary: `${d.revenueSharePct.toFixed(1)}%`,
    }))}
  />
);

export const RegionRevenueChart: React.FC<{ data: RegionMetric[] }> = ({
  data,
}) => (
  <HorizontalBarChart
    title="Revenue by Region"
    subtitle="Geographic revenue distribution and share"
    filename="retailiq_region_revenue.svg"
    barColor="#1D4ED8"
    items={data.map((d) => ({
      label: d.region,
      value: d.revenue,
      secondary: `${d.revenueSharePct.toFixed(1)}%`,
    }))}
  />
);

export const ProductRankChart: React.FC<{
  title: string;
  subtitle: string;
  filename: string;
  data: ProductMetric[];
  barColor: string;
}> = ({ title, subtitle, filename, data, barColor }) => (
  <HorizontalBarChart
    title={title}
    subtitle={subtitle}
    filename={filename}
    barColor={barColor}
    items={data.map((d) => ({
      label: d.productName,
      value: d.revenue,
      secondary: `${d.quantity} units`,
    }))}
  />
);

export const RfmSegmentsChart: React.FC<{ data: SegmentSummary[] }> = ({
  data,
}) => (
  <HorizontalBarChart
    title="Revenue Contribution by RFM Segment"
    subtitle="Recency, Frequency, and Monetary customer cohorts"
    filename="retailiq_rfm_segments.svg"
    barColor="#334155"
    items={data.map((s) => ({
      label: `${s.segment} (${s.customers})`,
      value: s.totalRevenue,
      secondary: `${s.revenueSharePct.toFixed(1)}%`,
    }))}
  />
);

export const FrequencyHistogramChart: React.FC<{
  data: FrequencyBucket[];
}> = ({ data }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const w = 580;
  const h = 240;
  const pad = { top: 20, right: 20, bottom: 38, left: 48 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  if (data.length === 0) {
    return (
      <ChartFrame
        title="Customer Purchase Frequency Distribution"
        filename="retailiq_purchase_frequency.svg"
        svgRef={svgRef}
      >
        <div className="h-48 flex items-center justify-center text-sm text-slate-500">
          No customer frequency data available.
        </div>
      </ChartFrame>
    );
  }

  const maxCount = Math.max(...data.map((d) => d.customerCount), 1) * 1.15;
  const slotW = plotW / data.length;
  const barW = Math.min(34, slotW * 0.68);

  return (
    <ChartFrame
      title="Customer Purchase Frequency Distribution"
      subtitle="Number of customers grouped by distinct order count"
      filename="retailiq_purchase_frequency.svg"
      svgRef={svgRef}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {[0, 0.5, 1].map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={w - pad.right}
                y2={y}
                stroke="#F1F5F9"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={11}
                fill="#64748B"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round(maxCount * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = pad.left + slotW * idx + slotW / 2;
          const bh = Math.max(2, (d.customerCount / maxCount) * plotH);
          const y = pad.top + plotH - bh;
          return (
            <g
              key={d.orderCount}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={bh}
                rx={3}
                fill={hoveredIdx === idx ? '#1D4ED8' : '#475569'}
              />
              <text
                x={cx}
                y={h - 14}
                textAnchor="middle"
                fontSize={10.5}
                fill="#475569"
                fontFamily="JetBrains Mono, monospace"
              >
                {d.orderCount}x
              </text>
              <text
                x={cx}
                y={y - 5}
                textAnchor="middle"
                fontSize={10}
                fill="#0F172A"
                fontFamily="JetBrains Mono, monospace"
              >
                {d.customerCount}
              </text>
            </g>
          );
        })}
      </svg>
    </ChartFrame>
  );
};

export const ProductVolumeVsRevenueScatter: React.FC<{
  data: ProductMetric[];
}> = ({ data }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const w = 620;
  const h = 260;
  const pad = { top: 20, right: 24, bottom: 40, left: 62 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  if (data.length === 0) {
    return (
      <ChartFrame
        title="Product Volume vs. Revenue Matrix"
        filename="retailiq_product_scatter.svg"
        svgRef={svgRef}
      >
        <div className="h-48 flex items-center justify-center text-sm text-slate-500">
          No products in current filter scope.
        </div>
      </ChartFrame>
    );
  }

  const maxQty = Math.max(...data.map((d) => d.quantity), 1) * 1.1;
  const maxRev = Math.max(...data.map((d) => d.revenue), 1) * 1.1;
  const categories = Array.from(new Set(data.map((d) => d.category)));
  const colors = ['#1D4ED8', '#0F766E', '#D97706', '#7C3AED', '#DC2626', '#475569'];

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <ChartFrame
      title="Product Volume vs. Revenue Comparison"
      subtitle="Units sold (horizontal) against net revenue (vertical), colored by category"
      filename="retailiq_product_scatter.svg"
      svgRef={svgRef}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {[0, 0.5, 1].map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={w - pad.right}
                y2={y}
                stroke="#F1F5F9"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={10.5}
                fill="#64748B"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatCompactCurrency(maxRev * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = pad.left + (d.quantity / maxQty) * plotW;
          const cy = pad.top + plotH - (d.revenue / maxRev) * plotH;
          const catIdx = categories.indexOf(d.category);
          const color = colors[catIdx % colors.length];
          const r = Math.max(4.5, Math.min(11, Math.sqrt(d.orders) * 1.8));
          return (
            <circle
              key={`${d.productId}-${idx}`}
              cx={cx}
              cy={cy}
              r={hoveredIdx === idx ? r + 2 : r}
              fill={color}
              fillOpacity={hoveredIdx === idx ? 0.95 : 0.72}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          );
        })}

        <text
          x={pad.left + plotW / 2}
          y={h - 10}
          textAnchor="middle"
          fontSize={11}
          fill="#64748B"
        >
          Total Quantity Sold (Units)
        </text>
      </svg>

      {hovered ? (
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono-tabular">
          <span className="font-semibold text-slate-900">
            {hovered.productName}
          </span>
          <span>{hovered.category}</span>
          <span>Revenue: {formatMoney(hovered.revenue)}</span>
          <span>Units: {hovered.quantity.toLocaleString()}</span>
          <span>Orders: {hovered.orders.toLocaleString()}</span>
        </div>
      ) : (
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-4 text-xs text-slate-500">
          {categories.map((cat, idx) => (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: colors[idx % colors.length] }}
              />
              {cat}
            </span>
          ))}
        </div>
      )}
    </ChartFrame>
  );
};

export const DiscountSensitivityChart: React.FC<{
  data: DiscountTierMetric[];
}> = ({ data }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const w = 640;
  const h = 280;
  const pad = { top: 22, right: 56, bottom: 42, left: 64 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  const hasAnyData = data.some((d) => d.netRevenue > 0 || d.quantity > 0);
  if (!hasAnyData) {
    return (
      <ChartFrame
        title="Discount Sensitivity: Net Revenue vs. Volume by Tier"
        subtitle="Comparing net revenue (bars) and unit volume (line) across discount tiers"
        filename="retailiq_discount_sensitivity.svg"
        svgRef={svgRef}
      >
        <div className="h-56 flex items-center justify-center text-sm text-slate-500">
          No discount tier records in current filter scope.
        </div>
      </ChartFrame>
    );
  }

  const maxRev = Math.max(...data.map((d) => d.netRevenue), 1) * 1.15;
  const maxQty = Math.max(...data.map((d) => d.quantity), 1) * 1.15;
  const slotW = plotW / data.length;
  const barW = Math.min(54, slotW * 0.56);

  const getCenterX = (idx: number) => pad.left + slotW * idx + slotW / 2;
  const getRevY = (val: number) => pad.top + plotH - (val / maxRev) * plotH;
  const getQtyY = (val: number) => pad.top + plotH - (val / maxQty) * plotH;

  const linePath = data
    .map(
      (d, i) =>
        `${i === 0 ? 'M' : 'L'} ${getCenterX(i).toFixed(1)} ${getQtyY(d.quantity).toFixed(1)}`
    )
    .join(' ');

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <ChartFrame
      title="Discount Sensitivity: Net Revenue vs. Volume by Tier"
      subtitle="Net revenue bars (left axis) overlaid with unit volume curve (right axis)"
      filename="retailiq_discount_sensitivity.svg"
      svgRef={svgRef}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto select-none"
      >
        <rect x={0} y={0} width={w} height={h} fill="#FFFFFF" />
        {ticks.map((t) => {
          const y = pad.top + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                y1={y}
                x2={w - pad.right}
                y2={y}
                stroke="#F1F5F9"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={10.5}
                fill="#1D4ED8"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatCompactCurrency(maxRev * t)}
              </text>
              <text
                x={w - pad.right + 8}
                y={y + 4}
                textAnchor="start"
                fontSize={10.5}
                fill="#0F766E"
                fontFamily="JetBrains Mono, monospace"
              >
                {Math.round(maxQty * t).toLocaleString()}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = getCenterX(idx);
          const revY = getRevY(d.netRevenue);
          const barH = Math.max(2, pad.top + plotH - revY);
          const isHov = hoveredIdx === idx;
          return (
            <g
              key={d.tier}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <rect
                x={cx - slotW / 2}
                y={pad.top}
                width={slotW}
                height={plotH}
                fill={isHov ? '#F8FAFC' : 'transparent'}
              />
              <rect
                x={cx - barW / 2}
                y={revY}
                width={barW}
                height={barH}
                rx={3}
                fill={isHov ? '#1E40AF' : '#1D4ED8'}
                fillOpacity={0.86}
              />
              <text
                x={cx}
                y={h - 14}
                textAnchor="middle"
                fontSize={11}
                fill="#334155"
                fontFamily="JetBrains Mono, monospace"
              >
                {d.tier}
              </text>
            </g>
          );
        })}

        <path
          d={linePath}
          fill="none"
          stroke="#0F766E"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />

        {data.map((d, idx) => {
          const cx = getCenterX(idx);
          const cy = getQtyY(d.quantity);
          return (
            <circle
              key={`pt-${d.tier}`}
              cx={cx}
              cy={cy}
              r={hoveredIdx === idx ? 5.5 : 4}
              fill="#0F766E"
              stroke="#FFFFFF"
              strokeWidth={1.5}
              pointerEvents="none"
            />
          );
        })}
      </svg>

      {hovered ? (
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono-tabular">
          <span className="font-semibold text-slate-900">
            Tier {hovered.tier}
          </span>
          <span>Net Rev: {formatMoney(hovered.netRevenue)} ({hovered.revenueSharePct.toFixed(1)}%)</span>
          <span>Volume: {hovered.quantity.toLocaleString()} units ({hovered.volumeSharePct.toFixed(1)}%)</span>
          <span>Orders: {hovered.orders.toLocaleString()}</span>
          <span>Discount Given: {formatMoney(hovered.discountGiven)}</span>
        </div>
      ) : (
        <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-blue-700 inline-block rounded-xs" />
            Net Revenue ($ · Left Axis)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-teal-700 inline-block" />
            Unit Volume (Units · Right Axis)
          </span>
        </div>
      )}
    </ChartFrame>
  );
};
