import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getOverview } from "@/app/api/admin/overview/route";
import { GET as getProducts } from "@/app/api/admin/products/route";

const mocks = vi.hoisted(() => ({
  authorized: true,
  listProducts: vi.fn(),
  getOverview: vi.fn(),
}));

vi.mock("@/features/admin/api/admin-http", () => ({
  adminJson: (body: unknown, status = 200) => Response.json(body, { status }),
  adminErrorResponse: () => Response.json({ message: "Unavailable" }, { status: 500 }),
  getAdminRequestContext: async () => mocks.authorized
    ? { ok: true, finish: (response: Response) => response }
    : { ok: false, response: Response.json({ message: "Forbidden" }, { status: 403 }) },
}));
vi.mock("@/features/admin/api/admin-service", () => ({
  listAdminProducts: mocks.listProducts,
  getAdminOverview: mocks.getOverview,
  createAdminProduct: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorized = true;
  mocks.listProducts.mockResolvedValue({ items: [], page: 2, limit: 25, total: 0 });
  mocks.getOverview.mockResolvedValue({ products: 6, published: 6, drafts: 0, archived: 0, orders: 0, paidOrders: 0, processingOrders: 0 });
});

describe("admin workspace API", () => {
  it("passes validated product search, status and page to the server service", async () => {
    const request = new NextRequest("http://localhost/api/admin/products?page=2&q=tee&status=PUBLISHED");
    const response = await getProducts(request);
    expect(response.status).toBe(200);
    expect(mocks.listProducts).toHaveBeenCalledWith(2, 25, { query: "tee", status: "PUBLISHED" });
  });

  it("rejects an unknown product status before querying", async () => {
    const response = await getProducts(new NextRequest("http://localhost/api/admin/products?status=PAID"));
    expect(response.status).toBe(400);
    expect(mocks.listProducts).not.toHaveBeenCalled();
  });

  it("does not reveal overview counts without admin access", async () => {
    mocks.authorized = false;
    const response = await getOverview(new NextRequest("http://localhost/api/admin/overview"));
    expect(response.status).toBe(403);
    expect(mocks.getOverview).not.toHaveBeenCalled();
  });

  it("returns server counts to an authorized administrator", async () => {
    const response = await getOverview(new NextRequest("http://localhost/api/admin/overview"));
    expect(response.status).toBe(200);
    expect((await response.json()).products).toBe(6);
  });
});
