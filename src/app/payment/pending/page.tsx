import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { PaymentResultLoading, PaymentResultStatus } from "@/features/payments/ui/PaymentResultStatus";

export const metadata: Metadata = { title: "Заказ создан", robots: { index: false }, referrer: "no-referrer" };

export default function PaymentPendingPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  return <Suspense fallback={<PaymentResultLoading demo />}><PaymentPendingContent searchParams={searchParams} /></Suspense>;
}

async function PaymentPendingContent({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const parsed = z.uuid().safeParse((await searchParams).order);
  if (!parsed.success) notFound();
  return <PaymentResultStatus demoHint orderId={parsed.data} />;
}
