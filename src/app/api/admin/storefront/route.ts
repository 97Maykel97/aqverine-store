import type { NextRequest } from "next/server";
import { z } from "zod";

import { adminErrorResponse, adminJson, getAdminRequestContext, readAdminBody } from "@/features/admin/api/admin-http";
import { isSameOrigin } from "@/features/auth/api/http";
import { getStorefrontEditorState, saveStorefrontDraft, StorefrontVersionConflict } from "@/features/storefront/api/storefront-content-service";
import { storefrontContentSchema } from "@/shared/model/storefront-content";

const saveSchema = z.object({ content: storefrontContentSchema, version: z.number().int().min(0) }).strict();

export async function GET(request: NextRequest) {
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  try {
    return context.finish(adminJson(await getStorefrontEditorState()));
  } catch (error) {
    return context.finish(adminErrorResponse(error));
  }
}

export async function PUT(request: NextRequest) {
  if (!isSameOrigin(request)) return adminJson({ message: "Недопустимый запрос." }, 403);
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  const parsed = saveSchema.safeParse(await readAdminBody(request));
  if (!parsed.success) return context.finish(adminJson({ message: "Проверьте текст и обновите редактор." }, 400));
  try {
    return context.finish(adminJson(await saveStorefrontDraft(parsed.data.content, parsed.data.version)));
  } catch (error) {
    if (error instanceof StorefrontVersionConflict) return context.finish(adminJson({ message: "Страница изменилась в другой вкладке. Обновите редактор." }, 409));
    return context.finish(adminErrorResponse(error));
  }
}
