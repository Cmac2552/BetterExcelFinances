"use server";

import { auth, signOut } from "@/auth";
import prisma from "@/app/lib/prisma";
import { revalidatePath } from "next/cache";

export interface UserFixedFinances {
  yearlyIncome: number | null;
  monthlyRent: number | null;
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
    },
  });

  return {
    yearlyIncome: user?.yearlyIncome ?? null,
    monthlyRent: user?.monthlyRent ?? null,
  };
}

export async function updateUserFixedFinances(
  input: UserFixedFinances
): Promise<
  | { success: true; yearlyIncome: number | null; monthlyRent: number | null }
  | { success: false; error: string }
> {
  try {
    const userId = await requireAuthUserId();

    const yearlyIncome = normalizeMonetaryValue(
      input.yearlyIncome,
      "Yearly income"
    );
    const monthlyRent = normalizeMonetaryValue(
      input.monthlyRent,
      "Monthly rent"
    );

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        yearlyIncome,
        monthlyRent,
      },
      select: {
        yearlyIncome: true,
        monthlyRent: true,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/upload");
    revalidatePath("/insights");

    return {
      success: true,
      yearlyIncome: updated.yearlyIncome,
      monthlyRent: updated.monthlyRent,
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
