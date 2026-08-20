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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`);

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

      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = user.role;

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

      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = 'admin';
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

  Promise.all([
    new Promise((resolve, reject) => {
      db.get(userCountSql, (err, row) => err ? reject(err) : resolve(row.count));
    }),
    new Promise((resolve, reject) => {
      db.get(msgCountSql, (err, row) => err ? reject(err) : resolve(row.count));
    }),
    new Promise((resolve, reject) => {
      db.get(todayMsgSql, (err, row) => err ? reject(err) : resolve(row.count));
    })
  ]).then(([userCount, msgCount, todayCount]) => {
    res.json({
      stats: {
        userCount,
        messageCount: msgCount,
        todayMessageCount: todayCount
      }
    });
  }).catch(err => {
    console.error(err);
    res.json({ stats: { userCount: 0, messageCount: 0, todayMessageCount: 0 } });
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