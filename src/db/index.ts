import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type AppDb = BetterSQLite3Database<typeof schema>;

interface DbHandle {
  sqlite: Database.Database;
  db: AppDb;
  dbPath: string;
}

const globalForDb = globalThis as unknown as { __ccDbHandle?: DbHandle };

export function createDatabase(dbPath?: string): DbHandle {
  const resolvedPath =
    dbPath || process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'campus-chronicle.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const sqlite = new Database(resolvedPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const db = drizzle(sqlite, { schema });
  return { sqlite, db, dbPath: resolvedPath };
}

export function getDbHandle(): DbHandle {
  const targetPath =
    process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'campus-chronicle.db');
  if (!globalForDb.__ccDbHandle || globalForDb.__ccDbHandle.dbPath !== targetPath) {
    if (globalForDb.__ccDbHandle) {
      try {
        globalForDb.__ccDbHandle.sqlite.close();
      } catch {
        // ignore close error during hot reload
      }
    }
    const handle = createDatabase(targetPath);
    ensureSchemaInitialized(handle.sqlite);
    globalForDb.__ccDbHandle = handle;
  }
  return globalForDb.__ccDbHandle;
}

export function getDb(): AppDb {
  return getDbHandle().db;
}

export function getSqlite(): Database.Database {
  return getDbHandle().sqlite;
}

export function resetGlobalDbForTests(): void {
  if (globalForDb.__ccDbHandle) {
    try {
      globalForDb.__ccDbHandle.sqlite.close();
    } catch {
      // ignore
    }
    globalForDb.__ccDbHandle = undefined;
  }
}

export const INITIAL_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS external_identities (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  raw_profile_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ext_identity_provider_id_uq ON external_identities(provider, external_id);
CREATE INDEX IF NOT EXISTS ext_identity_user_idx ON external_identities(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_states (
  state TEXT PRIMARY KEY NOT NULL,
  intent TEXT NOT NULL,
  popup INTEGER NOT NULL DEFAULT 0,
  prompt TEXT NOT NULL DEFAULT '',
  user_id TEXT,
  redirect_after TEXT NOT NULL DEFAULT '/',
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS embed_requests (
  prepare_hash TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  verifier_hash TEXT NOT NULL,
  origin TEXT NOT NULL,
  auth_state TEXT UNIQUE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS embed_requests_expiry_idx ON embed_requests(expires_at);

CREATE TABLE IF NOT EXISTS embed_handoffs (
  code_hash TEXT PRIMARY KEY NOT NULL,
  request_id TEXT NOT NULL,
  verifier_hash TEXT NOT NULL,
  origin TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS embed_handoffs_expiry_idx ON embed_handoffs(expires_at);

CREATE TABLE IF NOT EXISTS embed_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS embed_sessions_expiry_idx ON embed_sessions(expires_at);

CREATE TABLE IF NOT EXISTS rule_packs (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  system_tag TEXT NOT NULL,
  is_built_in INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rule_versions (
  id TEXT PRIMARY KEY NOT NULL,
  rule_pack_id TEXT NOT NULL REFERENCES rule_packs(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  config_json TEXT NOT NULL,
  changelog TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS rule_versions_pack_ver_uq ON rule_versions(rule_pack_id, version);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  variant_key TEXT NOT NULL,
  current_stage INTEGER NOT NULL DEFAULT 1,
  rule_pack_id TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  active_rule_config_json TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaign_members (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'player',
  joined_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS campaign_member_uq ON campaign_members(campaign_id, user_id);
CREATE INDEX IF NOT EXISTS campaign_member_user_idx ON campaign_members(user_id);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  ancestry_class TEXT NOT NULL DEFAULT '',
  dormitory_key TEXT,
  avatar_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  flags_json TEXT NOT NULL DEFAULT '{}',
  daily_prep_epoch INTEGER NOT NULL DEFAULT 1,
  last_daily_prep_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS characters_campaign_idx ON characters(campaign_id);

CREATE TABLE IF NOT EXISTS npcs (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  organization TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  theme_key TEXT,
  lore_topic TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  portrait_url TEXT,
  bio TEXT NOT NULL DEFAULT '',
  visible INTEGER NOT NULL DEFAULT 1,
  contactable INTEGER NOT NULL DEFAULT 1,
  contact_note TEXT NOT NULL DEFAULT '',
  custom_fields_json TEXT NOT NULL DEFAULT '{}',
  custom_track_config_json TEXT,
  custom_coop_config_json TEXT,
  config_revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS npcs_campaign_idx ON npcs(campaign_id);

CREATE TABLE IF NOT EXISTS npc_events (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  npc_id TEXT NOT NULL REFERENCES npcs(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  milestone_threshold INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS npc_event_uq ON npc_events(npc_id, event_key);

CREATE TABLE IF NOT EXISTS character_event_completions (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  completed_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS char_event_uq ON character_event_completions(character_id, event_key);

CREATE TABLE IF NOT EXISTS track_progress (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,
  category TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS track_progress_char_key_uq ON track_progress(character_id, track_key);
CREATE INDEX IF NOT EXISTS track_progress_campaign_idx ON track_progress(campaign_id);

CREATE TABLE IF NOT EXISTS reward_grants (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  track_key TEXT NOT NULL,
  milestone_key TEXT NOT NULL,
  reward_key TEXT NOT NULL,
  reward_name TEXT NOT NULL,
  unique_key TEXT,
  status TEXT NOT NULL,
  selected_option TEXT,
  installed_slot_key TEXT,
  effects_snapshot_json TEXT NOT NULL DEFAULT '[]',
  legacy_rule_version TEXT,
  notes TEXT,
  approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reward_grants_char_idx ON reward_grants(character_id);
CREATE INDEX IF NOT EXISTS reward_grants_campaign_idx ON reward_grants(campaign_id);

CREATE TABLE IF NOT EXISTS character_abilities (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  ability_key TEXT NOT NULL,
  source_grant_id TEXT,
  installed_slot_key TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS char_ability_uq ON character_abilities(character_id, ability_key);

CREATE TABLE IF NOT EXISTS resource_pools (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  resource_key TEXT NOT NULL,
  name TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 0,
  max INTEGER NOT NULL DEFAULT 0,
  recovery_trigger TEXT NOT NULL DEFAULT 'daily_prep',
  shared_group TEXT,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS resource_pool_char_key_uq ON resource_pools(character_id, resource_key);

CREATE TABLE IF NOT EXISTS ability_usage_logs (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  ability_key TEXT NOT NULL,
  npc_id TEXT,
  resource_key TEXT,
  resource_cost INTEGER NOT NULL DEFAULT 0,
  variant TEXT NOT NULL DEFAULT 'standard',
  note TEXT NOT NULL DEFAULT '',
  daily_prep_epoch INTEGER NOT NULL DEFAULT 1,
  used_at TEXT NOT NULL,
  ability_snapshot_json TEXT
);
CREATE INDEX IF NOT EXISTS ability_usage_char_epoch_idx ON ability_usage_logs(character_id, daily_prep_epoch);

CREATE TABLE IF NOT EXISTS research_projects (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  branch_key TEXT NOT NULL,
  scale_key TEXT NOT NULL,
  target_progress INTEGER NOT NULL,
  current_progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_approval',
  outcome_type TEXT NOT NULL DEFAULT 'custom',
  outcome_summary TEXT NOT NULL DEFAULT '',
  spec_details TEXT NOT NULL DEFAULT '',
  creator_character_id TEXT REFERENCES characters(id) ON DELETE SET NULL,
  claimed_by_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS research_projects_campaign_idx ON research_projects(campaign_id);

CREATE TABLE IF NOT EXISTS research_contributions (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  action_record_id TEXT,
  amount INTEGER NOT NULL,
  window_label TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS research_contrib_proj_idx ON research_contributions(project_id);

CREATE TABLE IF NOT EXISTS time_windows (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  volume_number INTEGER NOT NULL,
  sequence_order INTEGER NOT NULL,
  window_type TEXT NOT NULL,
  limit_group_key TEXT NOT NULL,
  name TEXT NOT NULL,
  quota_units INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS time_windows_campaign_idx ON time_windows(campaign_id);

CREATE TABLE IF NOT EXISTS action_records (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  time_window_id TEXT NOT NULL REFERENCES time_windows(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  action_key TEXT NOT NULL,
  action_name TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  target_label TEXT NOT NULL DEFAULT '',
  time_cost INTEGER NOT NULL,
  progress_delta INTEGER NOT NULL DEFAULT 0,
  project_progress_delta INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  corrected_by_audit_id TEXT,
  is_correction INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS action_idempotency_uq ON action_records(campaign_id, idempotency_key);
CREATE INDEX IF NOT EXISTS action_char_window_idx ON action_records(character_id, time_window_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_campaign_idx ON audit_logs(campaign_id);

CREATE TABLE IF NOT EXISTS uploaded_assets (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

export function ensureSchemaInitialized(sqlite: Database.Database): void {
  sqlite.exec(INITIAL_MIGRATION_SQL);
  // Additive, idempotent upgrades preserve existing campaigns and usage history.
  const npcColumns = sqlite.pragma('table_info(npcs)') as Array<{ name: string }>;
  if (!npcColumns.some((column) => column.name === 'custom_coop_config_json')) {
    sqlite.exec('ALTER TABLE npcs ADD COLUMN custom_coop_config_json TEXT');
  }
  if (!npcColumns.some((column) => column.name === 'config_revision')) {
    sqlite.exec('ALTER TABLE npcs ADD COLUMN config_revision INTEGER NOT NULL DEFAULT 0');
  }
  const usageColumns = sqlite.pragma('table_info(ability_usage_logs)') as Array<{ name: string }>;
  if (!usageColumns.some((column) => column.name === 'ability_snapshot_json')) {
    sqlite.exec('ALTER TABLE ability_usage_logs ADD COLUMN ability_snapshot_json TEXT');
  }
}
