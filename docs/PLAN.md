# Campus Chronicle（校园纪事）开发计划与进度

## 项目目标
构建一套面向 TRPG 的 RPG 风格角色成长与战役管理全栈平台。核心采用配置驱动与定义/实例分离架构，内置 Pathfinder 2e《万千之力》玛甘比魔法学院规则预设（`magaambya-sot-v1`），并支持 GM 通过可视化界面全面编辑规则、轨道、NPC、能力、研究项目与游戏日历。

## 技术架构
- **框架与语言**：Next.js 15 (App Router) + React 19 + TypeScript
- **视觉体系**：原创 **Sun-Canopy Grimoire（日冠秘典）** 游戏 UI 设计语言（Tailwind CSS v4 + Lucide 图标 + 切角秘典卡片、火漆印按钮、时间光珠与星图里程碑）
- **持久化**：SQLite (`better-sqlite3`, WAL 模式, `foreign_keys = ON`) + Drizzle ORM
- **规则引擎**：纯 TypeScript 声明式引擎（JSON AST 条件求值、派生指标、节点状态机、共享槽位/去重奖励、规则版本差异与迁移分析），与 HTTP/UI/DB 解耦
- **身份认证**：SealChat Connect 独立适配层（授权码 + `state` CSRF 双检 + 后端 `client_secret` 兑换 + 服务端 Session Cookie），开发环境提供受 `NODE_ENV !== 'production'` 严格限制的模拟登录适配器
- **测试与交付**：Vitest（规则引擎与服务集成测试）+ Playwright（桌面/移动端 E2E 与截图验收）+ Docker Compose 部署

## 阶段里程碑

### Phase 1：工程初始化与规划
- [x] 阅读 `sealchat-connect.md`、`sealchat-connect-site-demo/` 及 `万千之力_玛甘比校园成长规则.md`
- [x] 初始化 Next.js + TypeScript + Tailwind CSS + Drizzle + Vitest + Playwright 工程配置
- [x] 保持现有参考文件不动，规划清晰模块化目录结构

### Phase 2：规则模型、预设与通用规则引擎
- [x] 定义通用 `RulePack` Schema（Zod）与 TypeScript 领域类型
- [x] 将《万千之力》玛甘比规则忠实编码为 `presets/magaambya-sot-v1.json`（标准 4 卷 / 压缩 3 卷参数、3 学业、9 业余、5 学术阶级、6 类协力模板、3 构筑位、2 借用槽、共享重掷与每日资源）
- [x] 实现声明式条件引擎（ALL/ANY/NOT、数值/等级/轨道/节点/能力/资源/标记/阶段/自定义扩展）
- [x] 实现派生数值计算（总学业值、人际网络总值 S、动态协力点上限等）
- [x] 实现奖励生命周期、共享槽位约束、防重复领取与规则版本迁移分析

### Phase 3：原创游戏 UI/UX 视觉系统与交互界面
- [x] 建立 **Sun-Canopy Grimoire** 设计令牌（暖羊皮纸、树冠墨绿、鎏金与赤陶火漆印）
- [x] 构建战役指挥 HUD、移动端底栏、角色书卷总览、一键行动调度器
- [x] 构建成长轨道星图（学业/业余节点与滑出检查器）、NPC 羁绊画廊与分栏档案
- [x] 构建研究工坊蓝图视图、学院历法时间轴与纪事记录
- [x] 构建 GM 工坊（可视化规则/轨道/NPC/能力/日历/审批/规则包迁移编辑器）

### Phase 4：SQLite 数据库与领域服务层
- [x] 设计 Drizzle SQLite Schema 与迁移脚本（23 张规范化表，覆盖认证、战役、角色、轨道、NPC、能力、奖励、资源、研究、历法、行动、审计与上传资产）
- [x] 实现全部领域服务，核心写操作包裹 SQLite 事务与幂等键保护
- [x] 实现多战役数据隔离、GM/玩家权限校验与 GM 审计修正机制

### Phase 5：SealChat Connect 认证与 API 路由
- [x] 实现 `/auth/sealchat/start`、`/auth/sealchat/callback`（支持整页跳转与弹窗 `postMessage`）及服务端会话管理
- [x] 实现开发测试适配器（`NODE_ENV === 'production'` 时强制返回 403）
- [x] 实现全部 RESTful Route Handlers 与本地持久化图片上传服务

### Phase 6：前后端全链路集成
- [x] 将角色书卷、轨道、NPC、研究、日历、GM 工坊与真实 API 完整打通
- [x] 接入上传头像/立绘、显式每日准备恢复、审批与规则升级流

### Phase 7：工程交付、文档与全面测试验收
- [x] 编写 `README.md`、`docs/ARCHITECTURE.md`、`.env.example`、`Dockerfile`、`docker-compose.yml`
- [x] 运行 Vitest 单元测试与服务集成测试（10/10 通过，覆盖 15 项后端与数据持久化验收点）
- [x] 运行 Playwright 桌面端（1440×900）与移动端（390×844）E2E 测试并截图自检，修复 `.canopy-pattern` 背景覆盖及星图节点边距问题后二次截图验收通过
- [x] 运行 Next.js 生产构建与 TypeScript 严格类型检查

## 已知边界与记录
- 本开发环境未提供真实运行中的 SealChat 实例与线上 `CLIENT_ID`/`CLIENT_SECRET` 凭据；认证适配层已按 `sealchat-connect.md` 协议完整实现并通过本地模拟 SealChat HTTP 服务完成端到端握手、CSRF 校验、重放拒绝与身份兑换回归测试；上线部署时填入真实环境变量即可直接接入。
- 原规则 Markdown 未列出具体具名 PF2e 剧情 NPC，因此内置规则预设 `magaambya-sot-v1` 收录全部 6 类协力能力模板（A–F）及标准 5 阶关系轨道模板，未凭空编造原文件未规定的具体机械奖励。
