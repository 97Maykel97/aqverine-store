import { describe, expect, it } from "vitest";

import { parseOrderListQuery } from "@/features/account/model/account-input";
import { orderHistoryWhere } from "@/shared/lib/order-history";

describe("order history filters", () => {
  it("validates calendar dates and inclusive ranges before querying orders", () => {
    expect(parseOrderListQuery(new URLSearchParams("from=2026-02-30"))).toBeNull();
    expect(parseOrderListQuery(new URLSearchParams("from=2026-11-30&to=2026-11-01"))).toBeNull();
    expect(parseOrderListQuery(new URLSearchParams("from=2026-11-01&from=2026-11-02"))).toBeNull();
    expect(parseOrderListQuery(new URLSearchParams("from=2026-11-01&to=2026-11-29&sort=oldest"))).toMatchObject({
      from: "2026-11-01", to: "2026-11-29", sort: "oldest",
    });
  });

  it("includes the full end date and leaves unfiltered history unrestricted", () => {
    expect(orderHistoryWhere({ sort: "newest" })).toEqual({});
    expect(orderHistoryWhere({ from: "2026-11-01", to: "2026-11-29", sort: "oldest" })).toEqual({
      createdAt: {
        gte: new Date("2026-11-01T00:00:00.000Z"),
        lt: new Date("2026-11-30T00:00:00.000Z"),
      },
    });
  });
});
