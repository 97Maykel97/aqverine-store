import Link from "next/link";

import styles from "./AdminNavigation.module.scss";

export type AdminSection = "overview" | "products" | "orders" | "store";

const sections: { id: AdminSection; label: string }[] = [
  { id: "overview", label: "Обзор" },
  { id: "products", label: "Товары" },
  { id: "orders", label: "Заказы" },
  { id: "store", label: "Магазин" },
];

function SectionIcon({ section }: { section: AdminSection }) {
  return <svg aria-hidden="true" fill="none" height="19" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="19">
    {section === "overview" ? <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" /><path d="M9 21v-7h6v7" /></> :
      section === "products" ? <><path d="M3 7V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9V7Z" /><circle cx="8" cy="8" r="1" /></> :
        section === "orders" ? <><path d="m3 7 9-4 9 4v10l-9 4-9-4Z" /><path d="m3 7 9 4 9-4M12 11v10" /></> :
          <><path d="M4 10h16l-1-6H5l-1 6Z" /><path d="M5 10v11h14V10M9 21v-7h6v7M4 10c0 2 3 3 4 1 1 2 3 2 4 0 1 2 3 2 4 0 1 2 4 1 4-1" /></>}
  </svg>;
}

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
      ><SectionIcon section={id} /><span>{label}</span></button>)}
    </nav>
    <Link className={styles.account} href="/account">Личный кабинет <span aria-hidden="true">↗</span></Link>
  </aside>;
}
