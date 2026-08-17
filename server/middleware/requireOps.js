/**
 * CORE Z — Ops Role Guard Middleware
 * Must be used AFTER authenticate middleware.
 * Rejects non-ops users from all /api/ops/* routes.
 */

function requireOps(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }
  if (req.user.role !== 'ops' && !req.user.is_ops) {
    return res.status(403).json({ success: false, message: 'Ops role required. Access denied.' });
  }
  next();
}

module.exports = { requireOps };
