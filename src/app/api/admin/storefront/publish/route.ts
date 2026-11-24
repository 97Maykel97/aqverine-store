import type { NextRequest } from "next/server";
import { z } from "zod";

import { adminErrorResponse, adminJson, getAdminRequestContext, readAdminBody } from "@/features/admin/api/admin-http";
import { isSameOrigin } from "@/features/auth/api/http";
import { publishStorefrontDraft, StorefrontVersionConflict } from "@/features/storefront/api/storefront-content-service";

const publishSchema = z.object({ version: z.number().int().min(1) }).strict();

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return adminJson({ message: "Недопустимый запрос." }, 403);
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  const parsed = publishSchema.safeParse(await readAdminBody(request));
  if (!parsed.success) return context.finish(adminJson({ message: "Сначала сохраните черновик." }, 400));
  try {
    return context.finish(adminJson(await publishStorefrontDraft(parsed.data.version)));
  } catch (error) {
    if (error instanceof StorefrontVersionConflict) return context.finish(adminJson({ message: "Черновик изменился. Обновите редактор." }, 409));
    return context.finish(adminErrorResponse(error));
  }
}
