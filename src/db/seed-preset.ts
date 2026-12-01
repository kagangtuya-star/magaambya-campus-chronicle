import { eq, and } from 'drizzle-orm';
import { getDb } from './index';
import { rulePacks, ruleVersions } from './schema';
import { loadBuiltInPresets } from '../engine/preset-loader';
import { generateId } from '../lib/id';

export function seedBuiltInPresets() {
  const db = getDb();
  const presets = loadBuiltInPresets();
  const now = new Date().toISOString();

  for (const preset of presets) {
    let existing = db
      .select()
      .from(rulePacks)
      .where(eq(rulePacks.slug, preset.id))
      .get();

    if (!existing) {
      const packId = generateId('rp');
      db.insert(rulePacks)
        .values({
          id: packId,
          slug: preset.id,
          name: preset.name,
          description: preset.description,
          systemTag: preset.systemTag,
          isBuiltIn: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      existing = db.select().from(rulePacks).where(eq(rulePacks.id, packId)).get()!;
    }

    const verExists = db
      .select()
      .from(ruleVersions)
      .where(
        and(
          eq(ruleVersions.rulePackId, existing.id),
          eq(ruleVersions.version, preset.version)
        )
      )
      .get();

    if (!verExists) {
      db.insert(ruleVersions)
        .values({
          id: generateId('rv'),
          rulePackId: existing.id,
          version: preset.version,
          configJson: JSON.stringify(preset),
          changelog: 'Initial built-in preset import',
          createdAt: now,
        })
        .run();
    }
  }

  return presets.map((p) => `${p.id}@${p.version}`);
}

if (require.main === module) {
  const seeded = seedBuiltInPresets();
  console.log('Seeded presets:', seeded);
}
