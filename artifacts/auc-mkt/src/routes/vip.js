const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { requireVIP, writeAudit } = require('../middleware/auth');
const { getSchema, saveSchema } = require('../lib/formSchema');
const { t } = require('../i18n');
const { verifyCsrf } = require('../lib/security');

const ACTION_LABELS = {
  student_add: 'Add Student',
  student_edit: 'Edit Student',
  student_delete: 'Delete Student',
  student_import: 'Import Students',
  export_all: 'Export All',
  export_filtered: 'Export Filtered',
  export_selected: 'Export Selected',
  export_single: 'Export Single',
  staff_add: 'Add Staff',
  staff_edit: 'Edit Staff',
  staff_delete: 'Delete Staff',
  staff_toggle: 'Toggle Staff Status',
  schema_student_update: 'Update Student Schema',
  schema_staff_update: 'Update Staff Schema',
  settings_update: 'Update Settings',
  vip_access_denied: 'Unauthorized Access Attempt',
};

const ACTION_BADGE = {
  student_add: 'success', staff_add: 'success',
  student_edit: 'info', staff_edit: 'info',
  schema_student_update: 'info', schema_staff_update: 'info', settings_update: 'info',
  student_delete: 'danger', staff_delete: 'danger', vip_access_denied: 'danger',
  student_import: 'warning', export_all: 'warning', export_filtered: 'warning',
  export_selected: 'warning', export_single: 'warning',
  staff_toggle: 'muted',
};

const router = express.Router();

const photoStorage = multer.diskStorage({
  destination: path.join(__dirname, '../../uploads/photos'),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, uuidv4() + ext);
  }
});
const uploadPhoto = multer({
  storage: photoStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// ── Staff list ──
router.get('/vip/staff', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const vip = db.prepare("SELECT * FROM users WHERE id = 1").get();
  const staff = db.prepare("SELECT * FROM users WHERE role = 'staff' ORDER BY created_at DESC").all();

  const staffWithFields = staff.map(s => {
    const fields = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(s.id);
    const fieldMap = {};
    for (const f of fields) fieldMap[f.field_key] = f.value;
    return { ...s, fieldMap };
  });

  res.renderPage('vip/staff-list', {
    title: t(lang, 'staff.title'),
    vip,
    staff: staffWithFields
  });
});

// ── Add staff ──
router.get('/vip/staff/add', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const schema = getSchema('staff');
  res.renderPage('vip/staff-form', {
    title: t(lang, 'staff.add'),
    schema,
    staffUser: null,
    fieldMap: {},
    errors: {}
  });
});

router.post('/vip/staff', requireVIP, uploadPhoto.single('photo'), async (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang = req.session.lang || 'en';
  const schema = getSchema('staff');
  const { password, confirm_password, active } = req.body;
  const errors = {};

  for (const field of schema) {
    if (field.required && !req.body[field.key]?.trim()) {
      errors[field.key] = `${field[`label_${lang}`] || field.label_en} is required.`;
    }
  }

  const emailVal = (req.body.email || '').trim().toLowerCase();
  if (emailVal) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(emailVal);
    if (existing) errors.email = 'Email already in use.';
  }

  if (!password || password.length < 8) errors.password = t(lang, 'account.pw_short');
  if (password !== confirm_password) errors.confirm_password = t(lang, 'account.pw_mismatch');

  if (Object.keys(errors).length > 0) {
    return res.renderPage('vip/staff-form', {
      title: t(lang, 'staff.add'),
      schema,
      staffUser: null,
      fieldMap: req.body,
      errors
    });
  }

  const hash = await bcrypt.hash(password, 12);
  const nameVal = (req.body.name || '').trim();
  let photo = null;
  if (req.file) photo = '/uploads/photos/' + req.file.filename;

  const result = db.prepare(`INSERT INTO users (email, name, role, password_hash, photo, active, created_by, created_at)
    VALUES (?, ?, 'staff', ?, ?, ?, ?, datetime('now'))`)
    .run(emailVal, nameVal, hash, photo, active === 'on' || active === '1' ? 1 : 1, req.user.id);

  const staffId = result.lastInsertRowid;
  for (const field of schema) {
    if (field.key === 'name' || field.key === 'email') continue;
    const val = req.body[field.key] || '';
    db.prepare(`INSERT OR REPLACE INTO staff_fields (staff_id, field_key, value) VALUES (?, ?, ?)`)
      .run(staffId, field.key, val);
  }

  writeAudit(req, 'staff_add', 'user', staffId, emailVal);
  req.flashMsg('success', t(lang, 'staff.added'));
  res.redirect('/vip/staff');
});

// ── Edit staff ──
router.get('/vip/staff/:id/edit', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  if (id === 1) return res.status(403).renderPage('403', { title: 'Forbidden' });

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('staff');
  const fields = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(id);
  const fieldMap = { name: staffUser.name, email: staffUser.email };
  for (const f of fields) fieldMap[f.field_key] = f.value;

  res.renderPage('vip/staff-form', {
    title: t(lang, 'common.edit') + ' ' + staffUser.name,
    schema,
    staffUser,
    fieldMap,
    errors: {}
  });
});

router.post('/vip/staff/:id', requireVIP, uploadPhoto.single('photo'), async (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  if (id === 1) return res.status(403).renderPage('403', { title: 'Forbidden' });

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('staff');
  const { password, confirm_password, active } = req.body;
  const errors = {};

  for (const field of schema) {
    if (field.required && !req.body[field.key]?.trim()) {
      errors[field.key] = `${field[`label_${lang}`] || field.label_en} is required.`;
    }
  }

  const emailVal = (req.body.email || '').trim().toLowerCase();
  if (emailVal && emailVal !== staffUser.email) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(emailVal, id);
    if (existing) errors.email = 'Email already in use.';
  }

  if (password && password.length < 8) errors.password = t(lang, 'account.pw_short');
  if (password && password !== confirm_password) errors.confirm_password = t(lang, 'account.pw_mismatch');

  if (Object.keys(errors).length > 0) {
    const fieldMap = { ...req.body, name: req.body.name, email: emailVal };
    return res.renderPage('vip/staff-form', {
      title: t(lang, 'common.edit') + ' ' + staffUser.name,
      schema, staffUser, fieldMap, errors
    });
  }

  let photo = staffUser.photo;
  if (req.file) {
    if (photo) {
      const oldPath = path.join(__dirname, '../../uploads/photos', path.basename(photo));
      try { fs.unlinkSync(oldPath); } catch {}
    }
    photo = '/uploads/photos/' + req.file.filename;
  }

  const nameVal = (req.body.name || '').trim();
  const isActive = active === 'on' || active === '1' ? 1 : 0;

  let updateSql = 'UPDATE users SET name = ?, email = ?, photo = ?, active = ? WHERE id = ?';
  const params = [nameVal, emailVal, photo, isActive, id];

  if (password) {
    const hash = await bcrypt.hash(password, 12);
    updateSql = 'UPDATE users SET name = ?, email = ?, photo = ?, active = ?, password_hash = ? WHERE id = ?';
    params.splice(4, 0, hash);
  }

  db.prepare(updateSql).run(...params);

  for (const field of schema) {
    if (field.key === 'name' || field.key === 'email') continue;
    const val = req.body[field.key] || '';
    db.prepare(`INSERT OR REPLACE INTO staff_fields (staff_id, field_key, value) VALUES (?, ?, ?)`)
      .run(id, field.key, val);
  }

  writeAudit(req, 'staff_edit', 'user', id, emailVal);
  req.flashMsg('success', t(lang, 'staff.updated'));
  res.redirect('/vip/staff');
});

router.post('/vip/staff/:id/delete', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  if (id === 1) {
    req.flashMsg('error', t(lang, 'staff.cannot_delete_vip'));
    return res.redirect('/vip/staff');
  }

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.redirect('/vip/staff');

  if (staffUser.photo) {
    const photoPath = path.join(__dirname, '../../uploads/photos', path.basename(staffUser.photo));
    try { fs.unlinkSync(photoPath); } catch {}
  }

  writeAudit(req, 'staff_delete', 'user', id, staffUser.email);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  req.flashMsg('success', t(lang, 'staff.deleted'));
  res.redirect('/vip/staff');
});

router.post('/vip/staff/:id/toggle-active', requireVIP, (req, res) => {
  const id = parseInt(req.params.id);
  if (id === 1) return res.redirect('/vip/staff');

  const staffUser = db.prepare('SELECT active FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.redirect('/vip/staff');

  const newActive = staffUser.active === 1 ? 0 : 1;
  db.prepare('UPDATE users SET active = ? WHERE id = ?').run(newActive, id);
  writeAudit(req, 'staff_toggle', 'user', id, `active=${newActive}`);
  res.redirect('/vip/staff');
});

// ── Schema editor ──
router.get('/vip/schema/student', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const schema = getSchema('student');
  res.renderPage('vip/student-schema', {
    title: t(lang, 'schema.title_student'),
    schema,
    schemaType: 'student'
  });
});

router.post('/vip/schema/student', requireVIP, express.json(), (req, res) => {
  const lang = req.session.lang || 'en';
  try {
    const fields = req.body.fields || req.body;
    const arr = Array.isArray(fields) ? fields : JSON.parse(fields);
    saveSchema('student', arr, req.user.id);
    writeAudit(req, 'schema_student_update', 'form_schemas', null, null);
    req.flashMsg('success', t(lang, 'schema.saved'));
  } catch (e) {
    req.flashMsg('error', 'Invalid schema data: ' + e.message);
  }
  res.redirect('/vip/schema/student');
});

router.get('/vip/schema/staff', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const schema = getSchema('staff');
  res.renderPage('vip/staff-schema', {
    title: t(lang, 'schema.title_staff'),
    schema,
    schemaType: 'staff'
  });
});

router.post('/vip/schema/staff', requireVIP, express.json(), (req, res) => {
  const lang = req.session.lang || 'en';
  try {
    const fields = req.body.fields || req.body;
    const arr = Array.isArray(fields) ? fields : JSON.parse(fields);
    saveSchema('staff', arr, req.user.id);
    writeAudit(req, 'schema_staff_update', 'form_schemas', null, null);
    req.flashMsg('success', t(lang, 'schema.saved'));
  } catch (e) {
    req.flashMsg('error', 'Invalid schema data: ' + e.message);
  }
  res.redirect('/vip/schema/staff');
});

// ── Settings ──
router.get('/vip/settings', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const settings = {};
  const rows = db.prepare('SELECT key, value FROM settings').all();
  for (const row of rows) settings[row.key] = row.value;
  res.renderPage('vip/settings', { title: t(lang, 'settings.title'), settings });
});

router.post('/vip/settings', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const { app_name, accent_colour } = req.body;
  if (app_name) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('app_name', ?)").run(app_name);
  if (accent_colour) db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('accent_colour', ?)").run(accent_colour);
  writeAudit(req, 'settings_update', 'settings', null, null);
  req.flashMsg('success', t(lang, 'settings.saved'));
  res.redirect('/vip/settings');
});

// ── Audit Log ──
router.get('/vip/audit-log', requireVIP, (req, res) => {
  const { q, date_from, date_to, page = '1', per_page = '25' } = req.query;
  const userIds = [].concat(req.query['user_ids[]'] || []).filter(Boolean);
  const actions  = [].concat(req.query['actions[]']  || []).filter(Boolean);

  const perPage = [10, 25, 50, 100].includes(parseInt(per_page)) ? parseInt(per_page) : 25;
  const pageNum = Math.max(1, parseInt(page) || 1);
  const offset  = (pageNum - 1) * perPage;

  const conditions = [];
  const params = [];

  if (userIds.length > 0) {
    conditions.push(`a.user_id IN (${userIds.map(() => '?').join(',')})`);
    params.push(...userIds.map(Number));
  }
  if (actions.length > 0) {
    conditions.push(`a.action IN (${actions.map(() => '?').join(',')})`);
    params.push(...actions);
  }
  if (date_from) { conditions.push(`date(a.created_at) >= ?`); params.push(date_from); }
  if (date_to)   { conditions.push(`date(a.created_at) <= ?`); params.push(date_to); }
  if (q) {
    const qLike = `%${q.toLowerCase()}%`;
    conditions.push(`(LOWER(COALESCE(a.user_name,'')) LIKE ? OR LOWER(a.action) LIKE ? OR LOWER(COALESCE(a.detail,'')) LIKE ? OR LOWER(COALESCE(a.entity,'')) LIKE ? OR CAST(a.id AS TEXT) LIKE ?)`);
    params.push(qLike, qLike, qLike, qLike, `%${q}%`);
  }

  const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM audit_log a ${whereClause}`).get(...params);
  const total = (countRow && countRow.cnt) || 0;
  const totalPages = Math.ceil(total / perPage) || 1;

  const logs = db.prepare(`
    SELECT a.*, u.photo as user_photo, u.role as user_role
    FROM audit_log a
    LEFT JOIN users u ON a.user_id = u.id
    ${whereClause}
    ORDER BY a.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, perPage, offset);

  const allUsers = db.prepare('SELECT id, name, email, role FROM users ORDER BY name').all();
  const hasFilters = userIds.length > 0 || actions.length > 0 || date_from || date_to || q;

  res.renderPage('vip/audit-log', {
    title: 'Audit Log',
    logs,
    allUsers,
    ACTION_LABELS,
    ACTION_BADGE,
    total,
    totalPages,
    pageNum,
    perPage,
    fromRow: total > 0 ? offset + 1 : 0,
    toRow: Math.min(offset + perPage, total),
    q: q || '',
    userIds,
    actions,
    date_from: date_from || '',
    date_to:   date_to   || '',
    hasFilters,
  });
});

module.exports = router;
