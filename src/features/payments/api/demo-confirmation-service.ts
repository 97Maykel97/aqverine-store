import { OrderStatus, PaymentStatus } from "@/generated/prisma/client";

import type { LocalPaymentProvider } from "@/features/payments/api/local-payment-provider";
import { getPrisma } from "@/shared/lib/prisma";

export class DemoConfirmationError extends Error {
  constructor(readonly code: "NOT_FOUND" | "INVALID_STATUS" | "UNAVAILABLE") {
    super(code);
  }
}

export async function confirmDemoOrder(orderId: string, outcome: "paid" | "failed" | "cancelled", provider: LocalPaymentProvider, ownerId?: string) {
  if (provider.name !== "demo") throw new DemoConfirmationError("UNAVAILABLE");
  const payment = await getPrisma().payment.findFirst({
    where: { orderId, provider: "demo", ...(ownerId ? { order: { userId: ownerId } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, providerPaymentId: true, status: true, amountMinor: true, currency: true,
      order: { select: { id: true, status: true, totalMinor: true } },
    },
  });
  if (!payment) throw new DemoConfirmationError("NOT_FOUND");
  if (payment.status !== PaymentStatus.PENDING || payment.order.status !== OrderStatus.PENDING_PAYMENT) {
    throw new DemoConfirmationError("INVALID_STATUS");
  }
  const token = payment.providerPaymentId;
  const session = token ? provider.readSession(token) : null;
  if (!token || !session || session.paymentId !== payment.id || session.orderId !== payment.order.id ||
    session.amountMinor !== payment.amountMinor || session.amountMinor !== payment.order.totalMinor ||
    session.currency !== payment.currency) throw new DemoConfirmationError("UNAVAILABLE");

  const event = provider.createSignedEvent(token, outcome);
  try {
    const response = await fetch(new URL("/api/payments/webhook", process.env.NEXT_PUBLIC_APP_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-aqverine-demo-signature": event.signature },
      body: event.rawBody,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("Demo webhook rejected");
  } catch {
    throw new DemoConfirmationError("UNAVAILABLE");
  }
  const updated = await getPrisma().payment.findUnique({ where: { id: payment.id }, select: { status: true } });
  const expected = outcome === "paid" ? PaymentStatus.PAID : outcome === "failed" ? PaymentStatus.FAILED : PaymentStatus.CANCELLED;
  if (updated?.status !== expected) throw new DemoConfirmationError("INVALID_STATUS");
  return { id: orderId, status: outcome === "paid" ? OrderStatus.PAID : OrderStatus.CANCELLED };
}
