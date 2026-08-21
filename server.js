const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const crypto = require('crypto');
const { createLoginAttemptService } = require('./loginAttemptService');
const captchaService = require('./captchaService');
const totpService = require('./totpService');
const QRCode = require('qrcode');

// TOTP 密钥加密密钥（优先环境变量，生产环境必须设置）
const TOTP_ENCRYPTION_KEY_INPUT = process.env.TOTP_ENCRYPTION_KEY;
if (!TOTP_ENCRYPTION_KEY_INPUT) {
  console.warn('⚠️ 警告: 环境变量 TOTP_ENCRYPTION_KEY 未设置，使用开发环境默认密钥（仅用于开发，生产环境务必设置！）');
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ 错误: 生产环境必须设置 TOTP_ENCRYPTION_KEY 环境变量');
    process.exit(1);
  }
}
const TOTP_ENCRYPTION_KEY = TOTP_ENCRYPTION_KEY_INPUT || 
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

// Session 密钥检查
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  console.warn('⚠️ 警告: 环境变量 SESSION_SECRET 未设置，使用开发环境默认密钥（仅用于开发，生产环境务必设置！）');
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ 错误: 生产环境必须设置 SESSION_SECRET 环境变量');
    process.exit(1);
  }
}

app.use(session({
  secret: SESSION_SECRET || 'your-super-secret-key-change-in-production',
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
          const bcrypt = require('bcryptjs');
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

// 用户信息中间件
app.use((req, res, next) => {
  req.user = req.session.userId ? {
    id: req.session.userId,
    username: req.session.username,
    role: req.session.role
  } : null;
  next();
});

const loginAttemptService = createLoginAttemptService(db);

// ==================== 挂载路由模块 ====================

const authRoutes = require('./routes/auth')(db, loginAttemptService, captchaService, totpService, TOTP_ENCRYPTION_KEY, QRCode);
app.use('/api', authRoutes);

const messageRoutes = require('./routes/messages')(db);
app.use('/api', messageRoutes);

const profileRoutes = require('./routes/profile')(db);
app.use('/api', profileRoutes);

const totpRoutes = require('./routes/totp')(db, totpService, TOTP_ENCRYPTION_KEY);
app.use('/api', totpRoutes);

const adminRoutes = require('./routes/admin')(db, loginAttemptService, totpService, TOTP_ENCRYPTION_KEY);
app.use('/api', adminRoutes);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`API Server running on http://0.0.0.0:${PORT}`);
});