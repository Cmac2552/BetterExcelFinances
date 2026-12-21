"use client";

import React, {
  startTransition,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  Layers,
  Minus,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import { TableData } from "../types";
import { formatCurrency } from "../utils/currencyUtils";
import {
  buildMonotoneAreaPath,
  buildMonotoneLinePath,
  buildMonotoneSegments,
  computeNiceYAxis,
  computePeriodChange,
  CustomDateRange,
  filterDataByRange,
  formatMonthKeyCompact,
  formatMonthKeyLong,
  formatMonthKeyShort,
  getDefaultPreset,
  getPresetOptions,
  monthKeyToIndex,
  monthKeyToPickerDate,
  pickerDateToMonthKey,
  RangePreset,
  round,
} from "../utils/netWorthChartUtils";
import { MonthPicker } from "@/components/ui/monthpicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface Props {
  tableData: TableData[];
  activeMonthKey?: string;
}

export function LineChart({ tableData, activeMonthKey }: Readonly<Props>) {
  const router = useRouter();
  const rawId = useId();
  const chartId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(600);

  // Ensure chronological order even if caller passes unsorted points
  const sortedData = useMemo(
    () => [...tableData].sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [tableData]
  );

  const defaultPreset = useMemo(
    () => getDefaultPreset(sortedData),
    [sortedData]
  );

  const [preset, setPreset] = useState<RangePreset>(defaultPreset);
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [editingBound, setEditingBound] = useState<"start" | "end">("start");
  const [draftRange, setDraftRange] = useState<CustomDateRange | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Track inner chart plot width (excluding padding) for crisp 1:1 SVG rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const style = window.getComputedStyle(el);
      const padX =
        Number.parseFloat(style.paddingLeft || "0") +
        Number.parseFloat(style.paddingRight || "0");
      const next = Math.round(el.clientWidth - padX);
      if (next > 0) setContainerWidth(next);
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const presetOptions = useMemo(
    () => getPresetOptions(sortedData),
    [sortedData]
  );

  // Keep preset valid if user's data span changes
  const effectivePreset: RangePreset = useMemo(() => {
    if (preset === "CUSTOM") return "CUSTOM";
    const match = presetOptions.find((o) => o.key === preset);
    if (match?.enabled) return preset;
    return defaultPreset;
  }, [preset, presetOptions, defaultPreset]);

  const visibleData = useMemo(
    () => filterDataByRange(sortedData, effectivePreset, customRange),
    [sortedData, effectivePreset, customRange]
  );

  // Clear hover index if visible series shrinks
  const safeHoveredIdx =
    hoveredIdx !== null && hoveredIdx < visibleData.length ? hoveredIdx : null;

  const hasBreakdownData = useMemo(
    () =>
      visibleData.some(
        (d) => d.assets !== undefined || d.debts !== undefined
      ),
    [visibleData]
  );

  const earliestMonthKey = sortedData[0]?.monthKey;
  const latestMonthKey = sortedData[sortedData.length - 1]?.monthKey;

  const openCustomPopover = (open: boolean) => {
    if (open && earliestMonthKey && latestMonthKey) {
      const currentStart =
        customRange?.start ??
        visibleData[0]?.monthKey ??
        earliestMonthKey;
      const currentEnd =
        customRange?.end ??
        visibleData[visibleData.length - 1]?.monthKey ??
        latestMonthKey;
      setDraftRange({ start: currentStart, end: currentEnd });
      setEditingBound("start");
    }
    setCustomOpen(open);
  };

  const handleDraftMonthSelect = (picked: Date) => {
    const pickedKey = pickerDateToMonthKey(picked);
    const baseStart = draftRange?.start ?? earliestMonthKey ?? pickedKey;
    const baseEnd = draftRange?.end ?? latestMonthKey ?? pickedKey;

    if (editingBound === "start") {
      const nextEnd = pickedKey > baseEnd ? pickedKey : baseEnd;
      const next = { start: pickedKey, end: nextEnd };
      setDraftRange(next);
      setCustomRange(next);
      setPreset("CUSTOM");
      setEditingBound("end");
    } else {
      const nextStart = pickedKey < baseStart ? pickedKey : baseStart;
      const next = { start: nextStart, end: pickedKey };
      setDraftRange(next);
      setCustomRange(next);
      setPreset("CUSTOM");
      setCustomOpen(false);
    }
  };

  const handleResetRange = () => {
    setCustomRange(null);
    setDraftRange(null);
    setPreset(defaultPreset);
    setCustomOpen(false);
  };

  // Period change summary (resting = full visible range; scrubbing = start -> hovered)
  const firstPoint = visibleData[0];
  const lastPoint = visibleData[visibleData.length - 1];
  const activePoint =
    safeHoveredIdx !== null ? visibleData[safeHoveredIdx] : null;
  const readoutPoint = activePoint ?? lastPoint ?? null;

  const periodChange = useMemo(() => {
    if (!firstPoint || !lastPoint || visibleData.length < 2) return null;
    const target = activePoint ?? lastPoint;
    return computePeriodChange(firstPoint.value, target.value);
  }, [firstPoint, lastPoint, activePoint, visibleData.length]);

  const momChange = useMemo(() => {
    if (safeHoveredIdx === null || safeHoveredIdx <= 0) return null;
    const prev = visibleData[safeHoveredIdx - 1];
    const curr = visibleData[safeHoveredIdx];
    return {
      ...computePeriodChange(prev.value, curr.value),
      prevMonthKey: prev.monthKey,
    };
  }, [safeHoveredIdx, visibleData]);

  // SVG Layout geometry
  const isCompact = containerWidth < 460;
  const svgWidth = Math.max(260, containerWidth);
  const svgHeight = isCompact ? 215 : 255;
  const padLeft = isCompact ? 48 : 56;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = Math.max(100, svgWidth - padLeft - padRight);
  const plotHeight = Math.max(80, svgHeight - padTop - padBottom);
  const plotBottom = padTop + plotHeight;

  // Y-axis domain (includes assets & debts if overlay is active)
  const yAxis = useMemo(() => {
    const vals: number[] = [];
    for (const d of visibleData) {
      vals.push(d.value);
      if (showBreakdown && hasBreakdownData) {
        if (d.assets !== undefined) vals.push(d.assets);
        if (d.debts !== undefined) vals.push(d.debts);
      }
    }
    return computeNiceYAxis(vals, isCompact ? 3 : 4);
  }, [visibleData, showBreakdown, hasBreakdownData, isCompact]);

  // Map data points into pixel coordinates (calendar-proportional X)
  const plottedPoints = useMemo(() => {
    if (visibleData.length === 0) return [];

    const indices = visibleData.map((d) => monthKeyToIndex(d.monthKey));
    const minIdx = indices[0];
    const maxIdx = indices[indices.length - 1];
    const idxSpan = Math.max(1, maxIdx - minIdx);
    const ySpan = Math.max(1, yAxis.max - yAxis.min);

    const toY = (val: number) =>
      round(padTop + ((yAxis.max - val) / ySpan) * plotHeight);

    return visibleData.map((d, i) => {
      const x =
        visibleData.length === 1
          ? round(padLeft + plotWidth / 2)
          : round(padLeft + ((indices[i] - minIdx) / idxSpan) * plotWidth);
      return {
        ...d,
        index: i,
        monthIndex: indices[i],
        x,
        y: toY(d.value),
        assetsY: d.assets !== undefined ? toY(d.assets) : undefined,
        debtsY: d.debts !== undefined ? toY(d.debts) : undefined,
      };
    });
  }, [visibleData, yAxis, padLeft, padTop, plotWidth, plotHeight]);

  // Zero-line coordinate & split clip geometry
  const spansZero = yAxis.min < 0 && yAxis.max > 0;
  const allNegative =
    visibleData.length > 0 && visibleData.every((d) => d.value < 0);
  const yZero = useMemo(() => {
    const ySpan = Math.max(1, yAxis.max - yAxis.min);
    return round(padTop + ((yAxis.max - 0) / ySpan) * plotHeight);
  }, [yAxis, padTop, plotHeight]);

  const areaBaselineY = spansZero
    ? Math.min(plotBottom, Math.max(padTop, yZero))
    : plotBottom;

  const splitClipY = spansZero
    ? Math.min(plotBottom, Math.max(padTop, yZero))
    : allNegative
      ? padTop
      : plotBottom;

  // Monotone spline paths + gap detection
  const { areaPath, segments, hasContiguousSegments, assetsPath, debtsPath } =
    useMemo(() => {
      const pts = plottedPoints.map((p) => ({ x: p.x, y: p.y }));
      const segs = buildMonotoneSegments(pts);
      const contiguous = plottedPoints.some(
        (p, i) => i > 0 && p.monthIndex - plottedPoints[i - 1].monthIndex === 1
      );

      const assetPts = plottedPoints
        .filter((p) => p.assetsY !== undefined)
        .map((p) => ({ x: p.x, y: p.assetsY as number }));
      const debtPts = plottedPoints
        .filter((p) => p.debtsY !== undefined)
        .map((p) => ({ x: p.x, y: p.debtsY as number }));

      return {
        areaPath: buildMonotoneAreaPath(pts, areaBaselineY),
        segments: segs,
        hasContiguousSegments: contiguous,
        assetsPath: assetPts.length >= 2 ? buildMonotoneLinePath(assetPts) : "",
        debtsPath: debtPts.length >= 2 ? buildMonotoneLinePath(debtPts) : "",
      };
    }, [plottedPoints, areaBaselineY]);

  // Choose non-overlapping X-axis tick labels
  const xTicks = useMemo(() => {
    if (plottedPoints.length === 0) return [];
    if (plottedPoints.length === 1) return [plottedPoints[0]];

    const minSpacing = isCompact ? 62 : 76;
    const maxLabels = Math.max(2, Math.floor(plotWidth / minSpacing));
    if (plottedPoints.length <= maxLabels) {
      // Still verify pixel distance between adjacent points (e.g. clustered points with a big gap)
      const picked: typeof plottedPoints = [];
      for (const pt of plottedPoints) {
        const last = picked[picked.length - 1];
        if (!last || pt.x - last.x >= minSpacing * 0.72) {
          picked.push(pt);
        }
      }
      const lastPt = plottedPoints[plottedPoints.length - 1];
      if (
        picked[picked.length - 1]?.monthKey !== lastPt.monthKey &&
        lastPt.x - picked[picked.length - 1].x >= minSpacing * 0.55
      ) {
        picked.push(lastPt);
      }
      return picked;
    }

    const picked: typeof plottedPoints = [];
    const step = (plottedPoints.length - 1) / (maxLabels - 1);
    for (let i = 0; i < maxLabels; i++) {
      const idx = Math.round(i * step);
      const pt = plottedPoints[idx];
      const prev = picked[picked.length - 1];
      if (pt && (!prev || pt.x - prev.x >= minSpacing * 0.65)) {
        picked.push(pt);
      }
    }
    return picked;
  }, [plottedPoints, plotWidth, isCompact]);

  const sameYearRange = useMemo(() => {
    if (visibleData.length < 2) return false;
    return (
      visibleData[0].monthKey.slice(0, 4) ===
      visibleData[visibleData.length - 1].monthKey.slice(0, 4)
    );
  }, [visibleData]);

  // Pointer scrubbing handler
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (plottedPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pointerX = ((e.clientX - rect.left) / rect.width) * svgWidth;

    let nearestIdx = 0;
    let nearestDist = Infinity;
    for (let i = 0; i < plottedPoints.length; i++) {
      const dist = Math.abs(plottedPoints[i].x - pointerX);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdx = i;
      }
    }
    setHoveredIdx(nearestIdx);
  };

  const navigateToMonth = (monthKey: string) => {
    if (monthKey === activeMonthKey) return;
    startTransition(() => {
      router.push(`/dashboard?month=${monthKey}`);
      router.refresh();
    });
  };

  const handleSvgClick = () => {
    if (safeHoveredIdx === null) return;
    const pt = plottedPoints[safeHoveredIdx];
    if (pt) navigateToMonth(pt.monthKey);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (plottedPoints.length === 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setHoveredIdx((prev) =>
        prev === null ? 0 : Math.min(plottedPoints.length - 1, prev + 1)
      );
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setHoveredIdx((prev) =>
        prev === null
          ? plottedPoints.length - 1
          : Math.max(0, prev - 1)
      );
    } else if (e.key === "Escape") {
      setHoveredIdx(null);
    } else if (e.key === "Enter" && safeHoveredIdx !== null) {
      const pt = plottedPoints[safeHoveredIdx];
      if (pt) navigateToMonth(pt.monthKey);
    }
  };

  const hoveredPlotted =
    safeHoveredIdx !== null ? plottedPoints[safeHoveredIdx] : null;
  const activeDashboardPlotted = activeMonthKey
    ? plottedPoints.find((p) => p.monthKey === activeMonthKey) ?? null
    : null;

  const isPositiveChange = periodChange?.direction === "up";
  const isNegativeChange = periodChange?.direction === "down";

  const customLabel =
    effectivePreset === "CUSTOM" && customRange
      ? `${formatMonthKeyCompact(customRange.start)} – ${formatMonthKeyCompact(
          customRange.end
        )}`
      : null;

  const rangeSubtitle =
    firstPoint && lastPoint
      ? firstPoint.monthKey === lastPoint.monthKey
        ? formatMonthKeyShort(firstPoint.monthKey)
        : `${formatMonthKeyShort(firstPoint.monthKey)} – ${formatMonthKeyShort(
            lastPoint.monthKey
          )}`
      : "No recorded snapshots";

  return (
    <div className="w-full rounded-2xl border border-[#f4f0e1]/[0.08] bg-[#16181C] p-4 sm:p-5 shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
      {/* Header Row: Performance Readout (Left) + Range Controls (Right) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {/* Left: Live Performance Readout */}
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50">
            {activePoint ? (
              <>
                <span className="font-mono text-[#f4f0e1]/80">
                  {formatMonthKeyLong(activePoint.monthKey)}
                </span>
                {activePoint.monthKey === activeMonthKey && (
                  <span className="rounded-full bg-[#00A896]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#00A896] border border-[#00A896]/30">
                    Viewing
                  </span>
                )}
              </>
            ) : (
              <span>Net Worth Trend · {rangeSubtitle}</span>
            )}
          </div>

          {activePoint ? (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#f4f0e1]">
                {formatCurrency(activePoint.value)}
              </span>
              {periodChange && activePoint.monthKey !== firstPoint?.monthKey && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                    isPositiveChange
                      ? "border-[#00A896]/35 bg-[#00A896]/15 text-[#00A896]"
                      : isNegativeChange
                        ? "border-[#7B0323] bg-[#7B0323]/35 text-[#E06C84]"
                        : "border-[#f4f0e1]/15 bg-[#f4f0e1]/5 text-[#f4f0e1]/70"
                  }`}
                >
                  {periodChange.formattedDelta}
                  {periodChange.badgeText ? ` (${periodChange.badgeText})` : ""}
                </span>
              )}
            </div>
          ) : periodChange ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-mono text-xl sm:text-2xl font-bold tabular-nums ${
                  isPositiveChange
                    ? "text-[#00A896]"
                    : isNegativeChange
                      ? "text-[#E06C84]"
                      : "text-[#f4f0e1]"
                }`}
              >
                {periodChange.formattedDelta}
              </span>
              {periodChange.badgeText && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${
                    isPositiveChange
                      ? "border-[#00A896]/35 bg-[#00A896]/15 text-[#00A896]"
                      : isNegativeChange
                        ? "border-[#7B0323] bg-[#7B0323]/35 text-[#E06C84]"
                        : "border-[#f4f0e1]/15 bg-[#f4f0e1]/5 text-[#f4f0e1]/70"
                  }`}
                >
                  {isPositiveChange ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : isNegativeChange ? (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  ) : (
                    <Minus className="h-3 w-3" />
                  )}
                  {periodChange.badgeText}
                </span>
              )}
              <span className="text-xs text-[#f4f0e1]/45">
                {effectivePreset === "CUSTOM"
                  ? "selected range"
                  : effectivePreset === "ALL"
                    ? "all time"
                    : `past ${effectivePreset}`}
              </span>
            </div>
          ) : visibleData.length === 1 ? (
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#f4f0e1]">
                {formatCurrency(visibleData[0].value)}
              </span>
              <span className="text-xs text-[#f4f0e1]/45">
                Single snapshot
              </span>
            </div>
          ) : (
            <div className="font-mono text-lg font-semibold text-[#f4f0e1]/60">
              —
            </div>
          )}
        </div>

        {/* Right: Segmented Presets + Custom Range Picker */}
        {sortedData.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
            <div
              role="group"
              aria-label="Chart time range"
              className="inline-flex items-center rounded-lg border border-[#f4f0e1]/[0.08] bg-[#141414] p-0.5"
            >
              {presetOptions.map((opt) => {
                const isActive = effectivePreset === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={!opt.enabled}
                    title={opt.enabled ? undefined : opt.reason}
                    onClick={() => {
                      setPreset(opt.key);
                      setHoveredIdx(null);
                    }}
                    className={`rounded-md px-2 sm:px-2.5 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1] ${
                      isActive
                        ? "bg-[#f4f0e1] text-[#141414] font-semibold shadow-sm"
                        : opt.enabled
                          ? "text-[#f4f0e1]/60 hover:text-[#f4f0e1] hover:bg-white/[0.04]"
                          : "text-[#f4f0e1]/25 cursor-not-allowed"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Custom Start/End Month Popover */}
            {sortedData.length >= 2 && earliestMonthKey && latestMonthKey && (
              <Popover open={customOpen} onOpenChange={openCustomPopover}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Custom date range"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1] ${
                      effectivePreset === "CUSTOM"
                        ? "border-[#f4f0e1] bg-[#f4f0e1] text-[#141414] font-semibold shadow-sm"
                        : "border-[#f4f0e1]/[0.08] bg-[#141414] text-[#f4f0e1]/70 hover:text-[#f4f0e1] hover:border-[#f4f0e1]/25"
                    }`}
                  >
                    <CalendarRange className="h-3.5 w-3.5 shrink-0" />
                    <span className={customLabel ? "" : "hidden sm:inline"}>
                      {customLabel ?? "Custom"}
                    </span>
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-auto rounded-xl border border-[#f4f0e1]/15 bg-[#1E2228] p-3 text-[#f4f0e1] shadow-2xl"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#f4f0e1]/70">
                        Custom Range
                      </span>
                      <button
                        type="button"
                        onClick={handleResetRange}
                        className="inline-flex items-center gap-1 text-xs text-[#f4f0e1]/60 hover:text-[#f4f0e1] transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>

                    {/* From / To Tabs */}
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#141414] p-1 border border-[#f4f0e1]/[0.08]">
                      <button
                        type="button"
                        onClick={() => setEditingBound("start")}
                        className={`rounded-md px-2.5 py-1.5 text-left transition-colors ${
                          editingBound === "start"
                            ? "bg-[#f4f0e1] text-[#141414]"
                            : "text-[#f4f0e1]/70 hover:text-[#f4f0e1]"
                        }`}
                      >
                        <div className="text-[10px] uppercase tracking-wider opacity-70">
                          From
                        </div>
                        <div className="font-mono text-xs font-semibold">
                          {formatMonthKeyShort(
                            draftRange?.start ?? earliestMonthKey
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBound("end")}
                        className={`rounded-md px-2.5 py-1.5 text-left transition-colors ${
                          editingBound === "end"
                            ? "bg-[#f4f0e1] text-[#141414]"
                            : "text-[#f4f0e1]/70 hover:text-[#f4f0e1]"
                        }`}
                      >
                        <div className="text-[10px] uppercase tracking-wider opacity-70">
                          To
                        </div>
                        <div className="font-mono text-xs font-semibold">
                          {formatMonthKeyShort(
                            draftRange?.end ?? latestMonthKey
                          )}
                        </div>
                      </button>
                    </div>

                    <div className="overflow-hidden rounded-lg bg-[#f4f0e1] text-black">
                      <MonthPicker
                        key={`${editingBound}-${
                          editingBound === "start"
                            ? draftRange?.start
                            : draftRange?.end
                        }`}
                        selectedMonth={monthKeyToPickerDate(
                          editingBound === "start"
                            ? draftRange?.start ?? earliestMonthKey
                            : draftRange?.end ?? latestMonthKey
                        )}
                        minDate={
                          editingBound === "end" && draftRange?.start
                            ? monthKeyToPickerDate(draftRange.start)
                            : monthKeyToPickerDate(earliestMonthKey)
                        }
                        maxDate={monthKeyToPickerDate(latestMonthKey)}
                        onMonthSelect={handleDraftMonthSelect}
                        className="bg-[#f4f0e1]"
                      />
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}
      </div>

      {/* Sub-bar: Assets & Debts Breakdown Legend + Overlay Toggle */}
      {hasBreakdownData && readoutPoint && visibleData.length >= 2 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 font-mono tabular-nums">
            {readoutPoint.assets !== undefined && (
              <span className="inline-flex items-center gap-1.5 text-[#00A896]">
                <span className="h-2 w-2 rounded-full bg-[#00A896]" />
                Assets {formatCurrency(readoutPoint.assets)}
              </span>
            )}
            {readoutPoint.debts !== undefined && (
              <span className="inline-flex items-center gap-1.5 text-[#E06C84]">
                <span className="h-2 w-2 rounded-full bg-[#7B0323] ring-1 ring-[#E06C84]/60" />
                Debts {formatCurrency(readoutPoint.debts)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowBreakdown((prev) => !prev)}
            aria-pressed={showBreakdown}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1] ${
              showBreakdown
                ? "border-[#00A896]/50 bg-[#00A896]/15 text-[#f4f0e1]"
                : "border-[#f4f0e1]/[0.08] bg-[#141414] text-[#f4f0e1]/55 hover:text-[#f4f0e1]"
            }`}
          >
            <Layers className="h-3 w-3" />
            {showBreakdown ? "Hide breakdown" : "Overlay assets & debts"}
          </button>
        </div>
      )}

      {/* Chart Canvas Container */}
      <div
        ref={containerRef}
        tabIndex={visibleData.length >= 2 ? 0 : -1}
        onKeyDown={handleKeyDown}
        onBlur={() => setHoveredIdx(null)}
        className="relative mt-3 rounded-xl border border-[#f4f0e1]/[0.06] bg-[#141414] p-2 sm:p-3 outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]/60"
      >
        {/* State 1: Empty History */}
        {sortedData.length === 0 ? (
          <div className="relative flex h-[220px] sm:h-[250px] flex-col items-center justify-center text-center px-4 overflow-hidden">
            <svg
              viewBox="0 0 400 120"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full opacity-15"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 0 95 C 80 85, 130 65, 200 70 C 270 75, 320 35, 400 25 L 400 120 L 0 120 Z"
                fill="#00A896"
              />
              <path
                d="M 0 95 C 80 85, 130 65, 200 70 C 270 75, 320 35, 400 25"
                fill="none"
                stroke="#00A896"
                strokeWidth="2"
              />
            </svg>
            <div className="relative z-10 flex flex-col items-center gap-2 max-w-xs">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#00A896]/30 bg-[#00A896]/10">
                <TrendingUp className="h-5 w-5 text-[#00A896]" />
              </div>
              <p className="text-sm font-semibold text-[#f4f0e1]">
                No net worth history yet
              </p>
              <p className="text-xs leading-relaxed text-[#f4f0e1]/55">
                Add your accounts below to record this month&apos;s snapshot and
                start tracking your trajectory over time.
              </p>
            </div>
          </div>
        ) : visibleData.length === 0 ? (
          /* State 2: Custom range has no recorded snapshots */
          <div className="flex h-[220px] sm:h-[250px] flex-col items-center justify-center gap-2.5 text-center px-4">
            <p className="text-sm font-medium text-[#f4f0e1]/80">
              No snapshots recorded in this date range
            </p>
            <button
              type="button"
              onClick={handleResetRange}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#f4f0e1]/15 bg-[#1E2228] px-3 py-1.5 text-xs font-medium text-[#f4f0e1] hover:bg-[#f4f0e1]/10 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset range
            </button>
          </div>
        ) : visibleData.length === 1 ? (
          /* State 3: Single recorded snapshot */
          <div className="flex h-[220px] sm:h-[250px] flex-col items-center justify-center gap-3 text-center px-4">
            <div className="relative flex items-center justify-center">
              <span
                className={`absolute h-10 w-10 rounded-full animate-pulse ${
                  visibleData[0].value >= 0
                    ? "bg-[#00A896]/20"
                    : "bg-[#7B0323]/40"
                }`}
              />
              <span
                className={`relative h-3.5 w-3.5 rounded-full border-2 border-[#f4f0e1] ${
                  visibleData[0].value >= 0 ? "bg-[#00A896]" : "bg-[#E06C84]"
                }`}
              />
            </div>
            <div className="space-y-1">
              <p className="font-mono text-lg font-bold tabular-nums text-[#f4f0e1]">
                {formatCurrency(visibleData[0].value)}
              </p>
              <p className="font-mono text-xs text-[#f4f0e1]/60">
                {formatMonthKeyLong(visibleData[0].monthKey)}
              </p>
              <p className="text-xs text-[#f4f0e1]/45 pt-1">
                Record another month to visualize your net worth trend.
              </p>
            </div>
          </div>
        ) : (
          /* State 4: Interactive Multi-Month SVG Area Chart */
          <div className="relative select-none">
            <svg
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="block w-full overflow-visible cursor-crosshair touch-none"
              role="img"
              aria-label={`Net worth chart from ${formatMonthKeyShort(
                firstPoint.monthKey
              )} to ${formatMonthKeyShort(lastPoint.monthKey)}`}
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerMove}
              onPointerLeave={() => setHoveredIdx(null)}
              onClick={handleSvgClick}
            >
              <defs>
                {/* Positive area gradient (Teal) */}
                <linearGradient
                  id={`${chartId}-pos-fill`}
                  x1="0"
                  y1={padTop}
                  x2="0"
                  y2={splitClipY}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#00A896" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#00A896" stopOpacity="0.01" />
                </linearGradient>

                {/* Negative area gradient (Burgundy) */}
                <linearGradient
                  id={`${chartId}-neg-fill`}
                  x1="0"
                  y1={splitClipY}
                  x2="0"
                  y2={plotBottom}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop
                    offset="0%"
                    stopColor="#7B0323"
                    stopOpacity={spansZero ? "0.08" : "0.34"}
                  />
                  <stop
                    offset="100%"
                    stopColor="#7B0323"
                    stopOpacity={spansZero ? "0.42" : "0.02"}
                  />
                </linearGradient>

                {/* Exact $0 split clip regions */}
                <clipPath id={`${chartId}-clip-above`}>
                  <rect
                    x={padLeft - 4}
                    y={0}
                    width={plotWidth + 8}
                    height={Math.max(0, splitClipY)}
                  />
                </clipPath>
                <clipPath id={`${chartId}-clip-below`}>
                  <rect
                    x={padLeft - 4}
                    y={splitClipY}
                    width={plotWidth + 8}
                    height={Math.max(0, svgHeight - splitClipY)}
                  />
                </clipPath>
              </defs>

              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yAxis.ticks.map((tick) => {
                const ySpan = Math.max(1, yAxis.max - yAxis.min);
                const y = round(padTop + ((yAxis.max - tick) / ySpan) * plotHeight);
                const isZeroLine = spansZero && tick === 0;
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={svgWidth - padRight}
                      y1={y}
                      y2={y}
                      stroke={
                        isZeroLine
                          ? "rgba(244,240,225,0.28)"
                          : "rgba(244,240,225,0.06)"
                      }
                      strokeWidth={isZeroLine ? 1.2 : 1}
                      strokeDasharray={isZeroLine ? "4 4" : "3 4"}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="font-mono text-[10px] sm:text-[11px]"
                      fill={
                        isZeroLine
                          ? "rgba(244,240,225,0.75)"
                          : "rgba(244,240,225,0.45)"
                      }
                    >
                      {yAxis.formatTick(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Explicit $0 Reference Line if not already a grid tick */}
              {spansZero && !yAxis.ticks.includes(0) && (
                <g>
                  <line
                    x1={padLeft}
                    x2={svgWidth - padRight}
                    y1={yZero}
                    y2={yZero}
                    stroke="rgba(244,240,225,0.28)"
                    strokeWidth={1.2}
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padLeft - 8}
                    y={yZero + 3.5}
                    textAnchor="end"
                    className="font-mono text-[10px]"
                    fill="rgba(244,240,225,0.75)"
                  >
                    $0
                  </text>
                </g>
              )}

              {/* Split Area Fills */}
              {!allNegative && (
                <path
                  d={areaPath}
                  fill={`url(#${chartId}-pos-fill)`}
                  clipPath={`url(#${chartId}-clip-above)`}
                />
              )}
              {(spansZero || allNegative) && (
                <path
                  d={areaPath}
                  fill={`url(#${chartId}-neg-fill)`}
                  clipPath={`url(#${chartId}-clip-below)`}
                />
              )}

              {/* Optional Assets & Debts Breakdown Curves */}
              {showBreakdown && hasBreakdownData && (
                <g className="pointer-events-none">
                  {assetsPath && (
                    <path
                      d={assetsPath}
                      fill="none"
                      stroke="#00A896"
                      strokeWidth={1.5}
                      strokeOpacity={0.55}
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                    />
                  )}
                  {debtsPath && (
                    <path
                      d={debtsPath}
                      fill="none"
                      stroke="#E06C84"
                      strokeWidth={1.5}
                      strokeOpacity={0.7}
                      strokeDasharray="4 3"
                      strokeLinecap="round"
                    />
                  )}
                </g>
              )}

              {/* Split Primary Net Worth Stroke (dashed across multi-month gaps when contiguous months exist) */}
              {segments.map((seg) => {
                const isGap =
                  hasContiguousSegments &&
                  plottedPoints[seg.toIndex].monthIndex -
                    plottedPoints[seg.fromIndex].monthIndex >
                    1;
                return (
                  <g key={`${seg.fromIndex}-${seg.toIndex}`}>
                    {!allNegative && (
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#00A896"
                        strokeWidth={isGap ? 1.8 : 2.4}
                        strokeOpacity={isGap ? 0.65 : 1}
                        strokeDasharray={isGap ? "5 4" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        clipPath={`url(#${chartId}-clip-above)`}
                      />
                    )}
                    {(spansZero || allNegative) && (
                      <path
                        d={seg.d}
                        fill="none"
                        stroke="#E06C84"
                        strokeWidth={isGap ? 1.8 : 2.4}
                        strokeOpacity={isGap ? 0.65 : 1}
                        strokeDasharray={isGap ? "5 4" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        clipPath={`url(#${chartId}-clip-below)`}
                      />
                    )}
                  </g>
                );
              })}

              {/* Subtle Data Nodes (shown for compact series <= 14 points) */}
              {plottedPoints.length <= 14 &&
                plottedPoints.map((pt) => {
                  const isHovered = hoveredPlotted?.monthKey === pt.monthKey;
                  const isActiveMonth = pt.monthKey === activeMonthKey;
                  if (isHovered || isActiveMonth) return null;
                  return (
                    <circle
                      key={`dot-${pt.monthKey}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={2.5}
                      fill="#141414"
                      stroke={pt.value >= 0 ? "#00A896" : "#E06C84"}
                      strokeWidth={1.6}
                    />
                  );
                })}

              {/* Persistent Marker for Currently Viewed Dashboard Month */}
              {activeDashboardPlotted &&
                hoveredPlotted?.monthKey !== activeDashboardPlotted.monthKey && (
                  <g className="pointer-events-none">
                    <circle
                      cx={activeDashboardPlotted.x}
                      cy={activeDashboardPlotted.y}
                      r={7}
                      fill={
                        activeDashboardPlotted.value >= 0
                          ? "#00A896"
                          : "#E06C84"
                      }
                      fillOpacity={0.18}
                    />
                    <circle
                      cx={activeDashboardPlotted.x}
                      cy={activeDashboardPlotted.y}
                      r={4}
                      fill="#141414"
                      stroke="#f4f0e1"
                      strokeWidth={1.8}
                    />
                  </g>
                )}

              {/* Hover Crosshair & Glowing 3-Layer Active Point */}
              {hoveredPlotted && (
                <g className="pointer-events-none">
                  <line
                    x1={hoveredPlotted.x}
                    x2={hoveredPlotted.x}
                    y1={padTop}
                    y2={plotBottom}
                    stroke="rgba(244,240,225,0.22)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                  />

                  {showBreakdown &&
                    hoveredPlotted.assetsY !== undefined && (
                      <circle
                        cx={hoveredPlotted.x}
                        cy={hoveredPlotted.assetsY}
                        r={3.5}
                        fill="#141414"
                        stroke="#00A896"
                        strokeWidth={1.8}
                      />
                    )}
                  {showBreakdown &&
                    hoveredPlotted.debtsY !== undefined && (
                      <circle
                        cx={hoveredPlotted.x}
                        cy={hoveredPlotted.debtsY}
                        r={3.5}
                        fill="#141414"
                        stroke="#E06C84"
                        strokeWidth={1.8}
                      />
                    )}

                  <circle
                    cx={hoveredPlotted.x}
                    cy={hoveredPlotted.y}
                    r={10}
                    fill={hoveredPlotted.value >= 0 ? "#00A896" : "#E06C84"}
                    fillOpacity={0.22}
                  />
                  <circle
                    cx={hoveredPlotted.x}
                    cy={hoveredPlotted.y}
                    r={5}
                    fill={hoveredPlotted.value >= 0 ? "#00A896" : "#E06C84"}
                    stroke="#141414"
                    strokeWidth={2}
                  />
                  <circle
                    cx={hoveredPlotted.x}
                    cy={hoveredPlotted.y}
                    r={2.2}
                    fill="#f4f0e1"
                  />
                </g>
              )}

              {/* X-Axis Labels */}
              {xTicks.map((pt) => {
                const isHighlighted =
                  hoveredPlotted?.monthKey === pt.monthKey ||
                  pt.monthKey === activeMonthKey;
                const label = sameYearRange
                  ? formatMonthKeyShort(pt.monthKey).split(" ")[0]
                  : formatMonthKeyCompact(pt.monthKey);
                return (
                  <text
                    key={`x-${pt.monthKey}`}
                    x={pt.x}
                    y={svgHeight - 6}
                    textAnchor="middle"
                    className="font-mono text-[10px] sm:text-[11px]"
                    fill={
                      isHighlighted
                        ? "#f4f0e1"
                        : "rgba(244,240,225,0.45)"
                    }
                  >
                    {label}
                  </text>
                );
              })}
            </svg>

            {/* Floating Dark Tooltip */}
            {hoveredPlotted && (
              <div
                className="pointer-events-none absolute top-2 z-20 min-w-[176px] max-w-[225px] rounded-xl border border-[#f4f0e1]/15 bg-[#1E2228]/95 px-3 py-2.5 text-xs text-[#f4f0e1] shadow-2xl backdrop-blur-sm transition-transform duration-75"
                style={{
                  left:
                    hoveredPlotted.x > svgWidth * 0.58
                      ? Math.max(8, hoveredPlotted.x - 208)
                      : Math.min(svgWidth - 196, hoveredPlotted.x + 14),
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[#f4f0e1]/75">
                    {formatMonthKeyLong(hoveredPlotted.monthKey)}
                  </span>
                  {hoveredPlotted.monthKey === activeMonthKey && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00A896]">
                      Viewing
                    </span>
                  )}
                </div>

                <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#f4f0e1]">
                  {formatCurrency(hoveredPlotted.value)}
                </div>

                {momChange && (
                  <div
                    className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                      momChange.direction === "up"
                        ? "text-[#00A896]"
                        : momChange.direction === "down"
                          ? "text-[#E06C84]"
                          : "text-[#f4f0e1]/55"
                    }`}
                  >
                    {momChange.formattedDelta}
                    {momChange.badgeText ? ` (${momChange.badgeText})` : ""}{" "}
                    <span className="text-[#f4f0e1]/45">
                      vs {formatMonthKeyCompact(momChange.prevMonthKey)}
                    </span>
                  </div>
                )}

                {(hoveredPlotted.assets !== undefined ||
                  hoveredPlotted.debts !== undefined) && (
                  <div className="mt-2 space-y-1 border-t border-[#f4f0e1]/10 pt-1.5 font-mono text-[11px] tabular-nums">
                    {hoveredPlotted.assets !== undefined && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#f4f0e1]/55">Assets</span>
                        <span className="text-[#00A896]">
                          {formatCurrency(hoveredPlotted.assets)}
                        </span>
                      </div>
                    )}
                    {hoveredPlotted.debts !== undefined && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#f4f0e1]/55">Debts</span>
                        <span className="text-[#E06C84]">
                          {formatCurrency(hoveredPlotted.debts)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {hoveredPlotted.monthKey !== activeMonthKey && (
                  <div className="mt-2 border-t border-[#f4f0e1]/10 pt-1.5 text-[10px] text-[#f4f0e1]/45">
                    Click point to view month →
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
