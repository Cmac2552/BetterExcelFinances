import { FinancialSectionData, FinancialSectionItemData, TableData } from "../types";


export const toUtcMonthKey = (date: Date): string => {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}`;
};

export const formatUtcMonthLabel = (date: Date): string => {
  return `${monthNames[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

export const upsertTableDataPoint = (
  tableData: TableData[],
  point: TableData
): TableData[] => {
  const existingIndex = tableData.findIndex(
    (entry) => entry.monthKey === point.monthKey
  );
  if (existingIndex >= 0) {
    return tableData.map((entry, idx) =>
      idx === existingIndex ? { ...entry, ...point } : entry
    );
  }
  return [...tableData, point].sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
};

export const generateNewTableData = (
  update: {
    date: Date;
    sectionValue: number;
    assets?: number;
    debts?: number;
  },
  tableData: TableData[],
  date: Date
) => {
  return upsertTableDataPoint(tableData, {
    monthKey: toUtcMonthKey(date),
    month: formatUtcMonthLabel(date),
    value: Math.round(update.sectionValue),
    ...(update.assets !== undefined ? { assets: Math.round(update.assets) } : {}),
    ...(update.debts !== undefined ? { debts: Math.round(update.debts) } : {}),
  });
};

  export const gatherDataForMonth = (
      sectionsToProcess: FinancialSectionData[]
    ): number => {
      return sectionsToProcess.reduce(
        (grandTotal: number, sectionData: FinancialSectionData) => {
          const sectionItemsSum = sectionData.values.reduce(
            (sum: number, item: FinancialSectionItemData) => sum + item.value,
            0
          );
          const valueForThisSection =
            sectionData.assetClass === "ASSET"
              ? sectionItemsSum
              : -sectionItemsSum;
          return grandTotal + valueForThisSection;
        },
        0
      );
    };

  export const parseNewMonth = (monthInput:string) : Date => {
    const parts = monthInput.split("-");
    if (parts.length === 2) {
      const year = Number.parseInt(parts[0]);
      const month = Number.parseInt(parts[1]);

      if (!Number.isNaN(year) && !Number.isNaN(month) && month >= 1 && month <= 12) {
        const newDateAtUTCMidnight = new Date(Date.UTC(year, month - 1, 1));
          return(newDateAtUTCMidnight);
      } else {
        console.error("Invalid year or month parsed from input:", monthInput);
      }
    } else {
      console.error("Invalid month input format received:", monthInput);
    }
    return new Date();
  }

  const monthNames = [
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
  ];
