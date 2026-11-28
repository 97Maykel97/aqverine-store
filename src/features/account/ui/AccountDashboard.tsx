"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { keepPreviousData, QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { Fragment, useState } from "react";
import { useForm } from "react-hook-form";

import { cancelAccountOrder, fetchAccountOrder, fetchAccountOrders, fetchAccountProfile, saveAccountProfile } from "@/features/account/api/account-client";
import type { AccountOrders, AccountProfile } from "@/features/account/model/account-contracts";
import { profileFormSchema, type ProfileFormFields } from "@/features/account/model/profile-form";
import { AccountEmailChangeForm } from "@/features/account/ui/AccountEmailChangeForm";
import { OrderStatusTracker } from "@/features/account/ui/OrderStatusTracker";
import { LogoutButton } from "@/features/auth/ui/LogoutButton";
import { getProductImage, mockProducts } from "@/features/catalog/model/mock-products";
import { RetryPaymentButton } from "@/features/payments/ui/RetryPaymentButton";
import { formatUsdMinor } from "@/shared/lib/format-money";
import { pluralizeRu } from "@/shared/lib/pluralize-ru";

import styles from "./AccountDashboard.module.scss";

const orderLabels: Record<AccountOrders["items"][number]["status"], string> = {
  PENDING_PAYMENT: "Ожидает оплаты",
  PAID: "В обработке",
  PROCESSING: "Собираем заказ",
  READY_FOR_PICKUP: "Готов к выдаче",
  COMPLETED: "Выдан",
  CANCELLED: "Отменён",
  REFUNDED: "Возврат оформлен",
};
const paymentLabels: Record<NonNullable<AccountOrders["items"][number]["paymentStatus"]>, string> = {
  PENDING: "ожидает оплаты",
  PAID: "оплачено",
  FAILED: "ошибка оплаты",
  CANCELLED: "отменено",
  REFUNDED: "возврат",
};

function sessionExpired(error: unknown): boolean {
  return error instanceof Error && error.message === "SESSION_EXPIRED";
}

type AccountDashboardProps = { initialProfile: AccountProfile; initialOrders: AccountOrders; isAdmin?: boolean };

export function AccountDashboard(props: AccountDashboardProps) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
  }));
  return <QueryClientProvider client={queryClient}><AccountDashboardContent {...props} /></QueryClientProvider>;
}

function AccountDashboardContent({ initialProfile, initialOrders, isAdmin = false }: AccountDashboardProps) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const [ordersRefreshed, setOrdersRefreshed] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelFeedback, setCancelFeedback] = useState("");

  const profileQuery = useQuery({
    queryKey: ["account", "profile"],
    queryFn: fetchAccountProfile,
    initialData: initialProfile,
    staleTime: 30_000,
  });
  const ordersQuery = useQuery({
    queryKey: ["account", "orders", page],
    queryFn: () => fetchAccountOrders(page),
    initialData: page === 1 ? initialOrders : undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: (query) => query.state.status !== "error" && query.state.data?.items.some((order) =>
      order.status === "PENDING_PAYMENT" || order.status === "PAID" || order.status === "PROCESSING" || order.status === "READY_FOR_PICKUP"
    ) ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const detailQuery = useQuery({
    queryKey: ["account", "order", selectedOrderId],
    queryFn: () => {
      if (!selectedOrderId) throw new Error("ORDER_NOT_SELECTED");
      return fetchAccountOrder(selectedOrderId);
    },
    enabled: selectedOrderId !== null,
  });

  const form = useForm<ProfileFormFields>({
    resolver: zodResolver(profileFormSchema),
    mode: "onBlur",
    defaultValues: { fullName: initialProfile.fullName ?? "", phone: initialProfile.phone ?? "" },
    values: { fullName: profileQuery.data.fullName ?? "", phone: profileQuery.data.phone ?? "" },
    resetOptions: { keepDirtyValues: true },
  });
  const saveProfile = useMutation({
    mutationFn: saveAccountProfile,
    onSuccess: (profile) => {
      queryClient.setQueryData(["account", "profile"], profile);
      form.reset({ fullName: profile.fullName ?? "", phone: profile.phone ?? "" });
      setFeedback("saved");
    },
    onError: () => setFeedback("error"),
  });
  const cancelMutation = useMutation({
    mutationFn: cancelAccountOrder,
    onSuccess: async () => {
      setConfirmCancelId(null);
      setCancelFeedback("Заказ отменён. Возврат оплаты пока не подтверждён; при необходимости свяжитесь с магазином.");
      await queryClient.invalidateQueries({ queryKey: ["account", "orders"] });
      await queryClient.invalidateQueries({ queryKey: ["account", "order"] });
    },
    onError: (error: Error) => setCancelFeedback(error.message === "ORDER_CHANGED" ? "Статус заказа изменился. Обновите список." : "Не удалось отменить заказ. Попробуйте позже."),
  });

  const submit = async (values: ProfileFormFields) => {
    setFeedback(null);
    try {
      await saveProfile.mutateAsync(values);
    } catch {
      // The mutation renders its own safe error state.
    }
  };

  const orders = ordersQuery.data;
  const showingPreviousPage = ordersQuery.isPlaceholderData;
  const featuredOrder = page === 1 ? orders?.items.find((order) =>
    order.status !== "COMPLETED" && order.status !== "CANCELLED" && order.status !== "REFUNDED"
  ) ?? orders?.items[0] : undefined;
  const displayOrders = orders ? featuredOrder
    ? [featuredOrder, ...orders.items.filter((order) => order.id !== featuredOrder.id)]
    : orders.items : [];
  const refreshOrders = async () => {
    setOrdersRefreshed(false);
    const result = await ordersQuery.refetch();
    if (!result.isError) setOrdersRefreshed(true);
  };

  return (
    <section className={styles.page} aria-labelledby="account-title">
      <div className={styles.hero}>
        <picture className={styles.heroPhoto}>
          <source media="(max-width: 700px)" srcSet="/images/account-editorial-mobile.webp" type="image/webp" />
          <Image alt="" fill priority sizes="100vw" src="/images/account-editorial-wide.webp" />
        </picture>
        <div className={styles.heroCopy}>
          <h1 id="account-title">ЛИЧНЫЙ КАБИНЕТ</h1>
          <p className={styles.greeting}>{profileQuery.data.fullName ? `Привет, ${profileQuery.data.fullName}!` : "Привет!"}</p>
          <p className={styles.heroDescription}>Здесь твои заказы и личные данные.</p>
        </div>
      </div>

      <div className={styles.content}>
        <div className={styles.accountActions}>
          {isAdmin ? <Link className={styles.adminSwitch} href="/aqverine-control">Панель управления <span aria-hidden="true">↗</span></Link> : null}
          <Link href="/catalog">Вернуться к вещам <span aria-hidden="true">↗</span></Link>
        </div>
      <div className={styles.sections}>
        <section className={styles.orders} aria-labelledby="orders-heading">
          <div className={styles.sectionHeading}>
            <h2 id="orders-heading">{page === 1 ? "Мой заказ" : "История заказов"}</h2>
            <span aria-hidden="true" className={styles.sectionRule} />
            <p>{orders && orders.total > 0 ? `${orders.total} ${pluralizeRu(orders.total, { one: "заказ", few: "заказа", many: "заказов" })}` : "История покупок"}</p>
          </div>
          <div className={styles.orderControls}>
            <p>Активные заказы обновляются каждые 30 секунд</p>
            <button disabled={ordersQuery.isFetching || showingPreviousPage} onClick={() => void refreshOrders()} type="button">
              {ordersQuery.isFetching ? "Обновляем…" : "Обновить статусы"} <span aria-hidden="true">↻</span>
            </button>
          </div>
          {ordersRefreshed ? <p className={styles.refreshFeedback} role="status">Статусы проверены.</p> : null}
          {cancelFeedback ? <p className={styles.refreshFeedback} role="status">{cancelFeedback}</p> : null}
          {ordersQuery.isPending ? <p className={styles.notice} role="status">Загружаем заказы…</p> : null}
          {ordersQuery.isError ? (
            <div className={styles.notice} role="alert">{sessionExpired(ordersQuery.error) ? "Сессия завершилась." : "Не удалось загрузить заказы."} {sessionExpired(ordersQuery.error) ? <Link href="/login">Войти снова</Link> : <button onClick={() => void ordersQuery.refetch()} type="button">Повторить</button>}</div>
          ) : null}
          {orders && orders.items.length === 0 ? (
            <div className={styles.empty}>
              <strong>Пока нет заказов.</strong>
              <p>Когда покупка будет оформлена, здесь появятся её состав и статус.</p>
              <Link href="/catalog">Открыть каталог <span aria-hidden="true">↗</span></Link>
            </div>
          ) : null}
          {orders && orders.items.length > 0 ? (
            <>
              {showingPreviousPage ? <p className={styles.loading} role="status">Загружаем следующую страницу…</p> : null}
              <div className={styles.orderList} aria-busy={showingPreviousPage}>
                {displayOrders.map((order, index) => {
                  const featured = page === 1 && index === 0;
                  const firstItem = order.items[0];
                  const matchingProduct = featured && firstItem ? mockProducts.find((product) => product.name === firstItem.productName) : undefined;
                  const productImage = matchingProduct && firstItem ? getProductImage(matchingProduct, firstItem.color) : null;
                  return <Fragment key={order.id}>
                  {index === 1 && page === 1 ? <h3 className={styles.historyHeading}>История заказов</h3> : null}
                  <article className={`${styles.order} ${featured ? styles.featuredOrder : styles.historyOrder} ${productImage ? styles.withImage : ""}`}>
                    {productImage ? <div className={styles.orderVisual}><Image alt={productImage.alt} fill sizes="(max-width: 580px) 96px, 180px" src={productImage.src} /></div> : null}
                    <div className={styles.orderTop}>
                      <div><span className={styles.orderNumber}>Заказ №{order.number}</span><time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</time></div>
                      <strong>{formatUsdMinor(order.totalMinor)}</strong>
                    </div>
                    <div className={styles.orderMeta}><span>{orderLabels[order.status]}</span><span>Оплата: {order.paymentStatus ? paymentLabels[order.paymentStatus] : "не создана"}</span><span>{order.items.length} {pluralizeRu(order.items.length, { one: "позиция", few: "позиции", many: "позиций" })}</span></div>
                    {featured ? <OrderStatusTracker order={order} /> : null}
                    {order.status === "PAID" ? <div className={styles.cancelArea}>
                      {confirmCancelId === order.id ? <div className={styles.cancelConfirm}>
                        <p>Отменить заказ №{order.number}? После отмены деньги не считаются возвращёнными, пока это не подтвердит платёжный провайдер.</p>
                        <div><button disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(order.id)} type="button">{cancelMutation.isPending ? "Отменяем…" : "Да, отменить заказ"}</button><button disabled={cancelMutation.isPending} onClick={() => setConfirmCancelId(null)} type="button">Оставить заказ</button></div>
                      </div> : <button className={styles.cancelTrigger} onClick={() => { setCancelFeedback(""); setConfirmCancelId(order.id); }} type="button">Отменить заказ</button>}
                    </div> : null}
                    {order.cancelReason ? <p className={styles.cancelReason}>Причина отмены: {order.cancelReason}</p> : null}
                    {order.status === "CANCELLED" && (order.paymentStatus === "FAILED" || order.paymentStatus === "CANCELLED")
                      ? <RetryPaymentButton orderId={order.id} /> : null}
                    <button aria-expanded={selectedOrderId === order.id} className={styles.detailButton} disabled={showingPreviousPage} onClick={() => setSelectedOrderId(selectedOrderId === order.id ? null : order.id)} type="button">
                      {selectedOrderId === order.id ? "Скрыть детали" : "Посмотреть детали"} <span aria-hidden="true">↗</span>
                    </button>
                    {selectedOrderId === order.id ? (
                      <div className={styles.orderDetail}>
                        {detailQuery.isPending ? <p role="status">Загружаем состав заказа…</p> : null}
                        {detailQuery.isError ? <p role="alert">{sessionExpired(detailQuery.error) ? "Сессия завершилась." : "Не удалось открыть заказ."} {sessionExpired(detailQuery.error) ? <Link href="/login">Войти снова</Link> : <button onClick={() => void detailQuery.refetch()} type="button">Повторить</button>}</p> : null}
                        {detailQuery.data ? (
                          <>
                            <ul>{detailQuery.data.items.map((item, index) => <li key={`${item.productName}-${item.color}-${item.size}-${index}`}><span>{item.productName}<small>{item.color} / {item.size} · {item.quantity} шт.</small></span><strong>{formatUsdMinor(item.lineTotalMinor)}</strong></li>)}</ul>
                            <p>Контакт: {detailQuery.data.contact.name} · {detailQuery.data.contact.phone} · {detailQuery.data.contact.email}</p>
                            {detailQuery.data.comment ? <p>Комментарий: {detailQuery.data.comment}</p> : null}
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                  </Fragment>;
                })}
              </div>
              {orders.pages > 1 ? (
                <nav aria-label="Страницы заказов" className={styles.pagination}>
                  <button disabled={page <= 1 || showingPreviousPage} onClick={() => { setSelectedOrderId(null); setPage((current) => current - 1); }} type="button">← Назад</button>
                  <span>{page} / {orders.pages}</span>
                  <button disabled={page >= orders.pages || showingPreviousPage} onClick={() => { setSelectedOrderId(null); setPage((current) => current + 1); }} type="button">Далее →</button>
                </nav>
              ) : null}
            </>
          ) : null}
        </section>
        <section className={styles.profile} aria-labelledby="profile-heading">
          <div className={styles.sectionHeading}><h2 id="profile-heading">Личные данные</h2></div>
          {profileQuery.isError ? (
            <div className={styles.notice} role="alert">{sessionExpired(profileQuery.error) ? "Сессия завершилась." : "Не удалось обновить данные."} {sessionExpired(profileQuery.error) ? <Link href="/login">Войти снова</Link> : <button onClick={() => void profileQuery.refetch()} type="button">Повторить</button>}</div>
          ) : null}
          <form method="post" noValidate onSubmit={form.handleSubmit(submit)}>
            <label htmlFor="account-full-name">Имя</label>
            <input aria-invalid={Boolean(form.formState.errors.fullName)} autoComplete="name" id="account-full-name" placeholder="Как к тебе обращаться" {...form.register("fullName")} />
            {form.formState.errors.fullName ? <small role="alert">{form.formState.errors.fullName.message}</small> : null}

            <label htmlFor="account-phone">Телефон</label>
            <input aria-invalid={Boolean(form.formState.errors.phone)} autoComplete="tel" id="account-phone" placeholder="+1 555 123 4567" type="tel" {...form.register("phone")} />
            {form.formState.errors.phone ? <small role="alert">{form.formState.errors.phone.message}</small> : null}

            <button className={styles.saveButton} disabled={saveProfile.isPending || !form.formState.isDirty} type="submit">
              {saveProfile.isPending ? "Сохраняем…" : "Сохранить данные"} <span aria-hidden="true">↗</span>
            </button>
            {feedback === "saved" ? <p className={styles.success} role="status">Данные сохранены.</p> : null}
            {feedback === "error" ? <p className={styles.error} role="alert">{sessionExpired(saveProfile.error) ? <>Сессия завершилась. <Link href="/login">Войти снова</Link></> : "Не удалось сохранить данные. Попробуйте ещё раз."}</p> : null}
          </form>
          <div className={styles.emailField}><span>Электронная почта</span><p>{profileQuery.data.email}</p></div>
          <details className={styles.emailChange}>
            <summary>Изменить почту</summary>
            <AccountEmailChangeForm email={profileQuery.data.email} />
          </details>
          <div className={styles.profileLinks}>
            <Link href="/account/update-password">Изменить пароль</Link>
            <LogoutButton />
          </div>
        </section>
      </div>
      </div>
    </section>
  );
}
