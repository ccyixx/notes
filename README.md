# 留言板 (Notes Message Board)

一个基于 **Express + Vue 3 + SQLite** 的全栈留言板，支持用户注册 / 登录 / 个人资料 / 发表留言，管理员后台，以及完整的 **登录失败计数 + 图形验证码 + 账户锁定** 安全机制。

## 技术栈

| 层 | 技术 |
|----|------|
| 后端 | Node.js + Express 4 + express-session + EJS 视图 |
| 数据库 | SQLite（`notes/data/messages.db`，首次启动自动建表） |
| 验证码 | svg-captcha（图形验证码，session 存储，校验即失效） |
| 前端 | Vue 3 + Vite + Pinia + Vue Router 4（位于 `notes/client`） |
| 部署 | Dockerfile / docker-compose.yml 已内置（可选） |

## 目录结构

```
.
├── PRD-登录失败计数优化.md       # 登录失败计数 & 锁定 & 验证码需求文档
├── notes/
│   ├── server.js                 # Express 入口（/api/* 接口 + EJS 页面）
│   ├── loginAttemptService.js    # 双维度（用户名+IP）失败计数/锁定服务
│   ├── captchaService.js         # 图形验证码生成与校验服务
│   ├── package.json              # 后端依赖
│   ├── views/                    # 旧 EJS 页面
│   ├── public/                   # 旧静态资源
│   ├── data/                     # SQLite 数据目录（messages.db 存放于此，已在 .gitignore 中忽略）
│   ├── .gitignore                # notes 内部 node_modules / dist / *.db 忽略
│   └── client/                   # Vue 3 前端（主 UI）
│       ├── src/
│       │   ├── views/Login.vue   # 登录页（验证码 / 锁定倒计时 UI）
│       │   ├── stores/auth.js    # Pinia：登录状态与 fetch
│       │   ├── router/           # 路由
│       │   └── components/       # 通用组件（Alert、Navbar 等）
│       ├── vite.config.js        # Vite 已配置 /api 代理到 http://localhost:3000
│       └── package.json
└── .gitignore                    # 根级忽略（.trae/ 等工作目录）
```

## 启动步骤

### 1. 后端（端口 3000）

```powershell
cd notes
npm install              # 首次安装依赖
node server.js           # 启动（常驻）
```

启动后接口：
- `POST /api/register`  注册
- `POST /api/login`     登录（带验证码与锁定逻辑）
- `GET  /api/captcha`   获取 SVG 图形验证码（session 存储）
- `GET  /api/messages`  留言列表
- `POST /api/messages`  发表留言（需登录）
- `GET  /api/admin/*`   管理员接口

### 2. 前端（端口 8081，另开终端）

```powershell
cd notes/client
npm install              # 首次安装依赖
npm run dev              # 启动 Vite 开发服务器（HMR）
```

浏览器打开 http://localhost:8081/ ，点击右上 **登录**。

## 登录安全机制（按 PRD）

失败计数为双维度（**用户名** 与 **IP 地址**）独立计数：

| 阈值 | 行为 |
|------|------|
| 用户名级失败 ≥ 3 次 | 登录页出现 **图形验证码**（`requireCaptcha = true`），必须输入正确才能继续；错误的验证码直接返回"验证码错误"，**不增加**密码层面的失败计数 |
| 用户名级失败 ≥ 5 次 | 账号锁定 **3 分钟**：前端按钮显示"锁定中（XXXs）"且禁用所有输入框，到期自动恢复并清零计数 |
| IP 级 | 仅计数、不独立锁定；所有锁定均基于 **用户名** 维度，避免误伤共享 IP 用户 |

- 验证码：`svg-captcha` 生成，存储在 `req.session.captcha`，校验成功后立即删除防止重放
- 锁定到期清零：登录请求进入时如 `locked_until < now`，会把该用户该 IP 的 `attempt_count` 与 `locked_until` 全部复位
- 登录成功：双维度计数全部清零

管理员后台入口：http://localhost:8081/admin/login 。

## 管理员账号

数据库启动后会自动插入默认管理员（若不存在）：
- 用户名：`admin`
- 密码：`admin123`
- 登录后在"用户管理"中可禁用 / 解锁普通用户

## 说明

- 测试账号与数据请不要直接修改 `notes/data/messages.db`；若需要从头测试登录计数，可重启后端（或删除 db 文件重新初始化，首次启动会自动 seed 默认管理员）。
- 本仓库不包含 `node_modules/` 与 `messages.db`（已在 `.gitignore` 中忽略）。
