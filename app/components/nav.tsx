import Link from "next/link";
import { signOut } from "@/auth";
import { Button } from "@/components/ui/button";

export function Nav() {
  return (
    <div className="w-full min-h-[4rem] bg-[#141414] mb-4 flex flex-col md:flex-row md:items-center md:justify-between px-4 py-2 md:py-0 gap-2 md:gap-0 border-b-2 border-[#f4f0e1]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl sm:text-2xl md:text-3xl text-[#f4f0e1] md:ml-4">
          BetterExcelFinances
        </h1>
        <div className="md:hidden">
          <LogoutButton />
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
        <div className="hidden md:block">
          <LogoutButton />
        </div>
      </div>
    </div>
  );
}

function LogoutButton() {
  return (
    <form
      action={async () => {
        "use server"; // This function runs on the server
        await signOut({ redirectTo: "/" });
      }}
    >
      <Button variant="primary" type="submit">
        Sign Out
      </Button>
    </form>
  );
}
