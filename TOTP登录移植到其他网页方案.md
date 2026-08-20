# 将 TOTP 登录集成到其他网页 — 详细方案

> 目标：把本项目（[e:\TOTP登录](file:///e:/TOTP登录)）的 TOTP 二次验证流程移植到任意其他网页的登录页。
> 覆盖两条路径：**A. 纯前端移植**（静态站/演示站）与 **B. 前端 + 后端 API 生产级集成**（推荐）。
> 后端示例覆盖 **Node.js / Python / Java / PHP** 四种语言。

---

## 一、当前实现现状分析

### 1.1 核心文件清单（基于实际读取）

| 文件 | 作用 | 关键行号 |
| --- | --- | --- |
| [js/totp.js](file:///e:/TOTP登录/js/totp.js) | TOTP 公共算法库，挂到 `window.TOTP` | `Base32` L10–L41；`getTOTP` L78–L92；`verifyTOTP` L121–L134；`genBase32Secret` L136–L140 |
| [js/common.js](file:///e:/TOTP登录/js/common.js) | 公共工具：用户库读写、消息、剪贴板、倒计时 | `loadUserDb` L16–L28；`requireLogin` L42–L48 |
| [login.html](file:///e:/TOTP登录/login.html) | 账号密码登录入口，决定走绑定还是验证 | L34–L64 |
| [totp-bind.html](file:///e:/TOTP登录/totp-bind.html) | 首次绑定页：生成密钥+二维码+校验绑定 | `initBind` L83–L91；`confirmBind` L103–L139 |
| [totp-verify.html](file:///e:/TOTP登录/totp-verify.html) | 二次验证页：输入 6 位码 | L54–L87 |
| [totp.html](file:///e:/TOTP登录/totp.html) | 验证器模拟器（调试用） | — |
| [home.html](file:///e:/TOTP登录/home.html) | 登录成功首页 | — |
| [server.js](file:///e:/TOTP登录/server.js) | 零依赖 Node 静态服务器 + 安全响应头 | — |

### 1.2 算法关键点（RFC 6238 合规）

- 密钥：`genBase32Secret(16)` → 16 字节随机数 → Base32 编码（含 `=` padding）。
- counter：`Math.floor(now / 30)`，按 8 字节大端拼装（`DataView.setBigUint64`）。
- HMAC：`CryptoJS.HmacSHA1(counterBuf, secretBuf)` → 20 字节摘要。
- 动态截断：取末字节低 4 位作 offset，4 字节组装后屏蔽最高位，再 mod 10^6。
- 校验：±1 时间窗枚举（30s 容错），常量时间比较（`timingSafeEqual`，防侧信道）。
- otpauth URL：`otpauth://totp/{issuer}:{user}?secret=...&issuer=...&digits=6&period=30`，符合谷歌/微软验证器扫码协议。

### 1.3 流程关键点

```
login.html (账号+密码)
   ├─ user.totpEnable === false → totp-bind.html  (生成密钥+二维码+校验)
   └─ user.totpEnable === true  → totp-verify.html (输入 6 位码)
   └─ 校验通过 → home.html
```

数据：`localStorage` 中 `mockUserDb`（用户库，含 pwd/totpEnable/secret）+ `tempLoginUser`（临时登录态）。

### 1.4 当前实现的安全短板（移植时必须注意）

- 密钥生成、TOTP 校验、会话管理**全部在前端**，前端可被篡改绕过。
- `localStorage` 存储密钥，控制台可直接读取。
- **生产环境必须**：密钥生成与校验放后端、密钥加密存储、会话用 HttpOnly Cookie / 短 JWT。

---

## 二、路径 A：纯前端移植（适合静态站/演示站）

适用场景：个人主页、GitHub Pages、无后端的演示站。安全性等同本项目（仅做流程演示，不可用于真实账号）。

### A.1 文件迁移清单

将以下文件**原样拷贝**到目标站目录（保持相对路径不变）：

```
目标站/
├── login.html            （或你已有的登录页 — 见 A.3）
├── totp-bind.html
├── totp-verify.html
├── totp.html             （可选，仅调试用）
├── home.html             （可选，可指向你自己的首页）
├── css/style.css
├── js/totp.js            ← 核心，必须拷
└── js/common.js          ← 核心，必须拷
```

### A.2 CDN 依赖（HTML 头部需引入）

所有需要 TOTP 的页面（`totp-bind.html` / `totp-verify.html`）的 `<head>` 内：

```html
<script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"
        integrity="sha384-3zSEDfvllQohrq0PHL1fOXJuC/jSOO34H46t6UQfobFOmxE5BpjjaIJY5F2/bMnU"
        crossorigin="anonymous"></script>
<script src="https://cdn.jsdelivr.net/npm/crypto-js@4.2.0/crypto-js.min.js"
        integrity="sha384-wMl+kXogESASLchg2kqaUiGjNIMsZDb+Mpsqc1rCWd1qlG+lgD3E4HAPSAq5tvzC"
        crossorigin="anonymous"></script>
<script src="js/totp.js"></script>
<script src="js/common.js"></script>
```

### A.3 接入你已有的登录页（两种做法）

**做法 1（最省事）**：保留本项目 `login.html`，把 `admin/123456` 改成你的账号、密码（改 [js/common.js](file:///e:/TOTP登录/js/common.js) `getDefaultUserDb` L11）。

**做法 2（嵌入你现有页面）**：在你的登录表单的 submit 处理函数里，替换本项目 `login.html` 的 [doLogin](file:///e:/TOTP登录/login.html#L34-L64)：

```html
<script src="js/totp.js"></script>
<script src="js/common.js"></script>
<script>
// 你现有的表单 submit 后调用此函数
function afterPasswordOk(username) {
  localStorage.setItem("tempLoginUser", username);
  const user = App.loadUserDb()[username];
  location.href = user && user.totpEnable ? "totp-verify.html" : "totp-bind.html";
}
</script>
```

### A.4 自定义品牌/样式

- 修改 `totp-bind.html` 中 `issuer = "MyDemoSystem"`（[L86](file:///e:/TOTP登录/totp-bind.html#L86)）为你的应用名 — 这会显示在验证器 App 里。
- 修改 [css/style.css](file:///e:/TOTP登录/css/style.css) 适配目标站风格。

### A.5 路径 A 验证步骤

1. 启动目标站静态服务器，打开 `login.html`。
2. 输入测试账号 → 自动跳到 `totp-bind.html`，页面显示二维码和 Base32 密钥。
3. 用手机谷歌/微软验证器扫码 → App 显示 6 位码。
4. 在 `totp-bind.html` 输入码 → 绑定成功 → 跳回登录页。
5. 再次登录 → 跳到 `totp-verify.html` → 输码 → 成功进首页。

---

## 三、路径 B：前端 + 后端 API 生产级集成（推荐）

适用场景：所有有后端的真实业务系统。**密钥生成、TOTP 校验、会话全部在后端**，前端只负责扫码和输入 6 位码。

### B.1 后端 API 设计规范

共 4 个端点（建议路径可调整）：

| 方法 | 路径 | 作用 | 入参 | 返回 |
| --- | --- | --- | --- | --- |
| POST | `/api/login/step1` | 账号密码校验，返回下一步动作 | `{username, password}` | `{next: "bind" \| "verify" \| "done", ticket}` |
| POST | `/api/totp/bind/init` | 生成密钥+otpauth URL，待绑定 | `{ticket}` | `{secret, otpauthUrl, qrDataUrl?}` |
| POST | `/api/totp/bind/confirm` | 校验 6 位码后落库 | `{ticket, code}` | `{ok: true}` |
| POST | `/api/totp/verify` | 二次验证 6 位码 | `{ticket, code}` | `{token, ok: true}` |

**关键约束**：
- `ticket` 是一次性短期凭证（5 分钟过期，Redis/DB 存），携带已通过一阶段密码校验的 `userId`，不能直接登录。
- 落库密钥**必须加密**（AES-256-GCM，KMS 或 env key）。
- 校验失败次数需计数锁定（5 次/10 分钟）。
- 登录成功下发 `Set-Cookie: session=...; HttpOnly; Secure; SameSite=Strict`。

### B.2 多语言后端示例

#### B.2.1 Node.js（Express + otplib）

```bash
npm i express otplib cookie-parser
```

```js
// server.js
const express = require('express');
const crypto = require('crypto');
const { authenticator } = require('otplib');
const cookieParser = require('cookie-parser');

const app = express();
app.use(express.json());
app.use(cookieParser());

// 内存存储（生产请换 Redis + 数据库 + 加密）
const tickets = new Map();          // ticket -> { userId, expireAt, failCount }
const users = {                     // 实际从数据库读
  admin: { pwdHash: '$2a$...', totpSecretEnc: null, totpEnable: false }
};

const TICKET_TTL = 5 * 60 * 1000;

function issueTicket(userId) {
  const t = crypto.randomBytes(24).toString('hex');
  tickets.set(t, { userId, expireAt: Date.now() + TICKET_TTL, failCount: 0 });
  return t;
}
function consumeTicket(t) {
  const v = tickets.get(t);
  if (!v) throw { status: 401, msg: 'ticket 无效' };
  if (Date.now() > v.expireAt) { tickets.delete(t); throw { status: 401, msg: 'ticket 过期' }; }
  return v;
}

// 第一步：账号密码
app.post('/api/login/step1', (req, res) => {
  const { username, password } = req.body;
  const u = users[username];
  if (!u || !verifyPwd(password, u.pwdHash)) {
    return res.status(401).json({ msg: '账号或密码错误' });
  }
  const ticket = issueTicket(username);
  const next = u.totpEnable ? 'verify' : 'bind';
  res.json({ next, ticket });
});

// 绑定初始化：生成密钥 + otpauth URL
app.post('/api/totp/bind/init', (req, res) => {
  const { userId } = consumeTicket(req.body.ticket);
  const secret = authenticator.generateSecret();  // base32
  const otpauthUrl = authenticator.keyuri(userId, 'MyApp', secret);
  // 密钥暂存到 ticket 里（未落库），等用户确认才写入
  tickets.get(req.body.ticket).pendingSecret = secret;
  res.json({ secret, otpauthUrl });
});

// 绑定确认：校验后落库
app.post('/api/totp/bind/confirm', (req, res) => {
  const t = req.body.ticket;
  const v = consumeTicket(t);
  const { pendingSecret } = v;
  if (!pendingSecret) return res.status(400).json({ msg: '请先 init' });
  if (!authenticator.verify({ token: req.body.code, secret: pendingSecret })) {
    if (++v.failCount >= 5) tickets.delete(t);
    return res.status(401).json({ msg: '验证码错误' });
  }
  // 加密落库（示例省略加密）
  users[v.userId].totpSecretEnc = encrypt(pendingSecret);
  users[v.userId].totpEnable = true;
  tickets.delete(t);
  res.json({ ok: true });
});

// 二次验证
app.post('/api/totp/verify', (req, res) => {
  const t = req.body.ticket;
  const v = consumeTicket(t);
  const u = users[v.userId];
  const secret = decrypt(u.totpSecretEnc);
  if (!authenticator.verify({ token: req.body.code, secret })) {
    if (++v.failCount >= 5) tickets.delete(t);
    return res.status(401).json({ msg: '验证码错误或已过期' });
  }
  tickets.delete(t);
  // 下发会话
  res.cookie('session', signSession(v.userId), {
    httpOnly: true, secure: true, sameSite: 'strict', maxAge: 3600_000
  });
  res.json({ ok: true, token: '...' });
});

app.listen(8080);
```

#### B.2.2 Python（Flask + pyotp）

```bash
pip install flask pyotp
```

```python
# app.py
import secrets, time
from flask import Flask, request, jsonify, make_response
import pyotp

app = Flask(__name__)
tickets = {}  # ticket -> dict
USERS = {'admin': {'pwd': 'x', 'secret': None, 'enable': False}}

def issue_ticket(uid):
    t = secrets.token_hex(24)
    tickets[t] = {'uid': uid, 'exp': time.time()+300, 'fail': 0, 'pending': None}
    return t

def consume(t):
    v = tickets.get(t)
    if not v or time.time() > v['exp']:
        tickets.pop(t, None)
        raise ValueError('ticket 无效或过期')
    return v

@app.post('/api/login/step1')
def step1():
    u = USERS.get(request.json.get('username'))
    if not u or u['pwd'] != request.json.get('password'):
        return jsonify({'msg': '账号或密码错误'}), 401
    nxt = 'verify' if u['enable'] else 'bind'
    return jsonify({'next': nxt, 'ticket': issue_ticket(request.json['username'])})

@app.post('/api/totp/bind/init')
def bind_init():
    v = consume(request.json['ticket'])
    secret = pyotp.random_base32()
    uri = pyotp.totp.TOTP(secret).provisioning_uri(name=v['uid'], issuer_name='MyApp')
    v['pending'] = secret
    return jsonify({'secret': secret, 'otpauthUrl': uri})

@app.post('/api/totp/bind/confirm')
def bind_confirm():
    t = request.json['ticket']
    v = consume(t)
    if not pyotp.TOTP(v['pending']).verify(request.json['code'], valid_window=1):
        v['fail'] += 1
        if v['fail'] >= 5: tickets.pop(t, None)
        return jsonify({'msg': '验证码错误'}), 401
    USERS[v['uid']]['secret'] = v['pending']
    USERS[v['uid']]['enable'] = True
    tickets.pop(t, None)
    return jsonify({'ok': True})

@app.post('/api/totp/verify')
def verify():
    t = request.json['ticket']
    v = consume(t)
    u = USERS[v['uid']]
    if not pyotp.TOTP(u['secret']).verify(request.json['code'], valid_window=1):
        v['fail'] += 1
        if v['fail'] >= 5: tickets.pop(t, None)
        return jsonify({'msg': '验证码错误或已过期'}), 401
    tickets.pop(t, None)
    resp = make_response(jsonify({'ok': True}))
    resp.set_cookie('session', sign(v['uid']), httponly=True, secure=True, samesite='Strict')
    return resp
```

#### B.2.3 Java（Spring Boot + 自实现 HMAC-SHA1）

```xml
<!-- pom.xml -->
<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency>
```

```java
// TotpUtil.java — 不依赖第三方库，纯 JDK
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

public class TotpUtil {
    private static final char[] B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".toCharArray();

    public static String generateSecret() {
        byte[] b = new byte[16];
        new java.security.SecureRandom().nextBytes(b);
        return base32Encode(b);
    }

    public static String generate(String secretBase32, long t, int digits, int period) {
        long counter = t / period;
        byte[] key = base32Decode(secretBase32);
        byte[] buf = ByteBuffer.allocate(8).putLong(counter).array();
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(key, "HmacSHA1"));
            byte[] h = mac.doFinal(buf);
            int off = h[h.length-1] & 0x0F;
            int bin = ((h[off] & 0x7F) << 24) | ((h[off+1] & 0xFF) << 16) | ((h[off+2] & 0xFF) << 8) | (h[off+3] & 0xFF);
            int mod = (int) Math.pow(10, digits);
            return String.format("%0" + digits + "d", bin % mod);
        } catch (Exception e) { throw new RuntimeException(e); }
    }

    public static boolean verify(String secret, String code, int window) {
        long now = System.currentTimeMillis() / 1000;
        for (int off = -window; off <= window; off++) {
            if (generate(secret, now + off*30, 6, 30).equals(code)) return true;
        }
        return false;
    }

    // Base32 编解码实现略（同本项目 js/totp.js Base32）
    // ...
}
```

```java
// TotpController.java — REST 接口
@RestController
@RequestMapping("/api")
public class TotpController {
    private final Map<String, Ticket> tickets = new ConcurrentHashMap<>();
    // ...

    @PostMapping("/login/step1")
    public Map<String, Object> step1(@RequestBody Map<String,String> body) { /* ... */ }

    @PostMapping("/totp/bind/init")
    public Map<String, Object> bindInit(@RequestBody Map<String,String> body) { /* ... */ }

    @PostMapping("/totp/bind/confirm")
    public Map<String, Object> bindConfirm(@RequestBody Map<String,String> body) { /* ... */ }

    @PostMapping("/totp/verify")
    public Map<String, Object> verify(@RequestBody Map<String,String> body, HttpServletResponse resp) {
        // ... 校验通过后写 HttpOnly Cookie
        Cookie c = new Cookie("session", sign(uid));
        c.setHttpOnly(true); c.setSecure(true); c.setMaxAge(3600);
        resp.addCookie(c);
        return Map.of("ok", true);
    }
}
```

#### B.2.4 PHP（自实现，无第三方依赖）

```php
<?php
// totp.php — 纯 PHP 实现，无需 composer
function gen_secret(int $len = 16): string {
    $bytes = random_bytes($len);
    return base32_encode($bytes);
}

function totp_code(string $secret, ?int $t = null, int $digits = 6, int $period = 30): string {
    $t = $t ?? time();
    $counter = intdiv($t, $period);
    $bin = pack('Nc', 0, 0); // 8字节大端
    $bin = pack('J', $counter);
    $key = base32_decode($secret);
    $hmac = hash_hmac('sha1', $bin, $key, true);
    $off = ord($hmac[strlen($hmac)-1]) & 0x0F;
    $bin_code = ((ord($hmac[$off]) & 0x7F) << 24) |
                ((ord($hmac[$off+1]) & 0xFF) << 16) |
                ((ord($hmac[$off+2]) & 0xFF) << 8) |
                (ord($hmac[$off+3]) & 0xFF));
    $mod = 10 ** $digits;
    return str_pad((string)($bin_code % $mod), $digits, '0', STR_PAD_LEFT);
}

function totp_verify(string $secret, string $code, int $window = 1): bool {
    $now = time();
    for ($off = -$window; $off <= $window; $off++) {
        if (hash_equals(totp_code($secret, $now + $off*30), $code)) return true;
    }
    return false;
}
```

```php
<?php
// api.php — REST 路由
header('Content-Type: application/json');
session_start();
$body = json_decode(file_get_contents('php://input'), true);
$ep = $_SERVER['PATH_INFO'] ?? '/';

$users = ['admin' => ['pwd' => 'x', 'secret' => null, 'enable' => false]];

match (true) {
    $ep === '/api/login/step1' && $_SERVER['REQUEST_METHOD'] === 'POST' => (function() use ($body, $users) {
        $u = $users[$body['username']] ?? null;
        if (!$u || $u['pwd'] !== $body['password']) { http_response_code(401); echo json_encode(['msg' => '账号或密码错误']); return; }
        $ticket = bin2hex(random_bytes(24));
        $_SESSION['tickets'][$ticket] = ['uid' => $body['username'], 'exp' => time()+300, 'fail' => 0];
        echo json_encode(['next' => $u['enable'] ? 'verify' : 'bind', 'ticket' => $ticket]);
    })(),
    $ep === '/api/totp/bind/init' => (function() use ($body) {
        $v = &$_SESSION['tickets'][$body['ticket']] ?? null;
        if (!$v || $v['exp'] < time()) { http_response_code(401); return; }
        $v['pending'] = gen_secret();
        $uri = "otpauth://totp/MyApp:{$v['uid']}?secret={$v['pending']}&issuer=MyApp&digits=6&period=30";
        echo json_encode(['secret' => $v['pending'], 'otpauthUrl' => $uri]);
    })(),
    $ep === '/api/totp/bind/confirm' => (function() use ($body, $users) {
        $v = &$_SESSION['tickets'][$body['ticket']] ?? null;
        if (!totp_verify($v['pending'], $body['code'])) { http_response_code(401); echo json_encode(['msg' => '验证码错误']); return; }
        $users[$v['uid']]['secret'] = $v['pending'];
        $users[$v['uid']]['enable'] = true;
        echo json_encode(['ok' => true]);
    })(),
    $ep === '/api/totp/verify' => (function() use ($body, $users) {
        $v = &$_SESSION['tickets'][$body['ticket']] ?? null;
        if (!totp_verify($users[$v['uid']]['secret'], $body['code'])) { http_response_code(401); echo json_encode(['msg' => '验证码错误或已过期']); return; }
        unset($_SESSION['tickets'][$body['ticket']]);
        setcookie('session', session_id(), ['httponly' => true, 'secure' => true, 'samesite' => 'Strict', 'expires' => time()+3600]);
        echo json_encode(['ok' => true]);
    })(),
};
```

### B.3 前端改造（任选语言后端，前端代码统一）

把 [totp-bind.html](file:///e:/TOTP登录/totp-bind.html) / [totp-verify.html](file:///e:/TOTP登录/totp-verify.html) 改成调用后端 API。**前端不再持有密钥、不再做校验**。

核心改造点（伪代码，建议接到你已有的前端框架）：

```js
// totp-bind.html 的 initBind 改造
async function initBind() {
  const res = await fetch('/api/totp/bind/init', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ ticket: getTicketFromUrl() })
  });
  const { secret, otpauthUrl } = await res.json();
  document.querySelector('#secret').value = secret;
  renderQrCode(otpauthUrl);   // 复用本项目 renderQrCode 函数
}

// confirmBind 改造：不再本地 verify，直接送后端
async function confirmBind() {
  const res = await fetch('/api/totp/bind/confirm', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ ticket: getTicketFromUrl(), code: inputCode })
  });
  if (res.ok) location.href = '/login.html';
  else showMsg(await res.json().msg);
}
```

`js/totp.js` 的 `verifyTOTP` / `genBase32Secret` 在路径 B 下**前端不再调用**，但 `Base32` / `getTOTP` 仍可保留用于本地调试（[totp.html](file:///e:/TOTP登录/totp.html) 验证器模拟器需要）。

### B.4 安全加固清单（生产部署前逐项确认）

- [ ] 密钥用 AES-256-GCM 加密存储，主密钥放 KMS / 环境变量。
- [ ] ticket 一次性 + 5 分钟过期 + 失败次数计数。
- [ ] 登录成功下发 `HttpOnly; Secure; SameSite=Strict` Cookie，禁用 localStorage 存 token。
- [ ] TOTP 校验失败 5 次/10 分钟锁定。
- [ ] 绑定流程加二次身份验证（如短信、邮箱确认码）防止被劫持绑定。
- [ ] 提供"备用恢复码"（10 个一次性码）防止用户丢失手机。
- [ ] CSP 收紧到 `script-src 'self'`，移除 `unsafe-inline`（前端代码需先模块化）。
- [ ] 服务端时间用 NTP 同步，避免 TOTP 时间漂移。

### B.5 路径 B 验证步骤

1. 启动后端服务，调用 `POST /api/login/step1` 验证账号密码 → 返回 `ticket` + `next=bind`。
2. 调用 `POST /api/totp/bind/init` → 返回 `secret` 和 `otpauthUrl`。
3. 用谷歌验证器扫码 → 输入 6 位码 → 调 `POST /api/totp/bind/confirm` → `{ok:true}`。
4. 再次 `step1` → `next=verify` → 用 `POST /api/totp/verify` 输码 → 返回 `Set-Cookie: session=...`。
5. 用 curl 或浏览器 DevTools 确认 Cookie 为 HttpOnly，JS 读不到。
6. 故意输错 5 次 → 第 6 次应被锁定。

---

## 四、两种路径的取舍建议

| 维度 | 路径 A（纯前端） | 路径 B（前端+后端） |
| --- | --- | --- |
| 实施成本 | 极低，拷贝文件即可 | 中等，需写后端 + 改前端 |
| 安全性 | 仅演示级 | 生产级 |
| 适用场景 | 个人主页/演示站/内部工具 | 任何真实业务系统 |
| 用户体验 | 一致 | 一致 |
| 维护 | 无后端逻辑 | 需维护 ticket、锁定、加密 |

**建议**：所有真实业务一律选 B。仅当网站完全无后端且不存放真实账号时才选 A。

---

## 五、通用集成步骤（无论 A 还是 B 都适用）

1. **明确 issuer**：在绑定流程中把 `issuer` 字段改成你的应用名（影响验证器 App 中显示）。
2. **决定跳转策略**：在密码校验通过后，根据用户是否绑定 TOTP 跳到 `bind` 还是 `verify` 页。
3. **接入验证器 App**：用户用手机 Google Authenticator / Microsoft Authenticator / Authy 扫码，所有符合 RFC 6238 的 App 都通用，无需自研验证器。
4. **设计恢复路径**：用户丢失手机怎么办？至少提供"恢复码"或"管理员后台重置 TOTP"功能。
5. **测试时钟漂移**：跨时区、移动网络延迟场景下，±1 时间窗（30s 容错）通常足够；如遇问题可放宽到 ±2，但不要无限放宽。

---

## 六、假设与决策

- **假设**：目标站能加载外部 CDN（jsdelivr）或本地化 `crypto-js` / `qrcodejs`。若部署在内网无 CDN 环境，需把这两个库下载到本地 `vendor/` 目录并去掉 SRI。
- **决策 1**：本方案不修改本项目任何源代码，仅作为集成指南。如需在当前项目内演示后端化，可新增 `server-backend/` 目录存放示例后端，但不修改现有前端代码。
- **决策 2**：后端示例用最简实现（内存存储），生产环境必须替换为数据库 + 加密 + Redis，**示例代码不可直接上生产**。
- **决策 3**：所有示例的密钥编码/解码/HMAC 算法均与本项目 [js/totp.js](file:///e:/TOTP登录/js/totp.js) 保持一致（Base32 + HmacSHA1 + 8 字节大端 counter + 动态截断 + mod 10^6），确保前后端跨语言互通。

---

## 七、附录：常用验证器 App 兼容性

| App | 平台 | 是否支持 otpauth 协议扫码 |
| --- | --- | --- |
| Google Authenticator | iOS/Android | ✅ |
| Microsoft Authenticator | iOS/Android | ✅ |
| Authy | iOS/Android/Desktop | ✅ |
| 1Password | 全平台 | ✅ |
| 本项目 totp.html | 浏览器 | ✅（调试用） |
