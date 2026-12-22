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
import { SixMonthHistoryView } from "./SixMonthHistoryView";
import { SixMonthAverageView } from "./SixMonthAverageView";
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
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#f4f0e1]/[0.1]">
          <TabsList className="flex h-auto w-full sm:w-auto justify-start gap-5 sm:gap-7 rounded-none bg-transparent p-0">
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

          <DateChange currentMonth={currentMonth} currentYear={currentYear} />
        </div>
        <TabsContent value="current">
          <div className="mb-8">
            <h1 className="text-2xl font-bold mb-4">Upload CSV</h1>
            <UploadForm statementMonth={statementMonth}>
              <div className="flex flex-wrap items-center gap-3">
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
          <SixMonthHistoryView months={lastSixMonthly} />
        </TabsContent>
        <TabsContent value="mean">
          <SixMonthAverageView meanData={last6Mean} months={lastSixMonthly} />
        </TabsContent>
      </Tabs>
    </main>
  );
}
