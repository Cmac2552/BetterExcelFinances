import { auth } from "@/auth";
import { redirect } from "next/navigation";
import {
  fetchTransactionsForStatementMonth,
  fetchCategorySpendingLastNMonths,
  getCategoriesForMonth,
  meanNMonthSpending,
} from "./actions";
import { UploadForm } from "./UploadForm";
import { CurrentMonthView } from "./CurrentMonthView";
import { CategorySpendingTable } from "./CategorySpendingTable";
import { CategoryModal } from "./CategoryModal";
import { Transaction } from "@prisma/client";
import { DateChange } from "./dateChange";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

export const dynamic = "force-dynamic";

interface Props {
  readonly searchParams: Promise<{
    month?: string;
    year?: string;
  }>;
}

function aggregateDataForChart(transactions: Transaction[]) {
  if (!transactions) return [];

  const spendingByCategory = transactions.reduce((acc, transaction) => {
    if (transaction.amount > 0) {
      const category = transaction.category || "Uncategorized";
      acc[category] = (acc[category] || 0) + transaction.amount;
    }
    return acc;
  }, {} as Record<string, number>);

  return Object.entries(spendingByCategory)
    .map(([category, amount]) => ({
      category,
      amount: Number.parseFloat(amount.toFixed(2)),
    }))
    .sort((a, b) => b.amount - a.amount);
}

export default async function UploadPage({ searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/landing");
  }

  const today = new Date();
  const params = await searchParams;
  const parsedMonth = Number.parseInt(params?.month ?? "", 10);
  const parsedYear = Number.parseInt(params?.year ?? "", 10);
  const currentMonth =
    Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
      ? parsedMonth
      : today.getUTCMonth() + 1;
  const currentYear =
    Number.isInteger(parsedYear) && parsedYear >= 1970 && parsedYear <= 2100
      ? parsedYear
      : today.getUTCFullYear();

  const statementMonth = `${currentMonth}-${currentYear}`;

  const [transactions, lastSixMonthly, statementMonthCategories, last6Mean] =
    await Promise.all([
      fetchTransactionsForStatementMonth(statementMonth),
      fetchCategorySpendingLastNMonths(6, currentMonth, currentYear),
      getCategoriesForMonth(statementMonth),
      meanNMonthSpending(6, currentMonth, currentYear),
    ]);

  const chartData = aggregateDataForChart(transactions);

  return (
    <main className="container mx-auto p-4 text-[#f4f0e1]">
      <Tabs defaultValue="current" className="w-full">
        <TabsList className="mb-6 flex h-auto w-full justify-start gap-5 sm:gap-7 rounded-none border-b border-[#f4f0e1]/[0.1] bg-transparent p-0">
          <TabsTrigger
            value="current"
            className="-mb-px rounded-none border-b-2 border-transparent bg-transparent px-1 pb-2.5 pt-1 text-xs sm:text-sm font-medium text-[#f4f0e1]/50 shadow-none transition-colors hover:text-[#f4f0e1]/85 focus-visible:ring-1 focus-visible:ring-[#f4f0e1] focus-visible:ring-offset-0 data-[state=active]:border-[#f4f0e1] data-[state=active]:bg-transparent data-[state=active]:text-[#f4f0e1] data-[state=active]:shadow-none"
          >
            Current Month
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="-mb-px rounded-none border-b-2 border-transparent bg-transparent px-1 pb-2.5 pt-1 text-xs sm:text-sm font-medium text-[#f4f0e1]/50 shadow-none transition-colors hover:text-[#f4f0e1]/85 focus-visible:ring-1 focus-visible:ring-[#f4f0e1] focus-visible:ring-offset-0 data-[state=active]:border-[#f4f0e1] data-[state=active]:bg-transparent data-[state=active]:text-[#f4f0e1] data-[state=active]:shadow-none"
          >
            6 Month History
          </TabsTrigger>
          <TabsTrigger
            value="mean"
            className="-mb-px rounded-none border-b-2 border-transparent bg-transparent px-1 pb-2.5 pt-1 text-xs sm:text-sm font-medium text-[#f4f0e1]/50 shadow-none transition-colors hover:text-[#f4f0e1]/85 focus-visible:ring-1 focus-visible:ring-[#f4f0e1] focus-visible:ring-offset-0 data-[state=active]:border-[#f4f0e1] data-[state=active]:bg-transparent data-[state=active]:text-[#f4f0e1] data-[state=active]:shadow-none"
          >
            6 Month Average
          </TabsTrigger>
        </TabsList>
        <TabsContent value="current">
          <div className="mb-8">
            <h1 className="text-2xl font-bold mb-4">Upload CSV</h1>
            <UploadForm statementMonth={statementMonth}>
              <div className="flex flex-wrap items-center gap-3">
                <DateChange
                  currentMonth={currentMonth}
                  currentYear={currentYear}
                />
                <CategoryModal />
              </div>
            </UploadForm>
          </div>

          <CurrentMonthView
            transactions={transactions}
            statementMonth={statementMonth}
            categoryOptions={statementMonthCategories ?? []}
            chartData={chartData}
          />
        </TabsContent>
        <TabsContent value="history">
          <div className="mt-6 space-y-8">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[#f4f0e1]">
                Last 6 Months
              </h2>
              <p className="text-xs text-[#f4f0e1]/50">
                Category breakdown across your last 6 statement periods
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-10">
              {lastSixMonthly.map((monthInformation) => {
                const spendingAmounts = monthInformation.spendingAmounts || [];
                const monthTotal = spendingAmounts.reduce(
                  (sum, item) => sum + (item.amount > 0 ? item.amount : 0),
                  0
                );

                return (
                  <section
                    key={monthInformation.statementMonth}
                    className="space-y-3"
                  >
                    <div className="flex items-baseline justify-between gap-2 pb-1">
                      <h3 className="text-base font-semibold text-[#f4f0e1]">
                        {monthInformation.label}
                      </h3>
                      {spendingAmounts.length > 0 && (
                        <span className="text-sm font-medium text-[#f4f0e1]/60 tabular-nums">
                          $
                          {monthTotal.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      )}
                    </div>
                    {spendingAmounts.length === 0 ? (
                      <div className="border-t border-[#f4f0e1]/15 py-6 text-sm text-[#f4f0e1]/40">
                        No spending recorded
                      </div>
                    ) : (
                      <CategorySpendingTable
                        data={spendingAmounts}
                        showTotal={false}
                      />
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="mean">
          <div className="max-w-2xl mt-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight text-[#f4f0e1]">
                6 Month Category Average
              </h2>
              <p className="text-xs text-[#f4f0e1]/50">
                Average monthly spending by category across the past 6 statement periods
              </p>
            </div>
            <CategorySpendingTable data={last6Mean} />
          </div>
        </TabsContent>
      </Tabs>
    </main>
  );
}
