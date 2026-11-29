import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/shared/lib/prisma";
import { defaultStorefrontContent, storefrontContentSchema, type StorefrontContent } from "@/shared/model/storefront-content";

export class StorefrontVersionConflict extends Error {}

export async function getStorefrontEditorState() {
  const row = await getPrisma().storefrontContent.findUnique({ where: { id: 1 } });
  return {
    draft: row ? storefrontContentSchema.parse(row.draft) : defaultStorefrontContent,
    published: row ? storefrontContentSchema.parse(row.published) : defaultStorefrontContent,
    version: row?.version ?? 0,
    publishedAt: row?.publishedAt?.toISOString() ?? null,
  };
}

export async function saveStorefrontDraft(content: StorefrontContent, version: number) {
  const prisma = getPrisma();
  if (version === 0) {
    const existing = await prisma.storefrontContent.findUnique({ where: { id: 1 }, select: { id: true } });
    if (existing) throw new StorefrontVersionConflict();
    try {
      await prisma.storefrontContent.create({ data: { id: 1, draft: content, published: defaultStorefrontContent } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new StorefrontVersionConflict();
      throw error;
    }
  } else {
    const result = await prisma.storefrontContent.updateMany({ where: { id: 1, version }, data: { draft: content, version: { increment: 1 } } });
    if (result.count !== 1) throw new StorefrontVersionConflict();
  }
  return getStorefrontEditorState();
}

export async function publishStorefrontDraft(version: number) {
  const prisma = getPrisma();
  const row = await prisma.storefrontContent.findUnique({ where: { id: 1 } });
  if (!row || row.version !== version) throw new StorefrontVersionConflict();
  const draft = storefrontContentSchema.parse(row.draft);
  const result = await prisma.storefrontContent.updateMany({
    where: { id: 1, version },
    data: { published: draft, publishedAt: new Date(), version: { increment: 1 } },
  });
  if (result.count !== 1) throw new StorefrontVersionConflict();
  return getStorefrontEditorState();
}

export async function getPublishedStorefrontContent(): Promise<StorefrontContent> {
  try {
    const row = await getPrisma().storefrontContent.findUnique({ where: { id: 1 }, select: { published: true } });
    return row ? storefrontContentSchema.parse(row.published) : defaultStorefrontContent;
  } catch {
    return defaultStorefrontContent;
  }
}
