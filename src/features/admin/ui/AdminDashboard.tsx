"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { OrderHistoryFilterBar } from "@/shared/ui/OrderHistoryFilters";
import { useOrderHistoryLocation } from "@/shared/lib/use-order-history-location";

import { getStorageImageUrl } from "@/features/catalog/api/storage-image-url";
import { formatPrice } from "@/features/catalog/model/mock-products";
import { AdminNavigation, type AdminSection } from "./AdminNavigation";
import { StorefrontEditor } from "./StorefrontEditor";

import styles from "./AdminDashboard.module.scss";

const variantSchema = z.object({
  id: z.uuid(), sku: z.string(), color: z.string(), size: z.string(), stock: z.number(),
  priceMinor: z.number().nullable(), isActive: z.boolean(),
});
const imageSchema = z.object({
  id: z.uuid(), color: z.string().nullable(), localPath: z.string().nullable(),
  storageKey: z.string().nullable(), altText: z.string(), sortOrder: z.number(),
});
const productSchema = z.object({
  id: z.uuid(), slug: z.string(), name: z.string(), description: z.string(), category: z.string(),
  composition: z.string().nullable(), careInstructions: z.string().nullable(),
  priceMinor: z.number(), status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
  variants: z.array(variantSchema), images: z.array(imageSchema),
});
const productsSchema = z.object({ items: z.array(productSchema), total: z.number(), page: z.number() });
const orderSchema = z.object({
  id: z.uuid(), number: z.number(), status: z.enum(["PENDING_PAYMENT", "PAID", "PROCESSING", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED", "REFUNDED"]),
  cancelReason: z.string().nullable().optional(),
  totalMinor: z.number(), createdAt: z.string(), contactName: z.string(), contactEmail: z.string(), contactPhone: z.string(),
  items: z.array(z.object({ productName: z.string(), color: z.string(), size: z.string(), quantity: z.number() })),
  payments: z.array(z.object({ status: z.string(), provider: z.string().optional() })),
});
const ordersSchema = z.object({ items: z.array(orderSchema), total: z.number(), page: z.number() });
const overviewSchema = z.object({
  products: z.number(), published: z.number(), drafts: z.number(), archived: z.number(),
  orders: z.number(), paidOrders: z.number(), processingOrders: z.number(),
});

type AdminProduct = z.infer<typeof productSchema>;
type AdminVariant = z.infer<typeof variantSchema>;
type AdminImage = z.infer<typeof imageSchema>;
type AdminOrder = z.infer<typeof orderSchema>;

const newProductSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(5000),
  category: z.enum(["T-shirts", "Hoodies", "Shirts", "Trousers", "Outerwear", "Accessories"]),
  price: z.string().regex(/^\d+(?:\.\d{1,2})?$/).refine((value) => toMinorUnits(value) > 0 && toMinorUnits(value) <= 2_147_483_647),
  sku: z.string().trim().min(2).max(100),
  color: z.string().trim().min(1).max(80),
  size: z.string().trim().min(1).max(30),
  stock: z.string().regex(/^\d+$/).refine((value) => Number(value) <= 1_000_000),
});
type NewProductFields = z.infer<typeof newProductSchema>;

const orderLabels: Record<AdminOrder["status"], string> = {
  PENDING_PAYMENT: "Ожидает оплаты", PAID: "В обработке", PROCESSING: "Собираем заказ",
  READY_FOR_PICKUP: "Готов к выдаче", COMPLETED: "Выдан", CANCELLED: "Отменён", REFUNDED: "Возврат",
};
const productStatusLabels: Record<AdminProduct["status"], string> = {
  DRAFT: "Черновик", PUBLISHED: "Опубликован", ARCHIVED: "Архив",
};

function toMinorUnits(value: string): number {
  const [dollars, cents = ""] = value.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

async function adminFetch(path: string, method = "GET", body?: unknown): Promise<unknown> {
  const response = await fetch(path, {
    method, credentials: "same-origin", cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json() as unknown;
  if (!response.ok) {
    const error = z.object({ message: z.string() }).safeParse(data);
    throw new Error(error.success ? error.data.message : "Не удалось выполнить действие.");
  }
  return data;
}

function useAdminAction(onMessage: (message: string) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ path, method, body }: { path: string; method: string; body?: unknown }) => adminFetch(path, method, body),
    onSuccess: async (_result, variables) => {
      onMessage(variables.method === "DELETE" && variables.path.startsWith("/api/admin/products/")
        ? "Черновик удалён. Фотографии поставлены в очередь очистки." :
        variables.method === "DELETE" && variables.path.startsWith("/api/admin/orders/")
          ? "Заказ отменён. Если оплата была реальной, оформите возврат у платёжного провайдера." : "Изменения сохранены.");
      await Promise.all([client.invalidateQueries({ queryKey: ["admin-products"] }), client.invalidateQueries({ queryKey: ["admin-orders"] })]);
      await client.invalidateQueries({ queryKey: ["admin-overview"] });
      await client.invalidateQueries({ queryKey: ["admin-recent-orders"] });
    },
    onError: (error: Error) => onMessage(error.message),
  });
}

export function AdminDashboard() {
  const [tab, setTab] = useState<AdminSection>("products");
  const [productPage, setProductPage] = useState(1);
  const { page: orderPage, filters: orderDateFilters, ready: orderLocationReady, setPage: setOrderPage, setFilters: setOrderDateFilters } = useOrderHistoryLocation(true);
  const [orderNumberDraft, setOrderNumberDraft] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [orderStatus, setOrderStatus] = useState<AdminOrder["status"] | "ALL">("ALL");
  const [searchDraft, setSearchDraft] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productStatus, setProductStatus] = useState<AdminProduct["status"] | "ALL">("ALL");
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      const section = params.get("tab");
      setTab(section === "overview" || section === "orders" || section === "store" ? section : "products");
      const number = params.get("number") ?? "";
      setOrderNumber(/^\d+$/.test(number) ? number : "");
      setOrderNumberDraft(/^\d+$/.test(number) ? number : "");
      const status = params.get("status");
      setOrderStatus(orderSchema.shape.status.safeParse(status).success ? status as AdminOrder["status"] : "ALL");
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const updateOrderSearch = (changes: { number?: string; status?: AdminOrder["status"] | "ALL" }) => {
    const params = new URLSearchParams(window.location.search);
    params.set("tab", "orders");
    params.delete("page");
    if (changes.number !== undefined) {
      if (changes.number) params.set("number", changes.number); else params.delete("number");
    }
    if (changes.status !== undefined) {
      if (changes.status !== "ALL") params.set("status", changes.status); else params.delete("status");
    }
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const overview = useQuery({
    queryKey: ["admin-overview"],
    queryFn: async () => overviewSchema.parse(await adminFetch("/api/admin/overview")),
  });
  const products = useQuery({
    queryKey: ["admin-products", productPage, productQuery, productStatus],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(productPage) });
      if (productQuery) params.set("q", productQuery);
      if (productStatus !== "ALL") params.set("status", productStatus);
      return productsSchema.parse(await adminFetch(`/api/admin/products?${params}`));
    },
    enabled: tab === "products",
  });
  const orders = useQuery({
    queryKey: ["admin-orders", orderPage, orderNumber, orderStatus, orderDateFilters.from, orderDateFilters.to, orderDateFilters.sort],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(orderPage) });
      if (orderNumber) params.set("number", orderNumber);
      if (orderStatus !== "ALL") params.set("status", orderStatus);
      if (orderDateFilters.from) params.set("from", orderDateFilters.from);
      if (orderDateFilters.to) params.set("to", orderDateFilters.to);
      if (orderDateFilters.sort === "oldest") params.set("sort", "oldest");
      return ordersSchema.parse(await adminFetch(`/api/admin/orders?${params}`));
    },
    enabled: tab === "orders" && orderLocationReady,
  });
  const recentOrders = useQuery({
    queryKey: ["admin-recent-orders"],
    queryFn: async () => ordersSchema.parse(await adminFetch("/api/admin/orders?page=1")),
    enabled: tab === "overview",
  });
  const action = useAdminAction(setMessage);
  const selectSection = (section: AdminSection) => {
    setMessage(""); setTab(section);
    const params = new URLSearchParams(window.location.search);
    if (section === "products") params.delete("tab"); else params.set("tab", section);
    const search = params.toString();
    window.history.pushState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}`);
  };
  const productFilters: { value: AdminProduct["status"] | "ALL"; label: string }[] = [
    { value: "ALL", label: "Все" }, { value: "PUBLISHED", label: "Опубликованы" },
    { value: "DRAFT", label: "Черновики" }, { value: "ARCHIVED", label: "Архив" },
  ];
  const orderFilters = [
    ["ALL", "Все заказы"], ["PAID", "В обработке"], ["PROCESSING", "Собираем"],
    ["READY_FOR_PICKUP", "Готовы к выдаче"], ["COMPLETED", "Выданы"], ["PENDING_PAYMENT", "Ожидают оплаты"],
    ["CANCELLED", "Отменены"], ["REFUNDED", "Возвраты"],
  ] as const;

  return (
    <div className={styles.workspace}>
      <AdminNavigation active={tab} onSelect={selectSection} />
      <section aria-labelledby="admin-title" className={styles.page}>
      <div className={styles.topline}><strong>УПРАВЛЕНИЕ МАГАЗИНОМ</strong><Link href="/">Открыть витрину ↗</Link></div>
      <div className={styles.workspaceHeader}>
        <div><h1 id="admin-title">{tab === "products" ? newProductOpen ? "НОВЫЙ ТОВАР" : "ТОВАРЫ" : tab === "orders" ? "ЗАКАЗЫ" : tab === "store" ? "МАГАЗИН" : "ОБЗОР"}</h1>
          <p>{tab === "products" ? newProductOpen ? "Сохрани черновик, затем добавь остальные цвета и размеры." : "Каталог, варианты и остатки" : tab === "orders" ? "Обработка заказов магазина" : tab === "store" ? "Как покупатели видят AQVERINE" : "Всё важное в одном месте"}</p></div>
        {tab === "products" && !newProductOpen ? <button className={styles.primaryButton} onClick={() => setNewProductOpen(true)} type="button">+ Новый товар</button> : null}
      </div>
      {newProductOpen && tab === "products" ? null : <div aria-label="Сводка магазина" className={styles.metrics}>
        <div><span>{tab === "orders" ? "НОВЫЕ" : "ТОВАРЫ"}</span><strong>{overview.data ? tab === "orders" ? overview.data.paidOrders : overview.data.products : "—"}</strong></div>
        <div><span>{tab === "orders" ? "В РАБОТЕ" : "ЧЕРНОВИКИ"}</span><strong>{overview.data ? tab === "orders" ? overview.data.processingOrders : overview.data.drafts : "—"}</strong></div>
        <div><span>{tab === "orders" ? "ВСЕГО ЗАКАЗОВ" : "ЗАКАЗЫ В РАБОТЕ"}</span><strong>{overview.data ? tab === "orders" ? overview.data.orders : overview.data.processingOrders : "—"}</strong></div>
      </div>}
      {overview.isError ? <p className={styles.state} role="alert">Не удалось загрузить сводку. <button onClick={() => void overview.refetch()} type="button">Повторить</button></p> : null}
      {message ? <p className={styles.notice} role="status">{message}</p> : null}

      {tab === "products" ? (
        <div aria-label="Товары" id="admin-panel-products" role="tabpanel">
          {newProductOpen ? <NewProductForm onClose={() => setNewProductOpen(false)} onCreated={(slug, photoError) => {
            setMessage(photoError ? `Черновик создан, но фотография не загрузилась: ${photoError}` : "Черновик товара создан. Можно добавить другие цвета и размеры.");
            setProductStatus("ALL"); setProductPage(1); setSearchDraft(slug); setProductQuery(slug); setNewProductOpen(false);
          }} /> : <>
          <form className={styles.productToolbar} onSubmit={(event) => { event.preventDefault(); setProductPage(1); setProductQuery(searchDraft.trim()); }} role="search">
            <label><span className={styles.visuallyHidden}>Найти товар или SKU</span><input onChange={(event) => setSearchDraft(event.target.value)} placeholder="Найти товар или SKU" type="search" value={searchDraft} /></label>
            <button type="submit">Найти</button>
            <div aria-label="Статус товара" className={styles.filterTabs}>
              {productFilters.map((filter) => <button aria-pressed={productStatus === filter.value} key={filter.value} onClick={() => { setProductStatus(filter.value); setProductPage(1); }} type="button">{filter.label}</button>)}
            </div>
          </form>
          {products.isPending ? <p className={styles.state} role="status">Загружаем товары…</p> :
            products.isError ? <p className={styles.state} role="alert">Не удалось загрузить товары. <button onClick={() => void products.refetch()} type="button">Повторить</button></p> :
              products.data.items.length === 0 ? <p className={styles.state}>{productQuery || productStatus !== "ALL" ? "По этим условиям товаров нет. Измени поиск или фильтр." : "Товаров пока нет. Создай первый черновик выше."}</p> :
                <div className={styles.productList}><div aria-hidden="true" className={styles.productListHeader}><span>ТОВАР</span><span>СТАТУС</span><span>ВАРИАНТЫ</span><span>ОСТАТОК</span><span>ЦЕНА</span><span /></div>{products.data.items.map((product) => (
                  <ProductEditor action={action} key={product.id} product={product} />
                ))}</div>}
          {products.data && products.data.total > 25 ? <Pagination onChange={setProductPage} page={productPage} total={products.data.total} /> : null}
          </>}
        </div>
      ) : tab === "orders" ? (
        <div aria-label="Заказы" id="admin-panel-orders" role="tabpanel">
          <form className={styles.orderToolbar} onSubmit={(event) => { event.preventDefault(); updateOrderSearch({ number: orderNumberDraft.replace(/\D/g, "") }); }} role="search">
            <label><span className={styles.visuallyHidden}>Номер заказа</span><input inputMode="numeric" name="order-number" onChange={(event) => setOrderNumberDraft(event.target.value)} placeholder="Номер заказа" type="search" value={orderNumberDraft} /></label>
            <button type="submit">Найти</button>
            <label className={styles.mobileOrderSelect}>Статус<select name="order-status" onChange={(event) => updateOrderSearch({ status: orderFilters.find(([value]) => value === event.target.value)?.[0] ?? "ALL" })} value={orderStatus}>{orderFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </form>
          <OrderHistoryFilterBar onChange={setOrderDateFilters} total={orders.data?.total} value={orderDateFilters} />
          {orders.isPending ? <p className={styles.state} role="status">Загружаем заказы…</p> :
            orders.isError ? <p className={styles.state} role="alert">Не удалось загрузить заказы. <button onClick={() => void orders.refetch()} type="button">Повторить</button></p> :
              orders.data.items.length === 0 ? <p className={styles.state}>{orderNumber || orderStatus !== "ALL" || orderDateFilters.from || orderDateFilters.to ? "Заказов по выбранным условиям нет." : "Заказов пока нет."}</p> :
                <div className={styles.orderList}>{orders.data.items.map((order) => <OrderCard action={action} key={order.id} order={order} />)}</div>}
          {orders.data && orders.data.total > 25 ? <Pagination onChange={setOrderPage} page={orderPage} total={orders.data.total} /> : null}
        </div>
      ) : null}
      {tab === "overview" ? <div id="admin-panel-overview" role="tabpanel"><div className={styles.overviewActions}>
        <button onClick={() => selectSection("products")} type="button"><strong>Каталог товаров</strong><span>Редактировать карточки, цены и остатки ↗</span></button>
        <button onClick={() => selectSection("orders")} type="button"><strong>Заказы</strong><span>Посмотреть оплаченные и активные заказы ↗</span></button>
        <button onClick={() => selectSection("store")} type="button"><strong>Витрина</strong><span>Посмотреть сайт и материалы главной ↗</span></button>
      </div><section className={styles.recentOrders}>
        <div className={styles.recentHeading}><div><span className={styles.eyebrow}>СЕЙЧАС В МАГАЗИНЕ</span><h2>Последние заказы</h2></div><button onClick={() => selectSection("orders")} type="button">Все заказы ↗</button></div>
        {recentOrders.isPending ? <p className={styles.state} role="status">Загружаем последние заказы…</p> : recentOrders.isError ? <p className={styles.state} role="alert">Не удалось загрузить заказы. <button onClick={() => void recentOrders.refetch()} type="button">Повторить</button></p> : recentOrders.data.items.length ?
          <div className={styles.recentList}>{recentOrders.data.items.slice(0, 5).map((order) => <div key={order.id}><strong>#{order.number}</strong><span>{new Date(order.createdAt).toLocaleDateString("ru-RU")}</span><b>{orderLabels[order.status]}</b><strong>{formatPrice(order.totalMinor)}</strong></div>)}</div> :
          <p className={styles.state}>Заказов пока нет. Новые заказы появятся здесь после оформления.</p>}
      </section></div> : null}
      {tab === "store" ? <div id="admin-panel-store" role="tabpanel"><StorefrontEditor /></div> : null}
      </section>
    </div>
  );
}

function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  return <div className={styles.pagination}>
    <button disabled={page <= 1} onClick={() => onChange(page - 1)} type="button">← Назад</button>
    <span>Страница {page} из {Math.ceil(total / 25)}</span>
    <button disabled={page * 25 >= total} onClick={() => onChange(page + 1)} type="button">Дальше →</button>
  </div>;
}

function NewProductForm({ onClose, onCreated }: { onClose: () => void; onCreated: (slug: string, photoError: string) => void }) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const form = useForm<NewProductFields>({
    resolver: zodResolver(newProductSchema),
    defaultValues: { category: "T-shirts", price: "", stock: "0", size: "M" },
  });
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const name = useWatch({ control: form.control, name: "name" })?.trim() || "Название товара";
  const price = useWatch({ control: form.control, name: "price" }) ?? "";
  const previewPrice = /^\d+(?:\.\d{1,2})?$/.test(price) ? formatPrice(toMinorUnits(price)) : "$—";
  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setPhotoError("Выбери JPEG, PNG или WebP до 5 МБ.");
      return;
    }
    setPhotoError("");
    setPhoto(file);
    setPreviewUrl(URL.createObjectURL(file));
  };
  const submit = form.handleSubmit(async (values) => {
    setError("");
    try {
      const created = z.object({ id: z.uuid() }).parse(await adminFetch("/api/admin/products", "POST", {
        slug: values.slug, name: values.name, description: values.description,
        category: values.category, priceMinor: toMinorUnits(values.price),
        variants: [{ sku: values.sku, color: values.color, size: values.size, stock: Number(values.stock) }],
      }));
      let uploadError = "";
      if (photo) {
        const upload = new FormData();
        upload.set("file", photo);
        upload.set("altText", `${values.name}, ${values.color}`);
        upload.set("color", values.color);
        upload.set("sortOrder", "0");
        try {
          const response = await fetch(`/api/admin/products/${created.id}/images`, {
            method: "POST", credentials: "same-origin", body: upload,
          });
          if (!response.ok) {
            const parsed = z.object({ message: z.string() }).safeParse(await response.json());
            throw new Error(parsed.success ? parsed.data.message : "Не удалось загрузить фотографию.");
          }
        } catch (caught) {
          uploadError = caught instanceof Error ? caught.message : "Не удалось загрузить фотографию.";
        }
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ["admin-products"] }),
        client.invalidateQueries({ queryKey: ["admin-overview"] }),
      ]);
      onCreated(values.slug, uploadError);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Не удалось создать товар.");
    }
  });
  return <form className={styles.creationLayout} method="post" noValidate onSubmit={(event) => { void submit(event); }}>
    <div className={styles.creationMain}>
      <section className={styles.creationSection}><h2>Основное</h2><div className={styles.formGrid}>
        <label>Название<input aria-invalid={Boolean(form.formState.errors.name)} placeholder="Например, футболка City" {...form.register("name")} />{form.formState.errors.name ? <small role="alert">Укажи название от 2 до 120 символов.</small> : null}</label>
        <label>Адрес товара (slug)<input aria-invalid={Boolean(form.formState.errors.slug)} placeholder="city-t-shirt" {...form.register("slug")} />{form.formState.errors.slug ? <small role="alert">Используй латинские буквы, цифры и дефисы.</small> : null}</label>
        <label>Категория<select {...form.register("category")}><option value="T-shirts">Футболки</option><option value="Hoodies">Худи</option><option value="Shirts">Рубашки</option><option value="Trousers">Брюки</option><option value="Outerwear">Верхняя одежда</option><option value="Accessories">Аксессуары</option></select></label>
        <label>Цена, $<input aria-invalid={Boolean(form.formState.errors.price)} inputMode="decimal" placeholder="29.00" {...form.register("price")} />{form.formState.errors.price ? <small role="alert">Укажи цену в долларах, например 29.00.</small> : null}</label>
        <label className={styles.wide}>Описание<textarea aria-invalid={Boolean(form.formState.errors.description)} rows={4} {...form.register("description")} />{form.formState.errors.description ? <small role="alert">Добавь описание от 10 символов.</small> : null}</label>
      </div></section>
      <section className={styles.creationSection}><h2>Первый цвет и размер</h2><p>Каждая комбинация цвета и размера имеет собственный остаток. Остальные добавишь после сохранения.</p><div className={styles.formGrid}>
        <label>Артикул (SKU)<input aria-invalid={Boolean(form.formState.errors.sku)} {...form.register("sku")} /></label>
        <label>Цвет<input aria-invalid={Boolean(form.formState.errors.color)} placeholder="Белый" {...form.register("color")} /></label>
        <label>Размер<input aria-invalid={Boolean(form.formState.errors.size)} placeholder="M" {...form.register("size")} /></label>
        <label>Остаток<input aria-invalid={Boolean(form.formState.errors.stock)} inputMode="numeric" {...form.register("stock")} /></label>
        {Object.values(form.formState.errors).some(Boolean) ? <p className={styles.wide} role="alert">Проверь обязательные поля товара и первого цвета с размером.</p> : null}
      </div></section>
    </div>
    <aside className={styles.creationAside}><h2>Фотография и предпросмотр</h2>
      <div className={styles.previewPhoto}>{previewUrl ? <Image alt={`Предпросмотр: ${name}`} fill sizes="(max-width: 900px) 100vw, 360px" src={previewUrl} unoptimized /> : <span>Фото товара появится здесь</span>}</div>
      <label className={styles.photoSelect}>Выбрать фото<input accept="image/jpeg,image/png,image/webp" onChange={(event) => { choosePhoto(event.target.files?.[0]); }} type="file" /></label>
      {photoError ? <p role="alert">{photoError}</p> : null}
      <div className={styles.previewCard}><strong>{name}</strong><span>{previewPrice}</span></div>
      <p>Фотография загрузится после сохранения черновика. Для публикации товару нужны фото и активный цвет с размером.</p>
    </aside>
    <div className={styles.creationFooter}>
      {error ? <p role="alert">{error}</p> : null}
      <button className={styles.textButton} onClick={onClose} type="button">Отменить</button>
      <button className={styles.primaryButton} disabled={form.formState.isSubmitting} type="submit">{form.formState.isSubmitting ? "Сохраняем…" : "Сохранить черновик"}</button>
    </div>
  </form>;
}

function ProductEditor({ product, action }: { product: AdminProduct; action: ReturnType<typeof useAdminAction> }) {
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description);
  const [category, setCategory] = useState(product.category);
  const [composition, setComposition] = useState(product.composition ?? "");
  const [careInstructions, setCareInstructions] = useState(product.careInstructions ?? "");
  const [price, setPrice] = useState((product.priceMinor / 100).toFixed(2));
  const [sku, setSku] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [stock, setStock] = useState("0");
  const [variantPrice, setVariantPrice] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [altText, setAltText] = useState(product.name);
  const [photoColor, setPhotoColor] = useState("");
  const client = useQueryClient();
  const saveProduct = () => action.mutate({ path: `/api/admin/products/${product.id}`, method: "PATCH", body: {
    name, description, category, composition: composition || null, careInstructions: careInstructions || null,
    priceMinor: toMinorUnits(price),
  } });
  const addVariant = () => {
    action.mutate({ path: `/api/admin/products/${product.id}/variants`, method: "POST", body: {
      sku, color, size, stock: Number(stock), priceMinor: variantPrice ? toMinorUnits(variantPrice) : null,
    } });
    setSku(""); setColor(""); setSize(""); setStock("0"); setVariantPrice("");
  };
  const uploadPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError("");
    const form = new FormData();
    form.set("file", file);
    form.set("altText", altText);
    form.set("color", photoColor);
    form.set("sortOrder", String(product.images.length));
    try {
      const response = await fetch(`/api/admin/products/${product.id}/images`, { method: "POST", credentials: "same-origin", body: form });
      if (!response.ok) {
        const raw = await response.json() as unknown;
        const parsed = z.object({ message: z.string() }).safeParse(raw);
        throw new Error(parsed.success ? parsed.data.message : "Не удалось загрузить фотографию.");
      }
      await client.invalidateQueries({ queryKey: ["admin-products"] });
    } catch (caught) {
      setPhotoError(caught instanceof Error ? caught.message : "Не удалось загрузить фотографию.");
    }
  };
  return <article className={styles.productCard}>
    <div className={styles.productSummary}>
      <div className={styles.productThumb}>
        {product.images[0] ? <Image alt="" fill sizes="80px" src={product.images[0].localPath ?? getStorageImageUrl(product.images[0].storageKey) ?? "/images/products/essential-t-shirt.png"} /> : <span>Без фото</span>}
      </div>
      <div className={styles.productName}><h3>{product.name}</h3><span>{product.variants[0]?.sku ?? product.slug}</span></div>
      <span className={styles.statusPill} data-status={product.status}>{productStatusLabels[product.status]}</span>
      <span className={styles.productNumber}>{product.variants.length} {product.variants.length === 1 ? "вариант" : "вариантов"}</span>
      <span className={styles.productNumber}>{product.variants.reduce((total, variant) => total + variant.stock, 0)} шт.</span>
      <strong className={styles.productPrice}>{formatPrice(product.priceMinor)}</strong>
      <span className={styles.mobileMeta}>{productStatusLabels[product.status]} · {product.variants.reduce((total, variant) => total + variant.stock, 0)} шт. · {formatPrice(product.priceMinor)}</span>
      <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)} type="button">{expanded ? "Свернуть ↑" : "Изменить ↗"}</button>
    </div>
    {expanded ? <div className={styles.details}>
      <div className={styles.formGrid}>
        <label>Название<input onChange={(event) => setName(event.target.value)} value={name} /></label>
        <label>Цена, $<input inputMode="decimal" onChange={(event) => setPrice(event.target.value)} value={price} /></label>
        <label>Категория<select onChange={(event) => setCategory(event.target.value)} value={category}><option value="T-shirts">Футболки</option><option value="Hoodies">Худи</option><option value="Shirts">Рубашки</option><option value="Trousers">Брюки</option><option value="Outerwear">Верхняя одежда</option><option value="Accessories">Аксессуары</option></select></label>
        <label>Состав<input onChange={(event) => setComposition(event.target.value)} value={composition} /></label>
        <label className={styles.wide}>Описание<textarea onChange={(event) => setDescription(event.target.value)} rows={3} value={description} /></label>
        <label className={styles.wide}>Уход<input onChange={(event) => setCareInstructions(event.target.value)} value={careInstructions} /></label>
        <div className={styles.editorActions}>
        <button className={styles.editorSave} disabled={action.isPending} onClick={saveProduct} type="button">Сохранить товар</button>
        {product.status === "PUBLISHED" ? <button disabled={action.isPending} onClick={() => action.mutate({ path: `/api/admin/products/${product.id}`, method: "PATCH", body: { status: "DRAFT" } })} type="button">Скрыть с витрины</button> :
          product.status === "ARCHIVED" ? <button disabled={action.isPending} onClick={() => action.mutate({ path: `/api/admin/products/${product.id}`, method: "PATCH", body: { status: "DRAFT" } })} type="button">Вернуть из архива</button> :
            <button disabled={action.isPending} onClick={() => action.mutate({ path: `/api/admin/products/${product.id}`, method: "PATCH", body: { status: "PUBLISHED" } })} type="button">Опубликовать</button>}
        {product.status !== "ARCHIVED" ? <button disabled={action.isPending} onClick={() => {
          if (window.confirm("Архивировать товар? Он исчезнет из каталога, старые заказы сохранятся.")) {
            action.mutate({ path: `/api/admin/products/${product.id}`, method: "PATCH", body: { status: "ARCHIVED" } });
          }
        }} type="button">Архивировать</button> : null}
        {product.status === "DRAFT" ? <button className={styles.dangerButton} disabled={action.isPending} onClick={() => {
          if (window.confirm(`Удалить черновик «${product.name}» навсегда? Если товар уже добавлен в корзину или заказ, удаление будет отклонено.`)) {
            action.mutate({ path: `/api/admin/products/${product.id}`, method: "DELETE" });
          }
        }} type="button">Удалить черновик</button> : null}
        </div>
      </div>
      <div className={styles.subsection}><h4>Варианты и остатки</h4>
        <div className={styles.variantList}>{product.variants.map((variant) => <VariantEditor action={action} key={variant.id} variant={variant} />)}</div>
        <div className={styles.inlineForm}>
          <input aria-label="SKU нового варианта" onChange={(event) => setSku(event.target.value)} placeholder="SKU" value={sku} />
          <input aria-label="Цвет нового варианта" onChange={(event) => setColor(event.target.value)} placeholder="Цвет" value={color} />
          <input aria-label="Размер нового варианта" onChange={(event) => setSize(event.target.value)} placeholder="Размер" value={size} />
          <input aria-label="Остаток нового варианта" inputMode="numeric" onChange={(event) => setStock(event.target.value)} value={stock} />
          <input aria-label="Цена нового варианта в долларах" inputMode="decimal" onChange={(event) => setVariantPrice(event.target.value)} placeholder="Цена $, если отличается" value={variantPrice} />
          <button disabled={action.isPending || !sku || !color || !size} onClick={addVariant} type="button">Добавить вариант</button>
        </div>
      </div>
      <div className={styles.subsection}><h4>Фотографии</h4>
        <div className={styles.imageList}>{product.images.map((image) => <ImageEditor action={action} image={image} key={image.id} />)}</div>
        <div className={styles.inlineForm}>
          <label>Фото JPEG, PNG или WebP<input accept="image/jpeg,image/png,image/webp" onChange={(event) => { void uploadPhoto(event.target.files?.[0]); event.target.value = ""; }} type="file" /></label>
          <input aria-label="Описание фото" onChange={(event) => setAltText(event.target.value)} placeholder="Описание фото" value={altText} />
          <input aria-label="Цвет на фото" onChange={(event) => setPhotoColor(event.target.value)} placeholder="Цвет (необязательно)" value={photoColor} />
        </div>
        {photoError ? <p role="alert">{photoError}</p> : null}
      </div>
      <Link href={`/products/${product.slug}`}>Открыть карточку товара ↗</Link>
    </div> : null}
  </article>;
}

function VariantEditor({ variant, action }: { variant: AdminVariant; action: ReturnType<typeof useAdminAction> }) {
  const [stock, setStock] = useState(String(variant.stock));
  const [price, setPrice] = useState(variant.priceMinor === null ? "" : (variant.priceMinor / 100).toFixed(2));
  return <div className={styles.variant}>
    <div><strong>{variant.color} / {variant.size}</strong><small>{variant.sku}</small></div>
    <label>Остаток<input aria-label={`Остаток ${variant.sku}`} inputMode="numeric" onChange={(event) => setStock(event.target.value)} value={stock} /></label>
    <label>Цена, $<input aria-label={`Цена ${variant.sku}`} inputMode="decimal" onChange={(event) => setPrice(event.target.value)} placeholder="Базовая" value={price} /></label>
    <button disabled={action.isPending || !/^\d+$/.test(stock) || Boolean(price && !/^\d+(?:\.\d{1,2})?$/.test(price))} onClick={() => action.mutate({ path: `/api/admin/variants/${variant.id}`, method: "PATCH", body: { stock: Number(stock), priceMinor: price ? toMinorUnits(price) : null } })} type="button">Сохранить</button>
    <button disabled={action.isPending} onClick={() => action.mutate({ path: `/api/admin/variants/${variant.id}`, method: "PATCH", body: { isActive: !variant.isActive } })} type="button">{variant.isActive ? "Скрыть" : "Включить"}</button>
  </div>;
}

function ImageEditor({ image, action }: { image: AdminImage; action: ReturnType<typeof useAdminAction> }) {
  const [order, setOrder] = useState(String(image.sortOrder));
  const src = image.localPath ?? getStorageImageUrl(image.storageKey);
  return <div className={styles.imageRow}>
    <div className={styles.productThumb}>{src ? <Image alt={image.altText} fill sizes="80px" src={src} /> : <span>NO PHOTO</span>}</div>
    <span>{image.color ?? "Все цвета"}<small>{image.altText}</small></span>
    <label>Порядок<input aria-label={`Порядок фото ${image.altText}`} inputMode="numeric" onChange={(event) => setOrder(event.target.value)} value={order} /></label>
    <button disabled={action.isPending || !/^\d+$/.test(order)} onClick={() => action.mutate({ path: `/api/admin/images/${image.id}`, method: "PATCH", body: { sortOrder: Number(order) } })} type="button">Сохранить</button>
    <button disabled={action.isPending} onClick={() => {
      if (window.confirm("Удалить фотографию товара?")) action.mutate({ path: `/api/admin/images/${image.id}`, method: "DELETE" });
    }} type="button">Удалить</button>
  </div>;
}

function OrderCard({ order, action }: { order: AdminOrder; action: ReturnType<typeof useAdminAction> }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const accepted = order.status === "PROCESSING" || order.status === "READY_FOR_PICKUP";
  const paymentLabels: Record<string, string> = { PENDING: "Ожидается", PAID: "Оплачен", FAILED: "Ошибка", CANCELLED: "Отменён", REFUNDED: "Возврат" };
  const demo = order.payments[0]?.provider === "demo";
  const demoPending = demo && order.status === "PENDING_PAYMENT" && order.payments[0]?.status === "PENDING";
  const step = order.status === "PAID" ? 1 : order.status === "PROCESSING" ? 2 :
    order.status === "READY_FOR_PICKUP" ? 3 : order.status === "COMPLETED" ? 4 : 0;
  return <article className={styles.orderCard}>
    <div className={styles.orderTop}><div><span className={styles.eyebrow}>ЗАКАЗ #{order.number} · {new Date(order.createdAt).toLocaleDateString("ru-RU")}</span><h3>{demoPending ? "Ожидает подтверждения" : orderLabels[order.status]}</h3></div><strong>{formatPrice(order.totalMinor)}</strong></div>
    <div className={styles.orderProgress} aria-label="Этапы заказа">
      {["В обработке", "Собираем заказ", "Готов к выдаче", "Выдан"].map((label, index) => <span className={index < step ? styles.orderStepDone : ""} key={label}>{label}</span>)}
    </div>
    <div className={styles.orderDetails}>
      <div><span className={styles.orderDetailLabel}>ПОКУПАТЕЛЬ</span><strong>{order.contactName}</strong><span>{order.contactEmail}</span><span>{order.contactPhone}</span></div>
      <div><span className={styles.orderDetailLabel}>СОСТАВ ЗАКАЗА</span><ul>{order.items.map((item, index) => <li key={`${item.productName}-${index}`}>{item.productName} · {item.color} / {item.size} × {item.quantity}</li>)}</ul></div>
      <div><span className={styles.orderDetailLabel}>{demo ? "ДЕМО-ЗАКАЗ" : "ОПЛАТА"}</span><strong>{demo ? order.payments[0]?.status === "PAID" ? "Подтверждён администратором" : demoPending ? "Ожидает решения" : "Отклонён" : paymentLabels[order.payments[0]?.status ?? ""] ?? "Нет данных"}</strong><span>{demo ? "Деньги не списываются. Решение проводится через подписанный webhook." : "Статус подтверждает платёжный webhook"}</span></div>
    </div>
    {order.status === "CANCELLED" && order.payments[0]?.status === "PAID" && !demo ? <p className={styles.refundNotice}>Оплата подтверждена. Возврат ещё не подтверждён провайдером.</p> : null}
    {order.cancelReason ? <p className={styles.refundNotice}>Причина отмены: {order.cancelReason}</p> : null}
    {demoPending ? <div className={styles.orderActions}>
      <button className={styles.primaryButton} disabled={action.isPending} onClick={() => {
        if (window.confirm(`Подтвердить демо-заказ №${order.number}? Деньги не списывались.`)) {
          action.mutate({ path: `/api/admin/orders/${order.id}/demo-payment`, method: "POST", body: { outcome: "paid" } });
        }
      }} type="button">Подтвердить заказ ↗</button>
      <button className={styles.cancelButton} disabled={action.isPending} onClick={() => {
        if (window.confirm(`Отклонить демо-заказ №${order.number}? Остаток будет возвращён.`)) {
          action.mutate({ path: `/api/admin/orders/${order.id}/demo-payment`, method: "POST", body: { outcome: "failed" } });
        }
      }} type="button">Отклонить</button>
    </div> : null}
    {order.status === "PAID" || accepted ? <div className={styles.orderActions}>
      {!cancelOpen ? <button className={styles.primaryButton} disabled={action.isPending} onClick={() => action.mutate({ path: `/api/admin/orders/${order.id}`, method: "PATCH", body: { status: order.status === "PAID" ? "PROCESSING" : order.status === "PROCESSING" ? "READY_FOR_PICKUP" : "COMPLETED" } })} type="button">{order.status === "PAID" ? "Начать сборку · принять заказ ↗" : order.status === "PROCESSING" ? "Готов к выдаче ↗" : "Отметить выданным ↗"}</button> : null}
      <button className={styles.cancelButton} disabled={action.isPending} onClick={() => { setCancelOpen((value) => !value); setCancelError(""); }} type="button">{cancelOpen ? "Закрыть отмену" : "Отменить заказ"}</button>
    </div> : null}
    {cancelOpen && (order.status === "PAID" || accepted) ? <div className={styles.cancelPanel}>
      <strong>Отмена заказа №{order.number}</strong>
      <p>{accepted ? "Заказ уже принят. Укажите причину для покупателя." : "Заказ ещё не принят. Причину можно не указывать."} {demo ? "Деньги не списывались." : "Возврат оплаты оформляется отдельно и будет отмечен только после подтверждения провайдера."}</p>
      <label htmlFor={`cancel-reason-${order.id}`}>Причина отмены {accepted ? "(обязательно, от 10 символов)" : "(необязательно, от 10 символов)"}</label>
      <textarea id={`cancel-reason-${order.id}`} maxLength={500} onChange={(event) => { setCancelReason(event.target.value); setCancelError(""); }} rows={3} value={cancelReason} />
      <button disabled={action.isPending || (cancelReason.trim().length > 0 && cancelReason.trim().length < 10) || (accepted && cancelReason.trim().length < 10)} onClick={() => action.mutate({ path: `/api/admin/orders/${order.id}`, method: "DELETE", body: { reason: cancelReason.trim() || undefined } }, {
        onSuccess: () => { setCancelOpen(false); setCancelReason(""); setCancelError(""); },
        onError: (error) => setCancelError(error.message === "Не удалось выполнить действие." ? "Не удалось отменить заказ. Обновите страницу и попробуйте снова." : error.message),
      })} type="button">{action.isPending ? "Отменяем…" : "Подтвердить отмену"}</button>
      {cancelError ? <p role="alert">{cancelError}</p> : null}
    </div> : null}
  </article>;
}
