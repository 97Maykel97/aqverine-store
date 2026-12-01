import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { confirmDemoOrder, type DemoConfirmationError } from "@/features/payments/api/demo-confirmation-service";
import { LocalPaymentProvider } from "@/features/payments/api/local-payment-provider";

const database = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/shared/lib/prisma", () => ({
  getPrisma: () => ({ payment: { findFirst: database.findFirst, findUnique: database.findUnique } }),
}));

const secret = "hosted-demo-confirmation-secret-0123456789";
const paymentId = "11111111-1111-4111-8111-111111111111";
const orderId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";

let provider: LocalPaymentProvider;
let forward: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://aqverine.example");
  provider = new LocalPaymentProvider(secret, "https://aqverine.example", "demo");
  const payment = await provider.createPayment({
    paymentId, orderId, customerEmail: "buyer@example.com", currency: "USD", idempotencyKey: paymentId,
    lines: [{ name: "T-shirt", color: "Black", size: "M", quantity: 2, unitPriceMinor: 2900 }],
  });
  database.findFirst.mockResolvedValue({
    id: paymentId, providerPaymentId: payment.providerPaymentId, status: "PENDING",
    amountMinor: 5800, currency: "USD", order: { id: orderId, status: "PENDING_PAYMENT", totalMinor: 5800 },
  });
  database.findUnique.mockResolvedValue({ status: "PAID" });
  forward = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", forward);
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("hosted demo order confirmation", () => {
  it("forwards a signed paid event and checks the resulting state", async () => {
    await expect(confirmDemoOrder(orderId, "paid", provider)).resolves.toEqual({ id: orderId, status: "PAID" });
    expect(forward).toHaveBeenCalledTimes(1);
    const [url, options] = forward.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe("/api/payments/webhook");
    const signature = new Headers(options.headers).get("x-aqverine-demo-signature") ?? "";
    await expect(provider.verifyWebhook(String(options.body), signature)).resolves.toMatchObject({
      provider: "demo", paymentId, outcome: "paid", amountMinor: 5800,
    });
  });

  it("checks ownership before allowing a buyer to cancel", async () => {
    database.findUnique.mockResolvedValue({ status: "CANCELLED" });
    await expect(confirmDemoOrder(orderId, "cancelled", provider, userId)).resolves.toEqual({ id: orderId, status: "CANCELLED" });
    expect(database.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { orderId, provider: "demo", order: { userId } },
    }));
  });

  it("does not send another event after the order leaves pending state", async () => {
    database.findFirst.mockResolvedValueOnce({ status: "PAID", order: { status: "PAID" } });
    await expect(confirmDemoOrder(orderId, "paid", provider)).rejects.toMatchObject({
      code: "INVALID_STATUS",
    } satisfies Partial<DemoConfirmationError>);
    expect(forward).not.toHaveBeenCalled();
  });

  it("rejects a mismatched amount and never calls the webhook", async () => {
    const payment = await database.findFirst();
    database.findFirst.mockResolvedValueOnce({ ...payment, amountMinor: 1 });
    await expect(confirmDemoOrder(orderId, "paid", provider)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(forward).not.toHaveBeenCalled();
  });
});
