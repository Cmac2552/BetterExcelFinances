"use client";

import React, { useState, useMemo, useRef, useEffect, useId } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface CategoryComboboxProps {
  value: string;
  onChange: (value: string) => void | Promise<void>;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  surface?: "subtle" | "input";
}

export function CategoryCombobox({
  value,
  onChange,
  options,
  placeholder = "Select category...",
  disabled = false,
  className,
  surface = "subtle",
}: Readonly<CategoryComboboxProps>) {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const trimmedQuery = query.trim();

  const filteredOptions = useMemo(() => {
    if (!trimmedQuery) return options;
    const lower = trimmedQuery.toLowerCase();
    return options.filter((opt) => opt.toLowerCase().includes(lower));
  }, [options, trimmedQuery]);

  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const lower = trimmedQuery.toLowerCase();
    return options.some((opt) => opt.toLowerCase() === lower);
  }, [options, trimmedQuery]);

  const handleSelect = async (selected: string) => {
    const next = selected.trim();
    if (!next) return;
    setOpen(false);
    if (next !== value) {
      await onChange(next);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between rounded-md px-2.5 py-1.5 text-sm text-[#f4f0e1] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1] disabled:cursor-not-allowed disabled:opacity-50",
            surface === "input"
              ? "border border-[#f4f0e1]/[0.14] bg-transparent hover:border-[#f4f0e1]/30 hover:bg-[#f4f0e1]/[0.04]"
              : "border border-transparent bg-transparent hover:border-[#f4f0e1]/[0.14] hover:bg-[#f4f0e1]/[0.04]",
            !value && "text-[#f4f0e1]/40",
            className
          )}
        >
          <span className="truncate">{value || placeholder}</span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 text-[#f4f0e1]/40" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[240px] rounded-xl border border-[#f4f0e1]/[0.14] bg-[#1b1a17] p-0 text-[#f4f0e1] shadow-[0_12px_36px_rgba(0,0,0,0.5)]"
      >
        <div className="p-2 border-b border-[#f4f0e1]/[0.08]">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or add category…"
            className="w-full rounded-md border border-[#f4f0e1]/[0.12] bg-[#141414] px-2.5 py-1.5 text-sm text-[#f4f0e1] placeholder:text-[#f4f0e1]/35 focus:outline-none focus:border-[#f4f0e1]/35"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (trimmedQuery) {
                  const exact = options.find(
                    (opt) => opt.toLowerCase() === trimmedQuery.toLowerCase()
                  );
                  handleSelect(exact ?? trimmedQuery);
                } else if (filteredOptions.length > 0) {
                  handleSelect(filteredOptions[0]);
                }
              } else if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
              }
            }}
          />
        </div>

        <div
          id={listboxId}
          role="listbox"
          className="max-h-56 overflow-y-auto p-1"
        >
          {filteredOptions.length === 0 && !trimmedQuery && (
            <div className="px-2 py-3 text-center text-xs text-[#f4f0e1]/45">
              No categories available
            </div>
          )}

          {filteredOptions.map((option) => {
            const isSelected = option === value;
            return (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(option)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-[#f4f0e1]/85 hover:bg-[#f4f0e1]/[0.08] hover:text-[#f4f0e1] transition-colors",
                  isSelected && "font-medium bg-[#f4f0e1]/[0.07] text-[#f4f0e1]"
                )}
              >
                <Check
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 text-[#00A896]",
                    isSelected ? "opacity-100" : "opacity-0"
                  )}
                />
                <span className="truncate">{option}</span>
              </button>
            );
          })}

          {trimmedQuery && !hasExactMatch && (
            <button
              type="button"
              onClick={() => handleSelect(trimmedQuery)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium text-[#00A896] hover:bg-[#00A896]/15 transition-colors border-t border-[#f4f0e1]/[0.08] mt-1 pt-2"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Use &ldquo;{trimmedQuery}&rdquo;
              </span>
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
