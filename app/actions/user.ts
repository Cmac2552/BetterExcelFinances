"use server";

import { auth, signOut } from "@/auth";
import prisma from "@/app/lib/prisma";
import { revalidatePath } from "next/cache";

export type CostOfLivingTier = "LCOL" | "MCOL" | "HCOL" | "VHCOL";

const VALID_COL_TIERS = new Set<string>(["LCOL", "MCOL", "HCOL", "VHCOL"]);

export interface UserFixedFinances {
  yearlyIncome: number | null;
  monthlyRent: number | null;
  birthYear: number | null;
  householdSize: number | null;
  costOfLiving: CostOfLivingTier | null;
}

const MAX_MONETARY_VALUE = 1_000_000_000;

function normalizeMonetaryValue(
  value: number | null | undefined,
  fieldLabel: string
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${fieldLabel} must be a valid number`);
  }
  if (value < 0) {
    throw new Error(`${fieldLabel} cannot be negative`);
  }
  if (value > MAX_MONETARY_VALUE) {
    throw new Error(`${fieldLabel} is unrealistically large`);
  }
  return Number.parseFloat(value.toFixed(2));
}

function normalizeBirthYear(value: number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const currentYear = new Date().getUTCFullYear();
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1900 ||
    value > currentYear
  ) {
    throw new Error(`Birth year must be a valid year between 1900 and ${currentYear}`);
  }
  return value;
}

function normalizeHouseholdSize(
  value: number | null | undefined
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 20
  ) {
    throw new Error("Household size must be a whole number between 1 and 20");
  }
  return value;
}

function normalizeCostOfLiving(
  value: string | null | undefined
): CostOfLivingTier | null {
  if (value === null || value === undefined || value.trim() === "") {
    return null;
  }
  const upper = value.trim().toUpperCase();
  if (!VALID_COL_TIERS.has(upper)) {
    throw new Error("Invalid cost of living tier");
  }
  return upper as CostOfLivingTier;
}

async function requireAuthUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  return session.user.id;
}

export async function getUserFixedFinances(): Promise<UserFixedFinances> {
  const userId = await requireAuthUserId();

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

  const col =
    user?.costOfLiving && VALID_COL_TIERS.has(user.costOfLiving)
      ? (user.costOfLiving as CostOfLivingTier)
      : null;

  return {
    yearlyIncome: user?.yearlyIncome ?? null,
    monthlyRent: user?.monthlyRent ?? null,
    birthYear: user?.birthYear ?? null,
    householdSize: user?.householdSize ?? null,
    costOfLiving: col,
  };
}

export async function updateUserFixedFinances(
  input: UserFixedFinances
): Promise<
  ({ success: true } & UserFixedFinances) | { success: false; error: string }
> {
  try {
    const userId = await requireAuthUserId();

    const yearlyIncome = normalizeMonetaryValue(
      input.yearlyIncome,
      "Yearly salary"
    );
    const monthlyRent = normalizeMonetaryValue(
      input.monthlyRent,
      "Monthly rent"
    );
    const birthYear = normalizeBirthYear(input.birthYear);
    const householdSize = normalizeHouseholdSize(input.householdSize);
    const costOfLiving = normalizeCostOfLiving(input.costOfLiving);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        yearlyIncome,
        monthlyRent,
        birthYear,
        householdSize,
        costOfLiving,
      },
      select: {
        yearlyIncome: true,
        monthlyRent: true,
        birthYear: true,
        householdSize: true,
        costOfLiving: true,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/upload");
    revalidatePath("/insights");
    revalidatePath("/chat");

    const savedCol =
      updated.costOfLiving && VALID_COL_TIERS.has(updated.costOfLiving)
        ? (updated.costOfLiving as CostOfLivingTier)
        : null;

    return {
      success: true,
      yearlyIncome: updated.yearlyIncome,
      monthlyRent: updated.monthlyRent,
      birthYear: updated.birthYear,
      householdSize: updated.householdSize,
      costOfLiving: savedCol,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save settings";
    return { success: false, error: message };
  }
}

export async function signOutUser() {
  await signOut({ redirectTo: "/" });
}
