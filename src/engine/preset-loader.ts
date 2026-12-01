import fs from 'node:fs';
import path from 'node:path';
import { validateRulePack } from './schemas';
import type { RulePackConfig } from './types';

let cachedBuiltInPresets: RulePackConfig[] | null = null;

export function loadBuiltInPresets(): RulePackConfig[] {
  if (cachedBuiltInPresets) return cachedBuiltInPresets;

  const presetsDir = path.join(process.cwd(), 'presets');
  if (!fs.existsSync(presetsDir)) return [];

  const files = fs.readdirSync(presetsDir).filter((f) => f.endsWith('.json'));
  const loaded: RulePackConfig[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(presetsDir, file), 'utf8');
    const json = JSON.parse(raw);
    const result = validateRulePack(json);
    if (!result.valid || !result.data) {
      throw new Error(`Invalid built-in preset ${file}: ${result.errors.join('; ')}`);
    }
    loaded.push(result.data);
  }

  cachedBuiltInPresets = loaded;
  return loaded;
}

export function getBuiltInPresetById(id: string): RulePackConfig | undefined {
  return loadBuiltInPresets().find((p) => p.id === id);
}
