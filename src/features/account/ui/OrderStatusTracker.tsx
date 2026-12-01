import type { AccountOrders } from "@/features/account/model/account-contracts";

import styles from "./OrderStatusTracker.module.scss";

type OrderSummary = AccountOrders["items"][number];
type ActiveStatus = Exclude<OrderSummary["status"], "CANCELLED" | "REFUNDED">;

const steps: { status: ActiveStatus; label: string }[] = [
  { status: "PENDING_PAYMENT", label: "Ожидает оплаты" },
  { status: "PAID", label: "В обработке" },
  { status: "PROCESSING", label: "Собираем заказ" },
  { status: "READY_FOR_PICKUP", label: "Готов к выдаче" },
  { status: "COMPLETED", label: "Выдан" },
];

export function OrderStatusTracker({ order }: { order: OrderSummary }) {
  if (order.status === "CANCELLED" || order.status === "REFUNDED") {
    const refunded = order.status === "REFUNDED";

    return (
      <div className={`${styles.exception} ${refunded ? styles.refunded : styles.cancelled}`} role="status">
        <span className={styles.exceptionIcon} aria-hidden="true">{refunded ? "↶" : "×"}</span>
        <div>
          <strong>{order.paymentProvider === "demo" ? "Демо-заказ отменён" : refunded ? "Возврат подтверждён" : order.paymentStatus === "FAILED" ? "Оплата не прошла" : "Заказ отменён"}</strong>
          <p>{order.paymentProvider === "demo" ? "Деньги не списывались." : refunded ? "Возврат подтверждён платёжным провайдером." : order.paymentStatus === "PAID" ? "Оплата была подтверждена. Возврат пока не подтверждён провайдером." : "Если товары ещё доступны, оплату можно попробовать снова."}</p>
        </div>
      </div>
    );
  }

  const currentIndex = steps.findIndex(({ status }) => status === order.status);

  return (
    <ol aria-label={`Статус заказа №${order.number}`} className={styles.steps}>
      {steps.map(({ status, label }, index) => (
        <li
          aria-current={currentIndex === index ? "step" : undefined}
          className={`${styles.step} ${index < currentIndex ? styles.done : ""} ${index === currentIndex ? styles.current : ""}`}
          key={status}
        >
          <span className={styles.marker} aria-hidden="true">{index < currentIndex ? "✓" : String(index + 1).padStart(2, "0")}</span>
          <span className={styles.label}>{order.paymentProvider === "demo" && status === "PENDING_PAYMENT" ? "Ждёт подтверждения" : label}</span>
        </li>
      ))}
    </ol>
  );
}
