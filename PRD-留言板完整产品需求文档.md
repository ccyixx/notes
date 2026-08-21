# 留言板 — 完整产品需求文档 (PRD)

> 版本：v1.0  
> 最后更新：2026-08-21  
> 项目根目录：[e:\My留言板](file:///e:/My留言板)

---

## 目录

- [1. 产品概述](#1-产品概述)
- [2. 功能需求](#2-功能需求)
- [3. 用户角色与权限](#3-用户角色与权限)
- [4. 数据模型](#4-数据模型)
- [5. 安全需求](#5-安全需求)
- [6. 非功能需求](#6-非功能需求)
- [7. 架构设计](#7-架构设计)
- [8. 用户流程](#8-用户流程)
- [9. 验收标准](#9-验收标准)

---

## 1. 产品概述

### 1.1 产品定位

留言板是一个轻量级的全栈 Web 应用，允许用户自由发表留言、查看他人留言，并管理自己的个人资料。提供管理员后台进行用户与内容管理。核心特色是内置了 **TOTP 两步验证**（RFC 6238 合规）以及完整的**登录安全防护机制**（失败计数、图形验证码、账户锁定）。

### 1.2 目标用户

| 用户类型 | 描述 |
|---------|------|
| 普通用户 | 注册账号后可以发表留言、查看留言列表、管理个人资料、开启 TOTP 两步验证 |
| 管理员 | 管理用户账号（禁用/删除/解锁）、管理留言内容、查看系统统计数据 |
| 游客 | 仅可浏览公开留言列表，无法发表或管理 |

### 1.3 核心价值

- **简单易用**：注册即用，快速发表留言
- **安全可靠**：TOTP 两步验证 + 登录防护 + 数据加密，多重安全防护
- **双前端架构**：同时提供 EJS 服务端渲染和 Vue 3 SPA 两种前端方案

### 1.4 技术栈概览

| 层级 | 技术 | 版本 |
|------|------|------|
| 后端运行时 | Node.js | 20 (Alpine) |
| 后端框架 | Express | ^4.18.2 |
| 数据库 | SQLite3 | ^5.1.6 |
| 模板引擎 | EJS | Express 内建 |
| 密码哈希 | bcryptjs | ^2.4.3 |
| 会话管理 | express-session | ^1.17.3 |
| 前端框架 | Vue 3 + Vue Router 4 | ^3.4.0 / ^4.2.0 |
| 构建工具 | Vite | ^5.0.0 |
| 容器化 | Docker + Docker Compose | — |

---

## 2. 功能需求

### 2.1 用户端功能

#### 2.1.1 用户注册

- **入口**：`/register` 页面
- **接口**：`POST /api/register`
- **输入字段**：用户名（必填）、密码（必填，≥6 位）、确认密码（必填）、邮箱（选填）
- **校验规则**：
  - 用户名唯一性校验（服务端查重）
  - 邮箱唯一性校验（若填写）
  - 密码与确认密码一致性校验
  - 密码长度 ≥ 6 位
- **成功行为**：注册成功后自动登录（写入 session），跳转到首页
- **失败处理**：返回明确中文错误提示

#### 2.1.2 用户登录

- **入口**：`/login` 页面
- **接口**：`POST /api/login`
- **输入字段**：用户名、密码、验证码（条件要求）、redirect（可选跳转地址）
- **安全流程**（详见第 5 章）：
  1. 检查用户名级锁定（失败 ≥ 5 次锁定 3 分钟）
  2. 失败次数 ≥ 3 次时要求图形验证码
  3. bcrypt 校验密码
  4. 密码正确但已启用 TOTP → 进入两步验证阶段
  5. 密码正确且未启用 TOTP → 直接登录
- **成功行为**：写入 session（userId / username / role），返回 redirectUrl
- **失败处理**：返回错误信息 + 锁定状态 + 失败计数

#### 2.1.3 留言列表查看

- **入口**：首页 `/`
- **接口**：`GET /api/messages`
- **返回数据**：留言内容、发表用户、头像、时间、是否当前用户拥有
- **排序**：按创建时间倒序

#### 2.1.4 发表留言

- **接口**：`POST /api/message`（需登录）
- **输入**：content（≤ 500 字符）
- **校验**：非空、长度限制
- **成功后**：刷新留言列表

#### 2.1.5 删除留言

- **接口**：`DELETE /api/message/:id`（需登录，仅限自己的留言）
- **权限**：仅留言所有者可删除
- **成功后**：刷新留言列表

#### 2.1.6 个人资料管理

- **入口**：`/profile` 页面（需登录）
- **接口**：`GET /api/profile`、`POST /api/profile`
- **可修改字段**：邮箱
- **展示信息**：用户名、邮箱、加入时间、我的留言列表

#### 2.1.7 TOTP 两步验证管理

详见 [TOTP登录认证-设计与实现文档.md](file:///e:/My留言板/TOTP登录认证-设计与实现文档.md)，此处仅列功能概要：

- **启用 TOTP**：在个人中心发起，展示二维码与密钥，验证 6 位码后启用
- **关闭 TOTP（管理员）**：需输入密码确认身份，防止会话劫持后被恶意关闭
- **解绑 TOTP（普通用户）**：不能自行解绑，需提交解绑申请（选择原因后提交），由管理员在后台审批
- **状态查询**：在个人中心显示当前 TOTP 启用状态及是否有待处理的解绑申请

### 2.2 管理后台功能

#### 2.2.1 管理员登录

- **入口**：`/admin/login` 页面
- **接口**：`POST /api/admin/login`
- **流程**：与普通用户登录一致，同样支持 TOTP 两步验证
- **默认账号**：admin / admin123（首次启动自动创建）

#### 2.2.2 仪表板

- **入口**：`/admin/dashboard`（需管理员权限）
- **接口**：`GET /api/admin/stats`
- **展示数据**：总用户数、总留言数、今日留言数

#### 2.2.3 用户管理

- **入口**：`/admin/users`（需管理员权限）
- **接口**：
  - `GET /api/admin/users` — 获取用户列表
  - `PUT /api/admin/users/:id/status` — 禁用/启用用户
  - `DELETE /api/admin/users/:id` — 删除用户（不可删除自己）
  - `POST /api/admin/unlock` — 解锁被锁定的用户（按 username 或 ip）
- **展示信息**：所有用户列表，含状态、角色、TOTP 启用状态、最近登录时间

#### 2.2.4 留言管理

- **入口**：`/admin/messages`（需管理员权限）
- **接口**：
  - `GET /api/admin/messages` — 获取所有留言
  - `DELETE /api/admin/messages/:id` — 删除任意留言

#### 2.2.5 TOTP 解绑申请管理

- **入口**：`/admin/totp-requests`（需管理员权限）
- **接口**：
  - `GET /api/admin/totp-requests?status=pending` — 获取解绑申请列表（支持按状态筛选）
  - `POST /api/admin/totp-requests/:id/approve` — 批准解绑申请
  - `POST /api/admin/totp-requests/:id/reject` — 拒绝解绑申请
- **功能说明**：
  - 普通用户不能自行解绑 TOTP，需通过个人中心提交解绑申请
  - 用户提交申请时需选择原因（换设备了/忘记密码了/不想使用TOTP了/其他原因）
  - 管理员在后台查看待处理申请列表，可批准或拒绝
  - 批准后自动解除该用户的 TOTP 绑定（清除 `totp_secret` 和 `totp_enabled`）
  - 拒绝后申请状态变为"已拒绝"，用户可重新提交
  - 管理员本人仍保留直接关闭自己 TOTP 的能力（需输入密码确认）

### 2.3 安全功能

#### 2.3.1 TOTP 两步验证

- 遵循 RFC 6238 标准
- 基于 HMAC-SHA1 算法，30 秒步长，6 位动态码
- 密钥使用 AES-256-GCM 加密存储
- 校验 ±1 时间窗容错（90 秒）
- 常量时间比较防止时序攻击

#### 2.3.2 登录失败计数与锁定

- 双维度计数：**用户名级** + **IP 级**
- 用户名级失败 ≥ 3 次 → 要求图形验证码
- 用户名级失败 ≥ 5 次 → 锁定 3 分钟
- IP 级仅计数监控，不触发锁定（避免误伤同 IP 其他用户）
- 登录成功后重置该用户名的所有失败记录

#### 2.3.3 图形验证码

- 基于 `svg-captcha` 库
- 4 位字符，含噪点干扰
- 存储在 session 中，校验后立即销毁（防重放）

#### 2.3.4 速率限制

- 基于 `express-rate-limit`
- 15 分钟内最多 100 次请求（全局）

#### 2.3.5 密码加密

- 基于 `bcryptjs`，10 轮 salt

#### 2.3.6 TOTP 密钥加密存储

- AES-256-GCM 认证加密
- 加密密钥来自环境变量 `TOTP_ENCRYPTION_KEY`（开发环境有安全兜底）

---

## 3. 用户角色与权限

| 功能 | 游客 | 普通用户 | 管理员 |
|------|------|---------|--------|
| 浏览留言列表 | ✅ | ✅ | ✅ |
| 注册 | ✅ | — | — |
| 登录 | ✅ | — | — |
| 发表留言 | ❌ | ✅ | ✅ |
| 删除自己的留言 | ❌ | ✅ | ✅ |
| 个人资料管理 | ❌ | ✅ | ✅ |
| TOTP 管理（启用/关闭） | ❌ | 管理员✅ / 普通用户仅可申请解绑 | ✅（可自行关闭） |
| 解绑 TOTP 申请 | ❌ | ✅（提交申请） | ✅（审批） |
| 管理后台入口 | ❌ | ❌ | ✅ |
| 用户管理 | ❌ | ❌ | ✅ |
| 留言管理 | ❌ | ❌ | ✅ |
| 系统统计查看 | ❌ | ❌ | ✅ |
| 解锁用户 | ❌ | ❌ | ✅ |

---

## 4. 数据模型

### 4.1 users 表

存储于 [notes/data/messages.db](file:///e:/My留言板/notes/data/messages.db)，建表 SQL 见 [server.js 第 60-72 行](file:///e:/My留言板/notes/server.js#L60-L72)：

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 用户 ID |
| username | TEXT | NOT NULL UNIQUE | 用户名 |
| email | TEXT | UNIQUE | 邮箱（可选） |
| password | TEXT | NOT NULL | bcrypt 哈希密码 |
| avatar | TEXT | — | 头像 URL（预留） |
| status | INTEGER | DEFAULT 1 | 1=正常 0=禁用 |
| role | TEXT | DEFAULT 'user' | 'user' 或 'admin' |
| totp_secret | TEXT | — | TOTP 密钥（AES-256-GCM 加密后存储） |
| totp_enabled | INTEGER | DEFAULT 0 | 0=未启用 1=已启用 |
| last_login | DATETIME | — | 最近登录时间 |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

### 4.2 messages 表

建表 SQL 见 [server.js 第 89-96 行](file:///e:/My留言板/notes/server.js#L89-L96)：

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 留言 ID |
| user_id | INTEGER | NOT NULL, FK → users(id) | 发表用户 |
| content | TEXT | NOT NULL | 留言内容（≤ 500 字符） |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 发表时间 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

### 4.3 login_attempts 表

建表 SQL 见 [server.js 第 98-108 行](file:///e:/My留言板/notes/server.js#L98-L108)：

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 记录 ID |
| ip | TEXT | NOT NULL | 客户端 IP |
| username | TEXT | — | 用户名（NULL 表示 IP 级聚合记录） |
| attempt_count | INTEGER | DEFAULT 0 | 失败次数 |
| locked_until | INTEGER | DEFAULT 0 | 锁定截止时间戳（毫秒，0=未锁定） |
| created_at | INTEGER | DEFAULT 0 | 创建时间戳（毫秒） |

**索引**：

| 索引名 | 字段 | 说明 |
|--------|------|------|
| idx_login_attempts_ip_username | ip, username | 加速按 IP+用户名查询 |
| idx_login_attempts_ip | ip | 加速按 IP 查询聚合记录 |

### 4.4 totp_unbind_requests 表

建表 SQL 见 [server.js 第 112-121 行](file:///e:/My留言板/notes/server.js#L112-L121)：

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | INTEGER | PRIMARY KEY AUTOINCREMENT | 申请 ID |
| user_id | INTEGER | NOT NULL, FK → users(id) | 申请人 |
| reason | TEXT | NOT NULL | 解绑原因 |
| status | TEXT | DEFAULT 'pending' | 'pending' / 'approved' / 'rejected' |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 申请时间 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

---

## 5. 安全需求

### 5.1 认证安全

| 需求 | 实现方式 | 参考位置 |
|------|---------|---------|
| 密码哈希 | bcrypt 10 轮 | [server.js 第 291 行](file:///e:/My留言板/notes/server.js#L291) |
| TOTP 两步验证 | RFC 6238 + HMAC-SHA1 | [totpService.js](file:///e:/My留言板/notes/totpService.js) |
| 登录失败锁定 | 用户名级 ≥5 次锁定 3 分钟 | [loginAttemptService.js 第 1-3 行](file:///e:/My留言板/notes/loginAttemptService.js#L1-L3) |
| 图形验证码 | 失败 ≥3 次时要求 | [server.js 第 352-362 行](file:///e:/My留言板/notes/server.js#L352-L362) |
| 速率限制 | 15 分钟 100 次 | [server.js 第 47-51 行](file:///e:/My留言板/notes/server.js#L47-L51) |

### 5.2 会话安全

| 需求 | 实现方式 | 参考位置 |
|------|---------|---------|
| Cookie 安全 | httpOnly + sameSite: 'lax' | [server.js 第 35-45 行](file:///e:/My留言板/notes/server.js#L35-L45) |
| HTTPS 支持 | 环境变量 `FORCE_HTTPS` 控制 secure flag | [server.js 第 42 行](file:///e:/My留言板/notes/server.js#L42) |
| 会话过期 | 24 小时 | [server.js 第 40 行](file:///e:/My留言板/notes/server.js#L40) |
| 预认证会话 | 5 分钟过期，防止 TOTP 验证阶段拖太久 | [server.js 第 394-402 行](file:///e:/My留言板/notes/server.js#L394-L402) |

### 5.3 数据安全

| 需求 | 实现方式 | 参考位置 |
|------|---------|---------|
| TOTP 密钥加密 | AES-256-GCM 认证加密 | [totpService.js 第 112-140 行](file:///e:/My留言板/notes/totpService.js#L112-L140) |
| 加密密钥来源 | 环境变量 `TOTP_ENCRYPTION_KEY` | [server.js 第 16-17 行](file:///e:/My留言板/notes/server.js#L16-L17) |
| SQL 注入防护 | 参数化查询（`?` 占位符） | 全项目 |

### 5.4 防暴力破解

- **用户名级锁定**：针对同一用户名的暴力破解，5 次失败锁定 3 分钟
- **IP 级计数监控**：记录同一 IP 的聚合失败次数，但不触发锁定（避免误伤）
- **验证码**：3 次失败后强制要求图形验证码，增加自动化攻击成本
- **速率限制**：全局 15 分钟 100 次请求兜底

### 5.5 防枚举攻击

- 无论用户是否存在，统一返回"用户名或密码错误"
- 未注册的用户名同样计入失败计数（防止攻击者通过响应差异枚举有效账户）

---

## 6. 非功能需求

### 6.1 性能

| 指标 | 目标 |
|------|------|
| 页面加载时间 | ≤ 2s（Vue SPA 首屏） |
| API 响应时间 | ≤ 500ms（95 分位） |
| 并发用户数 | 支持 50 并发（SQLite 单写限制） |
| 数据库 | SQLite 单文件，适合小规模部署 |

### 6.2 可用性

| 需求 | 说明 |
|------|------|
| 启动方式 | `node server.js` 一键启动，无额外配置 |
| 数据库初始化 | 首次启动自动建表 + 创建默认管理员 |
| 故障恢复 | 重启后数据库数据持久化，不丢失 |
| 前端 HMR | Vite 开发服务器支持热模块替换 |

### 6.3 兼容性

| 项 | 兼容目标 |
|----|---------|
| 浏览器 | Chrome / Firefox / Edge / Safari 最新版本 |
| 验证器 App | Google Authenticator / Microsoft Authenticator / Authy 等（RFC 6238 兼容） |
| 部署环境 | 裸机 / Docker / Docker Compose |

### 6.4 可维护性

- 后端单文件 [server.js](file:///e:/My留言板/notes/server.js)（793 行）集中管理路由和中间件
- 服务模块独立：`totpService.js`、`loginAttemptService.js`、`captchaService.js` 各司其职
- 前端 API 封装：`api/index.js` 统一管理所有接口调用

### 6.5 可扩展性

- 支持替换数据库（SQLite → PostgreSQL/MySQL）
- 密钥加密支持轮换（预留 `keyId` 前缀机制）
- 前端可独立部署（Nginx 反向代理到后端）

---

## 7. 架构设计

### 7.1 系统架构

```
┌─────────────────────────────────────────────────────────────┐
│                       浏览器                                 │
│  (Vue 3 SPA @ localhost:8081  /  EJS SSR @ localhost:3000)  │
└──────────────────┬──────────────────────────────────────────┘
                   │ HTTP / JSON
                   ▼
┌─────────────────────────────────────────────────────────────┐
│                    Express 后端 (端口 3000)                    │
│                                                             │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌──────────┐  │
│  │  Helmet   │  │   CORS    │  │  Session  │  │ RateLimit│  │
│  └───────────┘  └───────────┘  └───────────┘  └──────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │                  路由层 (server.js)                   │   │
│  │  /api/messages  /api/login  /api/admin/*  /api/totp/*│   │
│  └──────────────────────────────────────────────────────┘   │
│                          │                                   │
│  ┌───────────┐  ┌───────────────┐  ┌──────────────────┐    │
│  │totpService│  │loginAttemptSvc│  │  captchaService   │    │
│  └─────┬─────┘  └───────┬───────┘  └────────┬─────────┘    │
│        │                │                    │              │
│        ▼                ▼                    ▼              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │                    SQLite 数据库                       │   │
│  │  users  │  messages  │  login_attempts  │  totp_unbind_requests │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### 7.2 Docker 部署架构

```
┌─────────────────────────────────────────────────────────────┐
│                   Docker Compose                             │
│                                                             │
│  ┌──────────────────────┐   ┌──────────────────────────┐   │
│  │   api (端口 3000)     │   │  client (端口 8081)       │   │
│  │   Node.js 20 Alpine   │   │  Nginx Alpine            │   │
│  │   ┌────────────────┐  │   │  ┌────────────────────┐  │   │
│  │   │ server.js      │  │   │  │ Vue 3 SPA (dist)   │  │   │
│  │   │ totpService.js │  │   │  │ nginx.conf         │  │   │
│  │   │ loginAttempt.. │  │◄──┤  │ 反向代理 /api/     │  │   │
│  │   │ captchaService │  │   │  │ 到 api:3000        │  │   │
│  │   │ SQLite DB      │  │   │  └────────────────────┘  │   │
│  │   └────────────────┘  │   └──────────────────────────┘   │
│  └──────────────────────┘                                    │
│           │                                                   │
│           ▼                                                   │
│     volumes: ./data:/app/data  (持久化 SQLite)                │
└─────────────────────────────────────────────────────────────┘
```

### 7.3 前后端交互

| 前端 | 后端 | 方式 |
|------|------|------|
| Vue 3 SPA (Vite 开发) | Express 开发服务器 | Vite proxy 配置（`/api` → `localhost:3000`） |
| Vue 3 SPA (Docker 生产) | Express 生产服务器 | Nginx 反向代理 |
| EJS 模板 | Express 内建 | 服务端直接渲染 |

---

## 8. 用户流程

### 8.1 注册流程

```mermaid
flowchart TD
    A[访问 /register] --> B[填写用户名/密码/邮箱]
    B --> C[提交 POST /api/register]
    C --> D{用户名唯一?}
    D -->|否| E[返回"用户名已被占用"]
    D -->|是| F{邮箱唯一?}
    F -->|否| G[返回"邮箱已被占用"]
    F -->|是| H[bcrypt 哈希密码]
    H --> I[写入 users 表]
    I --> J[写入 session 自动登录]
    J --> K[跳转首页]
```

### 8.2 登录流程（含 TOTP）

```mermaid
flowchart TD
    A[访问 /login] --> B[输入用户名/密码]
    B --> C[提交 POST /api/login]
    C --> D{检查锁定}
    D -->|锁定| E[返回锁定错误+剩余秒数]
    D -->|未锁定| F{失败≥3次?}
    F -->|是| G[要求验证码]
    F -->|否| H[bcrypt 校验密码]
    G --> H
    H -->|密码错误| I[记录失败次数]
    I --> J{失败≥5次?}
    J -->|是| K[锁定账户3分钟]
    J -->|否| L[返回错误+失败计数]
    K --> L
    H -->|密码正确| M[重置失败计数]
    M --> N{TOTP已启用?}
    N -->|是| O[设置预认证session]
    O --> P[返回 requireTotp: true]
    P --> Q[前端切换到TOTP输入界面]
    Q --> R[输入6位码→POST /api/login/totp-verify]
    R --> S{校验TOTP}
    S -->|失败| T[记录失败次数]
    T --> U{失败≥5次?}
    U -->|是| V[删除预认证session]
    U -->|否| W[返回错误]
    S -->|成功| X[写入正式session]
    X --> Y[跳转目标页面]
    N -->|否| X
```

### 8.3 TOTP 启用流程

```mermaid
flowchart TD
    A[登录后进入 /profile] --> B[点击"启用两步验证"]
    B --> C[POST /api/totp/setup]
    C --> D[后端生成密钥+otpauth URL+二维码]
    D --> E[前端展示二维码+密钥文本]
    E --> F[用户用验证器App扫码]
    F --> G[用户输入6位码]
    G --> H[POST /api/totp/enable]
    H --> I{校验TOTP}
    I -->|失败| J[返回错误]
    I -->|成功| K[AES-256-GCM加密密钥]
    K --> L[写入数据库 totp_secret]
    L --> M[设置 totp_enabled=1]
    M --> N[返回成功]
    N --> O[前端更新状态为"已启用"]
```

### 8.4 管理员后台流程

```mermaid
flowchart TD
    A[访问 /admin/login] --> B[登录（同8.2流程）]
    B --> C[跳转 /admin/dashboard]
    C --> D[查看仪表板统计]
    D --> E{选择操作}
    E -->|用户管理| F[查看用户列表]
    F --> F1[禁用/启用用户]
    F --> F2[删除用户]
    F --> F3[解锁用户]
    E -->|留言管理| G[查看所有留言]
    G --> G1[删除留言]
    E -->|解绑申请| H[查看待处理解绑申请]
    H --> H1[批准解绑]
    H --> H2[拒绝解绑]
    E -->|退出| I[退出登录]
```

---

## 9. 验收标准

### 9.1 功能验收

| 编号 | 验收项 | 预期结果 |
|------|--------|---------|
| F-01 | 用户注册（正常） | 注册成功，自动登录，跳转首页 |
| F-02 | 用户注册（用户名重复） | 提示"用户名已被占用" |
| F-03 | 用户登录（正常） | 登录成功，跳转目标页面 |
| F-04 | 用户登录（密码错误） | 提示"用户名或密码错误"，失败计数递增 |
| F-05 | 用户登录（失败≥3次） | 出现图形验证码输入框 |
| F-06 | 用户登录（失败≥5次） | 锁定 3 分钟，按钮显示倒计时 |
| F-07 | 发表留言 | 成功发表，留言出现在列表 |
| F-08 | 删除留言 | 自己的留言可删除，他人的不可删除 |
| F-09 | 个人资料更新 | 邮箱可正常修改 |
| F-10 | 启用 TOTP | 二维码+密钥展示，输入 6 位码后启用成功 |
| F-11 | 登录 TOTP 验证 | 已启用用户登录时要求输入 6 位码 |
| F-12 | 关闭 TOTP（管理员） | 输入密码确认后关闭 |
| F-13 | 管理员登录 | 进入管理后台 |
| F-14 | 管理员用户管理 | 可禁用/启用/删除/解锁用户，查看最近登录时间与 TOTP 状态 |
| F-15 | 管理员留言管理 | 可查看/删除任意留言 |
| F-16 | 用户提交解绑申请 | 填写原因后提交，管理员可见待处理申请 |
| F-17 | 管理员批准解绑 | 批准后用户 TOTP 被解除，状态变为"已批准" |
| F-18 | 管理员拒绝解绑 | 拒绝后申请状态变为"已拒绝" |

### 9.2 安全验收

| 编号 | 验收项 | 预期结果 |
|------|--------|---------|
| S-01 | TOTP 密钥加密存储 | 数据库中 `totp_secret` 为加密格式，非明文 Base32 |
| S-02 | TOTP 校验常量时间 | 使用 `crypto.timingSafeEqual` 防时序攻击 |
| S-03 | 登录失败锁定 | 5 次失败后锁定，前端显示倒计时 |
| S-04 | 验证码防重放 | 校验后 session 中验证码立即删除 |
| S-05 | 未注册用户防枚举 | 返回信息与注册用户一致 |
| S-06 | 预认证会话过期 | 5 分钟后 TOTP 验证阶段过期 |
| S-07 | 关闭 TOTP 需密码（管理员） | 输入密码才能关闭两步验证 |
| S-08 | 普通用户不可自行解绑 TOTP | 普通用户需提交申请，由管理员审批 |
| S-09 | 解绑申请防重复提交 | 已有待处理申请时，不可重复提交 |

### 9.3 性能验收

| 编号 | 验收项 | 预期结果 |
|------|--------|---------|
| P-01 | 首页加载 | ≤ 2s |
| P-02 | 登录接口响应 | ≤ 500ms |
| P-03 | 留言列表接口 | ≤ 500ms |
| P-04 | 并发登录 | 用户名级计数独立，互不影响 |

---

> **文档版本记录**  
> v1.0 (2026-08-21)：初始版本，覆盖完整项目功能