import { describe, expect, it, vi } from "vitest";

import { applyVerifiedPaymentEvent } from "@/features/payments/api/payment-webhook-service";
import type { VerifiedPaymentEvent } from "@/features/payments/model/payment-provider";

const database = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/shared/lib/prisma", () => ({ getPrisma: () => ({ $transaction: database.transaction }) }));

const event: VerifiedPaymentEvent = {
  provider: "local", eventId: "paid-event", eventType: "payment.paid", paymentId: "payment-id",
  providerPaymentId: "session-id", amountMinor: 5800, currency: "USD", outcome: "paid", payloadHash: "a".repeat(64),
};

describe("cart finalization after confirmed payment", () => {
  it.each([
    { currentQuantity: 2, removeLine: true, remaining: 0 },
    { currentQuantity: 3, removeLine: false, remaining: 1 },
  ])("removes only purchased quantity from a cart with $currentQuantity items", async ({ currentQuantity, removeLine, remaining }) => {
    let recorded = false;
    const transaction = {
      paymentWebhookEvent: {
        findUnique: vi.fn(async () => recorded ? { id: "event-id" } : null),
        create: vi.fn(async () => { recorded = true; return { id: "event-id" }; }),
        update: vi.fn(async () => ({})),
      },
      payment: {
        findUnique: vi.fn(async () => ({
          id: "payment-id", provider: "local", providerPaymentId: "session-id", status: "PENDING", amountMinor: 5800,
          currency: "USD", order: { id: "order-id", userId: "user-id", status: "PENDING_PAYMENT", items: [{ variantId: "variant-id", quantity: 2 }] },
        })),
        update: vi.fn(async () => ({})),
      },
      order: { update: vi.fn(async () => ({})) },
      cart: { findUnique: vi.fn(async () => ({ id: "cart-id" })) },
      cartItem: {
        findUnique: vi.fn(async () => ({ quantity: currentQuantity })),
        deleteMany: vi.fn(async () => ({ count: 1 })),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
    };
    database.transaction.mockImplementation(async (run: (client: typeof transaction) => Promise<unknown>) => run(transaction));

    expect(await applyVerifiedPaymentEvent(event)).toBe("processed");
    expect(await applyVerifiedPaymentEvent(event)).toBe("duplicate");
    expect(transaction.cartItem.deleteMany).toHaveBeenCalledTimes(removeLine ? 1 : 0);
    expect(transaction.cartItem.updateMany).toHaveBeenCalledTimes(removeLine ? 0 : 1);
    if (!removeLine) {
      expect(transaction.cartItem.updateMany).toHaveBeenCalledWith({
        where: { cartId: "cart-id", variantId: "variant-id" }, data: { quantity: { decrement: currentQuantity - remaining } },
      });
    }
    expect(transaction.payment.update).toHaveBeenCalledTimes(1);
  });
});
