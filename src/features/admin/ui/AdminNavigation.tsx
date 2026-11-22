import Link from "next/link";

import styles from "./AdminNavigation.module.scss";

export type AdminSection = "overview" | "products" | "orders" | "store";

const sections: { id: AdminSection; label: string }[] = [
  { id: "overview", label: "Обзор" },
  { id: "products", label: "Товары" },
  { id: "orders", label: "Заказы" },
  { id: "store", label: "Магазин" },
];

export function AdminNavigation({ active, onSelect }: { active: AdminSection; onSelect: (section: AdminSection) => void }) {
  return <aside className={styles.sidebar}>
    <Link aria-label="AQVERINE — на главную" className={styles.brand} href="/">AQVERINE</Link>
    <nav aria-label="Управление магазином" className={styles.navigation} role="tablist">
      {sections.map(({ id, label }) => <button
        aria-controls={`admin-panel-${id}`}
        aria-selected={active === id}
        className={active === id ? styles.active : undefined}
        key={id}
        onClick={() => onSelect(id)}
        role="tab"
        type="button"
      >{label}</button>)}
    </nav>
    <Link className={styles.account} href="/account">Личный кабинет <span aria-hidden="true">↗</span></Link>
  </aside>;
}
