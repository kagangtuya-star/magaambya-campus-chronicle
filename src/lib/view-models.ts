import type {
  EvaluatedMilestone,
  RulePackConfig,
  TrackDef,
  NpcCoopConfig,
} from '@/engine/types';
import type { DerivedMetricResult } from '@/engine/derived';

export interface AuthUserDTO {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  sealchatSub: string | null;
}

export interface CampaignSummaryDTO {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'archived';
  variantKey: string;
  currentStage: number;
  rulePackId: string;
  ruleVersion: string;
  role: 'gm' | 'player';
  memberCount: number;
  characterCount: number;
  updatedAt: string;
}

export interface CampaignMemberDTO {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'gm' | 'player';
  joinedAt: string;
}

export interface CharacterSummaryDTO {
  id: string;
  campaignId: string;
  ownerUserId: string | null;
  ownerName: string | null;
  name: string;
  title: string;
  level: number;
  ancestryClass: string;
  dormitoryKey: string | null;
  avatarUrl: string | null;
  notes: string;
}

export interface ResourcePoolDTO {
  key: string;
  name: string;
  description: string;
  current: number;
  max: number;
  recoveryTrigger: string;
  sharedGroup?: string;
}

export interface SlotOccupancyDTO {
  slotKey: string;
  name: string;
  slotType: 'build' | 'borrow';
  tier: number;
  minLevel: number;
  maxFeatLevel?: number;
  description: string;
  installedLabel: string | null;
  grantId: string | null;
  sourceTrackKey: string | null;
  notes: string | null;
}

export interface RewardGrantDTO {
  id: string;
  characterId: string;
  trackKey: string;
  milestoneKey: string;
  rewardKey: string;
  rewardName: string;
  status: string;
  selectedOption: string | null;
  installedSlotKey: string | null;
  legacyRuleVersion: string | null;
  notes: string | null;
  createdAt: string;
}

export interface TrackWithStateDTO {
  track: TrackDef;
  progress: number;
  effectiveCap: number | null;
  milestones: EvaluatedMilestone[];
}

export interface NpcEventDTO {
  id: string;
  eventKey: string;
  title: string;
  description: string;
  milestoneThreshold: number | null;
  completedForCharacter: boolean;
}

export interface NpcWithStateDTO {
  id: string;
  campaignId: string;
  name: string;
  title: string;
  organization: string;
  tags: string[];
  themeKey: string | null;
  loreTopic: string;
  avatarUrl: string | null;
  portraitUrl: string | null;
  bio: string;
  visible: boolean;
  contactable: boolean;
  contactNote: string;
  customFields: Record<string, string>;
  coopConfig: NpcCoopConfig;
  configRevision: number;
  customized: boolean;
  track: TrackDef;
  progress: number;
  effectiveCap: number | null;
  windowInteractionsUsed: number;
  giftUsedThisVolume: boolean;
  dailyCoopCallsUsed: number;
  dailyCoopCallsMax: number | null;
  dailySignatureUsed: boolean;
  milestones: EvaluatedMilestone[];
  events: NpcEventDTO[];
  abilities: Array<{
    key: string;
    name: string;
    tier: string;
    actionCost: string;
    description: string;
    enhancedTier1Desc?: string;
    enhancedTier2Desc?: string;
    unlocked: boolean;
    unlockHint?: string;
    coopCost: number;
    enhancedCost?: number;
    enhancementLevel: 0 | 1 | 2;
    isSignaturePerNpc: boolean;
    dailyLimit?: number | null;
    abilityUsed: number;
    canInvoke: boolean;
    unavailableReason: string;
    canInvokeEnhanced: boolean;
    enhancedUnavailableReason: string;
    resourceCosts: Array<{ resourceKey: string; amount: number }>;
    enhancedResourceCosts?: Array<{ resourceKey: string; amount: number }>;
  }>;
}

export interface ResearchProjectDTO {
  id: string;
  campaignId: string;
  name: string;
  branchKey: string;
  branchName: string;
  scaleKey: string;
  targetProgress: number;
  currentProgress: number;
  status: 'draft' | 'pending_approval' | 'active' | 'completed' | 'archived';
  outcomeType: 'spell' | 'feat' | 'item' | 'custom';
  outcomeSummary: string;
  specDetails: string;
  creatorCharacterId: string | null;
  claimedByCharacterIds: string[];
  contributions: Array<{
    id: string;
    characterId: string;
    characterName: string;
    amount: number;
    windowLabel: string;
    note: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface TimeWindowDTO {
  id: string;
  campaignId: string;
  volumeNumber: number;
  sequenceOrder: number;
  windowType: 'term' | 'vacation' | 'custom';
  limitGroupKey: string;
  name: string;
  quotaUnits: number;
  status: 'upcoming' | 'active' | 'closed';
  spentByCharacter: number;
  remainingByCharacter: number;
  academicGainInVolume: number;
}

export interface ActionRecordDTO {
  id: string;
  characterId: string;
  characterName: string;
  timeWindowId: string;
  windowName: string;
  actionKey: string;
  actionName: string;
  targetType: string;
  targetId: string | null;
  targetLabel: string;
  timeCost: number;
  progressDelta: number;
  projectProgressDelta: number;
  note: string;
  correctedByAuditId: string | null;
  isCorrection: boolean;
  createdAt: string;
}

export interface AuditLogDTO {
  id: string;
  actorUserId: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface CampaignWorkspaceDTO {
  user: AuthUserDTO;
  campaign: CampaignSummaryDTO;
  rulePack: RulePackConfig;
  members: CampaignMemberDTO[];
  characters: CharacterSummaryDTO[];
  activeCharacter: CharacterSummaryDTO | null;
  activeWindow: TimeWindowDTO | null;
  windows: TimeWindowDTO[];
  derived: Record<string, DerivedMetricResult>;
  derivedMilestones: Record<string, EvaluatedMilestone[]>;
  tracks: TrackWithStateDTO[];
  npcs: NpcWithStateDTO[];
  resources: ResourcePoolDTO[];
  slots: SlotOccupancyDTO[];
  ownedAbilities: Array<{
    key: string;
    name: string;
    category: string;
    actionCost: string;
    description: string;
    resourceKey?: string;
    resourceCost?: number;
  }>;
  grants: RewardGrantDTO[];
  pendingApprovals: RewardGrantDTO[];
  researchProjects: ResearchProjectDTO[];
  recentActions: ActionRecordDTO[];
  dormBonusUsedInWindow: boolean;
  lastDailyPrepAt: string | null;
}
