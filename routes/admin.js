// 管理后台路由
const express = require('express');
const bcrypt = require('bcryptjs');
const { requireAdmin, getClientIp } = require('../middleware');
const { dbGet, dbRun, dbAll } = require('../db');

module.exports = function (db, loginAttemptService, totpService, TOTP_ENCRYPTION_KEY) {
  const router = express.Router();

  // 管理员登录
  router.post('/admin/login', async (req, res) => {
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

      const user = await dbGet(db, 'SELECT * FROM users WHERE username = ?', [username]);
      if (!user) {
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

      const passwordMatch = user.role === 'admin' ? await bcrypt.compare(password, user.password) : false;

      if (!passwordMatch || user.role !== 'admin') {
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
      dbRun(db, 'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?', [user.id]).catch(console.error);
      res.json({ success: true, redirectUrl: '/admin/dashboard' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ success: false, error: '服务器错误' });
    }
  });

  // 管理员登出
  router.post('/admin/logout', (req, res) => {
    req.session.destroy(err => {
      if (err) console.error(err);
      res.json({ success: true });
    });
  });

  // 解锁用户
  router.post('/admin/unlock', requireAdmin, async (req, res) => {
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

  // 仪表板统计
  router.get('/admin/stats', requireAdmin, async (req, res) => {
    try {
      const [userCount, msgCount, todayCount, pendingReqCount] = await Promise.all([
        dbGet(db, 'SELECT COUNT(*) as count FROM users').then(r => r.count),
        dbGet(db, 'SELECT COUNT(*) as count FROM messages').then(r => r.count),
        dbGet(db, `SELECT COUNT(*) as count FROM messages WHERE DATE(created_at) = DATE('now')`).then(r => r.count),
        dbGet(db, `SELECT COUNT(*) as count FROM totp_unbind_requests WHERE status = 'pending'`).then(r => r.count)
      ]);

      res.json({
        stats: { userCount, messageCount: msgCount, todayMessageCount: todayCount, pendingTotpRequests: pendingReqCount }
      });
    } catch (err) {
      console.error(err);
      res.json({ stats: { userCount: 0, messageCount: 0, todayMessageCount: 0, pendingTotpRequests: 0 } });
    }
  });

  // 用户列表
  router.get('/admin/users', requireAdmin, async (req, res) => {
    try {
      const users = await dbAll(db, 'SELECT * FROM users ORDER BY created_at DESC');
      res.json({ users });
    } catch (err) {
      res.json({ users: [] });
    }
  });

  // 切换用户状态（禁用/启用）
  router.put('/admin/users/:id/status', requireAdmin, async (req, res) => {
    const userId = req.params.id;

    try {
      const user = await dbGet(db, 'SELECT status FROM users WHERE id = ?', [userId]);
      if (!user) {
        return res.status(404).json({ success: false, error: 'User not found' });
      }

      const newStatus = user.status === 1 ? 0 : 1;
      await dbRun(db, 'UPDATE users SET status = ? WHERE id = ?', [newStatus, userId]);
      res.json({ success: true, newStatus });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Update failed' });
    }
  });

  // 删除用户
  router.delete('/admin/users/:id', requireAdmin, async (req, res) => {
    const userId = req.params.id;

    if (userId == req.session.userId) {
      return res.status(400).json({ success: false, error: 'Cannot delete yourself' });
    }

    try {
      await dbRun(db, 'DELETE FROM messages WHERE user_id = ?', [userId]);
      await dbRun(db, 'DELETE FROM users WHERE id = ?', [userId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Delete failed' });
    }
  });

  // 留言列表（管理后台）
  router.get('/admin/messages', requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
      const offset = (page - 1) * limit;

      const countRow = await dbGet(db, 'SELECT COUNT(*) as total FROM messages');
      const total = countRow.total;

      const messages = await dbAll(db, `
        SELECT m.*, u.username
        FROM messages m
        JOIN users u ON m.user_id = u.id
        ORDER BY m.created_at DESC
        LIMIT ? OFFSET ?
      `, [limit, offset]);

      res.json({ messages, total, page, totalPages: Math.ceil(total / limit) });
    } catch (err) {
      res.json({ messages: [], total: 0, page: 1, totalPages: 0 });
    }
  });

  // 删除留言（管理后台）
  router.delete('/admin/messages/:id', requireAdmin, async (req, res) => {
    try {
      await dbRun(db, 'DELETE FROM messages WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Delete failed' });
    }
  });

  // 获取 TOTP 解绑申请列表
  router.get('/admin/totp-requests', requireAdmin, async (req, res) => {
    const { status } = req.query;
    let sql = `SELECT r.*, u.username FROM totp_unbind_requests r JOIN users u ON r.user_id = u.id`;
    const params = [];
    if (status && ['pending', 'approved', 'rejected'].includes(status)) {
      sql += ' WHERE r.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY r.created_at DESC';

    try {
      const requests = await dbAll(db, sql, params);
      res.json({ requests });
    } catch (err) {
      res.json({ requests: [] });
    }
  });

  // 批准解绑申请
  router.post('/admin/totp-requests/:id/approve', requireAdmin, async (req, res) => {
    const requestId = req.params.id;

    try {
      const reqRow = await dbGet(db, 'SELECT * FROM totp_unbind_requests WHERE id = ? AND status = ?',
        [requestId, 'pending']);
      if (!reqRow) {
        return res.status(404).json({ success: false, error: '申请不存在或已处理' });
      }

      await dbRun(db, 'UPDATE users SET totp_secret = NULL, totp_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [reqRow.user_id]);
      await dbRun(db, 'UPDATE totp_unbind_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        ['approved', requestId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '解绑失败' });
    }
  });

  // 拒绝解绑申请
  router.post('/admin/totp-requests/:id/reject', requireAdmin, async (req, res) => {
    const requestId = req.params.id;

    try {
      const reqRow = await dbGet(db, 'SELECT id FROM totp_unbind_requests WHERE id = ? AND status = ?',
        [requestId, 'pending']);
      if (!reqRow) {
        return res.status(404).json({ success: false, error: '申请不存在或已处理' });
      }

      await dbRun(db, 'UPDATE totp_unbind_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        ['rejected', requestId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '操作失败' });
    }
  });

  return router;
};