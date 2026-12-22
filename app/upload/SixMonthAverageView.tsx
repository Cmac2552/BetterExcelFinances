"use client";

import React, { useMemo, useState } from "react";
import type {
  CategoryAmount,
  MonthCategorySpending,
} from "@/app/types/financial";

interface Props {
  meanData: CategoryAmount[];
  months: MonthCategorySpending[];
}

// Harmonized warm + semantic palette for proportional distribution bar
const SEGMENT_COLORS = [
  "#00A896", // Brand Teal
  "#D4C5A9", // Warm Sand
  "#E06C84", // Brand Crimson Rose
  "#D99B52", // Muted Amber
  "#6FA8DC", // Muted Steel
  "#9B8AC4", // Muted Violet
];

function formatCurrency(amount: number, decimals = 2): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

function formatSignedCurrency(delta: number): string {
  const abs = Math.abs(Math.round(delta)).toLocaleString("en-US");
  if (delta > 0) return `+$${abs}`;
  if (delta < 0) return `-$${abs}`;
  return "$0";
}

export function SixMonthAverageView({ meanData, months }: Readonly<Props>) {
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const chronologicalMonths = useMemo(() => [...months].reverse(), [months]);
  const latestMonth = chronologicalMonths[chronologicalMonths.length - 1];

  const monthSummaries = useMemo(
    () =>
      chronologicalMonths.map((m) => ({
        label: m.label,
        total: m.spendingAmounts.reduce(
          (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
          0
        ),
      })),
    [chronologicalMonths]
  );

  const nonZeroMonths = useMemo(
    () => monthSummaries.filter((m) => m.total > 0),
    [monthSummaries]
  );

  const highestMonth = useMemo(() => {
    if (nonZeroMonths.length === 0) return null;
    return nonZeroMonths.reduce((best, curr) =>
      curr.total > best.total ? curr : best
    );
  }, [nonZeroMonths]);

  const lowestMonth = useMemo(() => {
    if (nonZeroMonths.length === 0) return null;
    return nonZeroMonths.reduce((best, curr) =>
      curr.total < best.total ? curr : best
    );
  }, [nonZeroMonths]);

  const totalAvg = useMemo(
    () =>
      meanData.reduce(
        (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
        0
      ),
    [meanData]
  );

  const latestTotal = monthSummaries[monthSummaries.length - 1]?.total ?? 0;

  const rows = useMemo(() => {
    const sorted = [...meanData]
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const maxAvg = sorted[0]?.amount ?? 1;

    return sorted.map((item, idx) => {
      const share = totalAvg > 0 ? (item.amount / totalAvg) * 100 : 0;
      const barWidthPct = maxAvg > 0 ? (item.amount / maxAvg) * 100 : 0;
      const color =
        idx < SEGMENT_COLORS.length
          ? SEGMENT_COLORS[idx]
          : "rgba(244,240,225,0.28)";

      return {
        category: item.category,
        avg: item.amount,
        share,
        barWidthPct,
        color,
      };
    });
  }, [meanData, totalAvg]);

  const distributionSegments = useMemo(() => {
    const top = rows.slice(0, SEGMENT_COLORS.length);
    const restShare = rows
      .slice(SEGMENT_COLORS.length)
      .reduce((sum, r) => sum + r.share, 0);

    const segs = top.map((r) => ({
      key: r.category,
      label: r.category,
      share: r.share,
      color: r.color,
    }));

    if (restShare > 0.1) {
      segs.push({
        key: "__other__",
        label: "Other",
        share: restShare,
        color: "rgba(244,240,225,0.18)",
      });
    }
    return segs;
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="mt-8 py-12 text-center text-sm text-[#f4f0e1]/50">
        No spending recorded across the last 6 statement periods.
      </div>
    );
  }

  const latestDiff = latestTotal - totalAvg;
  const latestDiffPct = totalAvg > 0 ? (latestDiff / totalAvg) * 100 : 0;
  const latestIsHigh = latestTotal > 0 && latestDiffPct > 5;
  const latestIsLow = latestTotal > 0 && latestDiffPct < -5;

  return (
    <div className="max-w-3xl mt-6 space-y-7">
      {/* Header */}
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight text-[#f4f0e1]">
          6-Month Category Average
        </h2>
        <p className="text-xs text-[#f4f0e1]/50">
          Monthly baseline per category across the past 6 statement periods
        </p>
      </div>

      {/* Quiet Hairline KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x sm:divide-[#f4f0e1]/[0.1] border-y border-[#f4f0e1]/[0.1] py-4 tabular-nums">
        <div className="sm:pr-6 space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/45">
            Monthly Average
          </div>
          <div className="text-2xl font-semibold text-[#f4f0e1]">
            {formatCurrency(totalAvg, 0)}
            <span className="text-xs font-normal text-[#f4f0e1]/45"> / mo</span>
          </div>
        </div>

        <div className="sm:px-6 space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/45">
            {latestMonth ? latestMonth.label : "Latest Month"}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#f4f0e1]">
              {latestTotal > 0 ? formatCurrency(latestTotal, 0) : "—"}
            </span>
            {latestTotal > 0 && totalAvg > 0 && (
              <span
                className={`text-xs font-medium ${
                  latestIsHigh
                    ? "text-[#E06C84]"
                    : latestIsLow
                      ? "text-[#00A896]"
                      : "text-[#f4f0e1]/50"
                }`}
              >
                {formatSignedCurrency(latestDiff)} (
                {latestDiffPct > 0 ? "+" : ""}
                {Math.round(latestDiffPct)}%)
              </span>
            )}
          </div>
        </div>

        <div className="sm:pl-6 space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/45">
            6-Month Spread
          </div>
          {lowestMonth && highestMonth ? (
            <div className="text-sm text-[#f4f0e1]/85 pt-1 space-y-0.5">
              <div>
                <span className="text-[#f4f0e1]/45">High </span>
                <span className="font-medium text-[#E06C84]">
                  {formatCurrency(highestMonth.total, 0)}
                </span>{" "}
                <span className="text-xs text-[#f4f0e1]/45">
                  ({highestMonth.label.split(" ")[0]})
                </span>
              </div>
              <div>
                <span className="text-[#f4f0e1]/45">Low </span>
                <span className="font-medium text-[#00A896]">
                  {formatCurrency(lowestMonth.total, 0)}
                </span>{" "}
                <span className="text-xs text-[#f4f0e1]/45">
                  ({lowestMonth.label.split(" ")[0]})
                </span>
              </div>
            </div>
          ) : (
            <div className="text-sm text-[#f4f0e1]/45 pt-1">—</div>
          )}
        </div>
      </div>

      {/* Stacked Proportional Share Bar */}
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#f4f0e1]/[0.06] gap-[2px]">
        {distributionSegments.map((seg) => {
          const isDimmed =
            hoveredCategory !== null &&
            hoveredCategory !== seg.key &&
            !(
              seg.key === "__other__" &&
              !distributionSegments.some((s) => s.key === hoveredCategory)
            );

          return (
            <div
              key={seg.key}
              style={{
                width: `${seg.share}%`,
                backgroundColor: seg.color,
              }}
              onMouseEnter={() =>
                seg.key !== "__other__" && setHoveredCategory(seg.key)
              }
              onMouseLeave={() => setHoveredCategory(null)}
              title={`${seg.label}: ${seg.share.toFixed(1)}%`}
              className={`h-full transition-opacity duration-150 ${
                isDimmed ? "opacity-25" : "opacity-90"
              }`}
            />
          );
        })}
      </div>

      {/* Clean 2-Column Category Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#f4f0e1]/20">
              <th
                scope="col"
                className="py-2 pr-4 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50"
              >
                Category
              </th>
              <th
                scope="col"
                className="py-2 pl-4 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-32"
              >
                Avg / mo
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#f4f0e1]/[0.07]">
            {rows.map((row) => {
              const isHovered = hoveredCategory === row.category;

              return (
                <tr
                  key={row.category}
                  onMouseEnter={() => setHoveredCategory(row.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`transition-colors ${
                    isHovered
                      ? "bg-[#f4f0e1]/[0.04]"
                      : "hover:bg-[#f4f0e1]/[0.025]"
                  }`}
                >
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="text-sm text-[#f4f0e1]/90 break-words">
                        {row.category}
                      </span>
                    </div>
                    <div className="mt-1.5 ml-[18px] h-[3px] w-full max-w-[260px] rounded-full bg-[#f4f0e1]/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, row.barWidthPct)}%`,
                          backgroundColor: row.color,
                          opacity: isHovered ? 0.95 : 0.65,
                        }}
                      />
                    </div>
                  </td>

                  <td className="py-2.5 pl-4 text-right text-sm font-medium text-[#f4f0e1] whitespace-nowrap">
                    {formatCurrency(row.avg)}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="border-t border-[#f4f0e1]/20">
              <td className="py-3 pr-4 text-sm font-semibold text-[#f4f0e1]">
                Total
              </td>
              <td className="py-3 pl-4 text-right text-sm font-semibold text-[#f4f0e1] whitespace-nowrap">
                {formatCurrency(totalAvg)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
