import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const externalIdentities = sqliteTable(
  'external_identities',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    externalId: text('external_id').notNull(),
    rawProfileJson: text('raw_profile_json').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('ext_identity_provider_id_uq').on(table.provider, table.externalId),
    index('ext_identity_user_idx').on(table.userId),
  ]
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('sessions_user_idx').on(table.userId)]
);

export const authStates = sqliteTable('auth_states', {
  state: text('state').primaryKey(),
  intent: text('intent').notNull(),
  popup: integer('popup', { mode: 'boolean' }).notNull().default(false),
  prompt: text('prompt').notNull().default(''),
  userId: text('user_id'),
  redirectAfter: text('redirect_after').notNull().default('/'),
  expiresAt: integer('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const embedRequests = sqliteTable('embed_requests', {
  prepareHash: text('prepare_hash').primaryKey(),
  requestId: text('request_id').notNull(),
  verifierHash: text('verifier_hash').notNull(),
  origin: text('origin').notNull(),
  authState: text('auth_state').unique(),
  expiresAt: integer('expires_at').notNull(),
}, (table) => [index('embed_requests_expiry_idx').on(table.expiresAt)]);

export const embedHandoffs = sqliteTable('embed_handoffs', {
  codeHash: text('code_hash').primaryKey(),
  requestId: text('request_id').notNull(),
  verifierHash: text('verifier_hash').notNull(),
  origin: text('origin').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at').notNull(),
}, (table) => [index('embed_handoffs_expiry_idx').on(table.expiresAt)]);

export const embedSessions = sqliteTable('embed_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  origin: text('origin').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, (table) => [index('embed_sessions_expiry_idx').on(table.expiresAt)]);

export const rulePacks = sqliteTable('rule_packs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  systemTag: text('system_tag').notNull(),
  isBuiltIn: integer('is_built_in', { mode: 'boolean' }).notNull().default(false),
  createdByUserId: text('created_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const ruleVersions = sqliteTable(
  'rule_versions',
  {
    id: text('id').primaryKey(),
    rulePackId: text('rule_pack_id')
      .notNull()
      .references(() => rulePacks.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    configJson: text('config_json').notNull(),
    changelog: text('changelog').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('rule_versions_pack_ver_uq').on(table.rulePackId, table.version),
  ]
);

export const campaigns = sqliteTable('campaigns', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('active'), // active | archived
  variantKey: text('variant_key').notNull(),
  currentStage: integer('current_stage').notNull().default(1),
  rulePackId: text('rule_pack_id').notNull(),
  ruleVersion: text('rule_version').notNull(),
  activeRuleConfigJson: text('active_rule_config_json').notNull(),
  createdByUserId: text('created_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const campaignMembers = sqliteTable(
  'campaign_members',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('player'), // gm | player
    joinedAt: text('joined_at').notNull(),
  },
  (table) => [
    uniqueIndex('campaign_member_uq').on(table.campaignId, table.userId),
    index('campaign_member_user_idx').on(table.userId),
  ]
);

export const characters = sqliteTable(
  'characters',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    title: text('title').notNull().default(''),
    level: integer('level').notNull().default(1),
    ancestryClass: text('ancestry_class').notNull().default(''),
    dormitoryKey: text('dormitory_key'),
    avatarUrl: text('avatar_url'),
    notes: text('notes').notNull().default(''),
    flagsJson: text('flags_json').notNull().default('{}'),
    dailyPrepEpoch: integer('daily_prep_epoch').notNull().default(1),
    lastDailyPrepAt: text('last_daily_prep_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('characters_campaign_idx').on(table.campaignId)]
);

export const npcs = sqliteTable(
  'npcs',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    title: text('title').notNull().default(''),
    organization: text('organization').notNull().default(''),
    tagsJson: text('tags_json').notNull().default('[]'),
    themeKey: text('theme_key'),
    loreTopic: text('lore_topic').notNull().default(''),
    avatarUrl: text('avatar_url'),
    portraitUrl: text('portrait_url'),
    bio: text('bio').notNull().default(''),
    visible: integer('visible', { mode: 'boolean' }).notNull().default(true),
    contactable: integer('contactable', { mode: 'boolean' }).notNull().default(true),
    contactNote: text('contact_note').notNull().default(''),
    customFieldsJson: text('custom_fields_json').notNull().default('{}'),
    customTrackConfigJson: text('custom_track_config_json'),
    customCoopConfigJson: text('custom_coop_config_json'),
    configRevision: integer('config_revision').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('npcs_campaign_idx').on(table.campaignId)]
);

export const npcEvents = sqliteTable(
  'npc_events',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    npcId: text('npc_id')
      .notNull()
      .references(() => npcs.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    milestoneThreshold: integer('milestone_threshold'),
    sortOrder: integer('sort_order').notNull().default(1),
  },
  (table) => [uniqueIndex('npc_event_uq').on(table.npcId, table.eventKey)]
);

export const characterEventCompletions = sqliteTable(
  'character_event_completions',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    note: text('note').notNull().default(''),
    completedAt: text('completed_at').notNull(),
  },
  (table) => [uniqueIndex('char_event_uq').on(table.characterId, table.eventKey)]
);

export const trackProgress = sqliteTable(
  'track_progress',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    trackKey: text('track_key').notNull(),
    category: text('category').notNull(),
    progress: integer('progress').notNull().default(0),
    archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('track_progress_char_key_uq').on(table.characterId, table.trackKey),
    index('track_progress_campaign_idx').on(table.campaignId),
  ]
);

export const rewardGrants = sqliteTable(
  'reward_grants',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    trackKey: text('track_key').notNull(),
    milestoneKey: text('milestone_key').notNull(),
    rewardKey: text('reward_key').notNull(),
    rewardName: text('reward_name').notNull(),
    uniqueKey: text('unique_key'),
    status: text('status').notNull(), // pending_approval | claimed | equipped | revoked
    selectedOption: text('selected_option'),
    installedSlotKey: text('installed_slot_key'),
    effectsSnapshotJson: text('effects_snapshot_json').notNull().default('[]'),
    legacyRuleVersion: text('legacy_rule_version'),
    notes: text('notes'),
    approvedByUserId: text('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('reward_grants_char_idx').on(table.characterId),
    index('reward_grants_campaign_idx').on(table.campaignId),
  ]
);

export const characterAbilities = sqliteTable(
  'character_abilities',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    abilityKey: text('ability_key').notNull(),
    sourceGrantId: text('source_grant_id'),
    installedSlotKey: text('installed_slot_key'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('char_ability_uq').on(table.characterId, table.abilityKey),
  ]
);

export const resourcePools = sqliteTable(
  'resource_pools',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    resourceKey: text('resource_key').notNull(),
    name: text('name').notNull(),
    current: integer('current').notNull().default(0),
    max: integer('max').notNull().default(0),
    recoveryTrigger: text('recovery_trigger').notNull().default('daily_prep'),
    sharedGroup: text('shared_group'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('resource_pool_char_key_uq').on(table.characterId, table.resourceKey),
  ]
);

export const abilityUsageLogs = sqliteTable(
  'ability_usage_logs',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    abilityKey: text('ability_key').notNull(),
    npcId: text('npc_id'),
    resourceKey: text('resource_key'),
    resourceCost: integer('resource_cost').notNull().default(0),
    variant: text('variant').notNull().default('standard'),
    note: text('note').notNull().default(''),
    dailyPrepEpoch: integer('daily_prep_epoch').notNull().default(1),
    usedAt: text('used_at').notNull(),
    abilitySnapshotJson: text('ability_snapshot_json'),
  },
  (table) => [index('ability_usage_char_epoch_idx').on(table.characterId, table.dailyPrepEpoch)]
);

export const researchProjects = sqliteTable(
  'research_projects',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    branchKey: text('branch_key').notNull(),
    scaleKey: text('scale_key').notNull(),
    targetProgress: integer('target_progress').notNull(),
    currentProgress: integer('current_progress').notNull().default(0),
    status: text('status').notNull().default('pending_approval'),
    outcomeType: text('outcome_type').notNull().default('custom'),
    outcomeSummary: text('outcome_summary').notNull().default(''),
    specDetails: text('spec_details').notNull().default(''),
    creatorCharacterId: text('creator_character_id').references(() => characters.id, {
      onDelete: 'set null',
    }),
    claimedByJson: text('claimed_by_json').notNull().default('[]'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('research_projects_campaign_idx').on(table.campaignId)]
);

export const researchContributions = sqliteTable(
  'research_contributions',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => researchProjects.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    actionRecordId: text('action_record_id'),
    amount: integer('amount').notNull(),
    windowLabel: text('window_label').notNull().default(''),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('research_contrib_proj_idx').on(table.projectId)]
);

export const timeWindows = sqliteTable(
  'time_windows',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    volumeNumber: integer('volume_number').notNull(),
    sequenceOrder: integer('sequence_order').notNull(),
    windowType: text('window_type').notNull(), // term | vacation | custom
    limitGroupKey: text('limit_group_key').notNull(),
    name: text('name').notNull(),
    quotaUnits: integer('quota_units').notNull(),
    status: text('status').notNull().default('upcoming'), // upcoming | active | closed
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('time_windows_campaign_idx').on(table.campaignId)]
);

export const actionRecords = sqliteTable(
  'action_records',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    characterId: text('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    timeWindowId: text('time_window_id')
      .notNull()
      .references(() => timeWindows.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    actionKey: text('action_key').notNull(),
    actionName: text('action_name').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    targetLabel: text('target_label').notNull().default(''),
    timeCost: integer('time_cost').notNull(),
    progressDelta: integer('progress_delta').notNull().default(0),
    projectProgressDelta: integer('project_progress_delta').notNull().default(0),
    note: text('note').notNull().default(''),
    correctedByAuditId: text('corrected_by_audit_id'),
    isCorrection: integer('is_correction', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('action_idempotency_uq').on(table.campaignId, table.idempotencyKey),
    index('action_char_window_idx').on(table.characterId, table.timeWindowId),
  ]
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id').references(() => campaigns.id, {
      onDelete: 'cascade',
    }),
    actorUserId: text('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    summary: text('summary').notNull(),
    payloadJson: text('payload_json').notNull().default('{}'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('audit_campaign_idx').on(table.campaignId)]
);

export const uploadedAssets = sqliteTable('uploaded_assets', {
  id: text('id').primaryKey(),
  campaignId: text('campaign_id').references(() => campaigns.id, {
    onDelete: 'set null',
  }),
  uploadedByUserId: text('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  filename: text('filename').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storagePath: text('storage_path').notNull(),
  createdAt: text('created_at').notNull(),
});
