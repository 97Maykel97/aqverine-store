import { describe, expect, it, vi } from "vitest";

import { applyVerifiedPaymentEvent } from "@/features/payments/api/payment-webhook-service";
import type { VerifiedPaymentEvent } from "@/features/payments/model/payment-provider";

const database = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/shared/lib/prisma", () => ({ getPrisma: () => ({ $transaction: database.transaction }) }));

describe("refund after order cancellation", () => {
  it("accepts a verified refund once without restoring stock again", async () => {
    let recorded = false;
    const transaction = {
      paymentWebhookEvent: {
        findUnique: vi.fn(async () => recorded ? { id: "event-id" } : null),
        create: vi.fn(async () => { recorded = true; return { id: "event-id" }; }),
        update: vi.fn(async () => ({})),
      },
      payment: {
        findUnique: vi.fn(async () => ({
          id: "payment-id", provider: "stripe", providerPaymentId: "session-id",
          status: "PAID", amountMinor: 2900, currency: "USD",
          order: { id: "order-id", userId: "user-id", status: "CANCELLED", items: [{ variantId: "variant-id", quantity: 1 }] },
        })),
        update: vi.fn(async () => ({})),
      },
      order: { update: vi.fn(async () => ({})) },
      productVariant: { update: vi.fn(async () => ({})) },
    };
    database.transaction.mockImplementation(async (run: (client: typeof transaction) => Promise<unknown>) => run(transaction));
    const event: VerifiedPaymentEvent = {
      provider: "stripe", eventId: "refund-event-id", eventType: "charge.refunded",
      paymentId: "payment-id", providerPaymentId: "session-id",
      amountMinor: 2900, currency: "USD", outcome: "refunded", payloadHash: "a".repeat(64),
    };

    expect(await applyVerifiedPaymentEvent(event)).toBe("processed");
    expect(await applyVerifiedPaymentEvent(event)).toBe("duplicate");
    expect(transaction.order.update).toHaveBeenCalledWith({ where: { id: "order-id" }, data: { status: "REFUNDED" } });
    expect(transaction.payment.update).toHaveBeenCalledTimes(1);
    expect(transaction.productVariant.update).not.toHaveBeenCalled();
  });
});
