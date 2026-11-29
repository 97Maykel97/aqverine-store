import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";

const query = vi.hoisted(() => vi.fn());

vi.mock("@/shared/lib/prisma", () => ({
  getPrisma: () => ({ $queryRaw: query }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("health route", () => {
  it("reports a healthy demo service without a database", async () => {
    vi.stubEnv("DATABASE_URL", "");

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
    expect(query).not.toHaveBeenCalled();
  });

  it("checks the configured database before reporting readiness", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://configured.example/test");
    query.mockResolvedValue([{ value: 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(query).toHaveBeenCalledOnce();
  });

  it("returns a safe unavailable response when the database fails", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://configured.example/test");
    query.mockRejectedValue(new Error("private database failure"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "unavailable" });
  });
});
