"use client";

import { startTransition, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MonthPicker } from "@/components/ui/monthpicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";

type Props = Readonly<{
  currentMonth: number;
  currentYear: number;
}>;

export function DateChange({ currentMonth, currentYear }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);

  const pickerDate = new Date(currentYear, currentMonth - 1, 15);

  const navigateToMonth = (year: number, month: number) => {
    const newParams = new URLSearchParams(searchParams.toString());
    newParams.set("month", month.toString());
    newParams.set("year", year.toString());
    startTransition(() => {
      router.push(`/upload?${newParams.toString()}`);
    });
  };

  const handleDateChange = (event: Date) => {
    setOpen(false);
    navigateToMonth(event.getFullYear(), event.getMonth() + 1);
  };

  const stepMonth = (delta: -1 | 1) => {
    const next = new Date(currentYear, currentMonth - 1 + delta, 15);
    navigateToMonth(next.getFullYear(), next.getMonth() + 1);
  };

  return (
    <div className="inline-flex items-center gap-0.5 self-start sm:self-auto pb-2 sm:pb-1.5">
      <button
        type="button"
        onClick={() => stepMonth(-1)}
        aria-label="Previous month"
        title="Previous month"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#f4f0e1]/55 hover:bg-[#f4f0e1]/[0.07] hover:text-[#f4f0e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Select statement month"
            className="inline-flex h-8 items-center gap-2 rounded-md border border-[#f4f0e1]/[0.12] bg-[#1b1a17] px-3 text-xs sm:text-sm font-medium text-[#f4f0e1] tabular-nums hover:border-[#f4f0e1]/25 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
          >
            <CalendarIcon className="h-3.5 w-3.5 text-[#f4f0e1]/65" />
            <span>{format(pickerDate, "MMM yyyy")}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-auto p-0 bg-[#f4f0e1] text-black border-[#f4f0e1]/20"
        >
          <MonthPicker
            key={`${currentYear}-${currentMonth}`}
            onMonthSelect={handleDateChange}
            selectedMonth={pickerDate}
            className="bg-[#f4f0e1]"
          />
        </PopoverContent>
      </Popover>

      <button
        type="button"
        onClick={() => stepMonth(1)}
        aria-label="Next month"
        title="Next month"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#f4f0e1]/55 hover:bg-[#f4f0e1]/[0.07] hover:text-[#f4f0e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
