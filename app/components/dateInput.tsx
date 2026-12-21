"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/monthpicker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface Props {
  date: Date;
}

export function DateInput({ date }: Readonly<Props>) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const pickerDate = new Date(date.getUTCFullYear(), date.getUTCMonth(), 15);

  const handleMonthSelect = (picked: Date) => {
    const year = picked.getFullYear();
    const month = String(picked.getMonth() + 1).padStart(2, "0");
    setOpen(false);
    startTransition(() => {
      router.push(`/dashboard?month=${year}-${month}`);
      router.refresh();
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="secondary"
          size="lg"
          className="w-full md:w-[12rem] px-4 focus-visible:ring-2 focus-visible:ring-[#f4f0e1]"
          aria-label="Select month"
        >
          <CalendarIcon className="h-4 w-4" />
          {format(pickerDate, "MMM yyyy")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto p-0 bg-[#f4f0e1] text-black border-gray-700"
      >
        <MonthPicker
          onMonthSelect={handleMonthSelect}
          selectedMonth={pickerDate}
          className="bg-[#f4f0e1]"
        />
      </PopoverContent>
    </Popover>
  );
}
