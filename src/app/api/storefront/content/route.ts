import { NextResponse } from "next/server";

import { getPublishedStorefrontContent } from "@/features/storefront/api/storefront-content-service";

export async function GET() {
  return NextResponse.json(await getPublishedStorefrontContent(), {
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
