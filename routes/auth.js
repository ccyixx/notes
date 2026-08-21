// 认证路由：注册、登录、登出、TOTP 两步验证
const express = require('express');
const bcrypt = require('bcryptjs');
const { getClientIp, requireAuth } = require('../middleware');
const { dbGet, dbRun } = require('../db');

module.exports = function (db, loginAttemptService, captchaService, totpService, TOTP_ENCRYPTION_KEY, QRCode) {
  const router = express.Router();

  // 当前用户信息
  router.get('/me', (req, res) => {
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

  // 注册
  router.post('/register', async (req, res) => {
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
      const existingUser = await dbGet(db, 'SELECT id FROM users WHERE username = ?', [username]);
      if (existingUser) {
        return res.status(400).json({ success: false, error: '用户名已被占用' });
      }

      if (email) {
        const existingEmail = await dbGet(db, 'SELECT id FROM users WHERE email = ?', [email]);
        if (existingEmail) {
          return res.status(400).json({ success: false, error: '邮箱已被占用' });
        }
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const result = await dbRun(db, 'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
        [username, email || null, hashedPassword]);

      req.session.userId = result.lastID;
      req.session.username = username;
      req.session.role = 'user';

      res.json({ success: true, redirectUrl: '/?success=registered' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ success: false, error: '注册失败，请稍后重试' });
    }
  });

  // 验证码
  router.get('/captcha', (req, res) => {
    const { data } = captchaService.generateCaptcha(req);
    res.json({ success: true, svg: data });
  });

  // 登录
  router.post('/login', async (req, res) => {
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

      // 锁定已到期但计数仍高 → 清零计数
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

      const user = await dbGet(db, 'SELECT * FROM users WHERE username = ?', [username]);
      if (!user) {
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

      if (user.status === 0) {
        return res.status(403).json({ success: false, error: '账号已被禁用' });
      }

      const passwordMatch = await bcrypt.compare(password, user.password);
      if (!passwordMatch) {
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

      // 密码正确：若已启用 TOTP，进入两步验证待定态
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

      dbRun(db, 'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]).catch(console.error);

      let targetUrl;
      if (user.role === 'admin') {
        targetUrl = '/admin/dashboard';
      } else {
        targetUrl = redirect && redirect.startsWith('/') ? redirect : '/';
      }

      res.json({ success: true, redirectUrl: targetUrl });
    } catch (error) {
      console.error(error);
      res.status(500).json({ success: false, error: '服务器错误' });
    }
  });

  // 登出
  router.post('/logout', (req, res) => {
    req.session.destroy(err => {
      if (err) console.error(err);
      res.json({ success: true });
    });
  });

  // 登录两步验证：校验 6 位码，通过则把待定态提升为真正登录态
  router.post('/login/totp-verify', async (req, res) => {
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

      const user = await dbGet(db, 'SELECT totp_secret, totp_enabled FROM users WHERE id = ?', [userId]);
      if (!user || !user.totp_enabled || !user.totp_secret) {
        delete req.session.preAuthUserId;
        delete req.session.preAuthUsername;
        delete req.session.preAuthRole;
        delete req.session.preAuthRedirect;
        return res.status(400).json({ success: false, error: '未启用两步验证，请重新登录' });
      }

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

      dbRun(db, 'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [userId]).catch(console.error);

      res.json({ success: true, redirectUrl: redirect || (role === 'admin' ? '/admin/dashboard' : '/') });
    } catch (error) {
      console.error(error);
      res.status(500).json({ success: false, error: '服务器错误' });
    }
  });

  return router;
};