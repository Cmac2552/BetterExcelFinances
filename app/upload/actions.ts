"use server";

import prisma from "@/app/lib/prisma";
import { auth } from "@/auth";
import { revalidatePath } from "next/cache";
import { Transaction } from "@prisma/client";
import type {
  CategoryAmount,
  MonthCategorySpending,
  UserTransactionInput,
} from "@/app/utils/uploadUtils";
import {
  extractUniqueMerchants,
  generateMonthRange,
  parseCsv,
  transformDataForPrisma,
} from "@/app/utils/uploadUtils";
import { classifyMerchantsWithJev } from "@/app/lib/categorization/jevCategorizer";
import { logSafeAIError, SafeUserError } from "@/app/lib/ai/errors";

const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_TRANSACTIONS_PER_UPLOAD = 2000;
const MAX_MERCHANTS_FOR_AI_PER_UPLOAD = 500;
const MAX_HISTORY_MONTHS = 24;
const STATEMENT_MONTH_REGEX = /^([1-9]|1[0-2])-(19|20)\d{2}$/;

function assertValidStatementMonth(statementMonth: string): string {
  const trimmed = statementMonth?.trim();
  if (!trimmed || !STATEMENT_MONTH_REGEX.test(trimmed)) {
    throw new SafeUserError("Invalid statement month.");
  }
  return trimmed;
}

function assertValidMonthRangeArgs(
  n: number,
  startMonth: number,
  startYear: number
): void {
  if (!Number.isInteger(n) || n < 1 || n > MAX_HISTORY_MONTHS) {
    throw new Error(`Month window must be an integer between 1 and ${MAX_HISTORY_MONTHS}.`);
  }
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) {
    throw new Error("Invalid start month.");
  }
  if (!Number.isInteger(startYear) || startYear < 1970 || startYear > 2100) {
    throw new Error("Invalid start year.");
  }
}

async function getAuthenticatedUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new SafeUserError("User not authenticated.");
  }
  return session.user.id;
}

export async function getUserCategories(): Promise<string[]> {
  const userId = await getAuthenticatedUserId();
  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    select: { name: true },
  });
  return categories.map((c) => c.name);
}

export async function getCategoriesForMonth(statementMonth: string): Promise<string[]> {
  const userId = await getAuthenticatedUserId();

  const [txCategories, userCategories] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, statementMonth },
      distinct: ["category"],
      select: { category: true },
    }),
    prisma.category.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: { name: true },
    }),
  ]);

  const categorySet = new Set<string>();
  userCategories.forEach((c) => categorySet.add(c.name));
  txCategories.forEach((t) => {
    if (t.category) categorySet.add(t.category);
  });

  return Array.from(categorySet).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  );
}

export async function uploadCsv(formData: FormData) {
  try {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new SafeUserError("No file uploaded.");
    }
    if (file.size > MAX_CSV_BYTES) {
      throw new SafeUserError("CSV file is too large (maximum size is 5 MB).");
    }

    const rawStatementMonth = formData.get("statementMonth");
    if (typeof rawStatementMonth !== "string") {
      throw new SafeUserError("Statement month is required.");
    }
    const statementMonth = assertValidStatementMonth(rawStatementMonth);

    const userId = await getAuthenticatedUserId();
    const fileText = await file.text();

    const parseResult = await parseCsv(fileText);
    const parsedData = parseResult.data;
    const headers = parseResult.meta.fields || [];

    if (parsedData.length > MAX_TRANSACTIONS_PER_UPLOAD) {
      throw new SafeUserError(
        `CSV contains too many rows (maximum ${MAX_TRANSACTIONS_PER_UPLOAD.toLocaleString()} per upload).`
      );
    }

    const rawTransactions = transformDataForPrisma(
      parsedData,
      userId,
      headers,
      statementMonth
    );

    if (rawTransactions.length === 0) {
      return {
        success: false,
        error: "No valid expense transactions found in this statement.",
      };
    }

    // Retrieve user-defined categories and custom Jev AI notes
    const userCategories = await prisma.category.findMany({
      where: { userId },
      select: { name: true, description: true },
    });

    let transactionsToSave = rawTransactions;
    let mappingsApplied: Record<string, string> = {};
    let newlyCategorized = 0;

    if (userCategories.length > 0) {
      const uniqueMerchants = extractUniqueMerchants(rawTransactions).slice(
        0,
        MAX_MERCHANTS_FOR_AI_PER_UPLOAD
      );

      const categorization = await classifyMerchantsWithJev({
        merchants: uniqueMerchants,
        userCategories,
      });

      mappingsApplied = categorization.mappings;

      transactionsToSave = rawTransactions.map((tx) => {
        const mappedCat = mappingsApplied[tx.description];
        if (
          mappedCat &&
          mappedCat !== tx.category &&
          mappedCat !== "Uncategorized"
        ) {
          newlyCategorized++;
          return { ...tx, category: mappedCat };
        }
        return mappedCat ? { ...tx, category: mappedCat } : tx;
      });
    }

    const saveResult = await prisma.transaction.createMany({
      data: transactionsToSave,
      skipDuplicates: true,
    });

    revalidatePath("/upload");
    revalidatePath("/dashboard");

    return {
      success: true,
      count: saveResult.count,
      totalParsed: transactionsToSave.length,
      newlyCategorized,
      mappingsApplied,
    };
  } catch (error) {
    if (error instanceof SafeUserError) {
      return { success: false, error: error.message };
    }
    logSafeAIError("CSV upload failed", error);
    return {
      success: false,
      error: "Failed to process statement CSV. Please try again.",
    };
  }
}

export async function saveTransactionToDb(transaction: {
  category: string;
  amount: number;
  description: string;
  date: Date;
  statementMonth: string;
}) {
  const userId = await getAuthenticatedUserId();

  const category = transaction.category?.trim();
  const description = transaction.description?.trim();
  const statementMonth = assertValidStatementMonth(transaction.statementMonth);
  const parsedDate = new Date(transaction.date);

  if (!category || category.length > 50) {
    throw new Error("Category must be between 1 and 50 characters.");
  }
  if (!description || description.length > 300) {
    throw new Error("Description must be between 1 and 300 characters.");
  }
  if (
    typeof transaction.amount !== "number" ||
    !Number.isFinite(transaction.amount) ||
    transaction.amount < 0
  ) {
    throw new Error("Amount must be a valid non-negative number.");
  }
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error("Invalid transaction date.");
  }

  try {
    await prisma.transaction.create({
      data: {
        category,
        amount: Number.parseFloat(transaction.amount.toFixed(2)),
        description,
        date: parsedDate,
        statementMonth,
        userId,
      },
    });
    revalidatePath("/upload");
    return { success: true };
  } catch (error) {
    logSafeAIError("Error saving transaction", error);
    throw new Error("Failed to save transaction.");
  }
}

export async function updateTransactionInDb(transaction: {
  category: string;
  amount: number;
  description: string;
  date: Date;
  statementMonth: string;
}) {
  return saveTransactionToDb(transaction);
}

export async function deleteTransaction(transactionId: number) {
  try {
    const userId = await getAuthenticatedUserId();

    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction || transaction.userId !== userId) {
      throw new Error("Transaction not found or unauthorized.");
    }

    await prisma.transaction.delete({
      where: { id: transactionId },
    });

    revalidatePath("/upload");
    return { success: true };
  } catch (error) {
    console.error("Deletion failed:", error);
    return { success: false, error: (error as Error).message };
  }
}

type UpdatableTransactionFields = {
  category?: string;
  amount?: number;
  description?: string;
  date?: Date;
  statementMonth?: string;
};

export async function updateTransaction(
  id: number,
  data: UpdatableTransactionFields
) {
  try {
    const userId = await getAuthenticatedUserId();

    const transaction = await prisma.transaction.findUnique({ where: { id } });

    if (!transaction || transaction.userId !== userId) {
      throw new Error("Transaction not found or unauthorized.");
    }

    const sanitizedData: UpdatableTransactionFields = {};
    if (data.category !== undefined) {
      const trimmedCategory = data.category.trim();
      if (!trimmedCategory) {
        throw new Error("Category cannot be empty.");
      }
      sanitizedData.category = trimmedCategory;
    }
    if (data.amount !== undefined) {
      if (
        typeof data.amount !== "number" ||
        !Number.isFinite(data.amount) ||
        data.amount < 0
      ) {
        throw new Error("Amount must be a valid non-negative number.");
      }
      sanitizedData.amount = Number.parseFloat(data.amount.toFixed(2));
    }
    if (data.description !== undefined)
      sanitizedData.description = data.description;
    if (data.date !== undefined) sanitizedData.date = data.date;
    if (data.statementMonth !== undefined)
      sanitizedData.statementMonth = data.statementMonth;

    const updated = await prisma.transaction.update({
      where: { id },
      data: sanitizedData,
    });

    revalidatePath("/upload");
    revalidatePath("/dashboard");
    return updated;
  } catch (error) {
    console.error("Update failed:", error);
    throw error;
  }
}

export async function changeCategory(id: number, category: string) {
  return updateTransaction(id, { category });
}

export async function fetchTransactionsForStatementMonth(
  statementMonth: string
): Promise<Transaction[]> {
  const userId = await getAuthenticatedUserId();

  return prisma.transaction.findMany({
    where: { userId, statementMonth },
    orderBy: [{ date: "desc" }, { amount: "desc" }],
  });
}

export async function fetchCategorySpendingLastNMonths(
  n: number,
  startMonth: number,
  startYear: number
): Promise<MonthCategorySpending[]> {
  const userId = await getAuthenticatedUserId();
  assertValidMonthRangeArgs(n, startMonth, startYear);

  const months = generateMonthRange(n, startMonth, startYear);
  const statementMonths = months.map((m) => m.statementMonth);

  const groups = await prisma.transaction.groupBy({
    by: ["statementMonth", "category"],
    where: {
      userId,
      statementMonth: { in: statementMonths },
      amount: { gt: 0 },
    },
    _sum: { amount: true },
  });

  const spendingMap: Record<string, CategoryAmount[]> = {};
  for (const g of groups) {
    const sMonth = g.statementMonth;
    const amt = g._sum?.amount ?? 0;
    spendingMap[sMonth] = spendingMap[sMonth] ?? [];
    spendingMap[sMonth].push({
      category: g.category || "Uncategorized",
      amount: Number.parseFloat(amt.toFixed(2)),
    });
  }

  return months.map((m) => {
    const spendingAmounts = (spendingMap[m.statementMonth] ?? []).sort((a, b) =>
      a.category.localeCompare(b.category, undefined, { sensitivity: "base" })
    );
    return { statementMonth: m.statementMonth, label: m.label, spendingAmounts };
  });
}

export async function meanNMonthSpending(
  nMonths: number,
  startMonth: number,
  startYear: number
): Promise<CategoryAmount[]> {
  const userId = await getAuthenticatedUserId();
  assertValidMonthRangeArgs(nMonths, startMonth, startYear);

  const months = generateMonthRange(nMonths, startMonth, startYear);
  const statementMonths = months.map((m) => m.statementMonth);

  const sums = await prisma.transaction.groupBy({
    by: ["category"],
    where: {
      userId,
      statementMonth: { in: statementMonths },
      amount: { gt: 0 },
    },
    _sum: { amount: true },
  });

  return sums
    .map((sum) => ({
      category: sum.category || "Uncategorized",
      amount: Number.parseFloat(((sum._sum?.amount ?? 0) / nMonths).toFixed(2)),
    }))
    .sort((a, b) => b.amount - a.amount);
}
