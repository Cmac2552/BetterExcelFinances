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
import { Calendar, RotateCcw } from "lucide-react";
import { TableData } from "../types";
import { formatCurrency } from "../utils/currencyUtils";
import {
  buildMonotoneAreaPath,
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
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const next = Math.round(el.clientWidth);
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

  const safeHoveredIdx =
    hoveredIdx !== null && hoveredIdx < visibleData.length ? hoveredIdx : null;

  const earliestMonthKey = sortedData[0]?.monthKey;
  const latestMonthKey = sortedData[sortedData.length - 1]?.monthKey;

  const openCustomPopover = (open: boolean) => {
    if (open && earliestMonthKey && latestMonthKey) {
      const currentStart =
        customRange?.start ?? visibleData[0]?.monthKey ?? earliestMonthKey;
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

  const firstPoint = visibleData[0];
  const lastPoint = visibleData[visibleData.length - 1];
  const activePoint =
    safeHoveredIdx !== null ? visibleData[safeHoveredIdx] : null;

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

  // 1:1 CSS pixel SVG dimensions
  const isCompact = containerWidth < 460;
  const svgWidth = Math.max(260, containerWidth);
  const svgHeight = isCompact ? 225 : 285;
  const padLeft = isCompact ? 48 : 54;
  const padRight = 20;
  const padTop = 16;
  const padBottom = 28;
  const plotWidth = Math.max(100, svgWidth - padLeft - padRight);
  const plotHeight = Math.max(80, svgHeight - padTop - padBottom);
  const plotBottom = padTop + plotHeight;

  const yAxis = useMemo(
    () =>
      computeNiceYAxis(
        visibleData.map((d) => d.value),
        isCompact ? 3 : 4
      ),
    [visibleData, isCompact]
  );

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
      };
    });
  }, [visibleData, yAxis, padLeft, padTop, plotWidth, plotHeight]);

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

  const { areaPath, segments, hasContiguousSegments } = useMemo(() => {
    const pts = plottedPoints.map((p) => ({ x: p.x, y: p.y }));
    const segs = buildMonotoneSegments(pts);
    const contiguous = plottedPoints.some(
      (p, i) => i > 0 && p.monthIndex - plottedPoints[i - 1].monthIndex === 1
    );
    return {
      areaPath: buildMonotoneAreaPath(pts, areaBaselineY),
      segments: segs,
      hasContiguousSegments: contiguous,
    };
  }, [plottedPoints, areaBaselineY]);

  const xTicks = useMemo(() => {
    if (plottedPoints.length === 0) return [];
    if (plottedPoints.length === 1) return [plottedPoints[0]];

    const minSpacing = isCompact ? 62 : 78;
    const maxLabels = Math.max(2, Math.floor(plotWidth / minSpacing));
    if (plottedPoints.length <= maxLabels) {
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
        prev === null ? plottedPoints.length - 1 : Math.max(0, prev - 1)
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
      : "";

  return (
    <div className="w-full">
      {/* Quiet Top Bar: Plain Typographic Readout + Borderless Range Tabs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-[#f4f0e1]/[0.08]">
        {/* Left: Minimal Readout */}
        <div className="min-w-0">
          {activePoint ? (
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 tabular-nums">
              <span className="text-lg font-semibold text-[#f4f0e1]">
                {formatCurrency(activePoint.value)}
              </span>
              <span className="text-xs text-[#f4f0e1]/50">
                {formatMonthKeyLong(activePoint.monthKey)}
              </span>
              {periodChange && activePoint.monthKey !== firstPoint?.monthKey && (
                <span
                  className={`text-xs font-medium ${
                    isPositiveChange
                      ? "text-[#00A896]"
                      : isNegativeChange
                        ? "text-[#E06C84]"
                        : "text-[#f4f0e1]/50"
                  }`}
                >
                  {periodChange.formattedDelta}
                  {periodChange.badgeText ? ` (${periodChange.badgeText})` : ""}
                </span>
              )}
            </div>
          ) : periodChange ? (
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 tabular-nums">
              <span
                className={`text-lg font-semibold ${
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
                  className={`text-xs font-medium ${
                    isPositiveChange
                      ? "text-[#00A896]/90"
                      : isNegativeChange
                        ? "text-[#E06C84]/90"
                        : "text-[#f4f0e1]/55"
                  }`}
                >
                  {periodChange.badgeText}
                </span>
              )}
              <span className="text-xs text-[#f4f0e1]/45">
                {rangeSubtitle}
              </span>
            </div>
          ) : visibleData.length === 1 ? (
            <div className="flex items-baseline gap-2.5 tabular-nums">
              <span className="text-lg font-semibold text-[#f4f0e1]">
                {formatCurrency(visibleData[0].value)}
              </span>
              <span className="text-xs text-[#f4f0e1]/45">
                {formatMonthKeyLong(visibleData[0].monthKey)}
              </span>
            </div>
          ) : (
            <span className="text-xs uppercase tracking-wider text-[#f4f0e1]/45">
              Net Worth History
            </span>
          )}
        </div>

        {/* Right: Quiet Inline Range Tabs + Custom Date Picker */}
        {sortedData.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            <div
              role="group"
              aria-label="Chart time range"
              className="inline-flex items-center gap-0.5"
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
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] ${
                      isActive
                        ? "bg-[#f4f0e1]/[0.11] text-[#f4f0e1]"
                        : opt.enabled
                          ? "text-[#f4f0e1]/45 hover:text-[#f4f0e1]/85"
                          : "text-[#f4f0e1]/20 cursor-not-allowed"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {sortedData.length >= 2 && earliestMonthKey && latestMonthKey && (
              <>
                <span
                  aria-hidden="true"
                  className="mx-1 h-3.5 w-px bg-[#f4f0e1]/[0.12]"
                />
                <Popover open={customOpen} onOpenChange={openCustomPopover}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Custom date range"
                      title="Custom date range"
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] ${
                        effectivePreset === "CUSTOM"
                          ? "bg-[#f4f0e1]/[0.11] text-[#f4f0e1]"
                          : "text-[#f4f0e1]/45 hover:text-[#f4f0e1]/85"
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5 shrink-0" />
                      {customLabel && (
                        <span className="tabular-nums">{customLabel}</span>
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="end"
                    className="w-auto rounded-xl border border-[#f4f0e1]/[0.12] bg-[#1b1a17] p-3 text-[#f4f0e1] shadow-[0_12px_36px_rgba(0,0,0,0.45)]"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/55">
                          Date Range
                        </span>
                        <button
                          type="button"
                          onClick={handleResetRange}
                          className="inline-flex items-center gap-1 text-xs text-[#f4f0e1]/50 hover:text-[#f4f0e1] transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1 border-b border-[#f4f0e1]/[0.1] pb-2">
                        <button
                          type="button"
                          onClick={() => setEditingBound("start")}
                          className={`rounded-md px-2.5 py-1.5 text-left transition-colors ${
                            editingBound === "start"
                              ? "bg-[#f4f0e1]/[0.11] text-[#f4f0e1]"
                              : "text-[#f4f0e1]/55 hover:text-[#f4f0e1]"
                          }`}
                        >
                          <div className="text-[10px] uppercase tracking-wider text-[#f4f0e1]/45">
                            From
                          </div>
                          <div className="text-xs font-medium tabular-nums">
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
                              ? "bg-[#f4f0e1]/[0.11] text-[#f4f0e1]"
                              : "text-[#f4f0e1]/55 hover:text-[#f4f0e1]"
                          }`}
                        >
                          <div className="text-[10px] uppercase tracking-wider text-[#f4f0e1]/45">
                            To
                          </div>
                          <div className="text-xs font-medium tabular-nums">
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
              </>
            )}
          </div>
        )}
      </div>

      {/* Borderless Chart Canvas Directly on #141414 */}
      <div
        ref={containerRef}
        tabIndex={visibleData.length >= 2 ? 0 : -1}
        onKeyDown={handleKeyDown}
        onBlur={() => setHoveredIdx(null)}
        className="relative mt-4 outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]/40 rounded-md"
      >
        {sortedData.length === 0 ? (
          <div className="flex h-[225px] sm:h-[285px] flex-col items-center justify-center text-center px-4">
            <p className="text-sm text-[#f4f0e1]/75">
              No net worth history yet
            </p>
            <p className="mt-1 text-xs text-[#f4f0e1]/45">
              Add accounts below to start tracking your net worth over time.
            </p>
          </div>
        ) : visibleData.length === 0 ? (
          <div className="flex h-[225px] sm:h-[285px] flex-col items-center justify-center gap-2 text-center px-4">
            <p className="text-sm text-[#f4f0e1]/70">
              No snapshots recorded in this range.
            </p>
            <button
              type="button"
              onClick={handleResetRange}
              className="text-xs text-[#f4f0e1]/80 underline underline-offset-4 decoration-[#f4f0e1]/30 hover:text-[#f4f0e1]"
            >
              Reset range
            </button>
          </div>
        ) : visibleData.length === 1 ? (
          <div className="flex h-[225px] sm:h-[285px] flex-col items-center justify-center text-center px-4">
            <p className="text-sm text-[#f4f0e1]/75">
              One month recorded ({formatMonthKeyShort(visibleData[0].monthKey)})
            </p>
            <p className="mt-1 text-xs text-[#f4f0e1]/45">
              Add another month to see your trend line.
            </p>
          </div>
        ) : (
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
                <linearGradient
                  id={`${chartId}-pos-fill`}
                  x1="0"
                  y1={padTop}
                  x2="0"
                  y2={splitClipY}
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#00A896" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#00A896" stopOpacity="0" />
                </linearGradient>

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
                    stopOpacity={spansZero ? "0.05" : "0.26"}
                  />
                  <stop
                    offset="100%"
                    stopColor="#7B0323"
                    stopOpacity={spansZero ? "0.32" : "0"}
                  />
                </linearGradient>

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

              {/* Hairline Horizontal Rules & Compact Y Ticks */}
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
                          ? "rgba(244,240,225,0.22)"
                          : "rgba(244,240,225,0.06)"
                      }
                      strokeWidth={1}
                      strokeDasharray={isZeroLine ? "4 4" : undefined}
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[11px] tabular-nums"
                      fill={
                        isZeroLine
                          ? "rgba(244,240,225,0.7)"
                          : "rgba(244,240,225,0.4)"
                      }
                    >
                      {yAxis.formatTick(tick)}
                    </text>
                  </g>
                );
              })}

              {/* $0 Reference Line if zero falls between ticks */}
              {spansZero && !yAxis.ticks.includes(0) && (
                <g>
                  <line
                    x1={padLeft}
                    x2={svgWidth - padRight}
                    y1={yZero}
                    y2={yZero}
                    stroke="rgba(244,240,225,0.22)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padLeft - 10}
                    y={yZero + 3.5}
                    textAnchor="end"
                    className="text-[11px] tabular-nums"
                    fill="rgba(244,240,225,0.7)"
                  >
                    $0
                  </text>
                </g>
              )}

              {/* Soft Split Area Fill */}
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

              {/* Smooth Monotone Line (dashed across skipped months) */}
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
                        strokeWidth={isGap ? 1.5 : 2}
                        strokeOpacity={isGap ? 0.55 : 0.95}
                        strokeDasharray={isGap ? "4 4" : undefined}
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
                        strokeWidth={isGap ? 1.5 : 2}
                        strokeOpacity={isGap ? 0.55 : 0.95}
                        strokeDasharray={isGap ? "4 4" : undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        clipPath={`url(#${chartId}-clip-below)`}
                      />
                    )}
                  </g>
                );
              })}

              {/* Quiet Marker for Currently Viewed Dashboard Month */}
              {activeDashboardPlotted &&
                hoveredPlotted?.monthKey !== activeDashboardPlotted.monthKey && (
                  <circle
                    cx={activeDashboardPlotted.x}
                    cy={activeDashboardPlotted.y}
                    r={3.5}
                    fill="#141414"
                    stroke="#f4f0e1"
                    strokeWidth={1.75}
                    className="pointer-events-none"
                  />
                )}

              {/* Hover Crosshair & Crisp Active Dot */}
              {hoveredPlotted && (
                <g className="pointer-events-none">
                  <line
                    x1={hoveredPlotted.x}
                    x2={hoveredPlotted.x}
                    y1={padTop}
                    y2={plotBottom}
                    stroke="rgba(244,240,225,0.18)"
                    strokeWidth={1}
                  />
                  <circle
                    cx={hoveredPlotted.x}
                    cy={hoveredPlotted.y}
                    r={7}
                    fill={hoveredPlotted.value >= 0 ? "#00A896" : "#E06C84"}
                    fillOpacity={0.2}
                  />
                  <circle
                    cx={hoveredPlotted.x}
                    cy={hoveredPlotted.y}
                    r={3.75}
                    fill="#f4f0e1"
                    stroke={hoveredPlotted.value >= 0 ? "#00A896" : "#E06C84"}
                    strokeWidth={2}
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
                    className="text-[11px] tabular-nums"
                    fill={
                      isHighlighted
                        ? "rgba(244,240,225,0.9)"
                        : "rgba(244,240,225,0.4)"
                    }
                  >
                    {label}
                  </text>
                );
              })}
            </svg>

            {/* Warm Charcoal Tooltip */}
            {hoveredPlotted && (
              <div
                className="pointer-events-none absolute top-2 z-20 min-w-[168px] rounded-lg border border-[#f4f0e1]/[0.12] bg-[#1b1a17]/95 px-3 py-2 text-xs text-[#f4f0e1] shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-sm"
                style={{
                  left:
                    hoveredPlotted.x > svgWidth * 0.58
                      ? Math.max(8, hoveredPlotted.x - 192)
                      : Math.min(svgWidth - 182, hoveredPlotted.x + 14),
                }}
              >
                <div className="text-[#f4f0e1]/55">
                  {formatMonthKeyLong(hoveredPlotted.monthKey)}
                </div>

                <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#f4f0e1]">
                  {formatCurrency(hoveredPlotted.value)}
                </div>

                {momChange && (
                  <div
                    className={`mt-0.5 text-[11px] tabular-nums ${
                      momChange.direction === "up"
                        ? "text-[#00A896]"
                        : momChange.direction === "down"
                          ? "text-[#E06C84]"
                          : "text-[#f4f0e1]/50"
                    }`}
                  >
                    {momChange.formattedDelta}
                    {momChange.badgeText ? ` (${momChange.badgeText})` : ""}{" "}
                    <span className="text-[#f4f0e1]/40">
                      vs {formatMonthKeyCompact(momChange.prevMonthKey)}
                    </span>
                  </div>
                )}

                {(hoveredPlotted.assets !== undefined ||
                  hoveredPlotted.debts !== undefined) && (
                  <div className="mt-1.5 space-y-0.5 border-t border-[#f4f0e1]/[0.08] pt-1.5 text-[11px] tabular-nums">
                    {hoveredPlotted.assets !== undefined && (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[#f4f0e1]/45">Assets</span>
                        <span className="text-[#f4f0e1]/85">
                          {formatCurrency(hoveredPlotted.assets)}
                        </span>
                      </div>
                    )}
                    {hoveredPlotted.debts !== undefined && (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[#f4f0e1]/45">Debts</span>
                        <span className="text-[#f4f0e1]/85">
                          {formatCurrency(hoveredPlotted.debts)}
                        </span>
                      </div>
                    )}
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
