import { z } from "zod";

export const activityInputSchema = z.object({
  sales_id: z.string().uuid().optional(),
  activity_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD"),
  call_prospek: z.coerce.number().int().min(0, "Call Prospek tidak boleh negatif"),
  call_non_prospek: z.coerce.number().int().min(0, "Call Non Prospek tidak boleh negatif"),
  notes: z.string().max(500).optional().default(""),
  transactions: z
    .array(
      z.object({
        category: z.enum([
          "JUAL_BARU",
          "JUAL_REKONDISI",
          "EX_KANTOR",
          "SEWA_BW",
          "SEWA_COLOUR",
          "JUAL_HIGHSPEED",
        ]),
        unit_count: z.coerce.number().int().min(1, "Jumlah unit minimal 1"),
        notes: z.string().max(300).optional().default(""),
        proof_url: z.string().url().optional().nullable(),
      })
    )
    .optional()
    .default([]),
});

export const pointSettingUpdateSchema = z.object({
  settings: z.array(
    z.object({
      setting_key: z.string().min(1),
      point_value: z.coerce.number().min(0),
      weight_percent: z.coerce.number().min(0).max(100),
    })
  ),
});

export const targetUpdateSchema = z.object({
  sales_id: z.string().uuid(),
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  target_call_prospek: z.coerce.number().int().min(0),
  target_unit: z.coerce.number().min(0),
  target_point: z.coerce.number().min(0),
});
