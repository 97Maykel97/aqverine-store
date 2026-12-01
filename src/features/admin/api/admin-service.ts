import { OrderStatus, Prisma, ProductStatus } from "@/generated/prisma/client";

import type { AdminProductCreateInput, AdminProductUpdateInput, AdminVariantCreateInput, AdminVariantUpdateInput } from "@/features/admin/model/admin-input";
import { cleanupProductStorageImages, isProductStorageAvailable } from "@/features/admin/api/admin-storage";
import { getPrisma } from "@/shared/lib/prisma";
import { orderHistoryWhere } from "@/shared/lib/order-history";
import type { OrderHistoryFilters } from "@/shared/lib/order-history";

export class AdminDomainError extends Error {
  constructor(readonly code: "NOT_FOUND" | "PUBLISH_REQUIREMENTS" | "INVALID_TRANSITION" | "DELETE_REQUIRES_DRAFT" | "PRODUCT_IN_USE" | "STORAGE_UNAVAILABLE") {
    super(code);
  }
}

const productSelect = {
  id: true, slug: true, name: true, description: true, category: true, composition: true,
  careInstructions: true, priceMinor: true, currency: true, status: true, createdAt: true,
  variants: { orderBy: [{ color: "asc" }, { size: "asc" }], select: {
    id: true, sku: true, color: true, size: true, stock: true, priceMinor: true, isActive: true,
  } },
  images: { orderBy: [{ sortOrder: "asc" }], select: {
    id: true, color: true, localPath: true, storageKey: true, altText: true, sortOrder: true,
  } },
} satisfies Prisma.ProductSelect;

export interface AdminProductFilters {
  query?: string;
  status?: ProductStatus;
}

export async function listAdminProducts(page: number, limit: number, filters: AdminProductFilters = {}) {
  const prisma = getPrisma();
  const where: Prisma.ProductWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.query ? { OR: [
      { name: { contains: filters.query, mode: "insensitive" } },
      { slug: { contains: filters.query, mode: "insensitive" } },
      { variants: { some: { sku: { contains: filters.query, mode: "insensitive" } } } },
    ] } : {}),
  };
  const [items, total] = await prisma.$transaction([
    prisma.product.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit, select: productSelect }),
    prisma.product.count({ where }),
  ]);
  return { items, page, limit, total };
}

export async function getAdminOverview() {
  const prisma = getPrisma();
  const [products, published, drafts, archived, orders, paidOrders, processingOrders] = await prisma.$transaction([
    prisma.product.count(),
    prisma.product.count({ where: { status: ProductStatus.PUBLISHED } }),
    prisma.product.count({ where: { status: ProductStatus.DRAFT } }),
    prisma.product.count({ where: { status: ProductStatus.ARCHIVED } }),
    prisma.order.count(),
    prisma.order.count({ where: { status: OrderStatus.PAID } }),
    prisma.order.count({ where: { status: { in: [OrderStatus.PROCESSING, OrderStatus.READY_FOR_PICKUP] } } }),
  ]);
  return { products, published, drafts, archived, orders, paidOrders, processingOrders };
}

export async function createAdminProduct(input: AdminProductCreateInput) {
  return getPrisma().product.create({
    data: {
      slug: input.slug,
      name: input.name,
      description: input.description,
      category: input.category,
      composition: input.composition ?? null,
      careInstructions: input.careInstructions ?? null,
      priceMinor: input.priceMinor,
      currency: "USD",
      status: ProductStatus.DRAFT,
      variants: { create: input.variants.map((variant) => ({
        sku: variant.sku, color: variant.color, size: variant.size,
        stock: variant.stock, priceMinor: variant.priceMinor ?? null,
      })) },
    },
    select: productSelect,
  });
}

export async function updateAdminProduct(productId: string, input: AdminProductUpdateInput) {
  return getPrisma().$transaction(async (transaction) => {
    const current = await transaction.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        variants: { where: { isActive: true }, select: { id: true } },
        images: { select: { id: true } },
      },
    });
    if (!current) throw new AdminDomainError("NOT_FOUND");
    if (input.status === ProductStatus.PUBLISHED && (!current.variants.length || !current.images.length)) {
      throw new AdminDomainError("PUBLISH_REQUIREMENTS");
    }
    return transaction.product.update({
      where: { id: productId },
      data: {
        ...input,
        ...(input.status === ProductStatus.ARCHIVED ? { archivedAt: new Date() } :
          input.status === ProductStatus.PUBLISHED || input.status === ProductStatus.DRAFT ? { archivedAt: null } : {}),
      },
      select: productSelect,
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function deleteAdminProduct(productId: string) {
  const storageKeys = await getPrisma().$transaction(async (transaction) => {
    const product = await transaction.product.findUnique({ where: { id: productId }, select: { status: true } });
    if (!product) throw new AdminDomainError("NOT_FOUND");
    if (product.status !== ProductStatus.DRAFT) throw new AdminDomainError("DELETE_REQUIRES_DRAFT");

    // Lock the product and its variants before checking references, so concurrent cart and order writes wait.
    const locked = await transaction.product.updateMany({
      where: { id: productId, status: ProductStatus.DRAFT }, data: { updatedAt: new Date() },
    });
    if (!locked.count) throw new AdminDomainError("DELETE_REQUIRES_DRAFT");
    await transaction.productVariant.updateMany({ where: { productId }, data: { updatedAt: new Date() } });

    const [orderItems, cartItems, images] = await Promise.all([
      transaction.orderItem.count({ where: { OR: [{ productId }, { variant: { productId } }] } }),
      transaction.cartItem.count({ where: { variant: { productId } } }),
      transaction.productImage.findMany({ where: { productId }, select: { storageKey: true } }),
    ]);
    if (orderItems || cartItems) throw new AdminDomainError("PRODUCT_IN_USE");
    const keys = images.flatMap((image) => image.storageKey ? [image.storageKey] : []);
    if (keys.length && !isProductStorageAvailable()) throw new AdminDomainError("STORAGE_UNAVAILABLE");

    if (keys.length) {
      await transaction.productImageCleanupJob.createMany({
        data: keys.map((storageKey) => ({ storageKey })), skipDuplicates: true,
      });
    }
    await transaction.productVariant.deleteMany({ where: { productId } });
    await transaction.product.delete({ where: { id: productId } });
    return keys;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  await cleanupProductStorageImages(storageKeys);
  return { deleted: true };
}

export async function createAdminVariant(productId: string, input: AdminVariantCreateInput) {
  const product = await getPrisma().product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) throw new AdminDomainError("NOT_FOUND");
  return getPrisma().productVariant.create({
    data: { productId, sku: input.sku, color: input.color, size: input.size, stock: input.stock, priceMinor: input.priceMinor ?? null },
    select: { id: true, sku: true, color: true, size: true, stock: true, priceMinor: true, isActive: true },
  });
}

export async function updateAdminVariant(variantId: string, input: AdminVariantUpdateInput) {
  return getPrisma().$transaction(async (transaction) => {
    const variant = await transaction.productVariant.findUnique({
      where: { id: variantId },
      select: { id: true, isActive: true, productId: true, product: { select: { status: true } } },
    });
    if (!variant) throw new AdminDomainError("NOT_FOUND");
    if (input.isActive === false && variant.isActive && variant.product.status === ProductStatus.PUBLISHED) {
      const otherActiveVariants = await transaction.productVariant.count({
        where: { productId: variant.productId, id: { not: variantId }, isActive: true },
      });
      if (otherActiveVariants === 0) throw new AdminDomainError("PUBLISH_REQUIREMENTS");
    }
    return transaction.productVariant.update({
      where: { id: variantId },
      data: input,
      select: { id: true, sku: true, color: true, size: true, stock: true, priceMinor: true, isActive: true },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export type AdminOrderFilters = { number?: number; status?: OrderStatus } & Partial<OrderHistoryFilters>;

export async function listAdminOrders(page: number, limit: number, filters: AdminOrderFilters = {}) {
  const prisma = getPrisma();
  const where: Prisma.OrderWhereInput = {
    ...(filters.number === undefined ? {} : { number: filters.number }),
    ...(filters.status === undefined ? {} : { status: filters.status }),
    ...orderHistoryWhere(filters),
  };
  const direction = filters.sort === "oldest" ? "asc" as const : "desc" as const;
  const [items, total] = await prisma.$transaction([
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: direction }, { id: direction }], skip: (page - 1) * limit, take: limit,
      select: {
        id: true, number: true, status: true, totalMinor: true, currency: true, createdAt: true, cancelReason: true,
        contactName: true, contactEmail: true, contactPhone: true,
        items: { select: { productName: true, color: true, size: true, quantity: true } },
        payments: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, provider: true } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  return { items, page, limit, total };
}

export async function advanceAdminOrder(orderId: string, next: "PROCESSING" | "READY_FOR_PICKUP" | "COMPLETED") {
  const expected = next === OrderStatus.PROCESSING ? OrderStatus.PAID :
    next === OrderStatus.READY_FOR_PICKUP ? OrderStatus.PROCESSING : OrderStatus.READY_FOR_PICKUP;
  const result = await getPrisma().order.updateMany({ where: { id: orderId, status: expected }, data: { status: next } });
  if (!result.count) throw new AdminDomainError("INVALID_TRANSITION");
  return { id: orderId, status: next };
}
