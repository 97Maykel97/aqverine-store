import { connection } from "next/server";

import { getPrisma } from "@/shared/lib/prisma";

export async function GET(request?: Request) {
  if (request) await connection();
  const headers = { "Cache-Control": "no-store" };

  if (process.env.DATABASE_URL) {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
    } catch {
      return Response.json({ status: "unavailable" }, { status: 503, headers });
    }
  }

  return Response.json({ status: "ok" }, { headers });
}
