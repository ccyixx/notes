// 个人资料路由
const express = require('express');
const bcrypt = require('bcryptjs');
const { requireAuth } = require('../middleware');
const { dbGet, dbRun, dbAll } = require('../db');

module.exports = function (db) {
  const router = express.Router();

  // 获取个人资料
  router.get('/profile', requireAuth, async (req, res) => {
    try {
      const user = await dbGet(db, 'SELECT id, username, email, avatar, created_at FROM users WHERE id = ?',
        [req.session.userId]);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const messages = await dbAll(db,
        'SELECT * FROM messages WHERE user_id = ? ORDER BY created_at DESC',
        [req.session.userId]);

      res.json({ user, messages });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  });

  // 更新个人资料
  router.post('/profile', requireAuth, async (req, res) => {
    const { email } = req.body;

    try {
      await dbRun(db, 'UPDATE users SET email = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [email || null, req.session.userId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Update failed' });
    }
  });

  // 修改密码
  router.post('/profile/password', requireAuth, async (req, res) => {
    const { oldPassword, newPassword, confirmPassword } = req.body;

    if (!oldPassword || !newPassword || !confirmPassword) {
      return res.status(400).json({ success: false, error: '请填写完整信息' });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, error: '两次密码输入不一致' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: '密码长度至少6位' });
    }

    try {
      const user = await dbGet(db, 'SELECT password FROM users WHERE id = ?', [req.session.userId]);
      if (!user) {
        return res.status(404).json({ success: false, error: '用户不存在' });
      }

      const passwordMatch = await bcrypt.compare(oldPassword, user.password);
      if (!passwordMatch) {
        return res.status(401).json({ success: false, error: '旧密码错误' });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await dbRun(db, 'UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [hashedPassword, req.session.userId]);

      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '修改密码失败' });
    }
  });

  return router;
};