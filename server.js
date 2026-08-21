const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const { createLoginAttemptService } = require('./loginAttemptService');
const captchaService = require('./captchaService');
const totpService = require('./totpService');
const QRCode = require('qrcode');
const crypto = require('crypto');

// TOTP 密钥加密密钥（优先环境变量，开发环境有安全兜底）
const TOTP_ENCRYPTION_KEY = process.env.TOTP_ENCRYPTION_KEY || 
  crypto.createHash('sha256').update('totp-secret-key@2024').digest('hex');

const app = express();
const PORT = 3000;
const DB_PATH = path.join(__dirname, 'data', 'messages.db');

app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(cors({
  origin: ['http://localhost:8081', 'http://127.0.0.1:8081'],
  credentials: true
}));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET || 'your-super-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: process.env.FORCE_HTTPS === 'true',
    sameSite: 'lax'
  }
}));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use(limiter);

const db = new sqlite3.Database(DB_PATH, async (err) => {
  if (err) {
    console.error('Database connection error:', err);
  } else {
    console.log('Connected to SQLite database');

    db.serialize(() => {
      db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        email TEXT UNIQUE,
        password TEXT NOT NULL,
        avatar TEXT,
        status INTEGER DEFAULT 1,
        role TEXT DEFAULT 'user',
        totp_secret TEXT,
        totp_enabled INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

      // 为旧库补 TOTP 列（已存在则忽略报错）
      const addColumnIfMissing = (table, column, def) => {
        db.all(`PRAGMA table_info(${table})`, (err, rows) => {
          if (err || !rows) return;
          const exists = rows.some(r => r.name === column);
          if (!exists) {
            db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`, (e) => {
              if (e && !String(e.message || '').includes('duplicate column name')) console.error(e);
            });
          }
        });
      };
      addColumnIfMissing('users', 'totp_secret', 'TEXT');
      addColumnIfMissing('users', 'totp_enabled', 'INTEGER DEFAULT 0');
      addColumnIfMissing('users', 'last_login', 'DATETIME');

      db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        content TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      db.run(`CREATE TABLE IF NOT EXISTS login_attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ip TEXT NOT NULL,
        username TEXT,
        attempt_count INTEGER DEFAULT 0,
        locked_until INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT 0
      )`);

      db.run(`CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_username ON login_attempts(ip, username)`);
      db.run(`CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip)`);

      db.run(`CREATE TABLE IF NOT EXISTS totp_unbind_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
      )`);

      const adminUsername = process.env.ADMIN_USERNAME || 'admin';
      const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

      db.get('SELECT * FROM users WHERE username = ?', [adminUsername], async (err, row) => {
        if (!row) {
          const hashedPassword = await bcrypt.hash(adminPassword, 10);
          db.run('INSERT INTO users (username, password, role) VALUES (?, ?, ?)',
            [adminUsername, hashedPassword, 'admin'], (err) => {
              if (err) {
                console.error('Error creating admin:', err);
              } else {
                console.log(`Default admin created (username: ${adminUsername}, password: ${adminPassword})`);
              }
            });
        }
      });
    });
  }
});

app.use((req, res, next) => {
  req.user = req.session.userId ? {
    id: req.session.userId,
    username: req.session.username,
    role: req.session.role
  } : null;
  next();
});

const loginAttemptService = createLoginAttemptService(db);

function getClientIp(req) {
  return req.ip || (req.connection && req.connection.remoteAddress) || '0.0.0.0';
}

const requireAuth = (req, res, next) => {
  if (req.session.userId) {
    next();
  } else {
    res.status(401).json({ success: false, error: 'Unauthorized' });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.session.role === 'admin') {
    next();
  } else {
    res.status(403).json({ success: false, error: 'Forbidden' });
  }
};

// ==================== API 路由 ====================

app.get('/api/me', (req, res) => {
  if (req.session.userId) {
    res.json({
      user: {
        id: req.session.userId,
        username: req.session.username,
        role: req.session.role
      }
    });
  } else {
    res.status(401).json({ user: null });
  }
});

app.get('/api/messages', (req, res) => {
  const sql = `
    SELECT m.*, u.username, u.avatar
    FROM messages m
    JOIN users u ON m.user_id = u.id
    ORDER BY m.created_at DESC
  `;

  db.all(sql, [], (err, messages) => {
    if (err) {
      console.error(err);
      return res.json({ messages: [] });
    }

    const messagesWithOwnership = messages.map(msg => ({
      ...msg,
      isOwner: req.user && req.user.id === msg.user_id
    }));

    res.json({ messages: messagesWithOwnership });
  });
});

app.get('/api/profile', requireAuth, (req, res) => {
  const userSql = 'SELECT id, username, email, avatar, created_at FROM users WHERE id = ?';
  const msgSql = `SELECT * FROM messages WHERE user_id = ? ORDER BY created_at DESC`;

  db.get(userSql, [req.session.userId], (err, user) => {
    if (err || !user) {
      return res.status(404).json({ error: 'User not found' });
    }

    db.all(msgSql, [req.session.userId], (err, messages) => {
      if (err) messages = [];
      res.json({ user, messages });
    });
  });
});

app.post('/api/message', requireAuth, (req, res) => {
  const { content } = req.body;

  if (!content || content.trim() === '') {
    return res.status(400).json({ success: false, error: 'empty' });
  }

  if (content.length > 500) {
    return res.status(400).json({ success: false, error: 'toolong' });
  }

  db.run('INSERT INTO messages (user_id, content) VALUES (?, ?)',
    [req.session.userId, content.trim()], (err) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ success: false, error: 'dberror' });
      }
      res.json({ success: true });
    });
});

app.delete('/api/message/:id', requireAuth, (req, res) => {
  const messageId = req.params.id;

  db.get('SELECT * FROM messages WHERE id = ?', [messageId], (err, msg) => {
    if (err || !msg) {
      return res.status(404).json({ success: false, error: 'Message not found' });
    }

    if (msg.user_id !== req.session.userId) {
      return res.status(403).json({ success: false, error: 'Permission denied' });
    }

    db.run('DELETE FROM messages WHERE id = ?', [messageId], (err) => {
      if (err) {
        return res.status(500).json({ success: false, error: 'Delete failed' });
      }
      res.json({ success: true });
    });
  });
});

app.post('/api/register', async (req, res) => {
  const { username, password, confirmPassword, email } = req.body;

  if (!username || !password || !confirmPassword) {
    return res.status(400).json({ success: false, error: '请填写完整信息' });
  }

  if (password !== confirmPassword) {
    return res.status(400).json({ success: false, error: '两次密码输入不一致' });
  }

  if (password.length < 6) {
    return res.status(400).json({ success: false, error: '密码长度至少6位' });
  }

  try {
    db.get('SELECT id FROM users WHERE username = ?', [username], async (err, user) => {
      if (user) {
        return res.status(400).json({ success: false, error: '用户名已被占用' });
      }

      if (email) {
        db.get('SELECT id FROM users WHERE email = ?', [email], async (err, emailUser) => {
          if (emailUser) {
            return res.status(400).json({ success: false, error: '邮箱已被占用' });
          }
          await createUser();
        });
      } else {
        await createUser();
      }

      async function createUser() {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.run('INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
          [username, email || null, hashedPassword], function(err) {
            if (err) {
              console.error(err);
              return res.status(500).json({ success: false, error: '注册失败，请稍后重试' });
            }

            req.session.userId = this.lastID;
            req.session.username = username;
            req.session.role = 'user';

            res.json({ success: true, redirectUrl: '/?success=registered' });
          });
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: '注册失败，请稍后重试' });
  }
});

app.get('/api/captcha', (req, res) => {
  const { data } = captchaService.generateCaptcha(req);
  res.json({ success: true, svg: data });
});

app.post('/api/login', async (req, res) => {
  const { username, password, redirect, captcha } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, error: '请填写用户名和密码' });
  }

  const ip = getClientIp(req);

  try {
    const [userAttempt, ipAttempt] = await Promise.all([
      loginAttemptService.getUserAttempt(ip, username),
      loginAttemptService.getIpAttempt(ip)
    ]);

    const userLock = loginAttemptService.checkLock(userAttempt);
    if (userLock) {
      return res.status(429).json({
        success: false,
        error: `账号已被锁定，请 ${userLock.remainingSeconds} 秒后重试`,
        locked: true,
        lockType: 'user',
        remainingSeconds: userLock.remainingSeconds,
        attemptCount: { user: userAttempt.attempt_count, ip: ipAttempt.attempt_count }
      });
    }

    // 锁定已到期但计数仍高 → 清零计数，解除验证码要求
    if (userAttempt.attempt_count >= loginAttemptService.USER_LOCK_THRESHOLD) {
      await loginAttemptService.resetUserAttempts(username);
      userAttempt.attempt_count = 0;
    }

    // 验证码校验：失败次数 >= 3 次时要求验证码
    const requireCaptcha = userAttempt.attempt_count >= loginAttemptService.CAPTCHA_THRESHOLD;
    if (requireCaptcha) {
      if (!captcha || !captchaService.verifyCaptcha(req, captcha)) {
        return res.status(200).json({
          success: false,
          error: !captcha ? '请输入验证码' : '验证码错误',
          requireCaptcha: true,
          attemptCount: { user: userAttempt.attempt_count, ip: ipAttempt.attempt_count }
        });
      }
    }

    db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ success: false, error: '服务器错误' });
      }

      if (user && user.status === 0) {
        return res.status(403).json({ success: false, error: '账号已被禁用' });
      }

      const passwordMatch = user ? await bcrypt.compare(password, user.password) : false;

      if (!user || !passwordMatch) {
        const { userCount, ipCount } = await loginAttemptService.recordFailure(ip, username);
        const isUserLocked = userCount >= loginAttemptService.USER_LOCK_THRESHOLD;
        const needCaptcha = userCount >= loginAttemptService.CAPTCHA_THRESHOLD;
        return res.status(401).json({
          success: false,
          error: '用户名或密码错误',
          locked: isUserLocked,
          lockType: isUserLocked ? 'user' : null,
          remainingSeconds: isUserLocked ? Math.ceil(loginAttemptService.USER_LOCK_DURATION_MS / 1000) : 0,
          requireCaptcha: needCaptcha,
          attemptCount: { user: userCount, ip: ipCount }
        });
      }

      await loginAttemptService.resetUserAttempts(username);

      // 密码正确：若已启用 TOTP，进入两步验证待定态（不写 userId，未真正登录）
      if (user.totp_enabled) {
        req.session.preAuthUserId = user.id;
        req.session.preAuthUsername = user.username;
        req.session.preAuthRole = user.role;
        req.session.preAuthRedirect = user.role === 'admin'
          ? '/admin/dashboard'
          : (redirect && String(redirect).startsWith('/') ? redirect : '/');
        return res.json({ success: false, requireTotp: true });
      }

      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = user.role;

      db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

      let targetUrl;
      if (user.role === 'admin') {
        targetUrl = '/admin/dashboard';
      } else {
        targetUrl = redirect && redirect.startsWith('/') ? redirect : '/';
      }

      res.json({ success: true, redirectUrl: targetUrl });
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: '服务器错误' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) console.error(err);
    res.json({ success: true });
  });
});

app.post('/api/profile', requireAuth, (req, res) => {
  const { email } = req.body;

  db.run('UPDATE users SET email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [email || null, req.session.userId], (err) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ success: false, error: 'Update failed' });
      }
      res.json({ success: true });
    });
});

// ==================== TOTP 两步验证 API ====================

// 查询当前用户 TOTP 状态
app.get('/api/totp/status', requireAuth, (req, res) => {
  db.get('SELECT totp_enabled FROM users WHERE id = ?', [req.session.userId], (err, user) => {
    if (err || !user) return res.status(404).json({ success: false, error: 'User not found' });
    db.get('SELECT id FROM totp_unbind_requests WHERE user_id = ? AND status = ?', [req.session.userId, 'pending'], (err2, reqRow) => {
      res.json({ success: true, enabled: !!user.totp_enabled, hasPendingRequest: !!reqRow });
    });
  });
});

// 绑定初始化：生成密钥 + otpauth URL + 二维码（密钥暂存 session，未落库）
app.post('/api/totp/setup', requireAuth, async (req, res) => {
  try {
    const secret = totpService.generateSecret();
    req.session.totpPendingSecret = secret;
    req.session.totpPendingExpire = Date.now() + 5 * 60 * 1000;
    const otpauthUrl = totpService.buildOtpauthUrl(req.session.username, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 200, margin: 1 });
    res.json({ success: true, secret, otpauthUrl, qrDataUrl });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, error: '生成密钥失败' });
  }
});

// 绑定确认：校验 6 位码后加密落库启用
app.post('/api/totp/enable', requireAuth, async (req, res) => {
  const { code } = req.body;
  const pending = req.session.totpPendingSecret;
  if (!pending || !req.session.totpPendingExpire || Date.now() > req.session.totpPendingExpire) {
    return res.status(400).json({ success: false, error: '请重新获取密钥' });
  }
  if (!totpService.verifyTOTP(pending, code)) {
    return res.status(401).json({ success: false, error: '验证码错误或已过期' });
  }
  // 加密后落库
  const encryptedSecret = totpService.encryptSecret(pending, TOTP_ENCRYPTION_KEY);
  db.run('UPDATE users SET totp_secret = ?, totp_enabled = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [encryptedSecret, req.session.userId], (err) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ success: false, error: '启用失败' });
      }
      delete req.session.totpPendingSecret;
      delete req.session.totpPendingExpire;
      res.json({ success: true });
    });
});

// 关闭 TOTP：需再次输入密码确认（防止会话被劫持后被人关闭）
app.post('/api/totp/disable', requireAdmin, async (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ success: false, error: '请输入密码' });

  db.get('SELECT password FROM users WHERE id = ?', [req.session.userId], async (err, user) => {
    if (err || !user) return res.status(404).json({ success: false, error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ success: false, error: '密码错误' });

    db.run('UPDATE users SET totp_secret = NULL, totp_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [req.session.userId], (e) => {
        if (e) {
          console.error(e);
          return res.status(500).json({ success: false, error: '关闭失败' });
        }
        res.json({ success: true });
      });
  });
});

// 用户提交 TOTP 解绑申请
app.post('/api/totp/unbind-request', requireAuth, (req, res) => {
  const { reason } = req.body;
  if (!reason) return res.status(400).json({ success: false, error: '请选择解绑原因' });

  // 检查是否已有待处理申请
  db.get('SELECT id FROM totp_unbind_requests WHERE user_id = ? AND status = ?', [req.session.userId, 'pending'], (err, row) => {
    if (err) return res.status(500).json({ success: false, error: '服务器错误' });
    if (row) return res.status(400).json({ success: false, error: '已有待处理的解绑申请，请等待管理员审核' });

    db.run('INSERT INTO totp_unbind_requests (user_id, reason) VALUES (?, ?)',
      [req.session.userId, reason], (err) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ success: false, error: '提交失败' });
        }
        res.json({ success: true });
      });
  });
});

// 管理员：获取 TOTP 解绑申请列表
app.get('/api/admin/totp-requests', requireAdmin, (req, res) => {
  const { status } = req.query;
  let sql = `SELECT r.*, u.username FROM totp_unbind_requests r JOIN users u ON r.user_id = u.id`;
  const params = [];
  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    sql += ' WHERE r.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY r.created_at DESC';
  db.all(sql, params, (err, requests) => {
    if (err) requests = [];
    res.json({ requests });
  });
});

// 管理员：批准解绑申请
app.post('/api/admin/totp-requests/:id/approve', requireAdmin, (req, res) => {
  const requestId = req.params.id;

  db.get('SELECT * FROM totp_unbind_requests WHERE id = ? AND status = ?', [requestId, 'pending'], (err, reqRow) => {
    if (err || !reqRow) {
      return res.status(404).json({ success: false, error: '申请不存在或已处理' });
    }

    db.run('UPDATE users SET totp_secret = NULL, totp_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [reqRow.user_id], (err) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ success: false, error: '解绑失败' });
        }

        db.run('UPDATE totp_unbind_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['approved', requestId], (err) => {
            if (err) console.error(err);
            res.json({ success: true });
          });
      });
  });
});

// 管理员：拒绝解绑申请
app.post('/api/admin/totp-requests/:id/reject', requireAdmin, (req, res) => {
  const requestId = req.params.id;

  db.get('SELECT id FROM totp_unbind_requests WHERE id = ? AND status = ?', [requestId, 'pending'], (err, reqRow) => {
    if (err || !reqRow) {
      return res.status(404).json({ success: false, error: '申请不存在或已处理' });
    }

    db.run('UPDATE totp_unbind_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['rejected', requestId], (err) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ success: false, error: '操作失败' });
        }
        res.json({ success: true });
      });
  });
});

// 登录两步验证：校验 6 位码，通过则把待定态提升为真正登录态
app.post('/api/login/totp-verify', async (req, res) => {
  const { code } = req.body;
  const userId = req.session.preAuthUserId;
  const username = req.session.preAuthUsername;
  const role = req.session.preAuthRole;
  const redirect = req.session.preAuthRedirect;

  if (!userId || !username) {
    return res.status(401).json({ success: false, error: '会话已失效，请重新登录' });
  }
  if (!code) {
    return res.status(400).json({ success: false, error: '请输入验证码' });
  }

  const ip = getClientIp(req);

  try {
    // 复用登录失败计数与锁定机制
    const userAttempt = await loginAttemptService.getUserAttempt(ip, username);
    const lock = loginAttemptService.checkLock(userAttempt);
    if (lock) {
      return res.status(429).json({
        success: false,
        error: `账号已被锁定，请 ${lock.remainingSeconds} 秒后重试`,
        locked: true,
        remainingSeconds: lock.remainingSeconds
      });
    }

    db.get('SELECT totp_secret, totp_enabled FROM users WHERE id = ?', [userId], async (err, user) => {
      if (err || !user || !user.totp_enabled || !user.totp_secret) {
        // 清理失效的待定态
        delete req.session.preAuthUserId;
        delete req.session.preAuthUsername;
        delete req.session.preAuthRole;
        delete req.session.preAuthRedirect;
        return res.status(400).json({ success: false, error: '未启用两步验证，请重新登录' });
      }

      // 解密后校验
      let decryptedSecret;
      try {
        decryptedSecret = totpService.decryptSecret(user.totp_secret, TOTP_ENCRYPTION_KEY);
      } catch (e) {
        console.error('TOTP 解密失败:', e.message);
        return res.status(500).json({ success: false, error: '服务器内部错误' });
      }
      if (!totpService.verifyTOTP(decryptedSecret, code)) {
        const { userCount } = await loginAttemptService.recordFailure(ip, username);
        const isLocked = userCount >= loginAttemptService.USER_LOCK_THRESHOLD;
        return res.status(401).json({
          success: false,
          error: '验证码错误或已过期',
          locked: isLocked,
          remainingSeconds: isLocked ? Math.ceil(loginAttemptService.USER_LOCK_DURATION_MS / 1000) : 0
        });
      }

      await loginAttemptService.resetUserAttempts(username);

      req.session.userId = userId;
      req.session.username = username;
      req.session.role = role;
      delete req.session.preAuthUserId;
      delete req.session.preAuthUsername;
      delete req.session.preAuthRole;
      delete req.session.preAuthRedirect;

      db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [userId]);

      res.json({ success: true, redirectUrl: redirect || (role === 'admin' ? '/admin/dashboard' : '/') });
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: '服务器错误' });
  }
});

// ==================== 管理后台 API ====================

app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ success: false, error: '请填写用户名和密码' });
  }

  const ip = getClientIp(req);

  try {
    const [userAttempt, ipAttempt] = await Promise.all([
      loginAttemptService.getUserAttempt(ip, username),
      loginAttemptService.getIpAttempt(ip)
    ]);

    const userLock = loginAttemptService.checkLock(userAttempt);
    if (userLock) {
      return res.status(429).json({
        success: false,
        error: `账号已被锁定，请 ${userLock.remainingSeconds} 秒后重试`,
        locked: true,
        lockType: 'user',
        remainingSeconds: userLock.remainingSeconds,
        attemptCount: { user: userAttempt.attempt_count, ip: ipAttempt.attempt_count }
      });
    }

    db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ success: false, error: '服务器错误' });
      }

      const passwordMatch = (user && user.role === 'admin')
        ? await bcrypt.compare(password, user.password)
        : false;

      if (!user || user.role !== 'admin' || !passwordMatch) {
        const { userCount, ipCount } = await loginAttemptService.recordFailure(ip, username);
        const isUserLocked = userCount >= loginAttemptService.USER_LOCK_THRESHOLD;
        return res.status(401).json({
          success: false,
          error: '用户名或密码错误',
          locked: isUserLocked,
          lockType: isUserLocked ? 'user' : null,
          remainingSeconds: isUserLocked ? Math.ceil(loginAttemptService.USER_LOCK_DURATION_MS / 1000) : 0,
          attemptCount: { user: userCount, ip: ipCount }
        });
      }

      await loginAttemptService.resetUserAttempts(username);

      // 密码正确：若管理员已启用 TOTP，进入两步验证待定态
      if (user.totp_enabled) {
        req.session.preAuthUserId = user.id;
        req.session.preAuthUsername = user.username;
        req.session.preAuthRole = 'admin';
        req.session.preAuthRedirect = '/admin/dashboard';
        return res.json({ success: false, requireTotp: true });
      }

      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = 'admin';
      db.run('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
      res.json({ success: true, redirectUrl: '/admin/dashboard' });
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: '服务器错误' });
  }
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) console.error(err);
    res.json({ success: true });
  });
});

app.post('/api/admin/unlock', requireAdmin, async (req, res) => {
  const { username, ip } = req.body;
  if (!username && !ip) {
    return res.status(400).json({ success: false, error: '请提供 username 或 ip' });
  }
  try {
    const unlocked = { user: false, ip: false };
    if (username) {
      await loginAttemptService.resetUserAttempts(username);
      unlocked.user = true;
    }
    if (ip) {
      await loginAttemptService.unlockIp(ip);
      unlocked.ip = true;
    }
    res.json({ success: true, unlocked });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: '服务器错误' });
  }
});

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const userCountSql = 'SELECT COUNT(*) as count FROM users';
  const msgCountSql = 'SELECT COUNT(*) as count FROM messages';
  const todayMsgSql = `SELECT COUNT(*) as count FROM messages WHERE DATE(created_at) = DATE('now')`;
  const pendingReqSql = `SELECT COUNT(*) as count FROM totp_unbind_requests WHERE status = 'pending'`;

  Promise.all([
    new Promise((resolve, reject) => {
      db.get(userCountSql, (err, row) => err ? reject(err) : resolve(row.count));
    }),
    new Promise((resolve, reject) => {
      db.get(msgCountSql, (err, row) => err ? reject(err) : resolve(row.count));
    }),
    new Promise((resolve, reject) => {
      db.get(todayMsgSql, (err, row) => err ? reject(err) : resolve(row.count));
    }),
    new Promise((resolve, reject) => {
      db.get(pendingReqSql, (err, row) => err ? reject(err) : resolve(row.count));
    })
  ]).then(([userCount, msgCount, todayCount, pendingReqCount]) => {
    res.json({
      stats: {
        userCount,
        messageCount: msgCount,
        todayMessageCount: todayCount,
        pendingTotpRequests: pendingReqCount
      }
    });
  }).catch(err => {
    console.error(err);
    res.json({ stats: { userCount: 0, messageCount: 0, todayMessageCount: 0, pendingTotpRequests: 0 } });
  });
});

app.get('/api/admin/users', requireAdmin, (req, res) => {
  db.all('SELECT * FROM users ORDER BY created_at DESC', (err, users) => {
    if (err) users = [];
    res.json({ users });
  });
});

app.put('/api/admin/users/:id/status', requireAdmin, (req, res) => {
  const userId = req.params.id;

  db.get('SELECT status FROM users WHERE id = ?', [userId], (err, user) => {
    if (err || !user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const newStatus = user.status === 1 ? 0 : 1;
    db.run('UPDATE users SET status = ? WHERE id = ?', [newStatus, userId], (err) => {
      if (err) {
        return res.status(500).json({ success: false, error: 'Update failed' });
      }
      res.json({ success: true, newStatus });
    });
  });
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const userId = req.params.id;

  if (userId == req.session.userId) {
    return res.status(400).json({ success: false, error: 'Cannot delete yourself' });
  }

  db.run('DELETE FROM messages WHERE user_id = ?', [userId], (err) => {
    if (err) {
      return res.status(500).json({ success: false, error: 'Delete failed' });
    }

    db.run('DELETE FROM users WHERE id = ?', [userId], (err) => {
      if (err) {
        return res.status(500).json({ success: false, error: 'Delete failed' });
      }
      res.json({ success: true });
    });
  });
});

app.get('/api/admin/messages', requireAdmin, (req, res) => {
  const sql = `
    SELECT m.*, u.username
    FROM messages m
    JOIN users u ON m.user_id = u.id
    ORDER BY m.created_at DESC
  `;

  db.all(sql, [], (err, messages) => {
    if (err) messages = [];
    res.json({ messages });
  });
});

app.delete('/api/admin/messages/:id', requireAdmin, (req, res) => {
  db.run('DELETE FROM messages WHERE id = ?', [req.params.id], (err) => {
    if (err) {
      return res.status(500).json({ success: false, error: 'Delete failed' });
    }
    res.json({ success: true });
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`API Server running on http://0.0.0.0:${PORT}`);
});