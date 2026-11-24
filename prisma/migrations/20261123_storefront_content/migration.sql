CREATE TABLE "storefront_content" (
    "id" INTEGER NOT NULL,
    "draft" JSONB NOT NULL,
    "published" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "storefront_content_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "storefront_content_singleton_check" CHECK ("id" = 1),
    CONSTRAINT "storefront_content_version_check" CHECK ("version" > 0),
    CONSTRAINT "storefront_content_draft_object_check" CHECK (jsonb_typeof("draft") = 'object'),
    CONSTRAINT "storefront_content_published_object_check" CHECK (jsonb_typeof("published") = 'object')
);

ALTER TABLE "storefront_content" ENABLE ROW LEVEL SECURITY;
