import { z } from 'zod';

export const LangCodeSchema = z.enum([
  'en',
  'hi',
  'ta',
  'te',
  'bn',
  'mr',
  'gu',
  'kn',
  'ml',
  'pa',
  'or',
  'ur',
]);

export const NodeTypeSchema = z.enum([
  'Symptom',
  'SafetyLockout',
  'Check',
  'Action',
  'Escalate',
]);

export const ThresholdSchema = z.object({
  value: z.number(),
  unit: z.string(),
  op: z.enum(['<', '<=', '>', '>=']),
});

export const FTNodeSchema = z.object({
  id: z.string().min(1),
  type: NodeTypeSchema,
  canonical_prompt: z.string().min(1),
  i18n: z.record(LangCodeSchema, z.string()).default({}),
  yes_next: z.string().optional(),
  no_next: z.string().optional(),
  next: z.string().optional(),
  threshold: ThresholdSchema.optional(),
  suspected_part: z.string().optional(),
  audio_clip_id: z.string().optional(),
  audio_clip_label: z.string().optional(),
  status: z.enum(['draft', 'verified']),
});

export const FaultTreeSchema = z.object({
  id: z.string().min(1),
  device_id: z.string().min(1),
  device_name: z.string().min(1),
  symptom_ids: z.array(z.string()),
  synonyms: z.array(z.string()),
  root: z.string().min(1),
  nodes: z.array(FTNodeSchema).min(1),
  status: z.enum(['draft', 'verified']),
  updated_at: z.string().min(1),
});
