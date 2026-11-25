import { z } from "zod";

export const customerCancelOrderSchema = z.object({}).strict();
export const adminCancelOrderSchema = z.object({
  reason: z.string().trim().min(10).max(500).optional(),
}).strict();
