import { ReactNode } from "react";
import { Nav } from "../components/nav";

interface Props {
  children: ReactNode;
}

export default function ChatLayout({ children }: Readonly<Props>) {
  return (
    <div className="min-h-screen bg-[#141414]">
      <main className="min-h-screen flex flex-col font-serif">
        <Nav />
        <div className="flex-1 flex flex-col">{children}</div>
      </main>
    </div>
  );
}
