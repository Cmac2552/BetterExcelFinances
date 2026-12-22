"use client";

import { startTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MonthSwitcher } from "@/app/components/MonthSwitcher";

type Props = Readonly<{
  currentMonth: number;
  currentYear: number;
}>;

export function DateChange({ currentMonth, currentYear }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleChange = (year: number, month: number) => {
    const newParams = new URLSearchParams(searchParams.toString());
    newParams.set("month", month.toString());
    newParams.set("year", year.toString());
    startTransition(() => {
      router.push(`/upload?${newParams.toString()}`);
    });
  };

  return (
    <MonthSwitcher
      year={currentYear}
      month={currentMonth}
      onChange={handleChange}
      align="end"
      size="sm"
      className="self-start sm:self-auto pb-2 sm:pb-1.5"
    />
  );
}
