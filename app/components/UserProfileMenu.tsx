"use client";

import { FormEvent, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { NumericFormat } from "react-number-format";
import { Check, LogOut, User } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { signOutUser, updateUserFixedFinances } from "@/app/actions/user";

interface UserProfileMenuProps {
  userName?: string | null;
  userEmail?: string | null;
  initialYearlyIncome: number | null;
  initialMonthlyRent: number | null;
}

export function UserProfileMenu({
  userName,
  userEmail,
  initialYearlyIncome,
  initialMonthlyRent,
}: Readonly<UserProfileMenuProps>) {
  const router = useRouter();
  const yearlyIncomeId = useId();
  const monthlyRentId = useId();

  const [open, setOpen] = useState(false);
  const [savedYearlyIncome, setSavedYearlyIncome] = useState<number | null>(
    initialYearlyIncome
  );
  const [savedMonthlyRent, setSavedMonthlyRent] = useState<number | null>(
    initialMonthlyRent
  );
  const [yearlyIncome, setYearlyIncome] = useState<number | null>(
    initialYearlyIncome
  );
  const [monthlyRent, setMonthlyRent] = useState<number | null>(
    initialMonthlyRent
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setSavedYearlyIncome(initialYearlyIncome);
    setYearlyIncome(initialYearlyIncome);
  }, [initialYearlyIncome]);

  useEffect(() => {
    setSavedMonthlyRent(initialMonthlyRent);
    setMonthlyRent(initialMonthlyRent);
  }, [initialMonthlyRent]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setYearlyIncome(savedYearlyIncome);
      setMonthlyRent(savedMonthlyRent);
      setErrorMessage(null);
      setSavedSuccess(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);
    setSavedSuccess(false);

    const result = await updateUserFixedFinances({
      yearlyIncome,
      monthlyRent,
    });

    if (result.success) {
      setSavedYearlyIncome(result.yearlyIncome);
      setSavedMonthlyRent(result.monthlyRent);
      setYearlyIncome(result.yearlyIncome);
      setMonthlyRent(result.monthlyRent);
      setSavedSuccess(true);
      router.refresh();
    } else {
      setErrorMessage(result.error);
    }

    setIsSaving(false);
  };

  const monthlyIncomeEstimate =
    yearlyIncome !== null && yearlyIncome > 0
      ? (yearlyIncome / 12).toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 0,
        })
      : null;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="User settings and fixed monthly expenses"
          title="Fixed Monthly Expenses"
          className="rounded-full border border-gray-700 bg-[#1E2228] text-[#f4f0e1] hover:border-gray-400 hover:bg-gray-700 focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
        >
          <User className="h-4 w-4 text-[#f4f0e1]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-700 bg-[#141414] p-5 text-[#f4f0e1] shadow-xl"
      >
        {(userName || userEmail) && (
          <div className="mb-4 border-b border-gray-800 pb-3">
            {userName && (
              <p className="truncate text-sm font-semibold text-[#f4f0e1]">
                {userName}
              </p>
            )}
            {userEmail && (
              <p className="truncate text-xs text-gray-400">{userEmail}</p>
            )}
          </div>
        )}

        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#f4f0e1]">
            Fixed Monthly Expenses
          </h2>
          <p className="mt-0.5 text-xs text-gray-400">
            Save your yearly income and monthly rent.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={yearlyIncomeId}
                className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
              >
                Yearly Income
              </label>
              {monthlyIncomeEstimate && (
                <span className="text-xs text-gray-400">
                  ~{monthlyIncomeEstimate}/mo
                </span>
              )}
            </div>
            <NumericFormat
              id={yearlyIncomeId}
              name="yearlyIncome"
              value={yearlyIncome ?? ""}
              thousandSeparator=","
              prefix="$"
              decimalScale={2}
              allowNegative={false}
              placeholder="$0.00"
              onValueChange={(values) => {
                setYearlyIncome(values.floatValue ?? null);
                setSavedSuccess(false);
                setErrorMessage(null);
              }}
              className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] placeholder-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={monthlyRentId}
              className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
            >
              Monthly Rent
            </label>
            <NumericFormat
              id={monthlyRentId}
              name="monthlyRent"
              value={monthlyRent ?? ""}
              thousandSeparator=","
              prefix="$"
              decimalScale={2}
              allowNegative={false}
              placeholder="$0.00"
              onValueChange={(values) => {
                setMonthlyRent(values.floatValue ?? null);
                setSavedSuccess(false);
                setErrorMessage(null);
              }}
              className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] placeholder-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
            />
          </div>

          {errorMessage && (
            <p className="text-xs text-red-400" role="alert">
              {errorMessage}
            </p>
          )}

          {savedSuccess && (
            <p
              className="flex items-center gap-1.5 text-xs text-[#00A896]"
              role="status"
            >
              <Check className="h-3.5 w-3.5" />
              Saved changes
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={isSaving}
            className="w-full text-sm"
          >
            {isSaving ? "Saving..." : "Save"}
          </Button>
        </form>

        <div className="mt-4 border-t border-gray-800 pt-3">
          <form action={signOutUser}>
            <Button
              type="submit"
              variant="secondary"
              className="w-full text-sm"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </form>
        </div>
      </PopoverContent>
    </Popover>
  );
}
