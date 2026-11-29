import type { NextRequest } from "next/server";
import { z } from "zod";

import { adminErrorResponse, adminJson, getAdminRequestContext } from "@/features/admin/api/admin-http";
import { listAdminOrders } from "@/features/admin/api/admin-service";
import { OrderStatus } from "@/generated/prisma/client";
import { orderHistorySchema } from "@/shared/lib/order-history";

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  number: z.coerce.number().int().min(1).max(2_147_483_647).optional(),
  status: z.nativeEnum(OrderStatus).optional(),
}).safeExtend(orderHistorySchema.shape).strict().refine(({ from, to }) => !from || !to || from <= to);

export async function GET(request: NextRequest) {
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  const allowed = new Set(["page", "number", "status", "from", "to", "sort"]);
  for (const key of request.nextUrl.searchParams.keys()) {
    if (!allowed.has(key) || request.nextUrl.searchParams.getAll(key).length !== 1) {
      return context.finish(adminJson({ message: "Некорректные параметры заказов." }, 400));
    }
  }
  const parsed = paginationSchema.safeParse({
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    number: request.nextUrl.searchParams.get("number") || undefined,
    status: request.nextUrl.searchParams.get("status") || undefined,
    from: request.nextUrl.searchParams.get("from") || undefined,
    to: request.nextUrl.searchParams.get("to") || undefined,
    sort: request.nextUrl.searchParams.get("sort") || undefined,
  });
  if (!parsed.success) return context.finish(adminJson({ message: "Некорректная страница." }, 400));
  try {
    return context.finish(adminJson(await listAdminOrders(parsed.data.page, 25, {
      number: parsed.data.number, status: parsed.data.status,
      ...(parsed.data.from ? { from: parsed.data.from } : {}),
      ...(parsed.data.to ? { to: parsed.data.to } : {}),
      ...(request.nextUrl.searchParams.has("sort") ? { sort: parsed.data.sort } : {}),
    })));
  } catch (error) {
    return context.finish(adminErrorResponse(error));
  }
}
