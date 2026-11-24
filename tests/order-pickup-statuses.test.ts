import { beforeEach, describe, expect, it, vi } from "vitest";

import { advanceAdminOrder } from "@/features/admin/api/admin-service";
import { adminOrderStatusSchema } from "@/features/admin/model/admin-input";

const database = vi.hoisted(() => ({ updateMany: vi.fn() }));

vi.mock("@/shared/lib/prisma", () => ({
  getPrisma: () => ({ order: { updateMany: database.updateMany } }),
}));

beforeEach(() => vi.clearAllMocks());

describe("order pickup lifecycle", () => {
  it("advances only through the next operational step after payment", async () => {
    let currentStatus = "PAID";
    database.updateMany.mockImplementation(async ({ where, data }: {
      where: { id: string; status: string }; data: { status: string };
    }) => {
      if (where.status !== currentStatus) return { count: 0 };
      currentStatus = data.status;
      return { count: 1 };
    });

    await expect(advanceAdminOrder("order-id", "COMPLETED")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    for (const next of ["PROCESSING", "READY_FOR_PICKUP", "COMPLETED"] as const) {
      await expect(advanceAdminOrder("order-id", next)).resolves.toEqual({ id: "order-id", status: next });
    }
    expect(currentStatus).toBe("COMPLETED");
    await expect(advanceAdminOrder("order-id", "PROCESSING")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("accepts pickup operations but never lets admin set the payment status", () => {
    expect(adminOrderStatusSchema.safeParse({ status: "READY_FOR_PICKUP" }).success).toBe(true);
    expect(adminOrderStatusSchema.safeParse({ status: "COMPLETED" }).success).toBe(true);
    expect(adminOrderStatusSchema.safeParse({ status: "PAID" }).success).toBe(false);
    expect(adminOrderStatusSchema.safeParse({ status: "REFUNDED" }).success).toBe(false);
  });
});
