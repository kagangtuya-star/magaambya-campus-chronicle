import { z } from 'zod';
import { TrackDefSchema } from '@/engine/schemas';
import { NpcCoopConfigSchema } from '@/engine/npc';

export const CreateNpcSchema = z.object({
  name: z.string().trim().min(1).max(80),
  title: z.string().max(100).optional(),
  organization: z.string().max(100).optional(),
  themeKey: z.string().min(1).nullable().optional(),
  loreTopic: z.string().max(120).optional(),
  bio: z.string().max(2000).optional(),
  avatarUrl: z.string().nullable().optional(),
  portraitUrl: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  visible: z.boolean().optional(),
  contactable: z.boolean().optional(),
  contactNote: z.string().max(300).optional(),
  customFields: z.record(z.string(), z.string()).optional(),
  customTrackConfig: TrackDefSchema.nullable().optional(),
  customCoopConfig: NpcCoopConfigSchema.nullable().optional(),
}).strict();

export const UpdateNpcSchema = CreateNpcSchema.partial().extend({
  expectedRevision: z.number().int().min(0).optional(),
}).strict();

export type CreateNpcInput = z.infer<typeof CreateNpcSchema>;
export type UpdateNpcInput = z.infer<typeof UpdateNpcSchema>;

export interface NpcUpdatePreview {
  revision: number;
  changedMilestones: Array<{ key: string; title: string; previousTitle?: string; removed: boolean; added?: boolean }>;
  changedAbilities: string[];
  affectedCharacters: Array<{ id: string; name: string; progress: number; historicalGrants: number }>;
  warnings: string[];
}
