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

function formatCompact(amount: number): string {
  if (amount >= 1000) {
    const scaled = amount / 1000;
    return `$${scaled.toFixed(scaled >= 10 ? 1 : 2).replace(/\.?0+$/, "")}k`;
  }
  return `$${Math.round(amount)}`;
}

function shortMonthLabel(label: string): string {
  // "Dec 2026" -> "Dec '26"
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

function Sparkline({
  values,
  hasSpike,
}: Readonly<{ values: number[]; hasSpike: boolean }>) {
  const width = 56;
  const height = 20;
  const padX = 3;
  const padY = 3;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);

  const pts = values.map((v, i) => {
    const x =
      values.length === 1
        ? width / 2
        : padX + (i / (values.length - 1)) * (width - padX * 2);
    const y = padY + ((max - v) / span) * (height - padY * 2);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, v };
  });

  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  const last = pts[pts.length - 1];
  const peakIdx = values.reduce(
    (best, val, idx, arr) => (val > arr[best] ? idx : best),
    0
  );
  const peak = pts[peakIdx];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block overflow-visible"
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke={hasSpike ? "rgba(224,108,132,0.7)" : "rgba(244,240,225,0.45)"}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {hasSpike && peak && peak.v > 0 && (
        <circle cx={peak.x} cy={peak.y} r="2.2" fill="#E06C84" />
      )}
      {!hasSpike && last && last.v > 0 && (
        <circle cx={last.x} cy={last.y} r="2" fill="#f4f0e1" />
      )}
    </svg>
  );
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
        const avg = nonZeroMonths > 0 ? total / count : 0;
        const activeAvg = nonZeroMonths > 0 ? total / nonZeroMonths : 0;

        // Classify each cell relative to this category's baseline
        const cellStatus = values.map((v): "empty" | "high" | "low" | "normal" => {
          if (v <= 0) return "empty";
          if (nonZeroMonths < 2) return "normal";
          if (v >= activeAvg * 1.35 && v - activeAvg >= 50) return "high";
          if (v <= activeAvg * 0.65 && activeAvg - v >= 50) return "low";
          return "normal";
        });

        return {
          category,
          values,
          total,
          avg,
          cellStatus,
          hasSpike: cellStatus.includes("high"),
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [chronologicalMonths]);

  const hasAnyData = rows.length > 0;

  if (!hasAnyData) {
    return (
      <div className="mt-8 py-12 text-center text-sm text-[#f4f0e1]/50">
        No spending recorded across the last 6 statement periods.
      </div>
    );
  }

  const avgLineBottomPct =
    maxMonthTotal > 0 ? Math.min(100, (avgMonthlyTotal / maxMonthTotal) * 100) : 0;

  return (
    <div className="mt-6 space-y-8">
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

      {/* Monthly Total Bar Strip */}
      <div className="pb-2">
        <div className="relative h-32 flex items-end gap-2 sm:gap-4 pt-6 border-b border-[#f4f0e1]/[0.12]">
          {/* 6-Month Average Reference Line */}
          {avgMonthlyTotal > 0 && (
            <div
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#f4f0e1]/25"
              style={{ bottom: `${avgLineBottomPct}%` }}
            />
          )}

          {chronologicalMonths.map((m, idx) => {
            const total = monthTotals[idx];
            const heightPct =
              total > 0 ? Math.max(4, (total / maxMonthTotal) * 100) : 0;
            const deltaRatio =
              avgMonthlyTotal > 0 ? (total - avgMonthlyTotal) / avgMonthlyTotal : 0;
            const isHigh = total > 0 && deltaRatio > 0.12;
            const isLow = total > 0 && deltaRatio < -0.12;
            const isHovered = hoveredMonthIdx === idx;

            const barColor = isHigh
              ? "bg-[#E06C84]/75"
              : isLow
                ? "bg-[#00A896]/75"
                : "bg-[#f4f0e1]/30";

            return (
              <button
                key={m.statementMonth}
                type="button"
                onMouseEnter={() => setHoveredMonthIdx(idx)}
                onMouseLeave={() => setHoveredMonthIdx(null)}
                onClick={() =>
                  router.push(parseStatementMonthHref(m.statementMonth))
                }
                className="group relative flex-1 h-full flex flex-col items-center justify-end focus-visible:outline-none"
                title={`View ${m.label} (${formatCurrency(total)})`}
              >
                <span
                  className={`mb-1.5 text-[11px] tabular-nums transition-colors ${
                    total === 0
                      ? "text-[#f4f0e1]/20"
                      : isHovered
                        ? "text-[#f4f0e1] font-medium"
                        : isHigh
                          ? "text-[#E06C84]"
                          : isLow
                            ? "text-[#00A896]"
                            : "text-[#f4f0e1]/65"
                  }`}
                >
                  {total > 0 ? formatCompact(total) : "—"}
                </span>
                <div className="w-full max-w-[44px] flex-1 flex items-end">
                  <div
                    className={`w-full rounded-t-sm transition-all duration-150 ${barColor} ${
                      isHovered ? "opacity-100 brightness-110" : "opacity-85"
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Bar Month Labels */}
        <div className="mt-2 flex gap-2 sm:gap-4">
          {chronologicalMonths.map((m, idx) => (
            <button
              key={`lbl-${m.statementMonth}`}
              type="button"
              onMouseEnter={() => setHoveredMonthIdx(idx)}
              onMouseLeave={() => setHoveredMonthIdx(null)}
              onClick={() =>
                router.push(parseStatementMonthHref(m.statementMonth))
              }
              className={`flex-1 text-center text-[11px] tabular-nums transition-colors ${
                hoveredMonthIdx === idx
                  ? "text-[#f4f0e1]"
                  : "text-[#f4f0e1]/45 hover:text-[#f4f0e1]/80"
              }`}
            >
              {shortMonthLabel(m.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Cross-Month Category Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#f4f0e1]/20">
              <th
                scope="col"
                className="sticky left-0 z-10 bg-[#141414] py-2.5 pr-4 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 min-w-[140px]"
              >
                Category
              </th>
              {chronologicalMonths.map((m, idx) => (
                <th
                  key={m.statementMonth}
                  scope="col"
                  onMouseEnter={() => setHoveredMonthIdx(idx)}
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                  className={`py-2.5 px-2.5 text-right text-[11px] font-medium uppercase tracking-wider whitespace-nowrap transition-colors ${
                    hoveredMonthIdx === idx
                      ? "text-[#f4f0e1]"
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
              <th
                scope="col"
                className="py-2.5 pl-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-20"
              >
                Trend
              </th>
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
                      className={`py-2 px-1.5 text-right text-sm whitespace-nowrap transition-colors ${
                        isColHovered ? "bg-[#f4f0e1]/[0.03]" : ""
                      }`}
                    >
                      {status === "empty" ? (
                        <span className="px-1.5 text-[#f4f0e1]/20">—</span>
                      ) : status === "high" ? (
                        <span
                          title={`Above ${row.category} avg`}
                          className="inline-block rounded bg-[#7B0323]/30 px-1.5 py-0.5 text-[#E06C84] font-medium"
                        >
                          {formatCurrency(val, 0)}
                        </span>
                      ) : status === "low" ? (
                        <span
                          title={`Below ${row.category} avg`}
                          className="inline-block px-1.5 py-0.5 text-[#00A896]"
                        >
                          {formatCurrency(val, 0)}
                        </span>
                      ) : (
                        <span className="inline-block px-1.5 py-0.5 text-[#f4f0e1]/80">
                          {formatCurrency(val, 0)}
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="py-2 pl-3 text-right whitespace-nowrap">
                  <Sparkline values={row.values} hasSpike={row.hasSpike} />
                </td>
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
                  className={`py-3 px-2.5 text-right text-sm font-semibold whitespace-nowrap text-[#f4f0e1] ${
                    hoveredMonthIdx === idx ? "bg-[#f4f0e1]/[0.03]" : ""
                  }`}
                >
                  {total > 0 ? formatCurrency(total, 0) : "—"}
                </td>
              ))}
              <td className="py-3 pl-3 text-right whitespace-nowrap">
                <Sparkline
                  values={monthTotals}
                  hasSpike={monthTotals.some(
                    (t) => avgMonthlyTotal > 0 && t > avgMonthlyTotal * 1.15
                  )}
                />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
