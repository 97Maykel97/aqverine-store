import { OrderStatus, PaymentStatus, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/shared/lib/prisma";

export class OrderCancellationError extends Error {
  constructor(readonly code: "NOT_FOUND" | "INVALID_STATUS" | "REASON_REQUIRED" | "MISSING_VARIANT") {
    super(code);
  }
}

export async function cancelOrder(orderId: string, actor: { kind: "customer"; userId: string } | { kind: "admin"; reason?: string }) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await getPrisma().$transaction(async (transaction) => {
        const order = await transaction.order.findFirst({
          where: { id: orderId, ...(actor.kind === "customer" ? { userId: actor.userId } : {}) },
          select: {
            status: true,
            items: { select: { variantId: true, quantity: true } },
            payments: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { status: true } },
          },
        });
        if (!order) throw new OrderCancellationError("NOT_FOUND");
        const cancellable = actor.kind === "customer" ? order.status === OrderStatus.PAID :
          order.status === OrderStatus.PAID || order.status === OrderStatus.PROCESSING || order.status === OrderStatus.READY_FOR_PICKUP;
        if (!cancellable || order.payments[0]?.status !== PaymentStatus.PAID) throw new OrderCancellationError("INVALID_STATUS");
        if (actor.kind === "admin" && order.status !== OrderStatus.PAID && (!actor.reason || actor.reason.trim().length < 10)) {
          throw new OrderCancellationError("REASON_REQUIRED");
        }

        const updated = await transaction.order.updateMany({
          where: { id: orderId, status: order.status },
          data: {
            status: OrderStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledBy: actor.kind,
            cancelReason: actor.kind === "admin" ? actor.reason?.trim() ?? null : null,
          },
        });
        if (updated.count !== 1) throw new OrderCancellationError("INVALID_STATUS");
        for (const item of order.items) {
          if (!item.variantId) throw new OrderCancellationError("MISSING_VARIANT");
          await transaction.productVariant.update({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
        }
        return { id: orderId, status: OrderStatus.CANCELLED, refundPending: true };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) continue;
      throw error;
    }
  }
  throw new OrderCancellationError("INVALID_STATUS");
}
