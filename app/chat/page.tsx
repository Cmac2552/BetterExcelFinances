import { auth } from "@/auth";
import { redirect } from "next/navigation";
import prisma from "@/app/lib/prisma";
import { ChatClient } from "./ChatClient";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/landing");
  }

  const userId = session.user.id;
  const [user, sectionCount, transactionCount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    }),
    prisma.section.count({ where: { userId } }),
    prisma.transaction.count({ where: { userId, amount: { gt: 0 } } }),
  ]);

  return (
    <ChatClient
      userName={user?.name?.split(" ")[0] ?? null}
      dataSummary={{
        hasNetWorth: sectionCount > 0,
        hasSpending: transactionCount > 0,
      }}
    />
  );
}
