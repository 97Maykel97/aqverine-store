import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getAdminStorefront, PUT as saveDraft } from "@/app/api/admin/storefront/route";
import { POST as publishDraft } from "@/app/api/admin/storefront/publish/route";
import { GET as getPublicStorefront } from "@/app/api/storefront/content/route";
import { defaultStorefrontContent } from "@/shared/model/storefront-content";

const mocks = vi.hoisted(() => ({
  authorized: true,
  getEditor: vi.fn(),
  getPublished: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("@/features/admin/api/admin-http", () => ({
  adminJson: (body: unknown, status = 200) => Response.json(body, { status }),
  adminErrorResponse: () => Response.json({ message: "Unavailable" }, { status: 503 }),
  readAdminBody: async (request: Request) => request.json().catch(() => null),
  getAdminRequestContext: async () => mocks.authorized
    ? { ok: true, finish: (response: Response) => response }
    : { ok: false, response: Response.json({ message: "Forbidden" }, { status: 403 }) },
}));
vi.mock("@/features/auth/api/http", () => ({ isSameOrigin: () => true }));
vi.mock("@/features/storefront/api/storefront-content-service", () => ({
  StorefrontVersionConflict: class StorefrontVersionConflict extends Error {},
  getStorefrontEditorState: mocks.getEditor,
  getPublishedStorefrontContent: mocks.getPublished,
  saveStorefrontDraft: mocks.save,
  publishStorefrontDraft: mocks.publish,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorized = true;
  mocks.getEditor.mockResolvedValue({ draft: defaultStorefrontContent, published: defaultStorefrontContent, version: 0, publishedAt: null });
  mocks.getPublished.mockResolvedValue(defaultStorefrontContent);
  mocks.save.mockResolvedValue({ draft: defaultStorefrontContent, published: defaultStorefrontContent, version: 1, publishedAt: null });
  mocks.publish.mockResolvedValue({ draft: defaultStorefrontContent, published: defaultStorefrontContent, version: 2, publishedAt: new Date().toISOString() });
});

describe("storefront content API", () => {
  it("keeps the editor private and the public endpoint limited to published content", async () => {
    mocks.authorized = false;
    expect((await getAdminStorefront(new NextRequest("http://localhost/api/admin/storefront"))).status).toBe(403);
    expect(mocks.getEditor).not.toHaveBeenCalled();
    const response = await getPublicStorefront();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(defaultStorefrontContent);
    expect(mocks.getPublished).toHaveBeenCalledOnce();
  });

  it("validates the draft before saving", async () => {
    const request = new NextRequest("http://localhost/api/admin/storefront", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: { ...defaultStorefrontContent, heroTitle: "" }, version: 0 }),
    });
    expect((await saveDraft(request)).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("saves a validated draft without invoking publication", async () => {
    const request = new NextRequest("http://localhost/api/admin/storefront", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: defaultStorefrontContent, version: 0 }),
    });
    expect((await saveDraft(request)).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(defaultStorefrontContent, 0);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("publishes only a previously saved version", async () => {
    const invalid = new NextRequest("http://localhost/api/admin/storefront/publish", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: 0 }),
    });
    expect((await publishDraft(invalid)).status).toBe(400);
    expect(mocks.publish).not.toHaveBeenCalled();
    const valid = new NextRequest("http://localhost/api/admin/storefront/publish", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: 3 }),
    });
    expect((await publishDraft(valid)).status).toBe(200);
    expect(mocks.publish).toHaveBeenCalledWith(3);
  });
});
