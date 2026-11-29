import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getOrders } from "@/app/api/admin/orders/route";

const mocks = vi.hoisted(() => ({ authorized: true, listOrders: vi.fn() }));

vi.mock("@/features/admin/api/admin-http", () => ({
  adminJson: (body: unknown, status = 200) => Response.json(body, { status }),
  adminErrorResponse: () => Response.json({ message: "Unavailable" }, { status: 500 }),
  getAdminRequestContext: async () => mocks.authorized
    ? { ok: true, finish: (response: Response) => response }
    : { ok: false, response: Response.json({ message: "Forbidden" }, { status: 403 }) },
}));
vi.mock("@/features/admin/api/admin-service", () => ({ listAdminOrders: mocks.listOrders }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorized = true;
  mocks.listOrders.mockResolvedValue({ items: [], page: 2, limit: 25, total: 0 });
});

describe("admin order workspace API", () => {
  it("passes validated number and status filters to the service", async () => {
    const response = await getOrders(new NextRequest("http://localhost/api/admin/orders?page=2&number=42&status=PROCESSING"));
    expect(response.status).toBe(200);
    expect(mocks.listOrders).toHaveBeenCalledWith(2, 25, { number: 42, status: "PROCESSING" });
  });

  it("rejects invalid filters without querying orders", async () => {
    const response = await getOrders(new NextRequest("http://localhost/api/admin/orders?number=-2&status=UNKNOWN"));
    expect(response.status).toBe(400);
    expect(mocks.listOrders).not.toHaveBeenCalled();
  });

  it("does not expose orders without an admin session", async () => {
    mocks.authorized = false;
    const response = await getOrders(new NextRequest("http://localhost/api/admin/orders?number=42"));
    expect(response.status).toBe(403);
    expect(mocks.listOrders).not.toHaveBeenCalled();
  });
});
