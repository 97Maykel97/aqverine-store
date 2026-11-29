import type { NextRequest } from "next/server";
import { z } from "zod";

import { accountErrorResponse, accountJson, getAccountRequestContext, readAccountBody } from "@/features/account/api/account-http";
import { getAccountOrder } from "@/features/account/api/account-service";
import { cancelOrder, OrderCancellationError } from "@/features/account/api/order-cancellation-service";
import { customerCancelOrderSchema } from "@/features/account/model/order-cancellation";
import { isSameOrigin } from "@/features/auth/api/http";

export async function GET(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const parsed = z.uuid().safeParse((await params).orderId);
  if (!parsed.success) return accountJson({ message: "Заказ не найден." }, 404);
  const context = await getAccountRequestContext(request);
  if (!context.ok) return context.response;
  try {
    const order = await getAccountOrder(context.userId, parsed.data);
    return context.finish(order ? accountJson(order) : accountJson({ message: "Заказ не найден." }, 404));
  } catch {
    return context.finish(accountErrorResponse());
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  if (!isSameOrigin(request)) return accountJson({ message: "Недопустимый запрос." }, 403);
  const id = z.uuid().safeParse((await params).orderId);
  if (!id.success) return accountJson({ message: "Заказ не найден." }, 404);
  const context = await getAccountRequestContext(request);
  if (!context.ok) return context.response;
  const body = customerCancelOrderSchema.safeParse(await readAccountBody(request));
  if (!body.success) return context.finish(accountJson({ message: "Некорректный запрос." }, 400));
  try {
    return context.finish(accountJson(await cancelOrder(id.data, { kind: "customer", userId: context.userId })));
  } catch (error) {
    if (error instanceof OrderCancellationError) {
      return context.finish(accountJson({ message: error.code === "NOT_FOUND" ? "Заказ не найден." : "Заказ уже нельзя отменить." }, error.code === "NOT_FOUND" ? 404 : 409));
    }
    return context.finish(accountErrorResponse());
  }
}
