"use client";
import { useState, useMemo } from "react";
import { LineChart } from "./Line";
import { FinancialSectionData, TableData } from "../types";
import { MonthDashboard } from "./MonthDashboard";
import { sortSections } from "../utils/accountUtils";
import {
  generateNewTableData,
  toUtcMonthKey,
} from "../utils/monthUtils";
import { updateTableData } from "../actions/financial";
import { calculateNetWorth, formatCurrency } from "../utils/currencyUtils";

interface Props {
  sections: FinancialSectionData[];
  tableDataInput: TableData[];
  date: Date;
}

export default function Dashboard({
  sections,
  tableDataInput,
  date,
}: Readonly<Props>) {
  const [tableData, setTableData] = useState<TableData[]>(tableDataInput);
  const [financialSections, setFinancialSections] = useState<
    FinancialSectionData[]
  >(sortSections(sections));
  const netWorth = useMemo(
    () => calculateNetWorth(financialSections),
    [financialSections]
  );

  const activeMonthKey = useMemo(() => toUtcMonthKey(date), [date]);

  const postTableData = async (sections: FinancialSectionData[]) => {
    const calculated = calculateNetWorth(sections);
    const update = {
      date: date,
      sectionValue: calculated.totalNetWorth,
      assets: calculated.totalAssets,
      debts: calculated.totalDebts,
    };

    let snapshot: TableData[] | null = null;
    setTableData((prev) => {
      snapshot = prev;
      return generateNewTableData(update, prev, date);
    });

    try {
      await updateTableData({
        date: update.date,
        sectionValue: update.sectionValue,
      });
    } catch {
      console.error("Error posting table data");
      if (snapshot) {
        setTableData(snapshot);
      }
    }
  };

  const addSection = async (newSection: FinancialSectionData) => {
    const newSections = [...financialSections, newSection];
    setFinancialSections(sortSections(newSections));
    await postTableData(newSections);
  };

  const setSections = async (newSections: FinancialSectionData[]) => {
    const sortedSections = sortSections(newSections);
    setFinancialSections(sortedSections);
    await postTableData(sortedSections);
  };

  return (
    <div className="z-10 w-full pb-8">
      <div className="w-full flex items-center justify-center flex-col">
        <div className="w-full px-4 md:px-8 pt-4 md:pt-8 pb-6 md:pb-10 flex flex-wrap justify-center items-start gap-y-6">
          <div className="w-full lg:w-[30%] lg:min-w-[300px] lg:pr-6">
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-[#f4f0e1] text-md font-medium tracking-wide uppercase">
                  {date.toLocaleString("en-US", {
                    month: "long",
                    timeZone: "UTC",
                  })}{" "}
                  Total Net Worth
                </p>
                <h2
                  className={`text-4xl sm:text-5xl lg:text-6xl font-bold bg-clip-text text-transparent bg-gradient-to-r text-ellipsis overflow-hidden text lg:h-16 ${
                    netWorth.totalNetWorth >= 0
                      ? "from-[#00A896] to-[#f4f0e1]"
                      : "from-[#7B0323] to-[#f4f0e1]"
                  }`}
                >
                  {formatCurrency(netWorth.totalNetWorth)}
                </h2>
                <div
                  className={`h-1 w-16 rounded-full bg-gradient-to-r ${
                    netWorth.totalNetWorth >= 0
                      ? "from-[#00A896] to-[#f4f0e1]"
                      : "from-[#7B0323] to-[#f4f0e1]"
                  }`}
                ></div>
              </div>

              <div className="grid grid-cols-2 gap-4 lg:block lg:space-y-6">
                <div className="space-y-2 pt-4 border-t border-white/10">
                  <p className="text-[#f4f0e1] text-xs font-medium tracking-wide uppercase">
                    Assets
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-[#00A896]">
                    {formatCurrency(netWorth.totalAssets)}
                  </p>
                </div>

                <div className="space-y-2 pt-4 border-t border-white/10">
                  <p className="text-[#f4f0e1] text-xs font-medium tracking-wide uppercase">
                    Debts
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-[#7B0323]">
                    {formatCurrency(netWorth.totalDebts)}
                  </p>
                </div>
              </div>
            </div>
          </div>
          <div className="w-full lg:w-[66%] lg:min-w-[400px] lg:pl-6">
            <LineChart tableData={tableData} activeMonthKey={activeMonthKey} />
          </div>
        </div>

        <MonthDashboard
          key={date.toUTCString()}
          sections={financialSections}
          date={date}
          setSections={setSections}
          addSection={addSection}
        />
      </div>
    </div>
  );
}
