const { db } = require('../db');

function loadUser(req, res, next) {
  if (!req.session.userId) {
    if (req.xhr || req.headers.accept?.includes('application/json')) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    return res.redirect('/login');
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) {
    req.session.destroy(() => {});
    return res.redirect('/login');
  }

  if (user.active === 0) {
    req.session.destroy(() => {});
    return res.redirect('/login?inactive=1');
  }

  req.user = user;
  next();
}

function requireVIP(req, res, next) {
  loadUser(req, res, () => {
    if (!req.user || req.user.role !== 'vip') {
      try {
        db.prepare(`INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, detail, ip, created_at)
          VALUES (?, ?, 'vip_access_denied', 'vip', NULL, ?, ?, datetime('now'))`)
          .run(req.user?.id || null, req.user?.name || null, req.path, req.ip || null);
      } catch {}
      return res.status(403).renderPage('403', { title: '403 Forbidden' });
    }
    next();
  });
}

function requireStaff(req, res, next) {
  loadUser(req, res, () => {
    if (!req.user || !['vip', 'staff'].includes(req.user.role)) {
      return res.status(403).renderPage('403', { title: '403 Forbidden' });
    }
    next();
  });
}

function audit(action, entity, entityIdFn = null, detailFn = null) {
  return (req, res, next) => {
    const entityId = entityIdFn ? entityIdFn(req) : null;
    const detail = detailFn ? detailFn(req) : null;
    db.prepare(`INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, detail, ip, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(
        req.user?.id || null,
        req.user?.name || null,
        action,
        entity,
        entityId,
        detail,
        req.ip || null
      );
    next();
  };
}

function writeAudit(req, action, entity, entityId = null, detail = null) {
  db.prepare(`INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, detail, ip, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`)
    .run(req.user?.id || null, req.user?.name || null, action, entity, entityId, detail, req.ip || null);
}

module.exports = { loadUser, requireVIP, requireStaff, audit, writeAudit };
