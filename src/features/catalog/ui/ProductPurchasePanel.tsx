"use client";

import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { useCart } from "@/features/cart/ui/CartProvider";
import { fetchProductStock } from "@/features/catalog/api/catalog-client";
import { formatPrice, getProductImage } from "@/features/catalog/model/mock-products";
import { productColorValues } from "@/features/catalog/model/product-colors";
import { getProductFitProfile } from "@/features/catalog/model/product-fit";
import type { CatalogProduct, CatalogVariant } from "@/shared/types/catalog";

import { ProductFitGuide } from "./ProductFitGuide";
import styles from "./ProductPurchasePanel.module.scss";

interface ProductPurchasePanelProps {
  product: CatalogProduct;
}

export function ProductPurchasePanel({ product }: ProductPurchasePanelProps) {
  const requestedColor = useSearchParams().get("color");
  const initialColor = requestedColor && product.colors.includes(requestedColor) ? requestedColor : null;
  return <ProductExperience initialColor={initialColor} key={initialColor ?? "unselected"} product={product} />;
}

function ProductExperience({ product, initialColor }: ProductPurchasePanelProps & { initialColor: string | null }) {
  const { addItem, openCart, lines, serverCart } = useCart();
  const zoomDialogRef = useRef<HTMLDialogElement>(null);
  const fitDialogRef = useRef<HTMLDialogElement>(null);
  const [color, setColor] = useState(initialColor);
  const [size, setSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [stockOverride, setStockOverride] = useState<{ sku: string; stock: number } | null>(null);
  const stockQuery = useQuery({
    queryKey: ["catalog", "stock", product.slug],
    queryFn: () => fetchProductStock(product.slug),
    retry: false,
    refetchOnWindowFocus: true,
  });
  const previewColor = color ?? product.colors[0];
  const image = getProductImage(product, previewColor);
  const hasFitGuide = Boolean(getProductFitProfile(product.slug));
  const sizes = [...new Set(product.variants.filter((variant) => variant.color === previewColor).map((variant) => variant.size))];
  const selectedVariant = product.variants.find((variant) => variant.color === color && variant.size === size);
  const stockForVariant = (variant: CatalogVariant) => {
    const liveStock = stockQuery.data?.[variant.id];
    const cartStock = serverCart?.items.find((item) => item.sku === variant.id)?.availableStock;
    const knownStock = Math.min(variant.stock, liveStock ?? Number.POSITIVE_INFINITY, cartStock ?? Number.POSITIVE_INFINITY);
    return stockOverride?.sku === variant.id ? Math.min(knownStock, stockOverride.stock) : knownStock;
  };
  const inCart = selectedVariant ? lines.find((line) => line.variantId === selectedVariant.id)?.quantity ?? 0 : 0;
  const availableToAdd = selectedVariant ? Math.max(0, Math.min(99 - inCart, stockForVariant(selectedVariant) - inCart)) : 0;
  const selectedQuantity = selectedVariant ? Math.max(1, Math.min(quantity, availableToAdd)) : quantity;
  const allInCart = Boolean(selectedVariant && availableToAdd === 0 && inCart > 0);
  const colorSoldOut = color ? product.variants.filter((variant) => variant.color === color).every((variant) => stockForVariant(variant) === 0) : false;

  const selectColor = (nextColor: string) => {
    setColor(nextColor);
    setSize(null);
    setQuantity(1);
    setMessage("");
  };

  const handleAdd = async () => {
    if (!selectedVariant || availableToAdd < 1 || adding) return;
    setAdding(true);
    try {
      const result = await addItem(selectedVariant.id, selectedQuantity, product);
      if (result.added) {
        setQuantity(1);
        setMessage(`${product.name}, ${color} / ${size} — добавлено в корзину`);
        openCart();
      } else if (result.availableStock !== null) {
        setStockOverride({ sku: selectedVariant.id, stock: result.availableStock });
        const remaining = Math.max(0, result.availableStock - inCart);
        setMessage(remaining > 0 ? `Остаток изменился. Сейчас можно добавить ещё ${remaining} шт.` : "Доступный остаток уже в корзине.");
      } else {
        setMessage("Не удалось добавить товар. Обновите страницу и попробуйте снова.");
      }
    } finally {
      setAdding(false);
    }
  };

  return (
    <section className={styles.product}>
      <div className={styles.gallery}>
        <div className={styles.mainPhoto}>
          <Image
            alt={image.alt}
            className={styles.mainImage}
            fill
            key={image.src}
            loading="eager"
            sizes="(max-width: 820px) 100vw, (max-width: 1600px) 48vw, 740px"
            src={image.src}
          />
          <button aria-label={`Увеличить фото: ${product.name}, ${previewColor}`} className={styles.zoomTrigger} onClick={() => zoomDialogRef.current?.showModal()} type="button">Увеличить фото <span aria-hidden="true">↗</span></button>
        </div>
        <div aria-label="Фотографии цветов" className={styles.thumbnails} role="group">
          {product.colors.map((item) => {
            const thumbnail = getProductImage(product, item);
            return (
              <button
                aria-label={`Показать цвет ${item}`}
                aria-pressed={color === item}
                className={color === item ? styles.activeThumbnail : undefined}
                key={item}
                onClick={() => selectColor(item)}
                type="button"
              >
                <Image alt="" fill sizes="76px" src={thumbnail.src} />
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.panel}>
        <span className={styles.label}>AQVERINE / {product.category.toUpperCase()}</span>
        <h1>{product.name}</h1>
        <p className={styles.price}>{formatPrice(selectedVariant?.priceMinor ?? product.price)}</p>
        <p className={styles.description}>{product.description}</p>

        <div className={styles.option}>
          <div className={styles.optionHeading}><strong>ЦВЕТ</strong><span>{color ?? "Выберите цвет"}</span></div>
          <div className={styles.colors} role="group" aria-label="Цвет товара">
            {product.colors.map((item) => (
              <button
                aria-label={item}
                aria-pressed={color === item}
                className={color === item ? styles.selectedColor : undefined}
                key={item}
                onClick={() => selectColor(item)}
                style={{ "--swatch-color": productColorValues[item] ?? "#888" } as React.CSSProperties}
                type="button"
              ><span /></button>
            ))}
          </div>
          <small>{color ? "На фото — выбранный цвет." : `На фото — ${previewColor.toLowerCase()}. Выберите цвет.`}</small>
        </div>

        <div className={styles.option}>
          <div className={styles.optionHeading}><strong>РАЗМЕР</strong><span>{color ? size ?? "Выберите размер" : "После выбора цвета"}</span></div>
          <div className={styles.sizes} role="group" aria-label="Размер товара">
            {sizes.map((item) => {
              const variant = product.variants.find((entry) => entry.color === color && entry.size === item);
              return (
                <button
                  aria-pressed={size === item}
                  aria-label={variant && stockForVariant(variant) === 0 ? `${item}, нет в наличии` : item}
                  className={variant && stockForVariant(variant) === 0 ? styles.soldOutSize : undefined}
                  disabled={!color || !variant || stockForVariant(variant) === 0}
                  key={item}
                  onClick={() => { setSize(item); setQuantity(1); setMessage(""); }}
                  type="button"
                >{item}{variant && stockForVariant(variant) === 0 ? <small>Нет в наличии</small> : null}</button>
              );
            })}
          </div>
          {hasFitGuide ? <button className={styles.fitHelp} onClick={() => fitDialogRef.current?.showModal()} type="button">Размеры и посадка <span aria-hidden="true">↗</span></button> : null}
        </div>

        <div className={styles.purchase}>
          {selectedVariant && availableToAdd === 0 ? <span className={styles.quantityNotice}>{allInCart ? "В корзине" : "Нет в наличии"}</span> : <div className={styles.quantity} aria-label={`Количество: ${selectedQuantity}`}>
            <button aria-label="Уменьшить количество" disabled={selectedQuantity <= 1} onClick={() => setQuantity(selectedQuantity - 1)} type="button">−</button>
            <span>{selectedQuantity}</span>
            <button aria-label="Увеличить количество" disabled={!selectedVariant || stockQuery.isPending || adding || selectedQuantity >= availableToAdd} onClick={() => setQuantity(selectedQuantity + 1)} type="button">+</button>
          </div>}
          <button className={styles.addButton} disabled={!selectedVariant || stockQuery.isPending || (availableToAdd === 0 && !allInCart) || adding} onClick={() => { if (allInCart) openCart(); else void handleAdd(); }} type="button">
            <span>{adding ? "Добавляем…" : allInCart ? "Открыть корзину" : selectedVariant && availableToAdd === 0 ? "Нет в наличии" : selectedVariant ? "Добавить в корзину" : color ? "Выберите размер" : "Выберите цвет"}</span><span aria-hidden="true">↗</span>
          </button>
        </div>
        <p className={styles.feedback} role="status">{message || (!color ? "Выберите цвет, затем размер, чтобы добавить товар." : colorSoldOut ? "Нет в наличии в этом цвете. Выберите другой цвет." : selectedVariant ? stockQuery.isPending ? "Уточняем остаток…" : inCart > 0 ? availableToAdd > 0 ? `Размер ${size}: ${inCart} шт. уже в корзине. Можно добавить ещё ${availableToAdd} шт.` : `Размер ${size}: все ${inCart} шт. уже в корзине.` : `В наличии: ${stockForVariant(selectedVariant)} шт.` : "Выберите размер, чтобы добавить товар")}</p>
        <div className={styles.extra}>
          <div><span>СОСТАВ</span><strong>{product.composition}</strong></div>
          <div><span>УХОД</span><strong>{product.careInstructions || "Рекомендации по уходу уточняются."}</strong></div>
        </div>
      </div>
      <dialog aria-label={`Фото товара ${product.name}, цвет ${previewColor}`} className={styles.zoomDialog} onClick={(event) => { if (event.target === zoomDialogRef.current) zoomDialogRef.current.close(); }} ref={zoomDialogRef}>
        <div className={styles.dialogHeader}><strong>{product.name} · {previewColor}</strong><form method="dialog"><button aria-label="Закрыть увеличенное фото" type="submit">×</button></form></div>
        <div className={styles.zoomedPhoto}><Image alt={image.alt} fill sizes="(max-width: 700px) 90vw, 600px" src={image.src} /></div>
      </dialog>
      {hasFitGuide ? <ProductFitGuide color={color ?? ""} dialogRef={fitDialogRef} onSelectSize={(nextSize) => { setSize(nextSize); setQuantity(1); setMessage(""); }} product={product} selectedSize={size} /> : null}
    </section>
  );
}
