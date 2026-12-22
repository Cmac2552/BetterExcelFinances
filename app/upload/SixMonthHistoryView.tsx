"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { MonthCategorySpending } from "@/app/types/financial";

interface Props {
  months: MonthCategorySpending[];
}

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

function shortMonthLabel(label: string): string {
  const parts = label.split(" ");
  if (parts.length === 2 && parts[1].length === 4) {
    return `${parts[0]} '${parts[1].slice(-2)}`;
  }
  return label;
}

function parseStatementMonthHref(statementMonth: string): string {
  const [m, y] = statementMonth.split("-");
  if (m && y) return `/upload?month=${m}&year=${y}`;
  return "/upload";
}

export function SixMonthHistoryView({ months }: Readonly<Props>) {
  const router = useRouter();
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  // Display chronologically oldest -> newest so time reads left-to-right
  const chronologicalMonths = useMemo(() => [...months].reverse(), [months]);

  const monthTotals = useMemo(
    () =>
      chronologicalMonths.map((m) =>
        m.spendingAmounts.reduce(
          (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
          0
        )
      ),
    [chronologicalMonths]
  );

  const activeMonthCount = useMemo(
    () => monthTotals.filter((t) => t > 0).length,
    [monthTotals]
  );

  const avgMonthlyTotal = useMemo(() => {
    const total = monthTotals.reduce((a, b) => a + b, 0);
    return activeMonthCount > 0 ? total / activeMonthCount : 0;
  }, [monthTotals, activeMonthCount]);

  const maxMonthTotal = useMemo(
    () => Math.max(...monthTotals, 1),
    [monthTotals]
  );

  // Pivot into Category x Month rows sorted by 6-month total descending
  const rows = useMemo(() => {
    const categoryMap = new Map<string, number[]>();
    const count = chronologicalMonths.length;

    chronologicalMonths.forEach((m, monthIdx) => {
      for (const item of m.spendingAmounts) {
        if (item.amount <= 0) continue;
        let arr = categoryMap.get(item.category);
        if (!arr) {
          arr = new Array(count).fill(0);
          categoryMap.set(item.category, arr);
        }
        arr[monthIdx] = item.amount;
      }
    });

    return Array.from(categoryMap.entries())
      .map(([category, values]) => {
        const total = values.reduce((a, b) => a + b, 0);
        const nonZeroMonths = values.filter((v) => v > 0).length;
        const activeAvg = nonZeroMonths > 0 ? total / nonZeroMonths : 0;

        const cellStatus = values.map(
          (v): "empty" | "high" | "low" | "normal" => {
            if (v <= 0) return "empty";
            if (nonZeroMonths < 2) return "normal";
            if (v >= activeAvg * 1.35 && v - activeAvg >= 50) return "high";
            if (v <= activeAvg * 0.65 && activeAvg - v >= 50) return "low";
            return "normal";
          }
        );

        return {
          category,
          values,
          total,
          cellStatus,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [chronologicalMonths]);

  if (rows.length === 0) {
    return (
      <div className="mt-8 py-12 text-center text-sm text-[#f4f0e1]/50">
        No spending recorded across the last 6 statement periods.
      </div>
    );
  }

  const BAR_TRACK_PX = 76;
  const avgLineBottomPx =
    maxMonthTotal > 0
      ? Math.round((avgMonthlyTotal / maxMonthTotal) * BAR_TRACK_PX)
      : 0;

  const hoveredTotal =
    hoveredMonthIdx !== null ? monthTotals[hoveredMonthIdx] : null;
  const hoveredDelta =
    hoveredTotal !== null && hoveredTotal > 0 && avgMonthlyTotal > 0
      ? hoveredTotal - avgMonthlyTotal
      : null;
  const hoveredDeltaRatio =
    hoveredDelta !== null && avgMonthlyTotal > 0
      ? hoveredDelta / avgMonthlyTotal
      : 0;

  return (
    <div className="mt-6 space-y-6">
      {/* Header + Quiet Legend */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-[#f4f0e1]">
            6-Month Spending History
          </h2>
          <p className="text-xs text-[#f4f0e1]/50">
            Monthly totals and category spikes across your last 6 statement periods · click a month to open it
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#f4f0e1]/50 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#E06C84]/80" />
            Above avg
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-[#00A896]/80" />
            Below avg
          </span>
          {avgMonthlyTotal > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t border-dashed border-[#f4f0e1]/45" />
              Avg {formatCurrency(avgMonthlyTotal, 0)}/mo
            </span>
          )}
        </div>
      </div>

      {/* Unified Table: Pinned Top Value Rail -> Subtle Full-Height Track + Bar -> Month -> Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse tabular-nums">
          <thead>
            {/* Row 1: Pinned Flat Top Value Rail */}
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 bg-[#141414] pb-2 pr-4 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/40 min-w-[140px]"
              >
                Total
              </th>
              {chronologicalMonths.map((m, idx) => {
                const total = monthTotals[idx];
                const deltaRatio =
                  avgMonthlyTotal > 0
                    ? (total - avgMonthlyTotal) / avgMonthlyTotal
                    : 0;
                const isHigh = total > 0 && deltaRatio > 0.12;
                const isLow = total > 0 && deltaRatio < -0.12;
                const isHovered = hoveredMonthIdx === idx;

                return (
                  <th
                    key={`val-${m.statementMonth}`}
                    scope="col"
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="pb-2 px-2.5 text-center text-xs font-semibold whitespace-nowrap min-w-[88px]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        router.push(parseStatementMonthHref(m.statementMonth))
                      }
                      title={`View ${m.label} (${formatCurrency(total)})`}
                      className={`transition-colors focus-visible:outline-none ${
                        total === 0
                          ? "text-[#f4f0e1]/20 font-normal"
                          : isHovered
                            ? "text-[#f4f0e1]"
                            : isHigh
                              ? "text-[#E06C84]"
                              : isLow
                                ? "text-[#00A896]"
                                : "text-[#f4f0e1]/75"
                      }`}
                    >
                      {total > 0 ? formatCurrency(total, 0) : "—"}
                    </button>
                  </th>
                );
              })}
            </tr>

            {/* Row 2: Subtle Full-Height Vertical Track + Rising Bar + Avg Reference Line */}
            <tr className="border-b border-[#f4f0e1]/[0.1]">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-[#141414] align-bottom pb-2 pr-4 text-left font-normal"
              >
                {hoveredDelta !== null ? (
                  <div className="space-y-0.5">
                    <div
                      className={`text-xs font-medium ${
                        hoveredDeltaRatio > 0.12
                          ? "text-[#E06C84]"
                          : hoveredDeltaRatio < -0.12
                            ? "text-[#00A896]"
                            : "text-[#f4f0e1]/70"
                      }`}
                    >
                      {formatSignedCurrency(hoveredDelta)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[#f4f0e1]/35">
                      vs avg
                    </div>
                  </div>
                ) : avgMonthlyTotal > 0 ? (
                  <div className="space-y-0.5">
                    <div className="text-xs text-[#f4f0e1]/55">
                      {formatCurrency(avgMonthlyTotal, 0)}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[#f4f0e1]/35">
                      6-mo avg
                    </div>
                  </div>
                ) : null}
              </th>
              {chronologicalMonths.map((m, idx) => {
                const total = monthTotals[idx];
                const barHeightPx =
                  total > 0
                    ? Math.max(4, Math.round((total / maxMonthTotal) * BAR_TRACK_PX))
                    : 0;
                const deltaRatio =
                  avgMonthlyTotal > 0
                    ? (total - avgMonthlyTotal) / avgMonthlyTotal
                    : 0;
                const isHigh = total > 0 && deltaRatio > 0.12;
                const isLow = total > 0 && deltaRatio < -0.12;
                const isHovered = hoveredMonthIdx === idx;

                const barColor = isHigh
                  ? "bg-[#E06C84]/75"
                  : isLow
                    ? "bg-[#00A896]/75"
                    : "bg-[#f4f0e1]/30";

                return (
                  <th
                    key={`bar-${m.statementMonth}`}
                    scope="col"
                    onMouseEnter={() => setHoveredMonthIdx(idx)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="px-2.5 pt-0 pb-0 align-bottom font-normal"
                  >
                    <div
                      className="relative -mx-2.5 px-2.5 flex flex-col items-center justify-end"
                      style={{ height: `${BAR_TRACK_PX}px` }}
                    >
                      {avgMonthlyTotal > 0 && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#f4f0e1]/25"
                          style={{ bottom: `${avgLineBottomPx}px` }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          router.push(parseStatementMonthHref(m.statementMonth))
                        }
                        title={`View ${m.label} (${formatCurrency(total)})`}
                        className={`relative z-0 w-10 sm:w-11 h-full rounded-t-sm flex items-end overflow-hidden transition-colors focus-visible:outline-none ${
                          isHovered
                            ? "bg-[#f4f0e1]/[0.06]"
                            : "bg-[#f4f0e1]/[0.03]"
                        }`}
                      >
                        {barHeightPx > 0 && (
                          <div
                            className={`w-full rounded-t-sm transition-all duration-150 ${barColor} ${
                              isHovered
                                ? "opacity-100 brightness-110"
                                : "opacity-85"
                            }`}
                            style={{ height: `${barHeightPx}px` }}
                          />
                        )}
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>

            {/* Row 3: Month Labels */}
            <tr className="border-b border-[#f4f0e1]/20">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-[#141414] py-2.5 pr-4 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50"
              >
                Category
              </th>
              {chronologicalMonths.map((m, idx) => (
                <th
                  key={m.statementMonth}
                  scope="col"
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  className={`py-2.5 px-2.5 text-center text-[11px] font-medium uppercase tracking-wider whitespace-nowrap transition-colors ${
                    hoveredMonthIdx === idx
                      ? "text-[#f4f0e1] bg-[#f4f0e1]/[0.03]"
                      : "text-[#f4f0e1]/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      router.push(parseStatementMonthHref(m.statementMonth))
                    }
                    className="hover:underline underline-offset-4"
                  >
                    {shortMonthLabel(m.label)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#f4f0e1]/[0.07]">
            {rows.map((row) => (
              <tr
                key={row.category}
                className="hover:bg-[#f4f0e1]/[0.03] transition-colors"
              >
                <td className="sticky left-0 z-10 bg-[#141414] py-2.5 pr-4 text-sm text-[#f4f0e1]/90 whitespace-nowrap">
                  {row.category}
                </td>
                {row.values.map((val, monthIdx) => {
                  const status = row.cellStatus[monthIdx];
                  const isColHovered = hoveredMonthIdx === monthIdx;

                  return (
                    <td
                      key={`${row.category}-${chronologicalMonths[monthIdx].statementMonth}`}
                      onMouseEnter={() => setHoveredMonthIdx(monthIdx)}
                      onMouseLeave={() => setHoveredMonthIdx(null)}
                      className={`py-2 px-2.5 text-center text-sm whitespace-nowrap transition-colors ${
                        isColHovered ? "bg-[#f4f0e1]/[0.03]" : ""
                      }`}
                    >
                      {status === "empty" ? (
                        <span className="text-[#f4f0e1]/20">—</span>
                      ) : status === "high" ? (
                        <span
                          title={`Above ${row.category} avg`}
                          className="inline-block rounded bg-[#7B0323]/30 px-2 py-0.5 text-[#E06C84] font-medium"
                        >
                          {formatCurrency(val, 0)}
                        </span>
                      ) : status === "low" ? (
                        <span
                          title={`Below ${row.category} avg`}
                          className="text-[#00A896]"
                        >
                          {formatCurrency(val, 0)}
                        </span>
                      ) : (
                        <span className="text-[#f4f0e1]/80">
                          {formatCurrency(val, 0)}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="border-t border-[#f4f0e1]/20">
              <td className="sticky left-0 z-10 bg-[#141414] py-3 pr-4 text-sm font-semibold text-[#f4f0e1]">
                Total
              </td>
              {monthTotals.map((total, idx) => (
                <td
                  key={`tot-${chronologicalMonths[idx].statementMonth}`}
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  className={`py-3 px-2.5 text-center text-sm font-semibold whitespace-nowrap text-[#f4f0e1] ${
                    hoveredMonthIdx === idx ? "bg-[#f4f0e1]/[0.03]" : ""
                  }`}
                >
                  {total > 0 ? formatCurrency(total, 0) : "—"}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
