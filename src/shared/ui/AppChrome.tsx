"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Footer } from "@/shared/ui/footer/Footer";
import { Header } from "@/shared/ui/header/Header";

export function AppChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname === "/aqverine-control" || pathname.startsWith("/aqverine-control/");

  return <>
    {isAdmin ? null : <Header />}
    <main id="main-content">{children}</main>
    {isAdmin ? null : <Footer />}
  </>;
}
