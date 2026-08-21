// 通用中间件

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

module.exports = { getClientIp, requireAuth, requireAdmin };