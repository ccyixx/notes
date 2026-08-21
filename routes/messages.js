// 留言路由：CRUD
const express = require('express');
const { requireAuth } = require('../middleware');
const { dbGet, dbRun, dbAll } = require('../db');

module.exports = function (db) {
  const router = express.Router();

  // 获取留言列表（支持分页）
  router.get('/messages', async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
      const offset = (page - 1) * limit;

      const countRow = await dbGet(db, 'SELECT COUNT(*) as total FROM messages');
      const total = countRow.total;

      const messages = await dbAll(db, `
        SELECT m.*, u.username, u.avatar
        FROM messages m
        JOIN users u ON m.user_id = u.id
        ORDER BY m.created_at DESC
        LIMIT ? OFFSET ?
      `, [limit, offset]);

      const messagesWithOwnership = messages.map(msg => ({
        ...msg,
        isOwner: req.user && req.user.id === msg.user_id
      }));

      res.json({
        messages: messagesWithOwnership,
        total,
        page,
        totalPages: Math.ceil(total / limit)
      });
    } catch (err) {
      console.error(err);
      res.json({ messages: [], total: 0, page: 1, totalPages: 0 });
    }
  });

  // 发表留言
  router.post('/message', requireAuth, async (req, res) => {
    const { content } = req.body;

    if (!content || content.trim() === '') {
      return res.status(400).json({ success: false, error: 'empty' });
    }

    if (content.length > 500) {
      return res.status(400).json({ success: false, error: 'toolong' });
    }

    try {
      await dbRun(db, 'INSERT INTO messages (user_id, content) VALUES (?, ?)',
        [req.session.userId, content.trim()]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'dberror' });
    }
  });

  // 删除留言
  router.delete('/message/:id', requireAuth, async (req, res) => {
    const messageId = req.params.id;

    try {
      const msg = await dbGet(db, 'SELECT * FROM messages WHERE id = ?', [messageId]);
      if (!msg) {
        return res.status(404).json({ success: false, error: 'Message not found' });
      }

      if (msg.user_id !== req.session.userId) {
        return res.status(403).json({ success: false, error: 'Permission denied' });
      }

      await dbRun(db, 'DELETE FROM messages WHERE id = ?', [messageId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Delete failed' });
    }
  });

  // 编辑留言
  router.put('/message/:id', requireAuth, async (req, res) => {
    const messageId = req.params.id;
    const { content } = req.body;

    if (!content || content.trim() === '') {
      return res.status(400).json({ success: false, error: 'empty' });
    }

    if (content.length > 500) {
      return res.status(400).json({ success: false, error: 'toolong' });
    }

    try {
      const msg = await dbGet(db, 'SELECT * FROM messages WHERE id = ?', [messageId]);
      if (!msg) {
        return res.status(404).json({ success: false, error: 'Message not found' });
      }

      if (msg.user_id !== req.session.userId) {
        return res.status(403).json({ success: false, error: 'Permission denied' });
      }

      await dbRun(db, 'UPDATE messages SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [content.trim(), messageId]);
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ success: false, error: 'Update failed' });
    }
  });

  return router;
};