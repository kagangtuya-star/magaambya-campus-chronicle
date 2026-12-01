import type {
  MigrationImpactReport,
  RulePackConfig,
  RulePackDiffItem,
} from './types';

export function diffRulePacks(
  fromPack: RulePackConfig,
  toPack: RulePackConfig
): RulePackDiffItem[] {
  const diffs: RulePackDiffItem[] = [];

  const fromTracks = new Map(fromPack.tracks.map((t) => [t.key, t]));
  const toTracks = new Map(toPack.tracks.map((t) => [t.key, t]));

  for (const [key, nextTrack] of toTracks) {
    const prevTrack = fromTracks.get(key);
    if (!prevTrack) {
      diffs.push({
        entityType: 'track',
        key,
        changeType: 'added',
        summary: `新增轨道「${nextTrack.name}」`,
      });
      continue;
    }
    if (
      prevTrack.name !== nextTrack.name ||
      prevTrack.maxProgress !== nextTrack.maxProgress ||
      prevTrack.category !== nextTrack.category
    ) {
      diffs.push({
        entityType: 'track',
        key,
        changeType: 'modified',
        summary: `修改轨道「${nextTrack.name}」属性`,
        breakingImpact:
          prevTrack.maxProgress !== nextTrack.maxProgress
            ? '轨道上限变化可能影响现有进度显示'
            : undefined,
      });
    }

    const prevMs = new Map(prevTrack.milestones.map((m) => [m.key, m]));
    const nextMs = new Map(nextTrack.milestones.map((m) => [m.key, m]));
    for (const [mk, nm] of nextMs) {
      const pm = prevMs.get(mk);
      if (!pm) {
        diffs.push({
          entityType: 'milestone',
          key: `${key}:${mk}`,
          changeType: 'added',
          summary: `轨道「${nextTrack.name}」新增节点「${nm.title}」(${nm.threshold})`,
        });
      } else if (
        pm.threshold !== nm.threshold ||
        pm.minLevel !== nm.minLevel ||
        JSON.stringify(pm.rewards) !== JSON.stringify(nm.rewards)
      ) {
        diffs.push({
          entityType: 'milestone',
          key: `${key}:${mk}`,
          changeType: 'modified',
          summary: `节点「${nm.title}」门槛或奖励变更 (${pm.threshold} → ${nm.threshold})`,
          breakingImpact: '已领取该节点的角色将保留历史快照，不会静默覆写',
        });
      }
    }
    for (const [mk, pm] of prevMs) {
      if (!nextMs.has(mk)) {
        diffs.push({
          entityType: 'milestone',
          key: `${key}:${mk}`,
          changeType: 'removed',
          summary: `移除节点「${pm.title}」`,
          breakingImpact: '已领取该节点的历史记录将被保留并标记为旧版本遗留',
        });
      }
    }
  }

  for (const [key, prevTrack] of fromTracks) {
    if (!toTracks.has(key)) {
      diffs.push({
        entityType: 'track',
        key,
        changeType: 'removed',
        summary: `移除轨道「${prevTrack.name}」`,
        breakingImpact: '该轨道上的现有角色进度将被归档保留，不再接收新行动',
      });
    }
  }

  const diffSimple = <T extends { key: string; name: string }>(
    entityType: RulePackDiffItem['entityType'],
    prevList: T[],
    nextList: T[]
  ) => {
    const prevMap = new Map(prevList.map((i) => [i.key, i]));
    const nextMap = new Map(nextList.map((i) => [i.key, i]));
    for (const [k, item] of nextMap) {
      const p = prevMap.get(k);
      if (!p) {
        diffs.push({ entityType, key: k, changeType: 'added', summary: `新增 ${item.name}` });
      } else if (JSON.stringify(p) !== JSON.stringify(item)) {
        diffs.push({ entityType, key: k, changeType: 'modified', summary: `更新 ${item.name}` });
      }
    }
    for (const [k, item] of prevMap) {
      if (!nextMap.has(k)) {
        diffs.push({
          entityType,
          key: k,
          changeType: 'removed',
          summary: `移除 ${item.name}`,
          breakingImpact: '已有记录保持历史引用不受静默删除',
        });
      }
    }
  };

  diffSimple('ability', fromPack.abilities, toPack.abilities);
  diffSimple('resource', fromPack.resources, toPack.resources);
  diffSimple('action', fromPack.actions, toPack.actions);
  diffSimple('slot', fromPack.slots, toPack.slots);
  diffSimple('derivedMetric', fromPack.derivedMetrics, toPack.derivedMetrics);

  return diffs;
}

export function analyzeMigrationImpact(params: {
  fromPack: RulePackConfig;
  toPack: RulePackConfig;
  existingGrants: Array<{ characterId: string; trackKey: string; milestoneKey: string; status: string }>;
  existingProgress: Array<{ characterId: string; trackKey: string; progress: number }>;
}): MigrationImpactReport {
  const { fromPack, toPack, existingGrants, existingProgress } = params;
  const diffs = diffRulePacks(fromPack, toPack);
  const warnings: string[] = [];
  const affectedCharacters = new Set<string>();

  const removedTracks = new Set(
    diffs.filter((d) => d.entityType === 'track' && d.changeType === 'removed').map((d) => d.key)
  );
  const changedMilestones = new Map(
    diffs
      .filter((d) => d.entityType === 'milestone' && (d.changeType === 'removed' || d.changeType === 'modified'))
      .map((d) => [d.key, d])
  );

  for (const prog of existingProgress) {
    if (removedTracks.has(prog.trackKey) && prog.progress > 0) {
      affectedCharacters.add(prog.characterId);
      warnings.push(
        `角色 ${prog.characterId} 在已移除轨道 ${prog.trackKey} 上拥有 ${prog.progress} 点进度，升级时将归档保留`
      );
    }
  }

  for (const grant of existingGrants) {
    const composite = `${grant.trackKey}:${grant.milestoneKey}`;
    const diff = changedMilestones.get(composite);
    if (diff) {
      affectedCharacters.add(grant.characterId);
      warnings.push(
        `角色 ${grant.characterId} 已拥有节点 ${composite}（状态：${grant.status}），受变更影响：${diff.summary}；系统将保留旧快照并标记兼容状态`
      );
    }
  }

  return {
    fromVersion: fromPack.version,
    toVersion: toPack.version,
    diffs,
    affectedCharacterCount: affectedCharacters.size,
    warnings,
    safeToAutoMigrate: removedTracks.size === 0 && warnings.length === 0,
  };
}
