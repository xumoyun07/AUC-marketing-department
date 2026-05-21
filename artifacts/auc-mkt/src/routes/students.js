const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { requireStaff, requireVIP, writeAudit } = require('../middleware/auth');
const { getSchema } = require('../lib/formSchema');
const { exportAll, exportFiltered, exportSelected, exportSingle, getFilteredStudentIds } = require('../lib/export');
const { parseAndValidate, importValidRows } = require('../lib/csv');
const { t } = require('../i18n');
const { verifyCsrf } = require('../lib/security');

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

const csvStorage = multer.diskStorage({
  destination: path.join(__dirname, '../../uploads/csv'),
  filename: (req, file, cb) => cb(null, uuidv4() + '.csv')
});
const uploadCsv = multer({
  storage: csvStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'text/csv' || file.originalname.endsWith('.csv'))
});

// ── List ──
router.get('/students', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  const schema = getSchema('student');
  const visibleCols = schema.slice(0, 4);

  const { q, category, sort = 'created_at', dir = 'desc', page = '1', per_page = '25' } = req.query;
  const allowedSort = ['created_at', 'category', 'id', 's.created_at'];
  const allowedDir = ['asc', 'desc'];
  const safeSort = allowedSort.includes(sort) ? sort : 's.created_at';
  const safeDir = allowedDir.includes(dir) ? dir : 'desc';

  const perPageNum = [10, 25, 50, 100].includes(parseInt(per_page)) ? parseInt(per_page) : 25;
  const pageNum = Math.max(1, parseInt(page) || 1);
  const offset = (pageNum - 1) * perPageNum;

  let baseWhere = 'WHERE 1=1';
  const params = [];

  if (category && ['prospective', 'current', 'alumni'].includes(category)) {
    baseWhere += ' AND s.category = ?';
    params.push(category);
  }

  if (q) {
    baseWhere += ' AND s.id IN (SELECT student_id FROM student_fields WHERE value LIKE ?)';
    params.push(`%${q}%`);
  }

  for (const [key, val] of Object.entries(req.query)) {
    if (key.startsWith('field_') && val) {
      const fieldKey = key.slice(6);
      baseWhere += ` AND s.id IN (SELECT student_id FROM student_fields WHERE field_key = ? AND value LIKE ?)`;
      params.push(fieldKey, `%${val}%`);
    }
  }

  const totalRow = db.prepare(`SELECT COUNT(DISTINCT s.id) as cnt FROM students s ${baseWhere}`).get(...params);
  const total = totalRow.cnt;
  const totalPages = Math.ceil(total / perPageNum) || 1;

  const sortCol = safeSort === 'created_at' ? 's.created_at' : `s.${safeSort}`;
  const students = db.prepare(
    `SELECT DISTINCT s.*, u.name as creator_name FROM students s
     LEFT JOIN users u ON s.created_by = u.id
     ${baseWhere} ORDER BY ${sortCol} ${safeDir} LIMIT ? OFFSET ?`
  ).all(...params, perPageNum, offset);

  const studentsWithFields = students.map(s => {
    const fields = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(s.id);
    const fieldMap = {};
    for (const f of fields) fieldMap[f.field_key] = f.value;
    return { ...s, fieldMap };
  });

  const selectFields = schema.filter(f => f.type === 'select');

  res.renderPage('students/list', {
    title: t(lang, 'students.title'),
    students: studentsWithFields,
    schema,
    visibleCols,
    selectFields,
    total, totalPages, pageNum, perPageNum,
    fromRow: offset + 1,
    toRow: Math.min(offset + perPageNum, total),
    q: q || '',
    category: category || '',
    sort, dir
  });
});

// ── Add ──
router.get('/students/add', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  const schema = getSchema('student');
  res.renderPage('students/add', {
    title: t(lang, 'students.add'),
    schema,
    values: {},
    errors: {}
  });
});

router.post('/students', requireStaff, uploadPhoto.single('photo'), (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang = req.session.lang || 'en';
  const schema = getSchema('student');
  const errors = {};

  const { category } = req.body;
  if (!['prospective', 'current', 'alumni'].includes(category)) {
    errors.category = 'Please select a category.';
  }

  for (const field of schema) {
    if (field.required && !req.body[field.key]?.trim()) {
      errors[field.key] = `${field[`label_${lang}`] || field.label_en} is required.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return res.renderPage('students/add', {
      title: t(lang, 'students.add'),
      schema,
      values: req.body,
      errors
    });
  }

  let photo = null;
  if (req.file) photo = '/uploads/photos/' + req.file.filename;

  const result = db.prepare(`INSERT INTO students (category, photo, created_by, created_at) VALUES (?, ?, ?, datetime('now'))`)
    .run(category, photo, req.user.id);
  const studentId = result.lastInsertRowid;

  for (const field of schema) {
    const val = req.body[field.key] || '';
    db.prepare(`INSERT OR REPLACE INTO student_fields (student_id, field_key, value) VALUES (?, ?, ?)`)
      .run(studentId, field.key, val);
  }

  writeAudit(req, 'student_add', 'student', studentId, category);
  req.flashMsg('success', t(lang, 'students.added'));
  res.redirect('/students/' + studentId);
});

// ── CSV Import (must be before :id wildcard) ──
router.get('/students/import/template', requireStaff, (req, res) => {
  const schema = getSchema('student');
  const headers = ['category', ...schema.map(f => f.key)];
  const example = ['prospective', ...schema.map(f => {
    if (f.type === 'select' && f.options?.length) return f.options[0].value;
    if (f.type === 'date') return '2000-01-01';
    if (f.type === 'number') return '2024';
    return 'Example';
  })];
  const csv = [headers.join(','), example.join(',')].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="student_import_template.csv"');
  res.send(csv);
});

router.get('/students/import', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  res.renderPage('students/import', {
    title: t(lang, 'import.title'),
    previewRows: null,
    previewHeaders: null,
    errors: null
  });
});

router.post('/students/import', requireStaff, uploadCsv.single('csv_file'), (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang = req.session.lang || 'en';
  const action = req.body.action;

  if (action === 'preview') {
    if (!req.file) {
      req.flashMsg('error', 'Please select a CSV file.');
      return res.redirect('/students/import');
    }

    const { rows, headers } = parseAndValidate(req.file.path);
    req.session.importFilePath = req.file.path;
    req.session.importFileName = req.file.originalname;

    return res.renderPage('students/import', {
      title: t(lang, 'import.title'),
      previewRows: rows,
      previewHeaders: headers,
      validCount: rows.filter(r => r.valid).length,
      invalidCount: rows.filter(r => !r.valid).length,
      filePath: req.file.path,
      fileName: req.file.originalname
    });
  }

  if (action === 'confirm') {
    const filePath = req.session.importFilePath;
    if (!filePath || !fs.existsSync(filePath)) {
      req.flashMsg('error', 'Import session expired. Please upload again.');
      return res.redirect('/students/import');
    }

    const fileName = req.session.importFileName || 'import.csv';
    const { rows } = parseAndValidate(filePath);
    const successCount = importValidRows(rows, req.user.id);
    const errorCount = rows.filter(r => !r.valid).length;
    const errorRows = rows.filter(r => !r.valid);

    db.prepare(`INSERT INTO import_logs (user_id, filename, total_rows, success_rows, error_rows, errors_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(req.user.id, fileName, rows.length, successCount, errorCount, JSON.stringify(errorRows.map(r => ({ row: r.rowIndex, errors: r.errors }))));

    try { fs.unlinkSync(filePath); } catch {}
    delete req.session.importFilePath;
    delete req.session.importFileName;

    writeAudit(req, 'student_import', 'student', null, `${successCount}/${rows.length}`);
    req.flashMsg('success', `${t(lang, 'import.success', { n: successCount })}${errorCount > 0 ? ' ' + t(lang, 'import.errors', { n: errorCount }) : ''}`);
    return res.redirect('/students');
  }

  res.redirect('/students/import');
});

// ── View ──
router.get('/students/:id', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(404).renderPage('404', { title: 'Not Found' });

  const student = db.prepare(`SELECT s.*, u.name as creator_name, u2.name as updater_name
    FROM students s LEFT JOIN users u ON s.created_by = u.id
    LEFT JOIN users u2 ON s.updated_by = u2.id WHERE s.id = ?`).get(id);
  if (!student) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('student');
  const fields = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(id);
  const fieldMap = {};
  for (const f of fields) fieldMap[f.field_key] = f.value;

  res.renderPage('students/view', {
    title: fieldMap.full_name || `Student #${id}`,
    student, schema, fieldMap
  });
});

// ── Edit ──
router.get('/students/:id/edit', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('student');
  const fields = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(id);
  const fieldMap = { category: student.category };
  for (const f of fields) fieldMap[f.field_key] = f.value;

  res.renderPage('students/edit', {
    title: t(lang, 'common.edit') + ' ' + (fieldMap.full_name || `#${id}`),
    schema, student, values: fieldMap, errors: {}
  });
});

router.post('/students/:id', requireStaff, uploadPhoto.single('photo'), (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('student');
  const errors = {};

  const { category } = req.body;
  if (!['prospective', 'current', 'alumni'].includes(category)) errors.category = 'Please select a category.';
  for (const field of schema) {
    if (field.required && !req.body[field.key]?.trim()) {
      errors[field.key] = `${field[`label_${lang}`] || field.label_en} is required.`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return res.renderPage('students/edit', {
      title: t(lang, 'common.edit'),
      schema, student, values: req.body, errors
    });
  }

  let photo = student.photo;
  if (req.file) {
    if (photo) {
      const old = path.join(__dirname, '../../uploads/photos', path.basename(photo));
      try { fs.unlinkSync(old); } catch {}
    }
    photo = '/uploads/photos/' + req.file.filename;
  }

  db.prepare(`UPDATE students SET category = ?, photo = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(category, photo, req.user.id, id);

  for (const field of schema) {
    const val = req.body[field.key] || '';
    db.prepare(`INSERT OR REPLACE INTO student_fields (student_id, field_key, value) VALUES (?, ?, ?)`)
      .run(id, field.key, val);
  }

  writeAudit(req, 'student_edit', 'student', id, category);
  req.flashMsg('success', t(lang, 'students.updated'));
  res.redirect('/students/' + id);
});

// ── Delete ──
router.post('/students/:id/delete', requireVIP, (req, res) => {
  const lang = req.session.lang || 'en';
  const id = parseInt(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.redirect('/students');

  if (student.photo) {
    const photoPath = path.join(__dirname, '../../uploads/photos', path.basename(student.photo));
    try { fs.unlinkSync(photoPath); } catch {}
  }

  writeAudit(req, 'student_delete', 'student', id, student.category);
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  req.flashMsg('success', t(lang, 'students.deleted'));
  res.redirect('/students');
});

// ── Export ──
router.get('/students/export/all', requireStaff, async (req, res) => {
  writeAudit(req, 'export_all', 'student', null, 'all');
  await exportAll(res);
});

router.get('/students/export/filtered', requireStaff, async (req, res) => {
  writeAudit(req, 'export_filtered', 'student', null, 'filtered');
  await exportFiltered(res, req.query);
});

router.post('/students/export/selected', requireStaff, async (req, res) => {
  const ids = (req.body.ids || '').split(',').map(Number).filter(n => !isNaN(n) && n > 0);
  writeAudit(req, 'export_selected', 'student', null, ids.join(','));
  await exportSelected(res, ids);
});

router.get('/students/:id/export', requireStaff, async (req, res) => {
  const id = parseInt(req.params.id);
  writeAudit(req, 'export_single', 'student', id, null);
  await exportSingle(res, id);
});

// ── Photo serving ──
router.get('/uploads/photos/:filename', requireStaff, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(__dirname, '../../uploads/photos', filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

module.exports = router;
