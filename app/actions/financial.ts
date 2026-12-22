"use server"
import { auth } from "@/auth";
import { FinancialSectionData, TableData } from "../types";
import prisma from "../lib/prisma";


export async function fetchSections(date: Date): Promise<FinancialSectionData[]> {
    const session = await auth();

    if (!session?.user?.id) {
      throw new Error("Unauthorized: No valid session found");
    }

    const firstDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    
    return prisma.section.findMany({
        where:{
            userId:session?.user?.id,
            month:{
                gte: firstDay,
                lte: lastDay
            }
        },
        include: {
            values: true, // Include the related SectionItem values
          },
    });
  }

export async function fetchTableData(): Promise<TableData[]> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized: No valid session found");
  }

  const [tableRows, sectionRows] = await Promise.all([
    prisma.tableData.findMany({
      where: { userId: session.user.id },
      orderBy: { date: "asc" },
      select: { date: true, sectionValue: true },
    }),
    prisma.section.findMany({
      where: { userId: session.user.id },
      orderBy: { month: "asc" },
      select: {
        month: true,
        assetClass: true,
        values: { select: { value: true } },
      },
    }),
  ]);

  const byMonthKey = new Map<
    string,
    {
      monthKey: string;
      month: string;
      value: number;
      assets?: number;
      debts?: number;
      isNormalizedDay?: boolean;
    }
  >();

  // Seed with historical TableData snapshots (preferring normalized day-15 UTC rows if legacy duplicates exist)
  for (const row of tableRows) {
    const year = row.date.getUTCFullYear();
    const monthIndex = row.date.getUTCMonth();
    const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    const isNormalizedDay = row.date.getUTCDate() === 15;
    const existing = byMonthKey.get(monthKey);

    if (!existing || isNormalizedDay || !existing.isNormalizedDay) {
      byMonthKey.set(monthKey, {
        monthKey,
        month: `${monthNames[monthIndex]} ${year}`,
        value: row.sectionValue,
        isNormalizedDay,
      });
    }
  }

  // Reconcile and enrich with authoritative Section totals (Assets & Debts)
  const sectionTotalsByMonth = new Map<
    string,
    { year: number; monthIndex: number; assets: number; debts: number }
  >();

  for (const section of sectionRows) {
    const year = section.month.getUTCFullYear();
    const monthIndex = section.month.getUTCMonth();
    const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

    let entry = sectionTotalsByMonth.get(monthKey);
    if (!entry) {
      entry = { year, monthIndex, assets: 0, debts: 0 };
      sectionTotalsByMonth.set(monthKey, entry);
    }

    const sectionSum = section.values.reduce((sum, item) => sum + item.value, 0);
    if (section.assetClass?.toLowerCase() === "asset") {
      entry.assets += sectionSum;
    } else if (section.assetClass?.toLowerCase() === "debt") {
      entry.debts += Math.abs(sectionSum);
    }
  }

  sectionTotalsByMonth.forEach(({ year, monthIndex, assets, debts }, monthKey) => {
    const safeAssets = Math.round(assets);
    const safeDebts = Math.round(debts);
    byMonthKey.set(monthKey, {
      monthKey,
      month: `${monthNames[monthIndex]} ${year}`,
      value: safeAssets - safeDebts,
      assets: safeAssets,
      debts: safeDebts,
      isNormalizedDay: true,
    });
  });

  return Array.from(byMonthKey.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map(({ monthKey, month, value, assets, debts }) => ({
      monthKey,
      month,
      value,
      ...(assets !== undefined ? { assets } : {}),
      ...(debts !== undefined ? { debts } : {}),
    }));
}

const monthNames = [
  "January", "February", "March", "April", "May", "June", 
  "July", "August", "September", "October", "November", "December"
];

export async function updateTableData(update: { date: Date; sectionValue: number }) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized: No valid session found");
  }

  try {
    const submittedDate = new Date(update.date);
    if (Number.isNaN(submittedDate.getTime())) {
      throw new Error("Invalid date");
    }
    if (typeof update.sectionValue !== "number" || !Number.isFinite(update.sectionValue)) {
      throw new Error("Invalid section value");
    }
    const safeValue = Math.round(update.sectionValue);
    const normalizedDate = new Date(Date.UTC(submittedDate.getUTCFullYear(), submittedDate.getUTCMonth(), 15, 0, 0, 0, 0));

    await prisma.tableData.upsert({
      where: {
        userId_date: {
          userId: session.user.id,
          date: normalizedDate,
        },
      },
      update: { sectionValue: safeValue },
      create: { sectionValue: safeValue, date: normalizedDate, userId: session.user.id },
    });
  } catch (error) {
    console.error("Error in updateTableData:", error);
    throw error;
  }
}