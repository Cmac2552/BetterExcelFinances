"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { MonthPicker } from "@/components/ui/monthpicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface MonthSwitcherProps {
  year: number;
  month: number; // 1-12
  onChange: (year: number, month: number) => void;
  align?: "start" | "center" | "end";
  size?: "sm" | "default" | "lg";
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
}

const SIZE_CLASSES = {
  sm: {
    arrow: "h-8 w-8",
    trigger: "h-8 px-3 text-xs sm:text-sm",
  },
  default: {
    arrow: "h-9 w-9",
    trigger: "h-9 px-3 text-sm",
  },
  lg: {
    arrow: "h-10 w-10",
    trigger: "h-10 px-3.5 text-sm",
  },
} as const;

export function MonthSwitcher({
  year,
  month,
  onChange,
  align = "end",
  size = "default",
  className,
  triggerClassName,
  disabled = false,
}: Readonly<MonthSwitcherProps>) {
  const [open, setOpen] = useState(false);

  const pickerDate = new Date(year, month - 1, 15);
  const styles = SIZE_CLASSES[size];

  const handleSelect = (picked: Date) => {
    setOpen(false);
    onChange(picked.getFullYear(), picked.getMonth() + 1);
  };

  const stepMonth = (delta: -1 | 1) => {
    const next = new Date(year, month - 1 + delta, 15);
    onChange(next.getFullYear(), next.getMonth() + 1);
  };

  return (
    <div className={cn("inline-flex items-center gap-0.5", className)}>
      <button
        type="button"
        onClick={() => stepMonth(-1)}
        disabled={disabled}
        aria-label="Previous month"
        title="Previous month"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md text-[#f4f0e1]/55 hover:bg-[#f4f0e1]/[0.07] hover:text-[#f4f0e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] disabled:pointer-events-none disabled:opacity-40",
          styles.arrow
        )}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Select month"
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-md border border-[#f4f0e1]/[0.14] bg-transparent font-medium text-[#f4f0e1] tabular-nums hover:border-[#f4f0e1]/30 hover:bg-[#f4f0e1]/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] disabled:pointer-events-none disabled:opacity-40",
              styles.trigger,
              triggerClassName
            )}
          >
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[#f4f0e1]/65" />
            <span className="whitespace-nowrap">
              {format(pickerDate, "MMM yyyy")}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align={align}
          className="w-auto p-0 bg-[#f4f0e1] text-black border-[#f4f0e1]/20"
        >
          <MonthPicker
            key={`${year}-${month}`}
            onMonthSelect={handleSelect}
            selectedMonth={pickerDate}
            className="bg-[#f4f0e1]"
          />
        </PopoverContent>
      </Popover>

      <button
        type="button"
        onClick={() => stepMonth(1)}
        disabled={disabled}
        aria-label="Next month"
        title="Next month"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md text-[#f4f0e1]/55 hover:bg-[#f4f0e1]/[0.07] hover:text-[#f4f0e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] disabled:pointer-events-none disabled:opacity-40",
          styles.arrow
        )}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
