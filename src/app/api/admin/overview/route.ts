import type { NextRequest } from "next/server";

import { adminErrorResponse, adminJson, getAdminRequestContext } from "@/features/admin/api/admin-http";
import { getAdminOverview } from "@/features/admin/api/admin-service";

export async function GET(request: NextRequest) {
  const context = await getAdminRequestContext(request);
  if (!context.ok) return context.response;
  try {
    return context.finish(adminJson(await getAdminOverview()));
  } catch (error) {
    return context.finish(adminErrorResponse(error));
  }
}
