# Campus Chronicle（校园纪事）

面向 TRPG 的 RPG 风格角色成长与战役管理全栈平台。内置 Pathfinder 2e《万千之力》玛甘比魔法学院规则预设（`magaambya-sot-v1`），同时采用**完全配置驱动**与**定义/实例分离**架构，支持 GM 通过可视化界面全面编辑规则、成长轨道、NPC 羁绊、能力条件、研究项目与游戏内历法。

## 核心特性

- **原创「日冠秘典（Sun-Canopy Grimoire）」RPG 界面**：结合姆旺吉玛甘比学院的暖羊皮纸、雨林树冠墨绿与古铜鎏金视觉语言，提供时间光珠、菱形星图轨道、火漆印操作反馈、NPC 塔罗风格羁绊卡与深色 GM 工坊，适配桌面与移动端。
- **配置驱动的纯函数规则引擎**：无硬编码玛甘比专属分支逻辑；支持声明式 JSON AST 条件组合（`ALL`/`ANY`/`NOT`、等级、轨道进度、派生指标、节点状态、能力、资源、剧情标记、战役阶段、槽位等）与 14 种安全奖励效果。
- **完整玛甘比规则预设 (`presets/magaambya-sot-v1.json`)**：支持 4 卷标准制（+3/行动）与 3 卷压缩制（+4/行动）、3 学业专业、5 学术阶级、9 业余轨道、6 类 NPC 协力模板（A–F）、3 个共享校园构筑位、2 个共享借用槽、共享校园重掷与显式游戏内每日准备。
- **多人合作研究与不可变历法纪事**：研究行动在单一 SQLite 事务内同时推进角色专业与项目进度（不重复计入总学业值），行动提交具备幂等键保护，GM 修正采用不可变审计冲正。
- **SealChat Connect 身份认证**：仅通过 SealChat 登录（无本地密码注册），支持独立页面 Cookie 会话与跨站 iframe 的一次性交接码 / Bearer 会话，不依赖第三方 Cookie；开发环境提供受 `NODE_ENV !== 'production'` 严格限制的模拟登录适配器。

## 快速开始（本地开发）

### 1. 安装依赖与配置环境变量

```bash
npm install
cp .env.example .env.local
```

若本地尚未部署真实 SealChat，在 `.env.local` 中保持 `SEALCHAT_DEV_MODE=true` 即可在登录页使用开发模拟账号体验完整流程（生产构建下自动禁止）。

若接入真实 SealChat，在 SealChat「平台管理 → 外站登录」中登记：
- **回调地址**：`<CAMPUS_PUBLIC_URL>/auth/sealchat/callback`
- **入口地址**：`<CAMPUS_PUBLIC_URL>/auth/sealchat/start`

并在 `.env.local` 中配置 `SEALCHAT_URL`、`SEALCHAT_CLIENT_ID`、`SEALCHAT_CLIENT_SECRET` 与 `CAMPUS_PUBLIC_URL`。

`CAMPUS_PUBLIC_URL` 统一用于生成弹窗入口、授权回调及 Cookie/CORS 来源。它优先于兼容旧部署的 `PUBLIC_URL`，避免同一终端或多个网站继承通用 `PUBLIC_URL` 时跳到别的网站。两者都未配置时使用 `http://localhost:<PORT>`（默认端口 3000）。例如登记 `http://127.0.0.1:3000/auth/sealchat/callback` 时，将 `CAMPUS_PUBLIC_URL` 设为 `http://127.0.0.1:3000`，不要混用 `localhost:5174`。SealChat 与应用可以跨站部署。嵌入页面可以通过其他应用访问地址打开，弹窗认证和后续 API 使用后端返回的应用服务地址。修改环境变量后重启应用，并重新发起登录。

独立页面的会话 Cookie，以及顶层弹窗中每次请求独立的 state Cookie，使用 `HttpOnly; Path=/; SameSite=Lax`；有效公开地址为 HTTPS 时附加 `Secure`。iframe 自动使用下述 Bearer 会话，也可以用 `?embed=1` 显式启用。

### 跨站 iframe 登录与 sandbox

```html
<iframe
  src="https://campus.example.com/login?embed=1"
  title="校园纪事"
  style="width:100%;height:900px;border:0"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
></iframe>
```

用户点击后同步打开空白弹窗，页面生成随机 `requestId`（16 字节）和 `verifier`（32 字节），调用 `POST /api/embed/prepare` 获取弹窗地址。顶层弹窗完成 SealChat 授权后，仅通过 `postMessage` 返回绑定请求的一次性交接码；页面核对服务 origin、弹窗引用、消息类型和请求 ID，再提交原始凭据兑换应用令牌。消息不传递身份、SealChat 登录凭证或长期令牌。

| 接口 | 契约 |
| --- | --- |
| `GET /api/auth/config` | 无凭据的公开认证配置，不返回用户身份或密钥。 |
| `POST /api/embed/prepare` | `{ requestId, verifier }` → `{ startUrl }`；10 分钟有效，只能发起一次。 |
| `POST /api/embed/exchange` | `{ handoffCode, requestId, verifier }` → `{ sessionToken, expiresIn: 900 }`；交接码 60 秒有效，数据库事务保证只兑换一次。 |
| `GET /api/embed/session` | Bearer → `{ user, expiresAt }`，不回退 Cookie。 |
| `POST /api/embed/logout` | Bearer → `{ ok: true }`，立即撤销当前令牌。现有 `/api/auth/logout` 也支持 Bearer。 |

准备记录、交接码和会话存入 SQLite，凭据和令牌只保存哈希，并绑定浏览器 API 请求的来源。错误来源、请求 ID 或凭据不消费合法交接码。嵌入模式的所有业务 API（包括上传）均使用 `Authorization: Bearer ...` 和 `credentials: 'omit'`；业务权限继续按本站账号和战役成员校验。普通 URL iframe 仅在当前标签页的 `sessionStorage` 保存应用令牌、服务来源与服务端到期时间；刷新后先核对本站配置，再向服务端验证会话。opaque 来源或存储不可用时只保存在内存。恢复不会延长 15 分钟有效期，也不保证关闭重开后仍登录。待处理记录和会话各有 1000 条容量保护；公网部署还应在反向代理按客户端 IP 限流。

普通页面使用数据库持久会话和 HttpOnly Cookie；嵌入弹窗仅授权当前应用令牌，不写入或覆盖普通页面身份，退出嵌入会话也不影响普通页面。长期静默登录需要另行设计：优先考虑同站 HTTPS、各应用独立子域名和 host-only Cookie。Cookie 不按端口隔离，同主机不同端口不构成身份边界；跨站 iframe 也不能依赖第三方 Cookie。

`allow-popups allow-popups-to-escape-sandbox` 必须在所有祖先 iframe 中允许。弹窗会脱离 sandbox，原 iframe 保持隔离。SealChat 新版容器已提供这些权限；手写嵌入需要自行配置。被拦截时页面显示错误，不回退到 iframe 内跳转。跨站 URL iframe 中的 `allow-same-origin` 保留应用自己的 origin，不会让它与 SealChat 同源。

opaque origin 的 HTML / `srcdoc` 宿主不必添加 `allow-same-origin`。HTML 中可放置上述指向应用的 iframe；祖先的 opaque 限制仍可能传递给应用。API 支持 `Origin: null`，并为页面路由与 Next.js 静态资源提供无凭据 CORS，以兼容 opaque 环境中的客户端导航。普通来源的弹窗消息使用精确 `targetOrigin`，只有 opaque 来源使用 `'*'`，接收方仍执行全部消息校验。不要把 Next.js 渲染出的 HTML 直接复制成独立应用。

嵌入接口允许任意 HTTP(S) 来源及 opaque origin，无需配置来源白名单。`/api/embed/*` 使用 `Access-Control-Allow-Origin: *`；其他业务 API 为调用来源返回无凭据 CORS。opaque origin 不能区分具体宿主，不能把 Origin 或 CORS 当作用户身份认证。CORS 不启用 `Access-Control-Allow-Credentials`；跨来源业务请求必须携带应用令牌，错误 Bearer 不会回退 Cookie。

生产部署推荐 HTTPS，并检查代理的 CSP `frame-ancestors`、`X-Frame-Options` 和 HTTPS 混合内容限制。授权链路中不能用切断 `window.opener` 的 COOP 策略；应用认证响应显式使用 `unsafe-none`，SealChat 与代理也必须兼容。SealChat 退出不会自动撤销本站会话。嵌入模式不展示依赖 Cookie 的开发模拟登录入口。

认证回归命令（使用本机模拟 SealChat，无需真实账号）：

```bash
npm test -- tests/services/embed-auth.test.ts tests/services/embed-client.test.ts
npx --no-install playwright test --config playwright.embed.config.ts
```

浏览器回归使用 `localhost` 宿主和 `127.0.0.1` 应用构造跨站环境，覆盖 URL iframe、无 `allow-same-origin` 的 HTML `srcdoc` 祖先、真实弹窗、业务读写、SPA 导航、刷新、注销和弹窗拦截；需要本机已有 Playwright Chromium，或设置 `PLAYWRIGHT_CHANNEL=chrome` 使用已安装的 Chrome。测试数据库使用 `test-results/embed-session.db`，不访问业务数据库。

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
