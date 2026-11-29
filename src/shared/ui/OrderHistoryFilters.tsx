"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import type { OrderHistoryFilters as Filters } from "@/shared/lib/order-history";

import styles from "./OrderHistoryFilters.module.scss";

const rangeSchema = z.object({
  from: z.string(),
  to: z.string(),
}).refine(({ from, to }) => !from || !to || from <= to, { path: ["to"], message: "Конечная дата должна быть позже начальной." });

type RangeFields = z.infer<typeof rangeSchema>;

function utcDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

function presetRange(days: number): Filters {
  const today = new Date();
  const end = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return { from: utcDay(new Date(end - (days - 1) * 86_400_000)), to: utcDay(new Date(end)), sort: "newest" };
}

export function OrderHistoryFilterBar({ value, onChange, total }: { value: Filters; onChange: (filters: Filters) => void; total?: number }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const form = useForm<RangeFields>({ resolver: zodResolver(rangeSchema), defaultValues: { from: value.from ?? "", to: value.to ?? "" } });
  const { reset } = form;
  useEffect(() => { reset({ from: value.from ?? "", to: value.to ?? "" }); }, [value.from, value.to, reset]);
  const year = new Date().getUTCFullYear();
  const presets = [
    { label: "Все", filters: { sort: value.sort } },
    { label: "Сегодня", filters: presetRange(1) },
    { label: "7 дней", filters: presetRange(7) },
    { label: "30 дней", filters: presetRange(30) },
  ];
  return <div className={styles.bar}>
    <div className={styles.periods} aria-label="Период заказов">
      {presets.map(({ label, filters }) => <button aria-pressed={(value.from ?? "") === (filters.from ?? "") && (value.to ?? "") === (filters.to ?? "")}
        key={label} onClick={() => onChange({ ...filters, sort: value.sort })} type="button">{label}</button>)}
      <label className={styles.yearLabel}>Год <select aria-label="Год заказов" name="order-year" onChange={(event) => {
        const selected = Number(event.target.value);
        onChange(selected ? { from: `${selected}-01-01`, to: `${selected}-12-31`, sort: value.sort } : { sort: value.sort });
      }} value={value.from?.endsWith("-01-01") && value.to?.endsWith("-12-31") ? value.from.slice(0, 4) : ""}>
        <option value="">Выбрать</option>
        {Array.from({ length: 8 }, (_, index) => year - index).map((item) => <option key={item} value={item}>{item}</option>)}
      </select></label>
      <button aria-expanded={calendarOpen} className={calendarOpen || (value.from || value.to) && !presets.some(({ filters }) => filters.from === value.from && filters.to === value.to) ? styles.calendarActive : undefined}
        onClick={() => setCalendarOpen(!calendarOpen)} type="button">Даты <span aria-hidden="true">▦</span></button>
    </div>
    <div className={styles.meta}>
      {total !== undefined ? <span>Заказов: {total}</span> : null}
      <label>Сначала <select aria-label="Порядок заказов" name="order-sort" onChange={(event) => onChange({ ...value, sort: event.target.value === "oldest" ? "oldest" : "newest" })} value={value.sort}>
        <option value="newest">новые</option><option value="oldest">старые</option>
      </select></label>
    </div>
    {calendarOpen ? <form className={styles.calendar} onSubmit={form.handleSubmit(({ from, to }) => {
      onChange({ from: from || undefined, to: to || undefined, sort: value.sort });
      setCalendarOpen(false);
    })}>
      <label>С даты <input type="date" {...form.register("from")} /></label>
      <label>По дату <input type="date" {...form.register("to")} /></label>
      <button type="submit">Показать заказы</button>
      {form.formState.errors.to ? <span className={styles.error} role="alert">{form.formState.errors.to.message}</span> : null}
    </form> : null}
  </div>;
}
