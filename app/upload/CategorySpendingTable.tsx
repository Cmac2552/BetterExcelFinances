"use client";

import React, { useMemo } from "react";

interface ChartData {
  category: string;
  amount: number;
}

interface Props {
  data: ChartData[];
  showShare?: boolean;
  showTotal?: boolean;
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function CategorySpendingTable({
  data,
  showShare = true,
  showTotal = true,
}: Readonly<Props>) {
  const totalAmount = useMemo(
    () =>
      data.reduce((acc, item) => acc + (item.amount > 0 ? item.amount : 0), 0),
    [data]
  );

  const sortedData = useMemo(() => {
    return [...data].sort((a, b) => b.amount - a.amount);
  }, [data]);

  if (!data || data.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-[#f4f0e1]/45">
        No spending recorded
      </div>
    );
  }

  return (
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
            {showShare && (
              <th
                scope="col"
                className="py-2 px-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-20"
              >
                Share
              </th>
            )}
            <th
              scope="col"
              className="py-2 pl-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-28"
            >
              Amount
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f4f0e1]/[0.07]">
          {sortedData.map(({ category, amount }) => {
            const pct =
              totalAmount > 0
                ? ((amount / totalAmount) * 100).toFixed(1)
                : "0.0";

            return (
              <tr
                key={category}
                className="hover:bg-[#f4f0e1]/[0.03] transition-colors"
              >
                <td className="py-2.5 pr-4 text-sm text-[#f4f0e1]/90 break-words">
                  {category}
                </td>
                {showShare && (
                  <td className="py-2.5 px-3 whitespace-nowrap text-xs text-right text-[#f4f0e1]/45">
                    {pct}%
                  </td>
                )}
                <td className="py-2.5 pl-3 whitespace-nowrap text-sm font-medium text-right text-[#f4f0e1]">
                  {formatCurrency(amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
        {showTotal && (
          <tfoot>
            <tr className="border-t border-[#f4f0e1]/20">
              <td className="py-3 pr-4 whitespace-nowrap text-sm font-semibold text-[#f4f0e1]">
                Total
              </td>
              {showShare && (
                <td className="py-3 px-3 whitespace-nowrap text-xs text-right text-[#f4f0e1]/45">
                  100%
                </td>
              )}
              <td className="py-3 pl-3 whitespace-nowrap text-sm font-semibold text-right text-[#f4f0e1]">
                {formatCurrency(totalAmount)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
