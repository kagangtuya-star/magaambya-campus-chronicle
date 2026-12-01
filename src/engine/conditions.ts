import type {
  CharacterEvaluationState,
  ConditionEvaluationResult,
  ConditionNode,
} from './types';

export type CustomConditionHandler = (
  params: Record<string, unknown> | undefined,
  state: CharacterEvaluationState,
  context: { selfTrackKey?: string }
) => ConditionEvaluationResult;

const customCheckRegistry = new Map<string, CustomConditionHandler>();

export function registerCustomConditionCheck(
  checkType: string,
  handler: CustomConditionHandler
): void {
  customCheckRegistry.set(checkType, handler);
}

export function evaluateCondition(
  node: ConditionNode | undefined,
  state: CharacterEvaluationState,
  context: { selfTrackKey?: string } = {}
): ConditionEvaluationResult {
  if (!node) return { passed: true, reasons: [] };

  const resolveTrackKey = (key: string) =>
    key === '$SELF' ? context.selfTrackKey || key : key;

  switch (node.op) {
    case 'ALL': {
      const reasons: string[] = [];
      let allPassed = true;
      for (const child of node.conditions) {
        const res = evaluateCondition(child, state, context);
        if (!res.passed) {
          allPassed = false;
          reasons.push(...res.reasons);
        }
      }
      return { passed: allPassed, reasons };
    }
    case 'ANY': {
      if (node.conditions.length === 0) return { passed: true, reasons: [] };
      const allReasons: string[] = [];
      for (const child of node.conditions) {
        const res = evaluateCondition(child, state, context);
        if (res.passed) return { passed: true, reasons: [] };
        allReasons.push(...res.reasons);
      }
      return {
        passed: false,
        reasons: [`需满足任一条件：${allReasons.join(' 或 ')}`],
      };
    }
    case 'NOT': {
      const res = evaluateCondition(node.condition, state, context);
      return res.passed
        ? { passed: false, reasons: ['不满足反向前置条件'] }
        : { passed: true, reasons: [] };
    }
    case 'LEVEL_GTE': {
      const passed = state.level >= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要角色等级 ${node.value} 级（当前 ${state.level} 级）`] };
    }
    case 'LEVEL_LTE': {
      const passed = state.level <= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`角色等级需不高于 ${node.value} 级`] };
    }
    case 'TRACK_PROGRESS_GTE': {
      const tk = resolveTrackKey(node.trackKey);
      const current = state.trackProgress[tk] ?? 0;
      const passed = current >= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要轨道 ${tk} 进度达到 ${node.value}（当前 ${current}）`] };
    }
    case 'TRACK_PROGRESS_LTE': {
      const tk = resolveTrackKey(node.trackKey);
      const current = state.trackProgress[tk] ?? 0;
      const passed = current <= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`轨道 ${tk} 进度需不高于 ${node.value}`] };
    }
    case 'DERIVED_GTE': {
      const current = state.derivedMetrics?.[node.metricKey] ?? 0;
      const passed = current >= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要派生指标 ${node.metricKey} ≥ ${node.value}（当前 ${current}）`] };
    }
    case 'DERIVED_LTE': {
      const current = state.derivedMetrics?.[node.metricKey] ?? 0;
      const passed = current <= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`派生指标 ${node.metricKey} 需 ≤ ${node.value}`] };
    }
    case 'MILESTONE_CLAIMED': {
      const tk = resolveTrackKey(node.trackKey);
      const passed = Boolean(state.claimedMilestones[`${tk}:${node.milestoneKey}`]);
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要先领取前置节点 ${node.milestoneKey}`] };
    }
    case 'HAS_ABILITY': {
      const passed = state.ownedAbilities.has(node.abilityKey);
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要拥有能力 ${node.abilityKey}`] };
    }
    case 'RESOURCE_GTE': {
      const current = state.resources[node.resourceKey]?.current ?? 0;
      const passed = current >= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`资源 ${node.resourceKey} 不足（需要 ${node.value}，当前 ${current}）`] };
    }
    case 'FLAG_SET': {
      const actual = state.flags[node.flag];
      const passed =
        node.expected === undefined ? Boolean(actual) : actual === node.expected;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要状态标记 ${node.flag}`] };
    }
    case 'EVENT_COMPLETED': {
      const passed = state.completedEvents.has(node.eventKey);
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要完成剧情事件 ${node.eventKey}`] };
    }
    case 'STAGE_GTE': {
      const passed = state.campaignStage >= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`需要战役进入第 ${node.value} 阶段（当前第 ${state.campaignStage} 阶段）`] };
    }
    case 'STAGE_LTE': {
      const passed = state.campaignStage <= node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`仅限第 ${node.value} 阶段及之前`] };
    }
    case 'STAGE_EQ': {
      const passed = state.campaignStage === node.value;
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`仅限第 ${node.value} 阶段`] };
    }
    case 'SLOT_AVAILABLE': {
      const passed = !state.occupiedSlots[node.slotKey];
      return passed
        ? { passed: true, reasons: [] }
        : { passed: false, reasons: [`槽位 ${node.slotKey} 已被占用`] };
    }
    case 'CUSTOM_CHECK': {
      const handler = customCheckRegistry.get(node.checkType);
      if (!handler) {
        return { passed: false, reasons: [`未注册的自定义条件类型：${node.checkType}`] };
      }
      return handler(node.params, state, context);
    }
  }
}
