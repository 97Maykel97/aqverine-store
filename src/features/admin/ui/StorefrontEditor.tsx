"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { defaultStorefrontContent, storefrontContentSchema, type StorefrontContent } from "@/shared/model/storefront-content";

import styles from "./StorefrontEditor.module.scss";

const editorSchema = z.object({
  draft: storefrontContentSchema,
  published: storefrontContentSchema,
  version: z.number().int().min(0),
  publishedAt: z.string().nullable(),
});
type EditorState = z.infer<typeof editorSchema>;

async function readEditor(): Promise<EditorState> {
  const response = await fetch("/api/admin/storefront", { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error("Не удалось загрузить редактор магазина.");
  return editorSchema.parse(await response.json());
}

async function writeEditor(path: string, method: "PUT" | "POST", body: object): Promise<EditorState> {
  const response = await fetch(path, {
    method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const parsed = z.object({ message: z.string() }).safeParse(data);
    throw new Error(parsed.success ? parsed.data.message : "Не удалось сохранить изменения.");
  }
  return editorSchema.parse(data);
}

const fields: { name: keyof StorefrontContent; label: string; multiline?: boolean; hint?: string }[] = [
  { name: "announcement", label: "Строка над меню", hint: "Короткое сообщение о коллекции" },
  { name: "heroTitle", label: "Заголовок первого экрана", multiline: true, hint: "Новая строка в редакторе создаёт перенос на витрине" },
  { name: "heroSubtitle", label: "Подзаголовок первого экрана", multiline: true },
  { name: "heroButton", label: "Текст кнопки коллекции" },
  { name: "heroCaption", label: "Подпись первого экрана" },
  { name: "featuredTitle", label: "Заголовок подборки товаров" },
  { name: "campaignTitle", label: "Заголовок синего блока", multiline: true },
  { name: "campaignSubtitle", label: "Описание синего блока", multiline: true },
  { name: "campaignButton", label: "Текст кнопки каталога" },
];

export function StorefrontEditor() {
  const client = useQueryClient();
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [message, setMessage] = useState("");
  const editor = useQuery({ queryKey: ["admin-storefront"], queryFn: readEditor });
  const form = useForm<StorefrontContent>({ resolver: zodResolver(storefrontContentSchema), defaultValues: defaultStorefrontContent });
  const { reset, control } = form;
  const preview = useWatch({ control });

  useEffect(() => { if (editor.data) reset(editor.data.draft); }, [editor.data, reset]);

  const save = useMutation({
    mutationFn: (content: StorefrontContent) => writeEditor("/api/admin/storefront", "PUT", { content, version: editor.data?.version ?? 0 }),
    onSuccess: async (updated) => {
      client.setQueryData(["admin-storefront"], updated);
      reset(updated.draft);
      setMessage("Черновик сохранён. Витрина пока не изменилась.");
    },
    onError: (error: Error) => setMessage(error.message),
  });
  const publish = useMutation({
    mutationFn: () => writeEditor("/api/admin/storefront/publish", "POST", { version: editor.data?.version ?? 0 }),
    onSuccess: async (updated) => {
      client.setQueryData(["admin-storefront"], updated);
      setMessage("Изменения опубликованы на витрине.");
    },
    onError: (error: Error) => setMessage(error.message),
  });

  if (editor.isPending) return <p className={styles.state} role="status">Загружаем редактор магазина…</p>;
  if (editor.isError) return <p className={styles.state} role="alert">Не удалось загрузить редактор. <button onClick={() => void editor.refetch()} type="button">Повторить</button></p>;

  const current = { ...defaultStorefrontContent, ...preview };
  return <div className={styles.workspace}>
    <div className={styles.intro}><div><span className={styles.eyebrow}>ГЛАВНАЯ СТРАНИЦА / КОНТЕНТ</span><h2>Управляй первым впечатлением</h2><p>Меняй заголовки и короткие тексты витрины. Товары, цены и фотографии редактируются в разделе «Товары».</p></div><Link href="/" target="_blank">Открыть витрину ↗</Link></div>
    <form className={styles.editor} method="post" noValidate onSubmit={(event) => { void form.handleSubmit((values) => save.mutate(values))(event); }}>
      <div className={styles.fields}>
        <div className={styles.sectionHeading}><strong>01 / ТЕКСТЫ ВИТРИНЫ</strong><span>{editor.data.publishedAt ? `Опубликовано ${new Date(editor.data.publishedAt).toLocaleDateString("ru-RU")}` : "Используются исходные тексты"}</span></div>
        {fields.map((field) => <label className={styles.field} key={field.name}><span>{field.label}</span>{field.multiline ? <textarea rows={field.name.endsWith("Title") ? 3 : 2} {...form.register(field.name)} /> : <input {...form.register(field.name)} />}{field.hint ? <small>{field.hint}</small> : null}{form.formState.errors[field.name] ? <small className={styles.error} role="alert">Заполни поле и проверь длину текста.</small> : null}</label>)}
      </div>
      <aside className={styles.previewPanel}><div className={styles.sectionHeading}><strong>02 / ПРЕДПРОСМОТР</strong><div className={styles.previewSwitch}><button aria-pressed={previewWidth === "desktop"} onClick={() => setPreviewWidth("desktop")} type="button">Экран</button><button aria-pressed={previewWidth === "mobile"} onClick={() => setPreviewWidth("mobile")} type="button">Телефон</button></div></div>
        <div className={`${styles.previewFrame} ${previewWidth === "mobile" ? styles.previewMobile : ""}`}>
          <div className={styles.previewAnnouncement}>{current.announcement}</div>
          <div className={styles.previewNav}>AQVERINE <span>☰</span></div>
          <div className={styles.previewHero}><div className={styles.previewHeroImage} /><div className={styles.previewHeroCopy}><strong>{current.heroTitle}</strong><span>{current.heroSubtitle}</span><b>{current.heroButton} ↗</b><small>{current.heroCaption}</small></div></div>
          <div className={styles.previewFeatured}>{current.featuredTitle}</div>
          <div className={styles.previewCampaign}><strong>{current.campaignTitle}</strong><span>{current.campaignSubtitle}</span><b>{current.campaignButton} ↗</b></div>
        </div>
        <p>Это пример компоновки. Открой витрину после публикации, чтобы увидеть итог на реальном экране.</p>
      </aside>
      <div className={styles.actions}>
        {message ? <p role="status">{message}</p> : null}
        <span>{form.formState.isDirty ? "Есть несохранённые изменения" : "Все изменения сохранены"}</span>
        <button className={styles.saveButton} disabled={save.isPending || publish.isPending || !form.formState.isDirty} type="submit">{save.isPending ? "Сохраняем…" : "Сохранить черновик"}</button>
        <button className={styles.publishButton} disabled={save.isPending || publish.isPending || form.formState.isDirty || editor.data.version === 0} onClick={() => publish.mutate()} type="button">{publish.isPending ? "Публикуем…" : "Опубликовать"}</button>
      </div>
    </form>
  </div>;
}
