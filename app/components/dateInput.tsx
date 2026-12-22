"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { MonthSwitcher } from "./MonthSwitcher";

interface Props {
  date: Date;
}

export function DateInput({ date }: Readonly<Props>) {
  const router = useRouter();

  const handleChange = (year: number, month: number) => {
    const monthStr = String(month).padStart(2, "0");
    startTransition(() => {
      router.push(`/dashboard?month=${year}-${monthStr}`);
      router.refresh();
    });
  };

  return (
    <MonthSwitcher
      year={date.getUTCFullYear()}
      month={date.getUTCMonth() + 1}
      onChange={handleChange}
      align="start"
      size="lg"
      className="w-full md:w-auto"
      triggerClassName="flex-1 md:flex-none md:min-w-[8.5rem]"
    />
  );
}
