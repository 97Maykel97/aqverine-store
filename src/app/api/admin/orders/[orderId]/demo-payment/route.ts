import type { NextRequest } from "next/server";
import { z } from "zod";

import { adminErrorResponse, adminJson, getAdminRequestContext, readAdminBody } from "@/features/admin/api/admin-http";
import { isSameOrigin } from "@/features/auth/api/http";
import { allowAuthAttempt } from "@/features/auth/model/rate-limit";
import { confirmDemoOrder, DemoConfirmationError } from "@/features/payments/api/demo-confirmation-service";
import { LocalPaymentProvider } from "@/features/payments/api/local-payment-provider";
import { getPaymentProvider } from "@/features/payments/api/stripe-provider";

const inputSchema = z.object({ outcome: z.enum(["paid", "failed"]) }).strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  if (!isSameOrigin(request)) return adminJson({ message: "Недопустимый запрос." }, 403);
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  if (!allowAuthAttempt("demo-confirmation", context.userId, 20)) {
    return context.finish(adminJson({ message: "Слишком много попыток. Повторите позже." }, 429));
  }
  const orderId = z.uuid().safeParse((await params).orderId);
  const input = inputSchema.safeParse(await readAdminBody(request));
  if (!orderId.success || !input.success) {
    return context.finish(adminJson({ message: "Проверьте действие с заказом." }, 400));
  }
  const provider = getPaymentProvider();
  if (!(provider instanceof LocalPaymentProvider) || provider.name !== "demo") {
    return context.finish(adminJson({ message: "Демо-оформление недоступно." }, 503));
  }
  try {
    return context.finish(adminJson(await confirmDemoOrder(orderId.data, input.data.outcome, provider)));
  } catch (error) {
    if (error instanceof DemoConfirmationError) {
      const status = error.code === "NOT_FOUND" ? 404 : error.code === "INVALID_STATUS" ? 409 : 503;
      return context.finish(adminJson({ message: status === 409 ? "Статус заказа уже изменился. Обновите список." : status === 404 ? "Заказ не найден." : "Не удалось подтвердить заказ. Повторите позже." }, status));
    }
    return context.finish(adminErrorResponse(error));
  }
}
