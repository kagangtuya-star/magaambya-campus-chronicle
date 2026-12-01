# Campus Chronicle（校园纪事）

面向 TRPG 的 RPG 风格角色成长与战役管理全栈平台。内置 Pathfinder 2e《万千之力》玛甘比魔法学院规则预设（`magaambya-sot-v1`），同时采用**完全配置驱动**与**定义/实例分离**架构，支持 GM 通过可视化界面全面编辑规则、成长轨道、NPC 羁绊、能力条件、研究项目与游戏内历法。

## 核心特性

- **原创「日冠秘典（Sun-Canopy Grimoire）」RPG 界面**：结合姆旺吉玛甘比学院的暖羊皮纸、雨林树冠墨绿与古铜鎏金视觉语言，提供时间光珠、菱形星图轨道、火漆印操作反馈、NPC 塔罗风格羁绊卡与深色 GM 工坊，适配桌面与移动端。
- **配置驱动的纯函数规则引擎**：无硬编码玛甘比专属分支逻辑；支持声明式 JSON AST 条件组合（`ALL`/`ANY`/`NOT`、等级、轨道进度、派生指标、节点状态、能力、资源、剧情标记、战役阶段、槽位等）与 14 种安全奖励效果。
- **完整玛甘比规则预设 (`presets/magaambya-sot-v1.json`)**：支持 4 卷标准制（+3/行动）与 3 卷压缩制（+4/行动）、3 学业专业、5 学术阶级、9 业余轨道、6 类 NPC 协力模板（A–F）、3 个共享校园构筑位、2 个共享借用槽、共享校园重掷与显式游戏内每日准备。
- **多人合作研究与不可变历法纪事**：研究行动在单一 SQLite 事务内同时推进角色专业与项目进度（不重复计入总学业值），行动提交具备幂等键保护，GM 修正采用不可变审计冲正。
- **SealChat Connect 身份认证**：仅通过 SealChat 登录（无本地密码注册），完整实现 `state` CSRF 双检、后端 `client_secret` 兑换 `code`、稳定 `sub` 绑定、整页跳转与弹窗 `postMessage` 模式；开发环境提供受 `NODE_ENV !== 'production'` 严格限制的模拟登录适配器。

## 快速开始（本地开发）

### 1. 安装依赖与配置环境变量

```bash
npm install
cp .env.example .env.local
```

若本地尚未部署真实 SealChat，在 `.env.local` 中保持 `SEALCHAT_DEV_MODE=true` 即可在登录页使用开发模拟账号体验完整流程（生产构建下自动禁止）。

若接入真实 SealChat，在 SealChat「平台管理 → 外站登录」中登记：
- **回调地址**：`<PUBLIC_URL>/auth/sealchat/callback`
- **入口地址**：`<PUBLIC_URL>/auth/sealchat/start`

并在 `.env.local` 中配置 `SEALCHAT_URL`、`SEALCHAT_CLIENT_ID`、`SEALCHAT_CLIENT_SECRET` 与 `PUBLIC_URL`。

本机频道嵌入统一使用同一个主机名。例如，SealChat 从 `http://127.0.0.1:13211` 打开时，设置 `PUBLIC_URL=http://127.0.0.1:3000`、`SEALCHAT_URL=http://127.0.0.1:13211`，频道嵌入地址使用 `http://127.0.0.1:3000`，登记的回调地址使用 `http://127.0.0.1:3000/auth/sealchat/callback`。不要混用 `localhost` 和 `127.0.0.1`。修改环境变量后重启应用，并重新发起登录。

登录校验和会话 Cookie 使用 `HttpOnly; Path=/; SameSite=Lax`；`PUBLIC_URL` 为 HTTPS 时附加 `Secure`。这个配置适用于上述同站嵌入；跨站嵌入仍可能受浏览器 Cookie 策略限制，单独使用弹窗不能保证 iframe 获得会话。

### 2. 初始化数据库与导入规则预设

```bash
npm run db:migrate
npm run db:seed-preset
```

### 3. 启动开发服务

```bash
npm run dev
```

访问 `http://127.0.0.1:3000`。

## 常用脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 启动本地开发服务器 |
| `npm run build` | 执行 Next.js 生产构建 |
| `npm run start` | 启动生产服务 |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm run db:migrate` | 初始化 / 校验 SQLite 表结构（WAL + 外键） |
| `npm run db:seed-preset` | 将 `presets/*.json` 校验并写入规则预设库 |
| `npm test` | 运行 Vitest 规则引擎与业务服务集成测试 |
| `npm run test:e2e` | 运行 Playwright 桌面与移动端端到端验收测试 |

## Docker Compose 生产部署

1. 复制并编辑 `.env`：

```bash
cp .env.example .env
# 填写真实 PUBLIC_URL、SESSION_SECRET、SEALCHAT_URL、SEALCHAT_CLIENT_ID、SEALCHAT_CLIENT_SECRET
```

2. 构建并启动容器：

```bash
docker compose up -d --build
```

容器将把 SQLite 数据库与上传的图片资源持久化挂载在 `campus_chronicle_data` 卷的 `/app/data` 目录中，应用启动时会自动确保数据库 Schema 就绪并导入内置预设。

## 备份与恢复

SQLite 运行在 WAL 模式，建议在低峰期或使用 SQLite 在线备份命令进行热备：

```bash
# 备份数据库与上传文件（容器内执行）
docker compose exec campus-chronicle node -e "const Database=require('better-sqlite3'); const db=new Database('/app/data/campus-chronicle.db'); db.backup('/app/data/backup-' + Date.now() + '.db').then(()=>console.log('ok'));"

# 导出整个数据卷
docker run --rm -v campus_chronicle_data:/data -v $(pwd):/backup alpine tar czf /backup/cc-backup.tar.gz -C /data .
```

恢复时停止容器，解压 `campus-chronicle.db` 与 `uploads/` 回挂载卷后重启即可。

## 架构文档与开发记录

- [架构设计与数据模型文档](docs/ARCHITECTURE.md)
- [开发计划与进度](docs/PLAN.md)
