"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Transaction } from "@prisma/client";
import { changeCategory, deleteTransaction, updateTransaction } from "./actions";
import { NewTransactionRow } from "./NewTransactionRow";
import { CategoryCombobox } from "./CategoryCombobox";
import { NumericFormat } from "react-number-format";
import { Check, Pencil, Trash2, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  transactions: Transaction[];
  statementMonth: string;
  categoryOptions: string[];
  selectedCategory?: string;
  onSelectCategory?: (category: string) => void;
};

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

// Consistent UTC date formatting to avoid server vs client locale/timezone hydration mismatches
function formatDate(date: Date | string) {
  const d = new Date(date);
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const year = d.getUTCFullYear();
  return `${month}/${day}/${year}`;
}

export function TransactionViewer({
  transactions,
  statementMonth,
  categoryOptions,
  selectedCategory: controlledCategory,
  onSelectCategory,
}: Readonly<Props>) {
  const router = useRouter();
  const [internalCategory, setInternalCategory] = useState<string>("ALL");
  const selectedCategory = controlledCategory ?? internalCategory;

  const [editingAmountId, setEditingAmountId] = useState<number | null>(null);
  const [editAmountValue, setEditAmountValue] = useState<number | undefined>(
    undefined
  );
  const [isSavingAmount, setIsSavingAmount] = useState(false);

  const [optimisticEdits, setOptimisticEdits] = useState<
    Record<number, { amount?: number; category?: string }>
  >({});

  useEffect(() => {
    setOptimisticEdits({});
  }, [transactions]);

  const startEditingAmount = (t: Transaction) => {
    const currentAmount = optimisticEdits[t.id]?.amount ?? t.amount;
    setEditingAmountId(t.id);
    setEditAmountValue(currentAmount);
  };

  const cancelEditingAmount = () => {
    setEditingAmountId(null);
    setEditAmountValue(undefined);
  };

  const saveAmount = async (t: Transaction) => {
    if (isSavingAmount) return;
    if (
      editAmountValue === undefined ||
      !Number.isFinite(editAmountValue) ||
      editAmountValue < 0
    ) {
      cancelEditingAmount();
      return;
    }

    const rounded = Number.parseFloat(editAmountValue.toFixed(2));
    const currentAmount = optimisticEdits[t.id]?.amount ?? t.amount;
    if (rounded === currentAmount) {
      cancelEditingAmount();
      return;
    }

    setOptimisticEdits((prev) => ({
      ...prev,
      [t.id]: { ...prev[t.id], amount: rounded },
    }));
    cancelEditingAmount();
    setIsSavingAmount(true);

    try {
      await updateTransaction(t.id, { amount: rounded });
      router.refresh();
    } catch (error) {
      console.error("Failed to update transaction amount:", error);
      setOptimisticEdits((prev) => {
        const next = { ...prev };
        if (next[t.id]) {
          const { amount: _, ...rest } = next[t.id];
          next[t.id] = rest;
        }
        return next;
      });
    } finally {
      setIsSavingAmount(false);
    }
  };

  const handleCategoryUpdate = async (t: Transaction, value: string) => {
    setOptimisticEdits((prev) => ({
      ...prev,
      [t.id]: { ...prev[t.id], category: value },
    }));
    try {
      await changeCategory(t.id, value);
      router.refresh();
    } catch (error) {
      console.error("Failed to update category:", error);
      setOptimisticEdits((prev) => {
        const next = { ...prev };
        if (next[t.id]) {
          const { category: _, ...rest } = next[t.id];
          next[t.id] = rest;
        }
        return next;
      });
    }
  };

  const handleSelectCategory = (cat: string) => {
    if (onSelectCategory) {
      onSelectCategory(cat);
    } else {
      setInternalCategory(cat);
    }
  };

  const availableCategories = useMemo(() => {
    const set = new Set<string>(categoryOptions);
    for (const t of transactions) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
  }, [categoryOptions, transactions]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of transactions) {
      const cat = t.category || "Uncategorized";
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    if (selectedCategory === "ALL") return transactions;
    return transactions.filter(
      (t) => (t.category || "Uncategorized") === selectedCategory
    );
  }, [transactions, selectedCategory]);

  return (
    <div>
      {/* Header with inline Category Filter */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-semibold tracking-tight text-[#f4f0e1]">
            Transactions
          </h2>
          <span className="text-xs text-[#f4f0e1]/45 tabular-nums">
            {filteredTransactions.length}
            {selectedCategory !== "ALL" && ` in ${selectedCategory}`}
          </span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="flex-1 sm:flex-none sm:w-[210px]">
            <Select value={selectedCategory} onValueChange={handleSelectCategory}>
              <SelectTrigger className="w-full h-9 rounded-md border border-[#f4f0e1]/[0.14] bg-transparent text-sm text-[#f4f0e1] hover:border-[#f4f0e1]/30 focus:ring-1 focus:ring-[#f4f0e1]">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent className="border border-[#f4f0e1]/[0.14] bg-[#1b1a17] text-[#f4f0e1]">
                <SelectItem
                  value="ALL"
                  className="focus:bg-[#f4f0e1]/[0.08] focus:text-[#f4f0e1]"
                >
                  All Categories ({transactions.length})
                </SelectItem>
                {availableCategories.map((cat) => (
                  <SelectItem
                    key={`filter-${cat}`}
                    value={cat}
                    className="focus:bg-[#f4f0e1]/[0.08] focus:text-[#f4f0e1]"
                  >
                    {cat} {categoryCounts[cat] ? `(${categoryCounts[cat]})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedCategory !== "ALL" && (
            <button
              type="button"
              onClick={() => handleSelectCategory("ALL")}
              className="text-xs text-[#f4f0e1]/60 underline underline-offset-4 decoration-[#f4f0e1]/25 hover:text-[#f4f0e1] transition-colors"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Mobile stacked list */}
      <div className="md:hidden divide-y divide-[#f4f0e1]/[0.08] border-t border-[#f4f0e1]/20">
        {filteredTransactions.map((t) => {
          const isEditingAmount = editingAmountId === t.id;
          const displayAmount = optimisticEdits[t.id]?.amount ?? t.amount;
          const displayCategory =
            optimisticEdits[t.id]?.category ?? t.category;

          return (
            <div key={t.id} className="py-3 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-[#f4f0e1]/90 break-words">
                    {t.description}
                  </div>
                  <div
                    className="text-xs text-[#f4f0e1]/45 mt-0.5 tabular-nums"
                    suppressHydrationWarning
                  >
                    {formatDate(t.date)}
                  </div>
                </div>
                <div className="shrink-0">
                  {isEditingAmount ? (
                    <div className="flex items-center gap-1">
                      <NumericFormat
                        value={editAmountValue ?? ""}
                        thousandSeparator={true}
                        prefix="$"
                        fixedDecimalScale={false}
                        decimalScale={2}
                        allowNegative={false}
                        autoFocus
                        disabled={isSavingAmount}
                        onValueChange={(vals) => {
                          setEditAmountValue(vals.floatValue);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveAmount(t);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEditingAmount();
                          }
                        }}
                        className="h-8 w-24 rounded-md border border-[#f4f0e1]/25 bg-transparent px-2 py-1 text-right text-sm tabular-nums text-[#f4f0e1] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
                      />
                      <button
                        type="button"
                        onClick={() => saveAmount(t)}
                        disabled={isSavingAmount}
                        title="Save amount"
                        className="p-1 rounded text-[#00A896] hover:bg-[#00A896]/15 transition-colors disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditingAmount}
                        disabled={isSavingAmount}
                        title="Cancel"
                        className="p-1 rounded text-[#f4f0e1]/50 hover:text-[#f4f0e1] hover:bg-[#f4f0e1]/10 transition-colors disabled:opacity-50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEditingAmount(t)}
                      title="Tap to edit amount"
                      className="tabular-nums text-sm font-medium text-[#f4f0e1]"
                    >
                      {formatCurrency(displayAmount)}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <CategoryCombobox
                    value={displayCategory}
                    options={availableCategories}
                    onChange={(value) => handleCategoryUpdate(t, value)}
                    surface="input"
                  />
                </div>
                <form
                  action={async () => {
                    await deleteTransaction(t.id);
                    router.refresh();
                  }}
                >
                  <button
                    type="submit"
                    aria-label={`Delete ${t.description}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#f4f0e1]/40 hover:text-[#E06C84] hover:bg-[#7B0323]/20 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Borderless Ledger Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#f4f0e1]/20">
              <th
                scope="col"
                className="py-2 pr-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-28"
              >
                Date
              </th>
              <th
                scope="col"
                className="py-2 px-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50"
              >
                Description
              </th>
              <th
                scope="col"
                className="py-2 px-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-36"
              >
                Amount
              </th>
              <th
                scope="col"
                className="py-2 px-3 text-left text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-[14rem]"
              >
                Category
              </th>
              <th
                scope="col"
                className="py-2 pl-3 text-right text-[11px] font-medium uppercase tracking-wider text-[#f4f0e1]/50 w-16"
              >
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f4f0e1]/[0.07]">
            <NewTransactionRow
              statementMonth={statementMonth}
              categoryOptions={availableCategories}
            />
            {filteredTransactions.map((t) => {
              const isEditingAmount = editingAmountId === t.id;
              const displayAmount = optimisticEdits[t.id]?.amount ?? t.amount;
              const displayCategory =
                optimisticEdits[t.id]?.category ?? t.category;

              return (
                <tr
                  key={t.id}
                  className="group hover:bg-[#f4f0e1]/[0.025] transition-colors"
                >
                  <td
                    className="py-2.5 pr-3 text-xs text-[#f4f0e1]/55 whitespace-nowrap"
                    suppressHydrationWarning
                  >
                    {formatDate(t.date)}
                  </td>
                  <td className="py-2.5 px-3 text-sm text-[#f4f0e1]/90">
                    {t.description}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {isEditingAmount ? (
                      <div className="flex items-center justify-end gap-1">
                        <NumericFormat
                          value={editAmountValue ?? ""}
                          thousandSeparator={true}
                          prefix="$"
                          fixedDecimalScale={false}
                          decimalScale={2}
                          allowNegative={false}
                          autoFocus
                          disabled={isSavingAmount}
                          onValueChange={(vals) => {
                            setEditAmountValue(vals.floatValue);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              saveAmount(t);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEditingAmount();
                            }
                          }}
                          className="h-8 w-24 rounded-md border border-[#f4f0e1]/25 bg-transparent px-2 py-1 text-right text-sm text-[#f4f0e1] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
                        />
                        <button
                          type="button"
                          onClick={() => saveAmount(t)}
                          disabled={isSavingAmount}
                          title="Save amount"
                          className="p-1 rounded text-[#00A896] hover:bg-[#00A896]/15 transition-colors disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditingAmount}
                          disabled={isSavingAmount}
                          title="Cancel"
                          className="p-1 rounded text-[#f4f0e1]/45 hover:text-[#f4f0e1] hover:bg-[#f4f0e1]/10 transition-colors disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEditingAmount(t)}
                        title="Click to edit amount"
                        className="group/amt inline-flex items-center justify-end gap-1.5 rounded px-1.5 py-0.5 -mr-1.5 hover:bg-[#f4f0e1]/[0.07] transition-colors"
                      >
                        <Pencil className="w-3 h-3 text-[#f4f0e1]/40 opacity-0 group-hover/amt:opacity-100 transition-opacity" />
                        <span className="text-sm font-medium text-[#f4f0e1]">
                          {formatCurrency(displayAmount)}
                        </span>
                      </button>
                    )}
                  </td>
                  <td className="py-2 px-3 w-[14rem]">
                    <CategoryCombobox
                      value={displayCategory}
                      options={availableCategories}
                      onChange={(value) => handleCategoryUpdate(t, value)}
                    />
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    <form
                      action={async () => {
                        await deleteTransaction(t.id);
                        router.refresh();
                      }}
                    >
                      <button
                        type="submit"
                        title="Delete transaction"
                        aria-label={`Delete ${t.description}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#f4f0e1]/30 opacity-60 group-hover:opacity-100 hover:text-[#E06C84] hover:bg-[#7B0323]/20 transition-all focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f4f0e1]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
