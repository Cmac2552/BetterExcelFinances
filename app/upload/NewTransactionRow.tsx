"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { NumericFormat } from "react-number-format";
import { saveTransactionToDb } from "./actions";
import { CategoryCombobox } from "./CategoryCombobox";

type Props = {
  statementMonth: string;
  categoryOptions: string[];
};

export function NewTransactionRow({
  statementMonth,
  categoryOptions,
}: Readonly<Props>) {
  const router = useRouter();
  const descriptionRef = useRef<HTMLInputElement | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [category, setCategory] = useState<string>("");
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [dateOpen, setDateOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e?: React.MouseEvent) => {
    e?.preventDefault();

    if (isLoading) return;
    setIsLoading(true);

    const description = descriptionRef.current?.value ?? "";

    try {
      if (date) {
        await saveTransactionToDb({
          category: category.trim() || "Uncategorized",
          amount,
          description,
          date,
          statementMonth,
        });
      } else {
        throw new Error("Date undefined");
      }

      setDate(undefined);
      if (descriptionRef.current) descriptionRef.current.value = "";
      setAmount(0);
      setCategory("");
      router.refresh();
    } catch (error) {
      console.error("Failed to save transaction:", error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <tr>
      <td className="py-2.5 pr-3 whitespace-nowrap">
        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={`inline-flex h-9 items-center gap-2 rounded-md border border-[#f4f0e1]/[0.14] bg-transparent px-2.5 text-xs font-medium transition-colors hover:border-[#f4f0e1]/30 hover:bg-[#f4f0e1]/[0.04] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] ${
                date ? "text-[#f4f0e1]" : "text-[#f4f0e1]/45"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span className="tabular-nums">
                {date ? format(date, "M/d/yyyy") : "Date"}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-auto p-0 bg-[#f4f0e1] text-black border-[#f4f0e1]/20"
          >
            <Calendar
              mode="single"
              selected={date}
              onSelect={(next) => {
                setDate(next);
                setDateOpen(false);
              }}
              required
              className="bg-[#f4f0e1]"
            />
          </PopoverContent>
        </Popover>
      </td>
      <td className="py-2.5 px-3">
        <input
          className="flex h-9 w-full rounded-md border border-[#f4f0e1]/[0.14] bg-transparent px-3 py-1.5 text-sm text-[#f4f0e1] placeholder:text-[#f4f0e1]/35 focus-visible:outline-none focus-visible:border-[#f4f0e1]/40 disabled:cursor-not-allowed disabled:opacity-50"
          placeholder="Add transaction description…"
          ref={descriptionRef}
        />
      </td>
      <td className="py-2.5 px-3">
        <NumericFormat
          value={amount || ""}
          thousandSeparator={true}
          prefix="$"
          fixedDecimalScale={false}
          decimalScale={2}
          allowNegative={false}
          onValueChange={(vals) => {
            setAmount(vals.floatValue ?? 0);
          }}
          placeholder="$0.00"
          className="flex h-9 w-28 ml-auto rounded-md border border-[#f4f0e1]/[0.14] bg-transparent px-2.5 py-1.5 text-right text-sm tabular-nums text-[#f4f0e1] placeholder:text-[#f4f0e1]/35 focus-visible:outline-none focus-visible:border-[#f4f0e1]/40 disabled:cursor-not-allowed disabled:opacity-50"
        />
      </td>
      <td className="py-2.5 px-3 w-[14rem]">
        <CategoryCombobox
          value={category}
          onChange={setCategory}
          options={categoryOptions}
          placeholder="Category"
          disabled={isLoading}
          surface="input"
        />
      </td>
      <td className="py-2.5 pl-3 text-right">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isLoading || !date}
          className="inline-flex h-9 items-center justify-center rounded-md border border-[#f4f0e1]/[0.18] bg-transparent px-3 text-xs font-medium text-[#f4f0e1] transition-colors hover:bg-[#f4f0e1] hover:text-[#141414] disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
        >
          Add
        </button>
      </td>
    </tr>
  );
}
