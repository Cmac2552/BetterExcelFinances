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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  signOutUser,
  updateUserFixedFinances,
  type CostOfLivingTier,
} from "@/app/actions/user";

const COL_OPTIONS: { value: CostOfLivingTier; label: string }[] = [
  { value: "LCOL", label: "Low (LCOL)" },
  { value: "MCOL", label: "Medium (MCOL)" },
  { value: "HCOL", label: "High (HCOL)" },
  { value: "VHCOL", label: "Very High (VHCOL)" },
];

const UNSET_COL_VALUE = "__UNSET__";

function toCostOfLivingTier(value: string | null | undefined): CostOfLivingTier | null {
  if (
    value === "LCOL" ||
    value === "MCOL" ||
    value === "HCOL" ||
    value === "VHCOL"
  ) {
    return value;
  }
  return null;
}

interface UserProfileMenuProps {
  userName?: string | null;
  userEmail?: string | null;
  initialYearlyIncome: number | null;
  initialMonthlyRent: number | null;
  initialBirthYear: number | null;
  initialHouseholdSize: number | null;
  initialCostOfLiving: string | null;
}

export function UserProfileMenu({
  userName,
  userEmail,
  initialYearlyIncome,
  initialMonthlyRent,
  initialBirthYear,
  initialHouseholdSize,
  initialCostOfLiving,
}: Readonly<UserProfileMenuProps>) {
  const router = useRouter();
  const yearlySalaryId = useId();
  const monthlyRentId = useId();
  const birthYearId = useId();
  const householdSizeId = useId();
  const costOfLivingId = useId();

  const normalizedInitialCol = toCostOfLivingTier(initialCostOfLiving);

  const [open, setOpen] = useState(false);
  const [yearlyIncome, setYearlyIncome] = useState<number | null>(
    initialYearlyIncome
  );
  const [monthlyRent, setMonthlyRent] = useState<number | null>(
    initialMonthlyRent
  );
  const [birthYear, setBirthYear] = useState<number | null>(initialBirthYear);
  const [householdSize, setHouseholdSize] = useState<number | null>(
    initialHouseholdSize
  );
  const [costOfLiving, setCostOfLiving] = useState<CostOfLivingTier | null>(
    normalizedInitialCol
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setYearlyIncome(initialYearlyIncome);
    setMonthlyRent(initialMonthlyRent);
    setBirthYear(initialBirthYear);
    setHouseholdSize(initialHouseholdSize);
    setCostOfLiving(toCostOfLivingTier(initialCostOfLiving));
  }, [
    initialYearlyIncome,
    initialMonthlyRent,
    initialBirthYear,
    initialHouseholdSize,
    initialCostOfLiving,
  ]);

  const clearFeedback = () => {
    setSavedSuccess(false);
    setErrorMessage(null);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setYearlyIncome(initialYearlyIncome);
      setMonthlyRent(initialMonthlyRent);
      setBirthYear(initialBirthYear);
      setHouseholdSize(initialHouseholdSize);
      setCostOfLiving(normalizedInitialCol);
      clearFeedback();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    clearFeedback();

    const result = await updateUserFixedFinances({
      yearlyIncome,
      monthlyRent,
      birthYear,
      householdSize,
      costOfLiving,
    });

    if (result.success) {
      setYearlyIncome(result.yearlyIncome);
      setMonthlyRent(result.monthlyRent);
      setBirthYear(result.birthYear);
      setHouseholdSize(result.householdSize);
      setCostOfLiving(result.costOfLiving);
      setSavedSuccess(true);
      router.refresh();
    } else {
      setErrorMessage(result.error);
    }

    setIsSaving(false);
  };

  const monthlySalaryEstimate =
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
          aria-label="User financial profile settings"
          title="Financial Profile"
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
            Financial Profile
          </h2>
          <p className="mt-0.5 text-xs text-gray-400">
            Used for cash flow, peer benchmarks, and advisor projections.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={yearlySalaryId}
                className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
              >
                Yearly Salary
              </label>
              {monthlySalaryEstimate && (
                <span className="text-xs text-gray-400">
                  ~{monthlySalaryEstimate}/mo
                </span>
              )}
            </div>
            <NumericFormat
              id={yearlySalaryId}
              name="yearlyIncome"
              value={yearlyIncome ?? ""}
              thousandSeparator=","
              prefix="$"
              decimalScale={2}
              allowNegative={false}
              placeholder="$0.00"
              onValueChange={(values) => {
                setYearlyIncome(values.floatValue ?? null);
                clearFeedback();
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
                clearFeedback();
              }}
              className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] placeholder-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={birthYearId}
                className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
              >
                Birth Year
              </label>
              <NumericFormat
                id={birthYearId}
                name="birthYear"
                value={birthYear ?? ""}
                decimalScale={0}
                allowNegative={false}
                maxLength={4}
                placeholder="1995"
                onValueChange={(values) => {
                  setBirthYear(
                    values.floatValue !== undefined
                      ? Math.trunc(values.floatValue)
                      : null
                  );
                  clearFeedback();
                }}
                className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] placeholder-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={householdSizeId}
                className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
              >
                Household
              </label>
              <NumericFormat
                id={householdSizeId}
                name="householdSize"
                value={householdSize ?? ""}
                decimalScale={0}
                allowNegative={false}
                maxLength={2}
                placeholder="1"
                onValueChange={(values) => {
                  setHouseholdSize(
                    values.floatValue !== undefined
                      ? Math.trunc(values.floatValue)
                      : null
                  );
                  clearFeedback();
                }}
                className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] placeholder-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={costOfLivingId}
              className="text-xs font-medium uppercase tracking-wide text-[#f4f0e1]"
            >
              Cost of Living
            </label>
            <Select
              value={costOfLiving ?? UNSET_COL_VALUE}
              onValueChange={(val) => {
                setCostOfLiving(
                  val === UNSET_COL_VALUE ? null : toCostOfLivingTier(val)
                );
                clearFeedback();
              }}
            >
              <SelectTrigger
                id={costOfLivingId}
                className="w-full rounded-lg border border-gray-600 bg-[#1E2228] px-3 py-2 text-sm text-[#f4f0e1] focus:ring-2 focus:ring-[#f4f0e1]"
              >
                <SelectValue placeholder="Select tier" />
              </SelectTrigger>
              <SelectContent className="border border-gray-600 bg-[#1E2228] text-[#f4f0e1]">
                <SelectItem
                  value={UNSET_COL_VALUE}
                  className="focus:bg-gray-700 focus:text-[#f4f0e1]"
                >
                  Not set
                </SelectItem>
                {COL_OPTIONS.map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    className="focus:bg-gray-700 focus:text-[#f4f0e1]"
                  >
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
