import { beforeEach, describe, expect, it, vi } from "vitest";

import { cancelOrder } from "@/features/account/api/order-cancellation-service";

const database = vi.hoisted(() => ({
  findFirst: vi.fn(), updateMany: vi.fn(), stockUpdate: vi.fn(), transaction: vi.fn(),
}));

vi.mock("@/shared/lib/prisma", () => ({
  getPrisma: () => ({
    $transaction: database.transaction,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  database.transaction.mockImplementation((run: (tx: unknown) => Promise<unknown>) => run({
    order: { findFirst: database.findFirst, updateMany: database.updateMany },
    productVariant: { update: database.stockUpdate },
  }));
  database.updateMany.mockResolvedValue({ count: 1 });
  database.stockUpdate.mockResolvedValue({});
});

const paidOrder = {
  status: "PAID", payments: [{ status: "PAID" }],
  items: [{ variantId: "variant-1", quantity: 2 }],
};

describe("order cancellation", () => {
  it("lets the owner cancel before manager acceptance and restores stock once", async () => {
    database.findFirst.mockResolvedValue(paidOrder);
    await expect(cancelOrder("order-1", { kind: "customer", userId: "owner-1" })).resolves.toMatchObject({ status: "CANCELLED", refundPending: true });
    expect(database.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "order-1", userId: "owner-1" } }));
    expect(database.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "order-1", status: "PAID" } }));
    expect(database.stockUpdate).toHaveBeenCalledWith({ where: { id: "variant-1" }, data: { stock: { increment: 2 } } });

    database.updateMany.mockResolvedValue({ count: 0 });
    await expect(cancelOrder("order-1", { kind: "customer", userId: "owner-1" })).rejects.toMatchObject({ code: "INVALID_STATUS" });
    expect(database.stockUpdate).toHaveBeenCalledTimes(1);
  });

  it("requires a manager reason after acceptance and prevents customer cancellation", async () => {
    database.findFirst.mockResolvedValue({ ...paidOrder, status: "PROCESSING" });
    await expect(cancelOrder("order-1", { kind: "customer", userId: "owner-1" })).rejects.toMatchObject({ code: "INVALID_STATUS" });
    await expect(cancelOrder("order-1", { kind: "admin" })).rejects.toMatchObject({ code: "REASON_REQUIRED" });
    expect(database.stockUpdate).not.toHaveBeenCalled();

    await cancelOrder("order-1", { kind: "admin", reason: "Incorrect item available" });
    expect(database.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ cancelReason: "Incorrect item available", cancelledBy: "admin" }),
    }));
  });

  it("does not cancel issued orders or orders with unconfirmed payment", async () => {
    database.findFirst.mockResolvedValue({ ...paidOrder, status: "COMPLETED" });
    await expect(cancelOrder("order-1", { kind: "admin", reason: "Customer requested it" })).rejects.toMatchObject({ code: "INVALID_STATUS" });
    database.findFirst.mockResolvedValue({ ...paidOrder, payments: [{ status: "PENDING" }] });
    await expect(cancelOrder("order-1", { kind: "admin" })).rejects.toMatchObject({ code: "INVALID_STATUS" });
    expect(database.stockUpdate).not.toHaveBeenCalled();
  });
});
