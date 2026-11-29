import { z } from "zod";

export const storefrontContentSchema = z.object({
  announcement: z.string().trim().min(3).max(80),
  heroTitle: z.string().trim().min(3).max(90),
  heroSubtitle: z.string().trim().min(3).max(160),
  heroButton: z.string().trim().min(3).max(50),
  heroCaption: z.string().trim().min(3).max(80),
  featuredTitle: z.string().trim().min(3).max(70),
  campaignTitle: z.string().trim().min(3).max(90),
  campaignSubtitle: z.string().trim().min(3).max(160),
  campaignButton: z.string().trim().min(3).max(50),
}).strict();

export type StorefrontContent = z.infer<typeof storefrontContentSchema>;

export const defaultStorefrontContent: StorefrontContent = {
  announcement: "Новая коллекция уже здесь",
  heroTitle: "Твой город\nтвои\nправила",
  heroSubtitle: "Одежда для каждого твоего движения.",
  heroButton: "Смотреть коллекцию",
  heroCaption: "ОДЕЖДА ДЛЯ ЖИЗНИ В ДВИЖЕНИИ",
  featuredTitle: "ВЫБИРАЮТ СЕЙЧАС",
  campaignTitle: "Больше\nчем стиль",
  campaignSubtitle: "Вещи, которые подстраиваются под твой ритм, а не наоборот.",
  campaignButton: "Открыть весь каталог",
};
