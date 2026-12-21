import { TableData } from "../types";

export type RangePreset = "3M" | "6M" | "YTD" | "1Y" | "2Y" | "ALL" | "CUSTOM";
export type PresetKey = Exclude<RangePreset, "CUSTOM">;

export interface CustomDateRange {
  start: string; // "YYYY-MM"
  end: string; // "YYYY-MM"
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PeriodChange {
  delta: number;
  formattedDelta: string;
  badgeText: string | null;
  direction: "up" | "down" | "flat";
}

export interface YAxisConfig {
  min: number;
  max: number;
  ticks: number[];
  formatTick: (value: number) => string;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const LONG_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function round(num: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function parseMonthKeyParts(
  monthKey: string
): { year: number; month: number } | null {
  const parts = monthKey.split("-");
  if (parts.length !== 2) return null;
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }
  return { year, month };
}

export function monthKeyToIndex(monthKey: string): number {
  const parsed = parseMonthKeyParts(monthKey);
  if (!parsed) return 0;
  return parsed.year * 12 + (parsed.month - 1);
}

export function indexToMonthKey(index: number): string {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function monthKeyToPickerDate(monthKey: string): Date {
  const parsed = parseMonthKeyParts(monthKey);
  if (!parsed) return new Date();
  return new Date(parsed.year, parsed.month - 1, 15);
}

export function pickerDateToMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function formatMonthKeyShort(monthKey: string): string {
  const parsed = parseMonthKeyParts(monthKey);
  if (!parsed) return monthKey;
  return `${SHORT_MONTHS[parsed.month - 1]} ${parsed.year}`;
}

export function formatMonthKeyCompact(monthKey: string): string {
  const parsed = parseMonthKeyParts(monthKey);
  if (!parsed) return monthKey;
  return `${SHORT_MONTHS[parsed.month - 1]} '${String(parsed.year).slice(-2)}`;
}

export function formatMonthKeyLong(monthKey: string): string {
  const parsed = parseMonthKeyParts(monthKey);
  if (!parsed) return monthKey;
  return `${LONG_MONTHS[parsed.month - 1]} ${parsed.year}`;
}

export function formatSignedCurrency(value: number): string {
  const abs = Math.abs(Math.round(value)).toLocaleString("en-US");
  if (value > 0) return `+$${abs}`;
  if (value < 0) return `-$${abs}`;
  return "$0";
}

export function getCalendarSpanMonths(data: TableData[]): number {
  if (data.length < 2) return data.length;
  const firstIdx = monthKeyToIndex(data[0].monthKey);
  const lastIdx = monthKeyToIndex(data[data.length - 1].monthKey);
  return Math.max(1, lastIdx - firstIdx + 1);
}

export function getDefaultPreset(data: TableData[]): PresetKey {
  if (data.length >= 2 && getCalendarSpanMonths(data) >= 12) {
    return "1Y";
  }
  return "ALL";
}

export interface PresetOption {
  key: PresetKey;
  label: string;
  enabled: boolean;
  reason?: string;
}

export function getPresetOptions(data: TableData[]): PresetOption[] {
  const span = getCalendarSpanMonths(data);
  const latest = data[data.length - 1];
  const latestYear = latest ? parseMonthKeyParts(latest.monthKey)?.year : null;
  const ytdCount = latestYear
    ? data.filter((d) => parseMonthKeyParts(d.monthKey)?.year === latestYear)
        .length
    : 0;

  const options: PresetOption[] = [
    {
      key: "3M",
      label: "3M",
      enabled: data.length >= 2 && span >= 3,
      reason: "Need at least 3 months of history",
    },
    {
      key: "6M",
      label: "6M",
      enabled: data.length >= 2 && span >= 4,
      reason: "Need at least 4 months of history",
    },
    {
      key: "YTD",
      label: "YTD",
      enabled: ytdCount >= 2,
      reason: "Need at least 2 months in the latest year",
    },
    {
      key: "1Y",
      label: "1Y",
      enabled: data.length >= 2 && span >= 7,
      reason: "Need at least 7 months of history",
    },
  ];

  if (span > 12) {
    options.push({
      key: "2Y",
      label: "2Y",
      enabled: data.length >= 2 && span >= 13,
      reason: "Need more than 1 year of history",
    });
  }

  options.push({
    key: "ALL",
    label: "ALL",
    enabled: data.length >= 1,
  });

  return options;
}

export function filterDataByRange(
  data: TableData[],
  preset: RangePreset,
  customRange: CustomDateRange | null
): TableData[] {
  if (data.length === 0) return [];
  if (preset === "ALL") return data;

  if (preset === "CUSTOM" && customRange) {
    const startIdx = monthKeyToIndex(customRange.start);
    const endIdx = monthKeyToIndex(customRange.end);
    const lo = Math.min(startIdx, endIdx);
    const hi = Math.max(startIdx, endIdx);
    return data.filter((d) => {
      const idx = monthKeyToIndex(d.monthKey);
      return idx >= lo && idx <= hi;
    });
  }

  const latest = data[data.length - 1];
  const latestIdx = monthKeyToIndex(latest.monthKey);

  if (preset === "YTD") {
    const latestYear = parseMonthKeyParts(latest.monthKey)?.year;
    if (!latestYear) return data;
    const janIdx = latestYear * 12;
    return data.filter((d) => {
      const idx = monthKeyToIndex(d.monthKey);
      return idx >= janIdx && idx <= latestIdx;
    });
  }

  const windowMonths: Record<"3M" | "6M" | "1Y" | "2Y", number> = {
    "3M": 3,
    "6M": 6,
    "1Y": 12,
    "2Y": 24,
  };

  const months = windowMonths[preset as "3M" | "6M" | "1Y" | "2Y"] ?? 12;
  const startIdx = latestIdx - (months - 1);
  return data.filter((d) => {
    const idx = monthKeyToIndex(d.monthKey);
    return idx >= startIdx && idx <= latestIdx;
  });
}

export function computePeriodChange(
  startValue: number,
  endValue: number
): PeriodChange {
  const delta = Math.round(endValue - startValue);
  const direction: "up" | "down" | "flat" =
    delta > 0 ? "up" : delta < 0 ? "down" : "flat";
  const formattedDelta = formatSignedCurrency(delta);

  if (delta === 0) {
    return { delta: 0, formattedDelta: "$0", badgeText: "0.0%", direction: "flat" };
  }

  if (startValue > 0 && endValue < 0) {
    return { delta, formattedDelta, badgeText: "Crossed negative", direction };
  }

  if (startValue < 0 && endValue > 0) {
    return { delta, formattedDelta, badgeText: "Crossed positive", direction };
  }

  if (startValue === 0) {
    return { delta, formattedDelta, badgeText: null, direction };
  }

  const pct = (delta / Math.abs(startValue)) * 100;
  const sign = pct > 0 ? "+" : "";
  const formattedPct = `${sign}${pct.toFixed(1)}%`;

  return {
    delta,
    formattedDelta,
    badgeText: formattedPct,
    direction,
  };
}

function niceStep(rawStep: number): number {
  if (rawStep <= 0 || !Number.isFinite(rawStep)) return 1000;
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / 10 ** exponent;

  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  return niceFraction * 10 ** exponent;
}

export function formatCompactCurrency(
  value: number,
  decimalsForThousands = 0,
  decimalsForMillions = 1
): string {
  if (value === 0) return "$0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);

  if (abs >= 1_000_000) {
    const scaled = abs / 1_000_000;
    const formatted =
      Number.isInteger(scaled) && decimalsForMillions <= 1
        ? String(scaled)
        : scaled.toFixed(decimalsForMillions).replace(/\.0+$/, "");
    return `${sign}$${formatted}M`;
  }

  if (abs >= 1_000) {
    const scaled = abs / 1_000;
    const formatted =
      decimalsForThousands === 0
        ? String(Math.round(scaled))
        : scaled.toFixed(decimalsForThousands).replace(/\.0+$/, "");
    return `${sign}$${formatted}k`;
  }

  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

export function computeNiceYAxis(
  values: number[],
  targetIntervals = 4
): YAxisConfig {
  if (values.length === 0) {
    return {
      min: 0,
      max: 10_000,
      ticks: [0, 2500, 5000, 7500, 10_000],
      formatTick: (v) => formatCompactCurrency(v, 1),
    };
  }

  let dataMin = Math.min(...values);
  let dataMax = Math.max(...values);

  if (dataMin === dataMax) {
    const pad =
      dataMin === 0 ? 1000 : Math.max(500, Math.abs(dataMin) * 0.12);
    dataMin -= pad;
    dataMax += pad;
  } else {
    const span = dataMax - dataMin;
    const pad = span * 0.12;
    // Keep non-negative series from artificially dipping below 0 due to padding
    dataMin = dataMin >= 0 ? Math.max(0, dataMin - pad) : dataMin - pad;
    // Keep non-positive series from artificially rising above 0 due to padding
    dataMax = dataMax <= 0 ? Math.min(0, dataMax + pad) : dataMax + pad;
  }

  const step = niceStep((dataMax - dataMin) / Math.max(2, targetIntervals));
  let min = Math.floor(dataMin / step) * step;
  let max = Math.ceil(dataMax / step) * step;

  if (min === max) {
    min -= step;
    max += step;
  }

  const ticks: number[] = [];
  const count = Math.min(8, Math.round((max - min) / step));
  for (let i = 0; i <= count; i++) {
    const val = round(min + i * step, 2);
    // Avoid floating point -0
    ticks.push(val === 0 ? 0 : val);
  }

  // Pick compact precision so adjacent ticks never collide
  const decimalsForThousands = step < 1_000 ? 1 : 0;
  const decimalsForMillions = step < 100_000 ? 2 : 1;

  const formatTick = (v: number) =>
    formatCompactCurrency(v, decimalsForThousands, decimalsForMillions);

  return { min, max, ticks, formatTick };
}

/**
 * Computes Fritsch–Carlson monotone cubic Hermite tangents for sorted X points.
 * Guarantees smooth interpolation without vertical overshoot past local extrema.
 */
function computeMonotoneTangents(points: Point2D[]): number[] {
  const n = points.length;
  if (n < 2) return [0];

  const slopes: number[] = [];
  const dx: number[] = [];

  for (let i = 0; i < n - 1; i++) {
    const deltaX = points[i + 1].x - points[i].x;
    dx.push(deltaX);
    slopes.push(deltaX === 0 ? 0 : (points[i + 1].y - points[i].y) / deltaX);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
  }

  // Clamp tangents to prevent overshoot on steep transitions
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const mag = a * a + b * b;
      if (mag > 9) {
        const tau = 3 / Math.sqrt(mag);
        tangents[i] = tau * a * slopes[i];
        tangents[i + 1] = tau * b * slopes[i];
      }
    }
  }

  return tangents;
}

export interface CubicSegment {
  fromIndex: number;
  toIndex: number;
  d: string;
}

export function buildMonotoneSegments(points: Point2D[]): CubicSegment[] {
  if (points.length < 2) return [];
  const tangents = computeMonotoneTangents(points);
  const segments: CubicSegment[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = (p1.x - p0.x) / 3;

    const cp1x = round(p0.x + h);
    const cp1y = round(p0.y + tangents[i] * h);
    const cp2x = round(p1.x - h);
    const cp2y = round(p1.y - tangents[i + 1] * h);

    segments.push({
      fromIndex: i,
      toIndex: i + 1,
      d: `M ${round(p0.x)} ${round(p0.y)} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${round(p1.x)} ${round(p1.y)}`,
    });
  }

  return segments;
}

export function buildMonotoneLinePath(points: Point2D[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${round(points[0].x)} ${round(points[0].y)}`;
  }

  const tangents = computeMonotoneTangents(points);
  const parts: string[] = [`M ${round(points[0].x)} ${round(points[0].y)}`];

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = (p1.x - p0.x) / 3;

    const cp1x = round(p0.x + h);
    const cp1y = round(p0.y + tangents[i] * h);
    const cp2x = round(p1.x - h);
    const cp2y = round(p1.y - tangents[i + 1] * h);

    parts.push(
      `C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${round(p1.x)} ${round(p1.y)}`
    );
  }

  return parts.join(" ");
}

export function buildMonotoneAreaPath(
  points: Point2D[],
  baselineY: number
): string {
  if (points.length < 2) return "";
  const line = buildMonotoneLinePath(points);
  const first = points[0];
  const last = points[points.length - 1];
  return `${line} L ${round(last.x)} ${round(baselineY)} L ${round(first.x)} ${round(baselineY)} Z`;
}
