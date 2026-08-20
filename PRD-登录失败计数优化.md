# PRD：登录失败计数优化方案

## 1. 问题背景

### 1.1 问题描述

当前系统的登录模块**没有任何登录失败计数机制**，仅依赖全局 `express-rate-limit`（15 分钟内 100 次请求）做粗粒度限流。该限流针对所有路由，无法对登录接口做针对性防护，存在以下问题：

- **无账户级防护**：攻击者可对单个账户进行无限制的暴力破解尝试（只要不触达全局 100 次/15 分钟阈值）
- **无 IP 级防护**：同一 IP 对多账户的撞库攻击无法被识别和阻断
- **误锁隐患（设计前置规避）**：若简单采用"纯 IP 计数"方案，会导致同一 IP 下一个用户的失败影响其他用户（公司/学校/家庭/公共 WiFi 场景）。本方案在从无到有建立计数机制时，直接采用双维度计数以规避此问题

### 1.2 问题影响

| 影响对象 | 影响描述 |
|---------|---------|
| 合法用户 | 账户可被暴力破解，安全性无保障 |
| 系统可用性 | 无针对性限流，登录接口可被滥用 |
| 安全性 | 无法针对特定账户或 IP 进行保护 |

### 1.3 当前实现分析

**文件位置**：[notes/server.js](file:///e:/My留言板/notes/server.js)（原生 JavaScript 单文件后端，451 行，所有路由内联）

**技术栈**（[notes/package.json](file:///e:/My留言板/notes/package.json)）：
- express ^4.18.2、sqlite3 ^5.1.6（异步回调式）
- bcryptjs ^2.4.3（密码哈希）、express-session ^1.17.3（session 鉴权）
- helmet、express-rate-limit ^7.1.5、cors

**当前登录核心逻辑**（[server.js 第 267-301 行](file:///e:/My留言板/notes/server.js#L267-L301)）：

```javascript
app.post('/api/login', async (req, res) => {
  const { username, password, redirect } = req.body;
  // ...
  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    // ...
    const passwordMatch = await bcrypt.compare(password, user.password);
    // ...
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.role = user.role;
    res.json({ success: true, redirectUrl: targetUrl });
  });
});
```

**当前防护现状**：
- 全局限流：[server.js 第 36-40 行](file:///e:/My留言板/notes/server.js#L36-L40)，`express-rate-limit` 15 分钟 100 次，适用所有路由
- **无登录失败计数**：`login_attempts` 表不存在，无任何失败计数、IP 锁定、用户锁定、验证码逻辑
- 管理后台登录 [server.js 第 325-343 行](file:///e:/My留言板/notes/server.js#L325-L343) 同样无防护

**当前数据库表**（[server.js 第 49-68 行](file:///e:/My留言板/notes/server.js#L49-L68)）：仅 `users`、`messages` 两张表，字段命名采用 snake_case

---

## 2. 解决方案

### 2.1 设计目标

1. **建立账户级防护**：针对单个 username 的暴力破解进行计数和锁定
2. **建立 IP 级防护**：针对同一 IP 的撞库行为进行计数和锁定
3. **消除误锁**：一个用户的失败不影响同一 IP 下的其他用户（双维度独立计数）
4. **向后兼容**：不改动现有 `users`/`messages` 表结构，仅新增表；不改变 session 鉴权方式和登录入口（username）

### 2.2 核心思路

建立 **"username 级 + IP 级"** 双维度失败计数：

| 维度 | 计数对象 | 适用场景 |
|------|---------|---------|
| username 级 | 特定 username 的失败次数 | 防止针对单个账户的暴力破解 |
| IP 级 | 特定 IP 的失败次数（聚合该 IP 下所有 username） | 防止同一 IP 的频繁请求/撞库 |

统一用 `username` 标识用户（注册用户和未注册用户均用其输入的 username），不再使用 userId 或 emailHash。

### 2.3 阈值规则

| 失败维度 | 阈值 | 触发行为 |
|---------|------|---------|
| username 级 | 5 次 | 锁定该 username 登录（无论来自哪个 IP），15 分钟 |
| IP 级 | 仅计数监控 | 不触发锁定（IP 计数保留，供后续验证码阶段使用） |

> **设计说明**：IP 级锁定会误伤同 IP 下的其他合法用户（公司/学校/家庭/公共 WiFi），因此本次移除 IP 级锁定，仅保留 username 级锁定。IP 级计数保留为后续验证码阶段的输入（如 IP 计数达 5 次要求验证码）。
>
> **验证码阈值（后续阶段，本次不实现）**：username 级 3 次 / IP 级 5 次要求验证码。验证码系统作为独立后续项目，详见第 12 章。

---

## 3. 数据库设计

### 3.1 新建表结构

**表名**：`login_attempts`（**全新创建**，现有数据库中不存在该表）

字段命名采用 snake_case，与现有 `users`/`messages` 表风格一致：

| 字段名 | 类型 | 说明 |
|-------|------|------|
| id | INTEGER PRIMARY KEY AUTOINCREMENT | 主键，自增 |
| ip | TEXT NOT NULL | 客户端 IP 地址 |
| username | TEXT | 用户名（注册/未注册均用此字段；为 NULL 时表示该 IP 的聚合记录） |
| attempt_count | INTEGER DEFAULT 0 | 失败次数 |
| locked_until | INTEGER DEFAULT 0 | 锁定截止时间戳（毫秒，0=未锁定） |
| created_at | INTEGER DEFAULT 0 | 创建时间戳（毫秒） |

**存储约定**：
- username 级记录：`ip = ? AND username = ?`（一行记录一个 IP 下一个 username 的计数）
- IP 级聚合记录：`ip = ? AND username IS NULL`（一行记录一个 IP 的聚合计数）

**索引设计**：

| 索引名 | 字段 | 说明 |
|-------|------|------|
| idx_login_attempts_ip_username | ip, username | 加速按 IP+username 查询 |
| idx_login_attempts_ip | ip | 加速按 IP 查询聚合记录 |

### 3.2 数据迁移

**无需迁移**。因 `login_attempts` 表当前不存在，使用 `CREATE TABLE IF NOT EXISTS` 创建即可，对现有 `users`/`messages` 数据零影响。具体 SQL 见第 11.2 节。

---

## 4. API 接口设计

### 4.1 登录接口

**接口路径**：`POST /api/login`（现有路由，扩展返回结构）

**请求参数**（保持现有字段不变）：

| 参数名 | 类型 | 必填 | 说明 |
|-------|------|------|------|
| username | string | 是 | 用户名 |
| password | string | 是 | 用户密码（明文传输，服务端 bcrypt 校验） |
| redirect | string | 否 | 登录成功后的跳转地址 |

**响应结构**（扩展）：

```json
{
  "success": boolean,
  "redirectUrl": string,
  "error": string,
  "locked": boolean,
  "lockType": "user" | "ip" | null,
  "remainingSeconds": number,
  "attemptCount": {
    "user": number,
    "ip": number
  }
}
```

**字段说明**：
- `success`/`redirectUrl`/`error`：保持现有语义
- `locked`：是否因失败计数被锁定
- `lockType`：锁定来源（`user`=username 级锁定，`ip`=IP 级锁定，`null`=未锁定）
- `remainingSeconds`：锁定剩余秒数（未锁定时为 0）
- `attemptCount.user`/`attemptCount.ip`：当前 username 级 / IP 级失败次数（供前端提示）

> 不含 `token`（session 鉴权无 token）、不含 `requireCaptcha`（验证码后续阶段）。

### 4.2 管理员解锁接口

**接口路径**：`POST /api/admin/unlock`（需管理员 session）

**请求参数**：

| 参数名 | 类型 | 必填 | 说明 |
|-------|------|------|------|
| username | string | 否 | 要解锁的用户名（至少提供 username 或 ip 之一） |
| ip | string | 否 | 要解锁的 IP（仅删除该 IP 的聚合记录，不影响该 IP 下各 username 记录） |

**响应结构**：

```json
{
  "success": boolean,
  "unlocked": { "user": boolean, "ip": boolean },
  "error": string
}
```

**行为说明**：解锁即删除 `login_attempts` 中对应记录（含计数和锁定时间），完全重置。用于误锁快速恢复。

---

## 5. 业务逻辑设计

### 5.1 登录流程

```mermaid
flowchart TD
    A[用户发起登录请求] --> B[获取客户端 IP]
    B --> C[查询 username 级失败记录]
    B --> D[查询 IP 级失败记录（仅计数）]
    C --> E{username 被锁定?}
    E -->|是| G[返回锁定错误+剩余时间]
    E -->|否| H[bcrypt 校验密码]
    H -->|失败| I[递增 username 级 + IP 级计数]
    I --> J{username 计数 >= 5?}
    J -->|是| K[锁定该 username 15 分钟]
    J -->|否| L[返回失败+当前计数]
    K --> L
    H -->|成功| M[重置该 username 在所有 IP 的记录]
    M --> N[写 session, 返回 redirectUrl]
```

### 5.2 失败计数逻辑

统一用 `username` 标识，不再区分注册/未注册用户：

| 步骤 | 操作 |
|------|------|
| 1 | 查询 `login_attempts` 表中 `ip = ? AND username = ?` 的记录（username 级） |
| 2 | 查询 `login_attempts` 表中 `ip = ? AND username IS NULL` 的记录（IP 级聚合） |
| 3 | 两者分别递增 `attempt_count`（记录不存在则 INSERT，存在则 UPDATE） |
| 4 | 仅 username 级判断是否设置 `locked_until`（5 次触发，锁定 15 分钟）；IP 级只计数不锁定 |

### 5.3 重置逻辑

**登录成功时**：

| 步骤 | 操作 |
|------|------|
| 1 | 删除该 username 在所有 IP 下的失败记录（`DELETE FROM login_attempts WHERE username = ?`） |
| 2 | 删除该 IP 下该 username 的记录（已被步骤 1 覆盖） |
| 3 | IP 级聚合记录（`username IS NULL`）**不重置**，防止同一 IP 下其他恶意用户利用成功登录清零 |

---

## 6. 代码修改计划

### 6.1 文件修改清单

| 文件 | 修改内容 |
|------|---------|
| [notes/loginAttemptService.js](file:///e:/My留言板/notes/loginAttemptService.js) | **新建**独立模块，封装计数/锁定/重置/查询逻辑 |
| [notes/server.js](file:///e:/My留言板/notes/server.js) | 新建 `login_attempts` 表（[第 48-68 行](file:///e:/My留言板/notes/server.js#L48-L68) `db.serialize` 块内）；`require` 引入模块；改写 `POST /api/login`（[第 267-301 行](file:///e:/My留言板/notes/server.js#L267-L301)）和 `POST /api/admin/login`（[第 325-343 行](file:///e:/My留言板/notes/server.js#L325-L343)）；增加获取客户端 IP 的辅助函数 |
| [notes/client/src/views/Login.vue](file:///e:/My留言板/notes/client/src/views/Login.vue) | 增加锁定提示和剩余时间展示 |
| [notes/client/src/stores/auth.js](file:///e:/My留言板/notes/client/src/stores/auth.js) | 处理新的响应字段（locked/remainingSeconds/attemptCount） |

### 6.2 核心方法设计

`loginAttemptService.js` 导出的函数（驼峰命名，统一用 Promise 包装，参考 [server.js 第 357-366 行](file:///e:/My留言板/notes/server.js#L357-L366) 已有的 Promise 包装模式）：

| 函数名 | 参数 | 返回值 | 说明 |
|-------|------|-------|------|
| `getUserAttempt(ip, username)` | ip: string, username: string | Promise\<AttemptRecord\> | 获取 username 级失败记录 |
| `getIpAttempt(ip)` | ip: string | Promise\<AttemptRecord\> | 获取 IP 级聚合记录 |
| `incrementUserAttempt(ip, username)` | ip: string, username: string | Promise\<number\> | 递增 username 级计数，返回新计数 |
| `incrementIpAttempt(ip)` | ip: string | Promise\<number\> | 递增 IP 级聚合计数，返回新计数 |
| `lockUser(ip, username, durationMs)` | ip: string, username: string, durationMs: number | Promise\<void\> | 锁定该 username |
| `lockIp(ip, durationMs)` | ip: string, durationMs: number | Promise\<void\> | 锁定该 IP |
| `resetUserAttempts(username)` | username: string | Promise\<void\> | 删除该 username 在所有 IP 的记录 |
| `resetIpUserAttempt(ip, username)` | ip: string, username: string | Promise\<void\> | 删除该 IP 下该 username 的记录 |

**AttemptRecord 结构**（字段名与数据库列名保持一致，遵循现有代码从 db 取数后直接使用的风格）：
```javascript
{ ip, username, attempt_count, locked_until, created_at }
```

**模块顶部常量**：
```javascript
const USER_LOCK_THRESHOLD = 5;      // username 级锁定阈值
const IP_LOCK_THRESHOLD = 10;       // IP 级锁定阈值
const USER_LOCK_DURATION_MS = 15 * 60 * 1000;  // username 级锁定 15 分钟
const IP_LOCK_DURATION_MS = 30 * 60 * 1000;    // IP 级锁定 30 分钟
```

---

## 7. 测试计划

### 7.1 功能测试

| 测试用例 | 步骤 | 预期结果 |
|---------|------|---------|
| 同一用户不同 IP | 用户 A 在 IP1 失败 5 次，在 IP2 尝试登录 | IP2 可正常登录（username 级记录按 IP 隔离） |
| 不同用户同一 IP | 用户 A 在 IP1 失败 5 次，用户 B 在 IP1 尝试登录 | 用户 B 可正常登录（username 级独立） |
| username 级锁定 | 用户 A 在任意 IP 失败 5 次 | 该 username 在对应 IP 被锁定 |
| IP 级锁定 | 多个 username 在同一 IP 累计失败 10 次 | 该 IP 被锁定（聚合记录） |
| 登录成功重置 | 用户 A 在 IP1 失败 3 次后登录成功 | 用户 A 的 username 级计数清零 |
| 未注册用户计数 | 用不存在的 username 登录失败 | 按输入的 username 计数 |

### 7.2 边界测试

| 测试用例 | 步骤 | 预期结果 |
|---------|------|---------|
| 锁定过期自动解锁 | 锁定 15 分钟后尝试 | 可正常尝试 |
| 并发登录 | 同一 username 在两个 IP 同时登录失败 | 各自独立计数 |
| 阈值临界 | 失败 4 次后第 5 次 | 第 5 次失败触发锁定 |

---

## 8. 安全考虑

### 8.1 账户枚举防护

- 无论用户是否存在，统一返回"用户名或密码错误"（保持 [server.js 第 276、285 行](file:///e:/My留言板/notes/server.js#L276-L285) 现有逻辑）
- 通过 username 查询，未注册用户同样计入失败计数，避免攻击者通过响应差异枚举账户

### 8.2 SQL 注入防护

- 全部使用参数化查询（`?` 占位符），与现有代码风格一致
- 模块内所有 SQL 均不拼接字符串

### 8.3 验证码防护

**后续阶段实现，本次不涉及。** 详见第 12 章。

---

## 9. 实施步骤

| 阶段 | 步骤 | 时间预估 |
|------|------|---------|
| 第一阶段 | 在 server.js 新建 `login_attempts` 表 + 编写 `loginAttemptService.js` | 1 天 |
| 第二阶段 | 改写 `POST /api/login` 和 `POST /api/admin/login` 路由接入计数逻辑 | 1 天 |
| 第三阶段 | 前端 `Login.vue` + `auth.js` 适配锁定提示 | 0.5 天 |
| 第四阶段 | 功能测试和边界测试 | 1 天 |
| 第五阶段 | 部署上线和回归测试 | 0.5 天 |

---

## 10. 风险评估

| 风险项 | 风险等级 | 应对措施 |
|-------|---------|---------|
| session 鉴权与新计数逻辑的并发安全 | 中 | sqlite3 单写并发，关键操作用事务；登录路由串行 await |
| 客户端 IP 获取准确性 | 中 | 若部署在反向代理后需配置 `app.set('trust proxy', ...)`，否则 `req.ip` 取到代理 IP |
| 性能影响 | 低 | 新增两个索引，查询走索引；每次登录增加 2 次查询 + 2 次写 |
| 向后兼容 | 低 | 对现有 `users`/`messages` 表零改动，仅新增 `login_attempts` 表 |
| 锁定策略冲突 | 低 | 明确优先级：username 级锁定与 IP 级锁定任一触发即拒绝登录 |

---

## 11. 附录

### 11.1 新旧逻辑对比

| 维度 | 旧逻辑（真实） | 新逻辑 |
|------|-------|-------|
| 计数机制 | 无（仅全局 rate-limit 15min/100 次） | username 级锁定 + IP 级仅计数 |
| 登录入口 | username | username（不变） |
| 密码哈希 | bcrypt | bcrypt（不变） |
| 鉴权方式 | express-session | express-session（不变） |
| 误锁风险 | 无计数故无误锁，但也无防护 | 消除（仅 username 级锁定，不影响同 IP 其他用户） |
| 锁定范围 | 无 | username 级（IP 级仅计数不锁定） |
| 重置机制 | 无 | 登录成功重置该 username 所有记录 |
| 管理员解锁 | 无 | 支持（POST /api/admin/unlock） |

### 11.2 数据库建表 SQL

```sql
CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  username TEXT,
  attempt_count INTEGER DEFAULT 0,
  locked_until INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_username ON login_attempts(ip, username);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip);
```

---

## 12. 后续阶段：验证码系统

验证码作为独立后续项目，本次方案不实现。后续范围初步规划：

- **生成服务**：后端生成图形/行为验证码
- **存储**：可复用 `login_attempts` 表扩展或新建 `captcha` 表，绑定 IP 防复用
- **校验 API**：独立的验证码校验接口
- **前端 UI**：`Login.vue` 增加验证码输入框与展示
- **触发阈值**（待细化）：username 级 3 次 / IP 级 5 次要求验证码

本次方案的数据库表结构、API 响应字段已为后续接入验证码预留扩展空间（如响应结构可新增 `requireCaptcha` 字段）。
