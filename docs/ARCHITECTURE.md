# Campus Chronicle 架构文档

## 1. 分层模块化单体架构

```text
src/
├── engine/      # 纯 TypeScript 规则引擎（无 DB、无 HTTP、无 React）
│   ├── types.ts          # 领域类型（RulePackConfig, ConditionNode, RewardEffect...）
│   ├── schemas.ts        # Zod 规则包与 AST Schema 校验
│   ├── conditions.ts     # 声明式条件求值器（ALL/ANY/NOT + 可扩展自定义检查注册）
│   ├── derived.ts        # 派生指标计算（总学业值、人际网络 S、阶梯阈值表）
│   ├── milestones.ts     # 节点生命周期状态机与章节进度上限
│   ├── npc.ts            # NPC 独立轨道/能力配置校验与统一调用条件求值
│   ├── actions.ts        # 行动前置条件、窗口限次与章节上限校验
│   ├── rewards.ts        # 奖励效果规划、共享槽位约束、防重复领取
│   └── migration.ts      # 规则版本 Diff 与现有角色迁移影响分析
├── db/          # SQLite (better-sqlite3 WAL + foreign_keys=ON) + Drizzle ORM
├── services/    # 领域业务服务层（事务一致性、幂等保护、RBAC 与多战役隔离）
├── app/
│   ├── auth/sealchat/    # SealChat Connect 登录发起、回调兑换与开发模拟适配器
│   ├── api/              # Zod 校验的 RESTful Route Handlers 与本地持久化上传
│   └── campaigns/        # Next.js App Router 页面
└── components/  # 原创 Sun-Canopy Grimoire RPG UI 组件与 GM 可视化编辑器
```

## 2. 核心架构不变量

1. **配置驱动（Data over Code）**：规则引擎不包含任何玛甘比专属硬编码。学业专业、学术阶级、NPC 模板、业余活动、行动种类、时间窗口与派生数值均来自战役独立的 `activeRuleConfigJson`。
2. **定义与实例分离**：`rule_packs` / `rule_versions` 存储版本化预设模板；创建战役时复制为战役独立可编辑配置；角色进度保存在 `track_progress`、`reward_grants`、`resource_pools` 等实例表中。
3. **规则版本安全升级**：升级规则配置前提供 `previewCampaignRuleUpgrade` 差异与影响报告；实际升级时对已移除轨道的进度设置 `archived=1` 而非删除，对受修改节点的已领奖励标注 `legacyRuleVersion` 并保留 `effectsSnapshotJson`，绝不静默覆写或删除历史。
4. **事务与幂等性**：
   - `executeCharacterAction` 在同一 SQLite 事务内完成额度校验、唯一幂等键去重、轨道进度更新、研究项目双进度更新、动态资源上限同步与审计日志写入。
   - 已执行行动不可直接删除，仅可由 GM 调用 `gmCorrectAction` 生成带审计 ID 的冲正条目并原子回退进度。
5. **游戏内资源独立于现实日期**：所有每日资源与每 NPC 每日协力调用次数均绑定角色 `dailyPrepEpoch`，仅在玩家/GM 显式执行「每日准备」时递增恢复，绝不依赖系统日期自动重置。
6. **认证与权限边界**：
   - 仅支持 SealChat Connect（无密码注册）；按验证后的 `sub` 绑定 `external_identities`。
   - 发起授权时同时将随机 `state` 存入 `auth_states` 表与 `HttpOnly` Cookie，回调时双端核对并单次消费，防御登录 CSRF。
   - 独立页面使用 Cookie；iframe 使用内存中的 Bearer 应用令牌，所有 API 请求 `credentials: 'omit'`。每次弹窗使用独立 state Cookie，回调只交接 60 秒一次性码，凭 iframe 预先生成的随机凭据兑换 15 分钟令牌。
   - `embed_requests` / `embed_handoffs` / `embed_sessions` 持久化凭据哈希、来源与过期时间；交接码在 SQLite 事务内原子兑换。统一 `requireCurrentUser` 优先严格解析 Bearer，拒绝错误凭据回退 Cookie，业务 RBAC 保持不变。
   - 所有战役读写操作均通过 `requireCampaignMembership` / `requireCampaignGm` / `requireCharacterAccess` 强制隔离跨战役与跨角色访问。

## 3. NPC 独立配置与编辑

- GM 在「NPC 工坊」创建 NPC 时可选 A–F 初始预设或空白自定义，再通过「编辑轨道与能力」编辑资料、成长节点、剧情门槛、奖励选项与任意数量的协力能力。
- 新 NPC 将预设复制为 `custom_track_config_json` 和 `custom_coop_config_json`，互不影响，也不随模板更新自动变化。旧 NPC 的空配置字段继续回退到原模板；首次自定义时冻结当前有效轨道与能力。
- 能力关联稳定的节点标识，以领取节点后解锁为准；额外条件、强化条件、资源消耗、能力限次、NPC 总限次与签名协力共享限次通过统一求值函数供玩家界面与调用服务使用。
- 保存前提供影响预览，使用 `config_revision` 检测并发修改，并在同一事务中更新配置、同步剧情事件、标记受影响历史奖励及写入前后配置审计。进度标识始终为 `npc:<npcId>`。
- 修改或移除节点不删除进度、奖励效果快照或剧情完成记录，也不自动重新结算奖励。移除事件定义保留为历史，当前界面只展示现有轨道引用的事件。一个节点有多个奖励定义时，领取其中一个选项。
- 调用日志保存能力快照；修改或移除能力不重置当日已用次数，签名协力历史也不随定义变化。每日恢复仍以角色显式 `dailyPrepEpoch` 为准。
- 数据库启动检查以幂等的增量列迁移兼容已有 SQLite 数据。规则效果沿用现有声明式奖励系统；能力中的 TRPG 效果说明供桌面游戏结算，不执行任意脚本。
