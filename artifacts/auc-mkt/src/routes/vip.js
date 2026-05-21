'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const path    = require('path');
const fs      = require('fs');
const { db }  = require('../db');
const { requireVIP, writeAudit } = require('../middleware/auth');
const { getSchema, saveSchema }  = require('../lib/formSchema');
const { uploadAny, validateFieldFile, deleteUploadedFile, fileUrl } = require('../lib/uploads');
const { t }          = require('../i18n');
const { verifyCsrf } = require('../lib/security');

const ACTION_LABELS = {
  student_add:          'Add Student',
  student_edit:         'Edit Student',
  student_delete:       'Delete Student',
  student_import:       'Import Students',
  export_all:           'Export All',
  export_filtered:      'Export Filtered',
  export_selected:      'Export Selected',
  export_single:        'Export Single',
  staff_add:            'Add Staff',
  staff_edit:           'Edit Staff',
  staff_delete:         'Delete Staff',
  staff_toggle:         'Toggle Staff Status',
  schema_student_update:'Update Student Schema',
  schema_staff_update:  'Update Staff Schema',
  settings_update:      'Update Settings',
  vip_access_denied:    'Unauthorized Access Attempt',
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

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildFilesMap(req) {
  const map = {};
  for (const f of (req.files || [])) {
    // Browsers send an empty multipart part (originalname='', size=0) when a
    // file input is left blank.  Treat these as "no file selected" and delete
    // the zero-byte temp file that multer already wrote to disk.
    if (f.size > 0 && f.originalname) {
      map[f.fieldname] = f;
    } else {
      try { fs.unlinkSync(f.path); } catch {}
    }
  }
  return map;
}

function cleanupFiles(filesMap) {
  for (const f of Object.values(filesMap)) {
    try { fs.unlinkSync(f.path); } catch {}
  }
}

function processStaffFields(schema, req, filesMap, lang, existingFields) {
  const fieldValues = {};
  const errors      = {};
  const isEdit      = !!existingFields;

  for (const field of schema) {
    if (field.key === 'name' || field.key === 'email') continue;

    const file       = filesMap[field.key];
    const deleteFlag = req.body['delete_' + field.key] === '1';
    const currentVal = isEdit ? (existingFields[field.key] || '') : '';

    if (field.type === 'photo' || field.type === 'document') {
      if (file) {
        const err = validateFieldFile(file, field.type);
        if (err) {
          errors[field.key] = err;
          fieldValues[field.key] = currentVal;
        } else {
          fieldValues[field.key] = fileUrl(file);
        }
      } else if (isEdit && deleteFlag) {
        fieldValues[field.key] = '';
      } else {
        fieldValues[field.key] = currentVal;
      }

      if (field.required && !errors[field.key] && !fieldValues[field.key]) {
        errors[field.key] = `${field['label_' + lang] || field.label_en} is required.`;
      }
    } else {
      fieldValues[field.key] = req.body[field.key] || '';
      if (field.required && !fieldValues[field.key]?.trim()) {
        errors[field.key] = `${field['label_' + lang] || field.label_en} is required.`;
      }
    }
  }

  return { fieldValues, errors };
}

function saveStaffFields(staffId, schema, fieldValues, existingFields) {
  for (const [key, val] of Object.entries(fieldValues)) {
    const field  = schema.find(f => f.key === key);
    const oldVal = existingFields ? (existingFields[key] || '') : '';
    if (field && (field.type === 'photo' || field.type === 'document') && oldVal && oldVal !== val) {
      deleteUploadedFile(oldVal);
    }
    db.prepare(`INSERT OR REPLACE INTO staff_fields (staff_id, field_key, value) VALUES (?, ?, ?)`)
      .run(staffId, key, val);
  }
}

// ── Staff list ────────────────────────────────────────────────────────────────

router.get('/vip/staff', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const vip  = db.prepare('SELECT * FROM users WHERE id = 1').get();
  const staff = db.prepare("SELECT * FROM users WHERE role = 'staff' ORDER BY created_at DESC").all();

  const staffWithFields = staff.map(s => {
    const fields  = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(s.id);
    const fieldMap = {};
    for (const f of fields) fieldMap[f.field_key] = f.value;
    return { ...s, fieldMap };
  });

  res.renderPage('vip/staff-list', { title: t(lang, 'staff.title'), vip, staff: staffWithFields });
});

// ── Add staff ─────────────────────────────────────────────────────────────────

router.get('/vip/staff/add', requireVIP, (req, res) => {
  const lang   = req.session.lang || 'en';
  const schema = getSchema('staff');
  res.renderPage('vip/staff-form', {
    title: t(lang, 'staff.add'), schema, staffUser: null, fieldMap: {}, errors: {}
  });
});

router.post('/vip/staff', requireVIP, uploadAny, async (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang     = req.session.lang || 'en';
  const schema   = getSchema('staff');
  const filesMap = buildFilesMap(req);
  const errors   = {};

  // Required schema field validation (name/email handled below)
  const { fieldValues, errors: fieldErrors } = processStaffFields(schema, req, filesMap, lang, null);
  Object.assign(errors, fieldErrors);

  const emailVal = (req.body.email || '').trim().toLowerCase();
  if (!emailVal) {
    errors.email = 'Email is required.';
  } else {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(emailVal);
    if (existing) errors.email = 'Email already in use.';
  }

  const { password, confirm_password, active } = req.body;
  if (!password || password.length < 8) errors.password = t(lang, 'account.pw_short');
  if (password !== confirm_password) errors.confirm_password = t(lang, 'account.pw_mismatch');

  // Profile photo
  const photoFile = filesMap['photo'];
  let photo = null;
  if (photoFile) {
    const err = validateFieldFile(photoFile, 'profile_photo');
    if (err) errors.photo = err;
    else photo = fileUrl(photoFile);
  }

  if (Object.keys(errors).length > 0) {
    cleanupFiles(filesMap);
    return res.renderPage('vip/staff-form', {
      title: t(lang, 'staff.add'), schema, staffUser: null, fieldMap: req.body, errors
    });
  }

  const hash    = await bcrypt.hash(password, 12);
  const nameVal = (req.body.name || '').trim();

  const result = db.prepare(
    `INSERT INTO users (email, name, role, password_hash, photo, active, created_by, created_at)
     VALUES (?, ?, 'staff', ?, ?, 1, ?, datetime('now'))`
  ).run(emailVal, nameVal, hash, photo, req.user.id);

  const staffId = result.lastInsertRowid;
  saveStaffFields(staffId, schema, fieldValues, null);

  writeAudit(req, 'staff_add', 'user', staffId, emailVal);
  req.flashMsg('success', t(lang, 'staff.added'));
  res.redirect('/vip/staff');
});

// ── Edit staff ────────────────────────────────────────────────────────────────

router.get('/vip/staff/:id/edit', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const id   = parseInt(req.params.id);
  if (id === 1) return res.status(403).renderPage('403', { title: 'Forbidden' });

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('staff');
  const fields = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(id);
  const fieldMap = { name: staffUser.name, email: staffUser.email };
  for (const f of fields) fieldMap[f.field_key] = f.value;

  res.renderPage('vip/staff-form', {
    title: t(lang, 'common.edit') + ' ' + staffUser.name,
    schema, staffUser, fieldMap, errors: {}
  });
});

router.post('/vip/staff/:id', requireVIP, uploadAny, async (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang  = req.session.lang || 'en';
  const id    = parseInt(req.params.id);
  if (id === 1) return res.status(403).renderPage('403', { title: 'Forbidden' });

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema   = getSchema('staff');
  const filesMap = buildFilesMap(req);
  const errors   = {};

  const existingFieldRows = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(id);
  const existingFields    = {};
  for (const f of existingFieldRows) existingFields[f.field_key] = f.value;

  const { fieldValues, errors: fieldErrors } = processStaffFields(schema, req, filesMap, lang, existingFields);
  Object.assign(errors, fieldErrors);

  const emailVal = (req.body.email || '').trim().toLowerCase();
  if (emailVal && emailVal !== staffUser.email) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(emailVal, id);
    if (existing) errors.email = 'Email already in use.';
  }

  const { password, confirm_password, active } = req.body;
  if (password && password.length < 8) errors.password = t(lang, 'account.pw_short');
  if (password && password !== confirm_password) errors.confirm_password = t(lang, 'account.pw_mismatch');

  // Profile photo
  const photoFile = filesMap['photo'];
  let photo = staffUser.photo;
  if (photoFile) {
    const err = validateFieldFile(photoFile, 'profile_photo');
    if (err) errors.photo = err;
    else photo = fileUrl(photoFile);
  }

  if (Object.keys(errors).length > 0) {
    cleanupFiles(filesMap);
    const fieldMap = { ...existingFields, name: staffUser.name, email: staffUser.email, ...req.body };
    return res.renderPage('vip/staff-form', {
      title: t(lang, 'common.edit') + ' ' + staffUser.name,
      schema, staffUser, fieldMap, errors
    });
  }

  // Delete old profile photo if replaced
  if (photoFile && staffUser.photo) deleteUploadedFile(staffUser.photo);

  const nameVal  = (req.body.name || '').trim();
  const isActive = active === 'on' || active === '1' ? 1 : 0;

  if (password) {
    const hash = await bcrypt.hash(password, 12);
    db.prepare('UPDATE users SET name=?, email=?, photo=?, active=?, password_hash=? WHERE id=?')
      .run(nameVal, emailVal || staffUser.email, photo, isActive, hash, id);
  } else {
    db.prepare('UPDATE users SET name=?, email=?, photo=?, active=? WHERE id=?')
      .run(nameVal, emailVal || staffUser.email, photo, isActive, id);
  }

  saveStaffFields(id, schema, fieldValues, existingFields);

  writeAudit(req, 'staff_edit', 'user', id, emailVal || staffUser.email);
  req.flashMsg('success', t(lang, 'staff.updated'));
  res.redirect('/vip/staff');
});

// ── Delete / toggle staff ─────────────────────────────────────────────────────

router.post('/vip/staff/:id/delete', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const id   = parseInt(req.params.id);
  if (id === 1) {
    req.flashMsg('error', t(lang, 'staff.cannot_delete_vip'));
    return res.redirect('/vip/staff');
  }

  const staffUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!staffUser) return res.redirect('/vip/staff');

  // Delete profile photo
  if (staffUser.photo) deleteUploadedFile(staffUser.photo);

  // Delete field files
  const schema     = getSchema('staff');
  const fileFields = schema.filter(f => f.type === 'photo' || f.type === 'document');
  if (fileFields.length > 0) {
    const fieldRows = db.prepare('SELECT field_key, value FROM staff_fields WHERE staff_id = ?').all(id);
    const fieldMap  = {};
    for (const f of fieldRows) fieldMap[f.field_key] = f.value;
    for (const field of fileFields) {
      if (fieldMap[field.key]) deleteUploadedFile(fieldMap[field.key]);
    }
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

// ── Schema editor ─────────────────────────────────────────────────────────────

router.get('/vip/schema/student', requireVIP, (req, res) => {
  const lang   = req.session.lang || 'en';
  const schema = getSchema('student');
  res.renderPage('vip/student-schema', { title: t(lang, 'schema.title_student'), schema, schemaType: 'student' });
});

router.post('/vip/schema/student', requireVIP, express.json(), (req, res) => {
  const lang = req.session.lang || 'en';
  try {
    const fields = req.body.fields || req.body;
    const arr    = Array.isArray(fields) ? fields : JSON.parse(fields);
    saveSchema('student', arr, req.user.id);
    writeAudit(req, 'schema_student_update', 'form_schemas', null, null);
    req.flashMsg('success', t(lang, 'schema.saved'));
  } catch (e) {
    req.flashMsg('error', 'Invalid schema data: ' + e.message);
  }
  res.redirect('/vip/schema/student');
});

router.get('/vip/schema/staff', requireVIP, (req, res) => {
  const lang   = req.session.lang || 'en';
  const schema = getSchema('staff');
  res.renderPage('vip/staff-schema', { title: t(lang, 'schema.title_staff'), schema, schemaType: 'staff' });
});

router.post('/vip/schema/staff', requireVIP, express.json(), (req, res) => {
  const lang = req.session.lang || 'en';
  try {
    const fields = req.body.fields || req.body;
    const arr    = Array.isArray(fields) ? fields : JSON.parse(fields);
    saveSchema('staff', arr, req.user.id);
    writeAudit(req, 'schema_staff_update', 'form_schemas', null, null);
    req.flashMsg('success', t(lang, 'schema.saved'));
  } catch (e) {
    req.flashMsg('error', 'Invalid schema data: ' + e.message);
  }
  res.redirect('/vip/schema/staff');
});

// ── Settings ──────────────────────────────────────────────────────────────────

router.get('/vip/settings', requireVIP, (req, res) => {
  const lang     = req.session.lang || 'en';
  const settings = {};
  const rows     = db.prepare('SELECT key, value FROM settings').all();
  for (const row of rows) settings[row.key] = row.value;
  res.renderPage('vip/settings', { title: t(lang, 'settings.title'), settings });
});

router.post('/vip/settings', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const { app_name, accent_colour } = req.body;
  if (app_name)      db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('app_name',?)").run(app_name);
  if (accent_colour) db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('accent_colour',?)").run(accent_colour);
  writeAudit(req, 'settings_update', 'settings', null, null);
  req.flashMsg('success', t(lang, 'settings.saved'));
  res.redirect('/vip/settings');
});

// ── Audit Log ─────────────────────────────────────────────────────────────────

router.get('/vip/audit-log', requireVIP, (req, res) => {
  const { q, date_from, date_to, page = '1', per_page = '25' } = req.query;
  const userIds = [].concat(req.query['user_ids[]'] || []).filter(Boolean);
  const actions  = [].concat(req.query['actions[]']  || []).filter(Boolean);

  const perPage  = [10, 25, 50, 100].includes(parseInt(per_page)) ? parseInt(per_page) : 25;
  const pageNum  = Math.max(1, parseInt(page) || 1);
  const offset   = (pageNum - 1) * perPage;

  const conditions = [];
  const params     = [];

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

  const countRow  = db.prepare(`SELECT COUNT(*) as cnt FROM audit_log a ${whereClause}`).get(...params);
  const total     = (countRow && countRow.cnt) || 0;
  const totalPages = Math.ceil(total / perPage) || 1;

  const logs = db.prepare(`
    SELECT a.*, u.photo as user_photo, u.role as user_role
    FROM audit_log a LEFT JOIN users u ON a.user_id = u.id
    ${whereClause} ORDER BY a.created_at DESC LIMIT ? OFFSET ?
  `).all(...params, perPage, offset);

  const allUsers  = db.prepare('SELECT id, name, email, role FROM users ORDER BY name').all();
  const hasFilters = userIds.length > 0 || actions.length > 0 || date_from || date_to || q;

  res.renderPage('vip/audit-log', {
    title: 'Audit Log', logs, allUsers,
    ACTION_LABELS, ACTION_BADGE,
    total, totalPages, pageNum, perPage,
    fromRow: total > 0 ? offset + 1 : 0,
    toRow:   Math.min(offset + perPage, total),
    q: q || '', userIds, actions,
    date_from: date_from || '', date_to: date_to || '', hasFilters,
  });
});

module.exports = router;
