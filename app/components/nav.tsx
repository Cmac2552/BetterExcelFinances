import Link from "next/link";
import { auth } from "@/auth";
import prisma from "@/app/lib/prisma";
import { UserProfileMenu } from "./UserProfileMenu";

export async function Nav() {
  const session = await auth();
  const userProfile = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          name: true,
          email: true,
          yearlyIncome: true,
          monthlyRent: true,
          birthYear: true,
          householdSize: true,
          costOfLiving: true,
        },
      })
    : null;

  const profileMenuProps = {
    userName: userProfile?.name ?? null,
    userEmail: userProfile?.email ?? null,
    initialYearlyIncome: userProfile?.yearlyIncome ?? null,
    initialMonthlyRent: userProfile?.monthlyRent ?? null,
    initialBirthYear: userProfile?.birthYear ?? null,
    initialHouseholdSize: userProfile?.householdSize ?? null,
    initialCostOfLiving: userProfile?.costOfLiving ?? null,
  };

  return (
    <header className="sticky top-0 z-40 w-full min-h-[4rem] bg-[#141414]/90 backdrop-blur-md mb-4 flex flex-col md:flex-row md:items-center md:justify-between px-4 py-2 md:py-0 gap-2 md:gap-0 border-b-2 border-[#f4f0e1]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl sm:text-2xl md:text-3xl text-[#f4f0e1] md:ml-4">
          BetterExcelFinances
        </h1>
        <div className="md:hidden flex items-center">
          {session?.user?.id && <UserProfileMenu {...profileMenuProps} />}
        </div>
      </div>
      <div className="flex justify-around md:justify-end gap-4 items-center pb-1 md:pb-0">
        <Link href="/dashboard" className="text-[#f4f0e1] py-1">
          Net Worth
        </Link>
        <Link href="/upload" className="text-[#f4f0e1] py-1">
          Spending
        </Link>
        <Link href="/insights" className="text-[#f4f0e1] py-1">
          Insights
        </Link>
        <Link href="/chat" className="text-[#f4f0e1] py-1">
          Advisor
        </Link>
        <div className="hidden md:flex items-center">
          {session?.user?.id && <UserProfileMenu {...profileMenuProps} />}
        </div>
      </div>
    </header>
  );
}
