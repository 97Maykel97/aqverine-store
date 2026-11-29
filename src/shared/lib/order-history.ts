import { z } from "zod";

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
});

export const orderHistorySchema = z.object({
  from: dateString.optional(),
  to: dateString.optional(),
  sort: z.enum(["newest", "oldest"]).default("newest"),
}).refine(({ from, to }) => !from || !to || from <= to);

export type OrderHistoryFilters = z.infer<typeof orderHistorySchema>;

export const defaultOrderHistoryFilters: OrderHistoryFilters = { sort: "newest" };

export function orderHistoryWhere(filters: Partial<OrderHistoryFilters>) {
  return filters.from || filters.to ? {
    createdAt: {
      ...(filters.from ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
      ...(filters.to ? { lt: new Date(Date.parse(`${filters.to}T00:00:00.000Z`) + 86_400_000) } : {}),
    },
  } : {};
}

export function readOrderHistoryFilters(params: URLSearchParams): OrderHistoryFilters {
  const parsed = orderHistorySchema.safeParse({
    from: params.get("from") || undefined,
    to: params.get("to") || undefined,
    sort: params.get("sort") || undefined,
  });
  return parsed.success ? parsed.data : defaultOrderHistoryFilters;
}

export function writeOrderHistoryFilters(params: URLSearchParams, filters: OrderHistoryFilters) {
  for (const key of ["from", "to", "sort"]) params.delete(key);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.sort === "oldest") params.set("sort", "oldest");
  return params;
}
