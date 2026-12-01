import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/orders/[orderId]/demo-payment/route";
import { LocalPaymentProvider } from "@/features/payments/api/local-payment-provider";
import { InvalidPaymentSignatureError } from "@/features/payments/model/payment-provider";

const mocks = vi.hoisted(() => ({
  adminContext: vi.fn(),
  confirm: vi.fn(),
  provider: vi.fn(),
  rateLimit: vi.fn(),
}));

vi.mock("@/features/admin/api/admin-http", () => ({
  adminJson: (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status }),
  getAdminRequestContext: mocks.adminContext,
  readAdminBody: (request: NextRequest) => request.json(),
}));
vi.mock("@/features/auth/model/rate-limit", () => ({ allowAuthAttempt: mocks.rateLimit }));
vi.mock("@/features/payments/api/demo-confirmation-service", () => ({
  confirmDemoOrder: mocks.confirm,
  DemoConfirmationError: class DemoConfirmationError extends Error {},
}));
vi.mock("@/features/payments/api/stripe-provider", () => ({ getPaymentProvider: mocks.provider }));

const secret = "hosted-demo-secret-for-tests-0123456789";
const orderId = "22222222-2222-4222-8222-222222222222";
const paymentId = "11111111-1111-4111-8111-111111111111";

function request(origin = "https://aqverine.example", outcome = "paid") {
  return new NextRequest(`https://aqverine.example/api/admin/orders/${orderId}/demo-payment`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ outcome }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://aqverine.example");
  mocks.rateLimit.mockReturnValue(true);
  mocks.adminContext.mockResolvedValue({ ok: true, userId: "admin-id", finish: (response: NextResponse) => response });
  mocks.provider.mockReturnValue(new LocalPaymentProvider(secret, "https://aqverine.example", "demo"));
  mocks.confirm.mockResolvedValue({ id: orderId, status: "PAID" });
});

afterEach(() => vi.unstubAllEnvs());

describe("hosted demo payment", () => {
  it("creates a signed pending order without a payment choice for the buyer", async () => {
    const provider = new LocalPaymentProvider(secret, "https://aqverine.example", "demo");
    const payment = await provider.createPayment({
      paymentId, orderId, customerEmail: "buyer@example.com", currency: "USD", idempotencyKey: paymentId,
      lines: [{ name: "T-shirt", color: "Black", size: "M", quantity: 2, unitPriceMinor: 2900 }],
    });
    expect(payment.redirectUrl).toBe(`https://aqverine.example/payment/pending?order=${orderId}`);
    const event = provider.createSignedEvent(payment.providerPaymentId, "paid");
    await expect(provider.verifyWebhook(event.rawBody, event.signature)).resolves.toMatchObject({
      provider: "demo", paymentId, outcome: "paid", amountMinor: 5800,
    });
    await expect(provider.verifyWebhook(event.rawBody, "invalid")).rejects.toBeInstanceOf(InvalidPaymentSignatureError);
    expect(provider.createSignedEvent(payment.providerPaymentId, "paid")).toEqual(event);
  });

  it("requires HTTPS for hosted demo mode", () => {
    expect(() => new LocalPaymentProvider(secret, "http://aqverine.example", "demo")).toThrow();
  });

  it("rejects cross-origin and unauthenticated admin requests", async () => {
    expect((await POST(request("https://other.example"), { params: Promise.resolve({ orderId }) })).status).toBe(403);
    expect(mocks.adminContext).not.toHaveBeenCalled();
    mocks.adminContext.mockResolvedValue({ ok: false, response: NextResponse.json({}, { status: 403 }) });
    expect((await POST(request(), { params: Promise.resolve({ orderId }) })).status).toBe(403);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("only sends a valid admin decision to the confirmation service", async () => {
    expect((await POST(request(undefined, "cancelled"), { params: Promise.resolve({ orderId }) })).status).toBe(400);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect((await POST(request(), { params: Promise.resolve({ orderId }) })).status).toBe(200);
    expect(mocks.confirm).toHaveBeenCalledWith(orderId, "paid", expect.any(LocalPaymentProvider));
  });
});
