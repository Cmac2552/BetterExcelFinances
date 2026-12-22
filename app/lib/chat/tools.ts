import { tool } from "ai";
import { z } from "zod";
import prisma from "@/app/lib/prisma";
import { scrubOptionalTextForAI, scrubTextForAI } from "@/app/lib/ai/scrub";
import {
  getPreviousMonthKeys,
  getUtcMonthBounds,
  parseMonthKey,
  toMonthKey,
  toStatementMonth,
} from "@/app/lib/insights/monthKey";
import type { Prisma } from "@prisma/client";

const STATEMENT_MONTH_REGEX = /^(\d{1,2})-(\d{4})$/;
const MAX_SECTIONS = 40;
const MAX_ITEMS_PER_SECTION = 40;
const MAX_CATEGORIES = 35;
const MAX_MERCHANT_BREAKDOWN_ROWS = 5_000;

function round2(n: number): number {
  return Number.parseFloat(n.toFixed(2));
}

function dateToMonthKey(date: Date): string {
  return toMonthKey(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

function statementMonthToMonthKey(statementMonth: string): string | null {
  const match = STATEMENT_MONTH_REGEX.exec(statementMonth.trim());
  if (!match) return null;
  const month = Number.parseInt(match[1], 10);
  const year = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12 || year < 1970 || year > 2100) return null;
  return toMonthKey(year, month);
}

function expandMonthRange(
  startMonth: string,
  endMonth: string,
  maxMonths = 24
): string[] {
  const start = parseMonthKey(startMonth);
  const end = parseMonthKey(endMonth);
  if (!start || !end) return [];

  const startIndex = start.year * 12 + (start.month - 1);
  const endIndex = end.year * 12 + (end.month - 1);
  if (startIndex > endIndex) return [];

  const effectiveStart = Math.max(startIndex, endIndex - maxMonths + 1);
  const keys: string[] = [];
  for (let idx = effectiveStart; idx <= endIndex; idx++) {
    const year = Math.floor(idx / 12);
    const month = (idx % 12) + 1;
    keys.push(toMonthKey(year, month));
  }
  return keys;
}

function monthKeyToIndex(monthKey: string): number | null {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return null;
  return parsed.year * 12 + (parsed.month - 1);
}

async function resolveSpendingMonthKeys(
  userId: string,
  params: { startMonth?: string; endMonth?: string; months: number }
): Promise<string[] | null> {
  const { startMonth, endMonth, months } = params;
  const distinctGroups = await prisma.transaction.groupBy({
    by: ["statementMonth"],
    where: { userId, amount: { gt: 0 } },
  });

  const availableMonthKeys = distinctGroups
    .map((g) => statementMonthToMonthKey(g.statementMonth))
    .filter((mk): mk is string => mk !== null)
    .sort();

  if (availableMonthKeys.length === 0) return null;

  if (startMonth && endMonth) {
    return expandMonthRange(startMonth, endMonth, 24);
  }
  if (endMonth && parseMonthKey(endMonth)) {
    return [...getPreviousMonthKeys(endMonth, months - 1), endMonth];
  }
  if (startMonth && parseMonthKey(startMonth)) {
    const latestAvailable = availableMonthKeys[availableMonthKeys.length - 1];
    return expandMonthRange(startMonth, latestAvailable, 24);
  }
  const latestAvailable = availableMonthKeys[availableMonthKeys.length - 1];
  return [
    ...getPreviousMonthKeys(latestAvailable, months - 1),
    latestAvailable,
  ];
}

function summarizeSections(
  sections: {
    title: string;
    assetClass: string;
    values: { label: string; value: number }[];
  }[]
) {
  let assets = 0;
  let debts = 0;

  const formatted = sections
    .slice()
    .sort((a, b) =>
      a.assetClass === b.assetClass
        ? a.title.localeCompare(b.title)
        : a.assetClass.localeCompare(b.assetClass)
    )
    .slice(0, MAX_SECTIONS)
    .map((sec) => {
      const items = sec.values
        .slice()
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
        .slice(0, MAX_ITEMS_PER_SECTION)
        .map((item) => ({
          label: scrubTextForAI(item.label || "", 80) || "Account",
          value: item.value,
        }));

      const total = sec.values.reduce((sum, item) => sum + item.value, 0);
      if (sec.assetClass === "ASSET") {
        assets += total;
      } else {
        debts += total;
      }

      return {
        title: scrubTextForAI(sec.title || "", 80) || "Account Group",
        assetClass: sec.assetClass,
        total,
        items,
      };
    });

  return {
    assets,
    debts,
    netWorth: assets - debts,
    sections: formatted,
  };
}

/**
 * Creates the read-only financial toolset strictly bound to an authenticated `userId`.
 * Every Prisma query is read-only and scoped by `userId` on the server.
 */
export function createFinanceTools(userId: string) {
  return {
    getUserProfile: tool({
      description:
        "Get the user's saved financial profile (gross yearly salary, monthly rent, birth year / age, household size, and cost-of-living tier) for cash-flow, savings-rate, rent-to-income, and peer-benchmark analysis.",
      inputSchema: z.object({}),
      execute: async () => {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            yearlyIncome: true,
            monthlyRent: true,
            birthYear: true,
            householdSize: true,
            costOfLiving: true,
          },
        });

        const yearlySalary = user?.yearlyIncome ?? null;
        const monthlyRent = user?.monthlyRent ?? null;
        const birthYear = user?.birthYear ?? null;
        const householdSize = user?.householdSize ?? null;
        const costOfLiving = user?.costOfLiving ?? null;
        const currentYear = new Date().getUTCFullYear();
        const age =
          birthYear !== null && birthYear >= 1900 && birthYear <= currentYear
            ? currentYear - birthYear
            : null;

        const hasAny =
          yearlySalary !== null ||
          monthlyRent !== null ||
          birthYear !== null ||
          householdSize !== null ||
          costOfLiving !== null;

        return {
          ...(yearlySalary !== null
            ? {
                yearlySalary,
                monthlySalaryEstimate: round2(yearlySalary / 12),
              }
            : {}),
          ...(monthlyRent !== null ? { monthlyRent } : {}),
          ...(yearlySalary !== null && yearlySalary > 0 && monthlyRent !== null
            ? {
                rentToIncomePct: round2(
                  (monthlyRent / (yearlySalary / 12)) * 100
                ),
              }
            : {}),
          ...(birthYear !== null ? { birthYear } : {}),
          ...(age !== null ? { age } : {}),
          ...(householdSize !== null ? { householdSize } : {}),
          ...(costOfLiving !== null ? { costOfLiving } : {}),
          ...(!hasAny ? { configured: false } : {}),
        };
      },
    }),

    getDataAvailability: tool({
      description:
        "List available net worth months, account snapshot months, spending months, and defined spending categories.",
      inputSchema: z.object({}),
      execute: async () => {
        const [tableRows, sectionMonths, txMonthGroups, categories] =
          await Promise.all([
            prisma.tableData.findMany({
              where: { userId },
              orderBy: { date: "asc" },
              select: { date: true },
            }),
            prisma.section.findMany({
              where: { userId },
              distinct: ["month"],
              orderBy: { month: "asc" },
              select: { month: true },
            }),
            prisma.transaction.groupBy({
              by: ["statementMonth"],
              where: { userId, amount: { gt: 0 } },
              _count: { _all: true },
              _sum: { amount: true },
            }),
            prisma.category.findMany({
              where: { userId },
              orderBy: { name: "asc" },
              select: { name: true, description: true },
            }),
          ]);

        const netWorthMonths = Array.from(
          new Set(tableRows.map((r) => dateToMonthKey(r.date)))
        ).sort();

        const snapshotMonths = Array.from(
          new Set(sectionMonths.map((s) => dateToMonthKey(s.month)))
        ).sort();

        const spendingMonths = txMonthGroups
          .map((g) => {
            const month = statementMonthToMonthKey(g.statementMonth);
            return month
              ? {
                  month,
                  count: g._count._all,
                  total: round2(g._sum.amount ?? 0),
                }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => a.month.localeCompare(b.month));

        const totalTransactions = spendingMonths.reduce(
          (sum, m) => sum + m.count,
          0
        );

        return {
          netWorthHistory: {
            monthsCount: netWorthMonths.length,
            ...(netWorthMonths.length > 0
              ? {
                  earliest: netWorthMonths[0],
                  latest: netWorthMonths[netWorthMonths.length - 1],
                }
              : {}),
          },
          accountSnapshots: {
            monthsCount: snapshotMonths.length,
            recentMonths: snapshotMonths.slice(-12),
          },
          spending: {
            monthsCount: spendingMonths.length,
            totalTransactions,
            recentMonths: spendingMonths.slice(-12),
          },
          categories: categories.slice(0, 60).map((c) => {
            const notes = scrubOptionalTextForAI(c.description, 200);
            return {
              name: scrubTextForAI(c.name, 60),
              ...(notes ? { notes } : {}),
            };
          }),
        };
      },
    }),

    getNetWorthOverview: tool({
      description:
        "Get monthly net worth history and detailed asset/debt account breakdown (with MoM deltas) for a given YYYY-MM or the latest available month.",
      inputSchema: z.object({
        months: z
          .number()
          .int()
          .min(1)
          .max(36)
          .default(12)
          .describe("Recent monthly history points (1-36)."),
        monthKey: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional()
          .describe("Target YYYY-MM for account breakdown; defaults to latest."),
      }),
      execute: async ({ months, monthKey }) => {
        const tableRows = await prisma.tableData.findMany({
          where: { userId },
          orderBy: { date: "desc" },
          take: months,
          select: { date: true, sectionValue: true },
        });

        const history = tableRows.reverse().map((row) => ({
          month: dateToMonthKey(row.date),
          netWorth: row.sectionValue,
        }));

        let targetMonthKey: string | null = null;
        if (monthKey && parseMonthKey(monthKey)) {
          targetMonthKey = monthKey;
        } else {
          const latestSection = await prisma.section.findFirst({
            where: { userId },
            orderBy: { month: "desc" },
            select: { month: true },
          });
          if (latestSection) {
            targetMonthKey = dateToMonthKey(latestSection.month);
          }
        }

        let snapshot: Record<string, unknown> | undefined;

        if (targetMonthKey) {
          const prevMonthKey = getPreviousMonthKeys(targetMonthKey, 1)[0];
          const currentBounds = getUtcMonthBounds(targetMonthKey);
          const prevBounds = getUtcMonthBounds(prevMonthKey);

          const [currentSections, previousSections] = await Promise.all([
            prisma.section.findMany({
              where: {
                userId,
                month: {
                  gte: currentBounds.firstDay,
                  lte: currentBounds.lastDay,
                },
              },
              include: {
                values: { select: { label: true, value: true } },
              },
            }),
            prisma.section.findMany({
              where: {
                userId,
                month: {
                  gte: prevBounds.firstDay,
                  lte: prevBounds.lastDay,
                },
              },
              include: {
                values: { select: { label: true, value: true } },
              },
            }),
          ]);

          const current = summarizeSections(currentSections);
          const prev =
            previousSections.length > 0
              ? summarizeSections(previousSections)
              : null;

          snapshot = {
            month: targetMonthKey,
            assets: current.assets,
            debts: current.debts,
            netWorth: current.netWorth,
            ...(prev
              ? {
                  prevMonth: prevMonthKey,
                  prevNetWorth: prev.netWorth,
                  momDelta: {
                    netWorth: current.netWorth - prev.netWorth,
                    assets: current.assets - prev.assets,
                    debts: current.debts - prev.debts,
                  },
                }
              : {}),
            sections: current.sections,
          };
        }

        const totalChange =
          history.length >= 2
            ? history[history.length - 1].netWorth - history[0].netWorth
            : undefined;
        const avgMonthlyChange =
          totalChange !== undefined && history.length >= 2
            ? round2(totalChange / (history.length - 1))
            : undefined;

        return {
          ...(snapshot ? { snapshot } : {}),
          history,
          ...(totalChange !== undefined
            ? {
                windowStats: {
                  points: history.length,
                  totalChange,
                  avgMonthlyChange,
                },
              }
            : {}),
        };
      },
    }),

    getAccountHistory: tool({
      description:
        "Get monthly balance trends for individual asset/debt account sections and line-item buckets (e.g. House Fund, 401k, Auto Loan) over the last N months. Filter by assetClass or case-insensitive OR substrings in `queries`.",
      inputSchema: z.object({
        months: z
          .number()
          .int()
          .min(2)
          .max(36)
          .default(12)
          .describe("Recent snapshot months to include (2-36)."),
        assetClass: z.enum(["ASSET", "DEBT"]).optional(),
        queries: z
          .array(z.string().min(1).max(80))
          .max(6)
          .optional()
          .describe(
            "Optional substrings matched (OR, case-insensitive) against section titles or item labels."
          ),
      }),
      execute: async ({ months, assetClass, queries }) => {
        const distinctDates = await prisma.section.findMany({
          where: {
            userId,
            ...(assetClass ? { assetClass } : {}),
          },
          distinct: ["month"],
          orderBy: { month: "desc" },
          take: months,
          select: { month: true },
        });

        if (distinctDates.length === 0) {
          return { hasData: false };
        }

        const monthKeys = Array.from(
          new Set(distinctDates.map((d) => dateToMonthKey(d.month)))
        ).sort();

        const firstBounds = getUtcMonthBounds(monthKeys[0]);
        const lastBounds = getUtcMonthBounds(monthKeys[monthKeys.length - 1]);

        const rawSections = await prisma.section.findMany({
          where: {
            userId,
            ...(assetClass ? { assetClass } : {}),
            month: {
              gte: firstBounds.firstDay,
              lte: lastBounds.lastDay,
            },
          },
          orderBy: { month: "asc" },
          include: {
            values: { select: { label: true, value: true } },
          },
        });

        const terms = Array.from(
          new Set(
            (queries ?? [])
              .map((q) => q.trim().toLowerCase())
              .filter((q) => q.length > 0)
          )
        );
        const matchesTerms = (text: string) =>
          terms.length === 0 ||
          terms.some((t) => text.toLowerCase().includes(t));

        interface ItemTracker {
          label: string;
          byMonth: Record<string, number>;
        }
        interface SectionTracker {
          title: string;
          assetClass: string;
          byMonth: Record<string, number>;
          items: Map<string, ItemTracker>;
        }

        const sectionMap = new Map<string, SectionTracker>();

        for (const sec of rawSections) {
          const mk = dateToMonthKey(sec.month);
          const scrubbedTitle =
            scrubTextForAI(sec.title || "", 80) || "Account Group";
          const titleMatched = matchesTerms(scrubbedTitle);

          const matchedItems = titleMatched
            ? sec.values
            : sec.values.filter((item) =>
                matchesTerms(scrubTextForAI(item.label || "", 80))
              );

          if (terms.length > 0 && !titleMatched && matchedItems.length === 0) {
            continue;
          }

          const secKey = `${sec.assetClass}::${scrubbedTitle.toLowerCase()}`;
          let tracker = sectionMap.get(secKey);
          if (!tracker) {
            tracker = {
              title: scrubbedTitle,
              assetClass: sec.assetClass,
              byMonth: {},
              items: new Map(),
            };
            sectionMap.set(secKey, tracker);
          }

          let secMonthTotal = 0;
          for (const item of matchedItems) {
            const scrubbedLabel =
              scrubTextForAI(item.label || "", 80) || "Account";
            const itemKey = scrubbedLabel.toLowerCase();
            let itemTracker = tracker.items.get(itemKey);
            if (!itemTracker) {
              itemTracker = { label: scrubbedLabel, byMonth: {} };
              tracker.items.set(itemKey, itemTracker);
            }
            itemTracker.byMonth[mk] =
              (itemTracker.byMonth[mk] ?? 0) + item.value;
            secMonthTotal += item.value;
          }

          tracker.byMonth[mk] = (tracker.byMonth[mk] ?? 0) + secMonthTotal;
        }

        const computeTrend = (byMonth: Record<string, number>) => {
          const keys = Object.keys(byMonth).sort();
          const firstKey = keys[0];
          const lastKey = keys[keys.length - 1];
          const firstVal = byMonth[firstKey] ?? 0;
          const lastVal = byMonth[lastKey] ?? 0;
          const change = lastVal - firstVal;
          const firstIdx = monthKeyToIndex(firstKey);
          const lastIdx = monthKeyToIndex(lastKey);
          const span =
            firstIdx !== null && lastIdx !== null ? lastIdx - firstIdx : 0;

          return {
            latest: lastVal,
            ...(keys.length >= 2
              ? {
                  change,
                  ...(span > 0
                    ? { avgMonthlyChange: round2(change / span) }
                    : {}),
                }
              : {}),
          };
        };

        const sections = Array.from(sectionMap.values())
          .map((sec) => {
            const secTrend = computeTrend(sec.byMonth);
            const items = Array.from(sec.items.values())
              .map((item) => {
                const itemTrend = computeTrend(item.byMonth);
                return {
                  label: item.label,
                  ...itemTrend,
                  byMonth: item.byMonth,
                };
              })
              .sort(
                (a, b) => b.latest - a.latest || a.label.localeCompare(b.label)
              )
              .slice(0, MAX_ITEMS_PER_SECTION);

            return {
              title: sec.title,
              assetClass: sec.assetClass,
              latestTotal: secTrend.latest,
              ...(secTrend.change !== undefined
                ? { change: secTrend.change }
                : {}),
              ...(secTrend.avgMonthlyChange !== undefined
                ? { avgMonthlyChange: secTrend.avgMonthlyChange }
                : {}),
              byMonth: sec.byMonth,
              items,
            };
          })
          .sort(
            (a, b) =>
              a.assetClass.localeCompare(b.assetClass) ||
              b.latestTotal - a.latestTotal ||
              a.title.localeCompare(b.title)
          )
          .slice(0, MAX_SECTIONS);

        return {
          months: monthKeys,
          sections,
        };
      },
    }),

    getSpendingSummary: tool({
      description:
        "Get monthly spending totals and category breakdowns (with category notes) for a YYYY-MM range or the latest N months with spending data.",
      inputSchema: z.object({
        startMonth: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional()
          .describe("Start YYYY-MM (inclusive)."),
        endMonth: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional()
          .describe("End YYYY-MM (inclusive)."),
        months: z
          .number()
          .int()
          .min(1)
          .max(24)
          .default(6)
          .describe("Recent months when startMonth is omitted (1-24)."),
      }),
      execute: async ({ startMonth, endMonth, months }) => {
        const targetMonthKeys = await resolveSpendingMonthKeys(userId, {
          startMonth,
          endMonth,
          months,
        });

        if (targetMonthKeys === null) {
          return { hasData: false };
        }
        if (targetMonthKeys.length === 0) {
          return { hasData: false, error: "Invalid month range." };
        }

        const statementMonths = targetMonthKeys.map(toStatementMonth);
        const statementMonthToKey = new Map<string, string>();
        for (const mk of targetMonthKeys) {
          statementMonthToKey.set(toStatementMonth(mk), mk);
        }

        const [grouped, categoryNotes] = await Promise.all([
          prisma.transaction.groupBy({
            by: ["statementMonth", "category"],
            where: {
              userId,
              statementMonth: { in: statementMonths },
              amount: { gt: 0 },
            },
            _sum: { amount: true },
            _count: { _all: true },
          }),
          prisma.category.findMany({
            where: { userId },
            select: { name: true, description: true },
          }),
        ]);

        const notesMap = new Map<string, string>();
        for (const c of categoryNotes) {
          const key = scrubTextForAI(c.name, 60).toLowerCase();
          const note = scrubOptionalTextForAI(c.description, 200);
          if (key && note) notesMap.set(key, note);
        }

        const monthTotals = new Map<string, { total: number; count: number }>();
        for (const mk of targetMonthKeys) {
          monthTotals.set(mk, { total: 0, count: 0 });
        }

        const categoryMap = new Map<
          string,
          {
            total: number;
            count: number;
            byMonth: Record<string, number>;
          }
        >();

        for (const row of grouped) {
          const mk = statementMonthToKey.get(row.statementMonth);
          if (!mk) continue;
          const amount = round2(row._sum.amount ?? 0);
          if (amount <= 0) continue;

          const cat = scrubTextForAI(row.category || "", 60) || "Uncategorized";
          const mEntry = monthTotals.get(mk)!;
          mEntry.total = round2(mEntry.total + amount);
          mEntry.count += row._count._all;

          let catEntry = categoryMap.get(cat);
          if (!catEntry) {
            catEntry = { total: 0, count: 0, byMonth: {} };
            categoryMap.set(cat, catEntry);
          }
          catEntry.total = round2(catEntry.total + amount);
          catEntry.count += row._count._all;
          catEntry.byMonth[mk] = round2((catEntry.byMonth[mk] ?? 0) + amount);
        }

        const monthlyTotals = targetMonthKeys.map((month) => {
          const entry = monthTotals.get(month)!;
          return {
            month,
            total: entry.total,
            count: entry.count,
          };
        });

        const monthsWithData = monthlyTotals.filter((m) => m.total > 0).length;
        const totalSpend = round2(
          monthlyTotals.reduce((sum, m) => sum + m.total, 0)
        );
        const avgMonthlySpend =
          monthsWithData > 0 ? round2(totalSpend / monthsWithData) : 0;

        const categories = Array.from(categoryMap.entries())
          .map(([category, info]) => {
            const notes = notesMap.get(category.toLowerCase());
            return {
              category,
              total: info.total,
              monthlyAvg:
                monthsWithData > 0 ? round2(info.total / monthsWithData) : 0,
              sharePct:
                totalSpend > 0 ? round2((info.total / totalSpend) * 100) : 0,
              count: info.count,
              ...(notes ? { notes } : {}),
              byMonth: info.byMonth,
            };
          })
          .sort(
            (a, b) => b.total - a.total || a.category.localeCompare(b.category)
          )
          .slice(0, MAX_CATEGORIES);

        return {
          startMonth: targetMonthKeys[0],
          endMonth: targetMonthKeys[targetMonthKeys.length - 1],
          monthsWithData,
          totalSpend,
          avgMonthlySpend,
          monthlyTotals,
          categories,
        };
      },
    }),

    getMerchantBreakdown: tool({
      description:
        "Aggregate spending by normalized merchant over a month range. Use mode='top' for highest-spend merchants or mode='recurring' to identify subscriptions and repeating monthly bills (with min/max/latest amounts to spot price creep).",
      inputSchema: z.object({
        startMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        endMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        months: z.number().int().min(1).max(24).default(6),
        category: z
          .string()
          .max(60)
          .optional()
          .describe("Optional exact category filter (case-insensitive)."),
        mode: z.enum(["top", "recurring"]).default("top"),
        limit: z.number().int().min(1).max(40).default(20),
      }),
      execute: async ({
        startMonth,
        endMonth,
        months,
        category,
        mode,
        limit,
      }) => {
        const targetMonthKeys = await resolveSpendingMonthKeys(userId, {
          startMonth,
          endMonth,
          months,
        });

        if (targetMonthKeys === null) {
          return { hasData: false };
        }
        if (targetMonthKeys.length === 0) {
          return { hasData: false, error: "Invalid month range." };
        }

        const statementMonths = targetMonthKeys.map(toStatementMonth);
        const statementMonthToKey = new Map<string, string>();
        for (const mk of targetMonthKeys) {
          statementMonthToKey.set(toStatementMonth(mk), mk);
        }

        const rawRows = await prisma.transaction.findMany({
          where: {
            userId,
            statementMonth: { in: statementMonths },
            amount: { gt: 0 },
            ...(category?.trim()
              ? {
                  category: {
                    equals: category.trim(),
                    mode: "insensitive",
                  },
                }
              : {}),
          },
          orderBy: { date: "desc" },
          take: MAX_MERCHANT_BREAKDOWN_ROWS + 1,
          select: {
            description: true,
            amount: true,
            category: true,
            statementMonth: true,
          },
        });

        const truncated = rawRows.length > MAX_MERCHANT_BREAKDOWN_ROWS;
        const rows = (
          truncated ? rawRows.slice(0, MAX_MERCHANT_BREAKDOWN_ROWS) : rawRows
        ).reverse();

        const monthsPresent = new Set<string>();
        interface MerchantAcc {
          merchant: string;
          total: number;
          count: number;
          months: Set<string>;
          min: number;
          max: number;
          latest: number;
          latestMonth: string;
          categorySpend: Map<string, number>;
        }

        const merchantMap = new Map<string, MerchantAcc>();

        for (const tx of rows) {
          const mk = statementMonthToKey.get(tx.statementMonth);
          if (!mk || tx.amount <= 0) continue;
          monthsPresent.add(mk);

          const scrubbed =
            scrubTextForAI(tx.description || "", 80) || "Transaction";
          const key = scrubbed.toLowerCase();
          const cat = scrubTextForAI(tx.category || "", 60) || "Uncategorized";
          const amt = round2(tx.amount);

          let acc = merchantMap.get(key);
          if (!acc) {
            acc = {
              merchant: scrubbed,
              total: 0,
              count: 0,
              months: new Set(),
              min: amt,
              max: amt,
              latest: amt,
              latestMonth: mk,
              categorySpend: new Map(),
            };
            merchantMap.set(key, acc);
          }

          acc.total = round2(acc.total + amt);
          acc.count += 1;
          acc.months.add(mk);
          if (amt < acc.min) acc.min = amt;
          if (amt > acc.max) acc.max = amt;
          if (mk >= acc.latestMonth) {
            acc.latestMonth = mk;
            acc.latest = amt;
          }
          acc.categorySpend.set(
            cat,
            round2((acc.categorySpend.get(cat) ?? 0) + amt)
          );
        }

        const monthsWithData = monthsPresent.size;
        if (monthsWithData === 0) {
          return {
            startMonth: targetMonthKeys[0],
            endMonth: targetMonthKeys[targetMonthKeys.length - 1],
            monthsWithData: 0,
            merchants: [],
          };
        }

        const topCategoryFor = (spendMap: Map<string, number>): string => {
          let bestCat = "Uncategorized";
          let bestAmt = -1;
          for (const [cat, amt] of spendMap.entries()) {
            if (amt > bestAmt) {
              bestAmt = amt;
              bestCat = cat;
            }
          }
          return bestCat;
        };

        if (mode === "recurring") {
          if (monthsWithData < 2) {
            return {
              startMonth: targetMonthKeys[0],
              endMonth: targetMonthKeys[targetMonthKeys.length - 1],
              monthsWithData,
              merchants: [],
              note: "At least 2 months of spending data are needed to detect recurring charges.",
            };
          }

          const minMonthsRequired = monthsWithData >= 3 ? 3 : 2;
          const recurringAll = Array.from(merchantMap.values())
            .filter(
              (m) =>
                m.months.size >= minMonthsRequired &&
                m.count / m.months.size <= 1.5
            )
            .sort(
              (a, b) =>
                b.latest - a.latest ||
                b.total - a.total ||
                a.merchant.localeCompare(b.merchant)
            );

          const estimatedMonthlyRecurring = round2(
            recurringAll.reduce((sum, m) => sum + m.latest, 0)
          );

          return {
            startMonth: targetMonthKeys[0],
            endMonth: targetMonthKeys[targetMonthKeys.length - 1],
            monthsWithData,
            ...(truncated
              ? { truncated: true, rowsAnalyzed: rows.length }
              : {}),
            estimatedMonthlyRecurring,
            totalRecurringCount: recurringAll.length,
            merchants: recurringAll.slice(0, limit).map((m) => ({
              merchant: m.merchant,
              category: topCategoryFor(m.categorySpend),
              monthsActive: m.months.size,
              count: m.count,
              min: m.min,
              max: m.max,
              latest: m.latest,
              latestMonth: m.latestMonth,
              total: m.total,
            })),
          };
        }

        const allSorted = Array.from(merchantMap.values()).sort(
          (a, b) => b.total - a.total || a.merchant.localeCompare(b.merchant)
        );

        return {
          startMonth: targetMonthKeys[0],
          endMonth: targetMonthKeys[targetMonthKeys.length - 1],
          monthsWithData,
          ...(truncated ? { truncated: true, rowsAnalyzed: rows.length } : {}),
          uniqueMerchants: allSorted.length,
          merchants: allSorted.slice(0, limit).map((m) => ({
            merchant: m.merchant,
            category: topCategoryFor(m.categorySpend),
            total: m.total,
            count: m.count,
            monthsActive: m.months.size,
            avg: round2(m.total / m.count),
            monthlyAvg: round2(m.total / monthsWithData),
          })),
        };
      },
    }),

    searchTransactions: tool({
      description:
        "Search individual spending transactions by merchant substrings (OR-matched), category, month range, or amount. Include common card-statement abbreviations in `queries` (e.g. ['amazon', 'amzn'], ['walmart', 'wm supercenter'], ['starbucks', 'sbux']). Returns capped rows plus exact total count and sum.",
      inputSchema: z.object({
        queries: z
          .array(z.string().min(1).max(100))
          .max(6)
          .optional()
          .describe(
            "Merchant substrings matched case-insensitively with OR (include common statement abbreviations)."
          ),
        category: z
          .string()
          .max(60)
          .optional()
          .describe("Exact category name (case-insensitive)."),
        startMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        endMonth: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        minAmount: z.number().min(0).optional(),
        maxAmount: z.number().positive().optional(),
        sortBy: z.enum(["date_desc", "amount_desc"]).default("date_desc"),
        limit: z.number().int().min(1).max(50).default(25),
      }),
      execute: async ({
        queries,
        category,
        startMonth,
        endMonth,
        minAmount,
        maxAmount,
        sortBy,
        limit,
      }) => {
        const amountFilter: Prisma.FloatFilter = {
          gt: 0,
          ...(minAmount !== undefined ? { gte: minAmount } : {}),
          ...(maxAmount !== undefined ? { lte: maxAmount } : {}),
        };

        const where: Prisma.TransactionWhereInput = {
          userId,
          amount: amountFilter,
        };

        const terms = Array.from(
          new Set(
            (queries ?? [])
              .map((q) => q.trim())
              .filter((q) => q.length > 0)
          )
        );
        if (terms.length === 1) {
          where.description = {
            contains: terms[0],
            mode: "insensitive",
          };
        } else if (terms.length > 1) {
          where.OR = terms.map((term) => ({
            description: {
              contains: term,
              mode: "insensitive",
            },
          }));
        }

        if (category?.trim()) {
          where.category = {
            equals: category.trim(),
            mode: "insensitive",
          };
        }

        if (startMonth || endMonth) {
          const effStart = startMonth ?? endMonth!;
          const effEnd = endMonth ?? startMonth!;
          const keys = expandMonthRange(effStart, effEnd, 24);
          if (keys.length === 0) {
            return { error: "Invalid month range (ensure startMonth <= endMonth)." };
          }
          where.statementMonth = { in: keys.map(toStatementMonth) };
        }

        const [rows, agg] = await Promise.all([
          prisma.transaction.findMany({
            where,
            orderBy:
              sortBy === "amount_desc"
                ? [{ amount: "desc" }, { date: "desc" }]
                : [{ date: "desc" }, { amount: "desc" }],
            take: limit,
            select: {
              date: true,
              amount: true,
              description: true,
              category: true,
              statementMonth: true,
            },
          }),
          prisma.transaction.aggregate({
            where,
            _count: { _all: true },
            _sum: { amount: true },
          }),
        ]);

        return {
          totalCount: agg._count._all,
          totalAmount: round2(agg._sum.amount ?? 0),
          ...(agg._count._all > rows.length ? { truncated: true } : {}),
          transactions: rows.map((tx) => ({
            date: tx.date.toISOString().slice(0, 10),
            month:
              statementMonthToMonthKey(tx.statementMonth) ?? tx.statementMonth,
            description:
              scrubTextForAI(tx.description || "", 100) || "Transaction",
            category:
              scrubTextForAI(tx.category || "", 60) || "Uncategorized",
            amount: round2(tx.amount),
          })),
        };
      },
    }),

    calculateFinancialProjection: tool({
      description:
        "Deterministic monthly-compounding financial math. Batch up to 8 scenarios in one call when comparing rates, horizons, or contributions.",
      inputSchema: z.object({
        scenarios: z
          .array(
            z.object({
              label: z.string().max(80).optional(),
              mode: z.enum([
                "future_value",
                "months_to_goal",
                "required_monthly_contribution",
                "debt_payoff",
              ]),
              currentBalance: z.number().min(0),
              monthlyAmount: z
                .number()
                .min(0)
                .optional()
                .describe("Monthly contribution or debt payment."),
              annualRatePct: z
                .number()
                .min(-50)
                .max(50)
                .default(0)
                .describe("Annual return % or debt APR %."),
              targetAmount: z.number().positive().optional(),
              years: z.number().positive().max(80).optional(),
            })
          )
          .min(1)
          .max(8),
      }),
      execute: async ({ scenarios }) => {
        const computeScenario = (
          scenario: (typeof scenarios)[number]
        ): Record<string, unknown> => {
          const {
            label,
            mode,
            currentBalance,
            monthlyAmount,
            annualRatePct,
            targetAmount,
            years,
          } = scenario;
          const monthlyRate = annualRatePct / 100 / 12;
          const prefix = label ? { label } : {};

          if (mode === "future_value") {
            if (years === undefined) {
              return { ...prefix, error: "years is required for future_value." };
            }
            const contribution = monthlyAmount ?? 0;
            const totalMonths = Math.round(years * 12);
            let balance = currentBalance;
            const milestones: { year: number; balance: number }[] = [];

            for (let m = 1; m <= totalMonths; m++) {
              balance = balance * (1 + monthlyRate) + contribution;
              if (
                m % 12 === 0 &&
                (m / 12 <= 10 || (m / 12) % 5 === 0 || m === totalMonths)
              ) {
                milestones.push({ year: m / 12, balance: round2(balance) });
              }
            }

            const totalContributions = round2(contribution * totalMonths);
            const totalGrowth = round2(
              balance - currentBalance - totalContributions
            );

            return {
              ...prefix,
              mode,
              finalBalance: round2(balance),
              totalContributions,
              totalGrowth,
              milestones: milestones.slice(0, 15),
            };
          }

          if (mode === "months_to_goal") {
            if (targetAmount === undefined) {
              return {
                ...prefix,
                error: "targetAmount is required for months_to_goal.",
              };
            }
            if (currentBalance >= targetAmount) {
              return {
                ...prefix,
                mode,
                alreadyReached: true,
                monthsNeeded: 0,
                surplus: round2(currentBalance - targetAmount),
              };
            }

            const contribution = monthlyAmount ?? 0;
            if (contribution <= 0 && (monthlyRate <= 0 || currentBalance <= 0)) {
              return {
                ...prefix,
                mode,
                reachable: false,
                reason: "Unreachable with $0 monthly contribution and non-positive growth.",
              };
            }

            const MAX_MONTHS = 1200;
            let balance = currentBalance;
            let m = 0;
            while (balance < targetAmount && m < MAX_MONTHS) {
              balance = balance * (1 + monthlyRate) + contribution;
              m++;
            }

            if (balance < targetAmount) {
              return {
                ...prefix,
                mode,
                reachable: false,
                reason: "Exceeds 100 years.",
              };
            }

            const totalContributions = round2(contribution * m);
            const totalGrowth = round2(
              balance - currentBalance - totalContributions
            );

            return {
              ...prefix,
              mode,
              monthsNeeded: m,
              yearsNeeded: round2(m / 12),
              endingBalance: round2(balance),
              totalContributions,
              totalGrowth,
            };
          }

          if (mode === "required_monthly_contribution") {
            if (targetAmount === undefined || years === undefined) {
              return {
                ...prefix,
                error:
                  "targetAmount and years are required for required_monthly_contribution.",
              };
            }
            const totalMonths = Math.max(1, Math.round(years * 12));
            const fvOfCurrent =
              monthlyRate === 0
                ? currentBalance
                : currentBalance * Math.pow(1 + monthlyRate, totalMonths);
            const gap = targetAmount - fvOfCurrent;

            if (gap <= 0) {
              return {
                ...prefix,
                mode,
                requiredMonthlyContribution: 0,
                projectedBalanceWithoutNewContributions: round2(fvOfCurrent),
              };
            }

            const requiredMonthly =
              monthlyRate === 0
                ? gap / totalMonths
                : (gap * monthlyRate) /
                  (Math.pow(1 + monthlyRate, totalMonths) - 1);

            return {
              ...prefix,
              mode,
              requiredMonthlyContribution: round2(requiredMonthly),
              totalNewContributions: round2(requiredMonthly * totalMonths),
              projectedGrowth: round2(
                targetAmount - currentBalance - requiredMonthly * totalMonths
              ),
            };
          }

          // debt_payoff
          const payment = monthlyAmount ?? 0;
          if (currentBalance <= 0) {
            return {
              ...prefix,
              mode,
              monthsToPayoff: 0,
              totalInterestPaid: 0,
              totalPaid: 0,
            };
          }
          const firstMonthInterest = currentBalance * monthlyRate;
          if (payment <= firstMonthInterest) {
            return {
              ...prefix,
              mode,
              payable: false,
              firstMonthInterest: round2(firstMonthInterest),
              reason: `Payment ($${round2(payment)}) <= monthly interest ($${round2(firstMonthInterest)}).`,
            };
          }

          const MAX_MONTHS = 1200;
          let remaining = currentBalance;
          let totalInterest = 0;
          let totalPaid = 0;
          let m = 0;

          while (remaining > 0.005 && m < MAX_MONTHS) {
            const interest = remaining * monthlyRate;
            const actualPayment = Math.min(payment, remaining + interest);
            remaining = remaining + interest - actualPayment;
            totalInterest += interest;
            totalPaid += actualPayment;
            m++;
          }

          return {
            ...prefix,
            mode,
            payable: remaining <= 0.005,
            monthsToPayoff: m,
            yearsToPayoff: round2(m / 12),
            totalInterestPaid: round2(totalInterest),
            totalPaid: round2(totalPaid),
          };
        };

        const results = scenarios.map(computeScenario);
        return results.length === 1 ? results[0] : { scenarios: results };
      },
    }),
  };
}
