// TOTP 两步验证路由
const express = require('express');
const QRCode = require('qrcode');
const { requireAuth, requireAdmin } = require('../middleware');
const { dbGet, dbRun } = require('../db');

module.exports = function (db, totpService, TOTP_ENCRYPTION_KEY) {
  const router = express.Router();

  // 查询当前用户 TOTP 状态
  router.get('/totp/status', requireAuth, async (req, res) => {
    try {
      const user = await dbGet(db, 'SELECT totp_enabled FROM users WHERE id = ?', [req.session.userId]);
      if (!user) return res.status(404).json({ success: false, error: 'User not found' });

      const reqRow = await dbGet(db, 'SELECT id FROM totp_unbind_requests WHERE user_id = ? AND status = ?',
        [req.session.userId, 'pending']);

      res.json({ success: true, enabled: !!user.totp_enabled, hasPendingRequest: !!reqRow });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Server error' });
    }
  });

  // 绑定初始化：生成密钥 + otpauth URL + 二维码
  router.post('/totp/setup', requireAuth, async (req, res) => {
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
  router.post('/totp/enable', requireAuth, async (req, res) => {
    const { code } = req.body;
    const pending = req.session.totpPendingSecret;
    if (!pending || !req.session.totpPendingExpire || Date.now() > req.session.totpPendingExpire) {
      return res.status(400).json({ success: false, error: '请重新获取密钥' });
    }
    if (!totpService.verifyTOTP(pending, code)) {
      return res.status(401).json({ success: false, error: '验证码错误或已过期' });
    }

    try {
      const encryptedSecret = totpService.encryptSecret(pending, TOTP_ENCRYPTION_KEY);
      await dbRun(db, 'UPDATE users SET totp_secret = ?, totp_enabled = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [encryptedSecret, req.session.userId]);
      delete req.session.totpPendingSecret;
      delete req.session.totpPendingExpire;
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '启用失败' });
    }
  });

  // 关闭 TOTP（管理员专用）
  router.post('/totp/disable', requireAdmin, async (req, res) => {
    const { password } = req.body;
    if (!password) return res.status(400).json({ success: false, error: '请输入密码' });

    try {
      const user = await dbGet(db, 'SELECT password FROM users WHERE id = ?', [req.session.userId]);
      if (!user) return res.status(404).json({ success: false, error: 'User not found' });

      const bcrypt = require('bcryptjs');
      const ok = await bcrypt.compare(password, user.password);
      if (!ok) return res.status(401).json({ success: false, error: '密码错误' });

      await dbRun(db, 'UPDATE users SET totp_secret = NULL, totp_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [req.session.userId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '关闭失败' });
    }
  });

  // 提交 TOTP 解绑申请
  router.post('/totp/unbind-request', requireAuth, async (req, res) => {
    const { reason } = req.body;
    if (!reason) return res.status(400).json({ success: false, error: '请选择解绑原因' });

    try {
      const existing = await dbGet(db, 'SELECT id FROM totp_unbind_requests WHERE user_id = ? AND status = ?',
        [req.session.userId, 'pending']);
      if (existing) {
        return res.status(400).json({ success: false, error: '已有待处理的解绑申请，请等待管理员审核' });
      }

      await dbRun(db, 'INSERT INTO totp_unbind_requests (user_id, reason) VALUES (?, ?)',
        [req.session.userId, reason]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: '提交失败' });
    }
  });

  return router;
};