'use strict';
const express = require('express');
const path    = require('path');
const fs      = require('fs');
const { db }  = require('../db');
const { requireStaff, requireVIP, writeAudit } = require('../middleware/auth');
const { getSchema }  = require('../lib/formSchema');
const { uploadAny, validateFieldFile, deleteUploadedFile, fileUrl, DOCS_DIR } = require('../lib/uploads');
const { exportAll, exportFiltered, exportSelected, exportSingle } = require('../lib/export');
const { parseAndValidate, importValidRows } = require('../lib/csv');
const { t } = require('../i18n');
const { verifyCsrf } = require('../lib/security');

const multer  = require('multer');
const { v4: uuidv4 } = require('uuid');

const router = express.Router();

// CSV upload stays separate (different storage / mime)
const csvStorage = multer.diskStorage({
  destination: path.join(__dirname, '../../uploads/csv'),
  filename: (req, file, cb) => cb(null, uuidv4() + '.csv')
});
const uploadCsv = multer({
  storage: csvStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'text/csv' || file.originalname.endsWith('.csv'))
});

// ── Helpers ──────────────────────────────────────────────────────────────────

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

// Validate and collect all field values for add/edit.
// Returns { fieldValues, errors } — does NOT delete any files on its own.
function processSchemaFields(schema, req, filesMap, lang, existingFields) {
  const fieldValues = {};
  const errors = {};
  const isEdit = !!existingFields;

  for (const field of schema) {
    const file      = filesMap[field.key];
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

// Persist field values; delete old files for replaced/removed file fields.
function saveStudentFields(studentId, schema, fieldValues, existingFields) {
  for (const field of schema) {
    const val    = fieldValues[field.key] ?? '';
    const oldVal = existingFields ? (existingFields[field.key] || '') : '';

    if ((field.type === 'photo' || field.type === 'document') && oldVal && oldVal !== val) {
      deleteUploadedFile(oldVal);
    }
    db.prepare(`INSERT OR REPLACE INTO student_fields (student_id, field_key, value) VALUES (?, ?, ?)`)
      .run(studentId, field.key, val);
  }
}

// ── List ─────────────────────────────────────────────────────────────────────

router.get('/students', requireStaff, (req, res) => {
  const lang    = req.session.lang || 'en';
  const schema  = getSchema('student');
  const visibleCols = schema.slice(0, 4);

  const { q, category, sort = 'created_at', dir = 'desc', page = '1', per_page = '25' } = req.query;
  const allowedSort = ['created_at', 'category', 'id', 's.created_at'];
  const allowedDir  = ['asc', 'desc'];
  const safeSort = allowedSort.includes(sort) ? sort : 's.created_at';
  const safeDir  = allowedDir.includes(dir)   ? dir   : 'desc';

  const perPageNum = [10, 25, 50, 100].includes(parseInt(per_page)) ? parseInt(per_page) : 25;
  const pageNum    = Math.max(1, parseInt(page) || 1);
  const offset     = (pageNum - 1) * perPageNum;

  let baseWhere = 'WHERE 1=1';
  const params  = [];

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

  const totalRow  = db.prepare(`SELECT COUNT(DISTINCT s.id) as cnt FROM students s ${baseWhere}`).get(...params);
  const total     = totalRow.cnt;
  const totalPages = Math.ceil(total / perPageNum) || 1;

  const sortCol  = safeSort === 'created_at' ? 's.created_at' : `s.${safeSort}`;
  const students = db.prepare(
    `SELECT DISTINCT s.*, u.name as creator_name FROM students s
     LEFT JOIN users u ON s.created_by = u.id
     ${baseWhere} ORDER BY ${sortCol} ${safeDir} LIMIT ? OFFSET ?`
  ).all(...params, perPageNum, offset);

  const studentsWithFields = students.map(s => {
    const fields  = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(s.id);
    const fieldMap = {};
    for (const f of fields) fieldMap[f.field_key] = f.value;
    return { ...s, fieldMap };
  });

  const selectFields = schema.filter(f => f.type === 'select');

  res.renderPage('students/list', {
    title: t(lang, 'students.title'),
    students: studentsWithFields,
    schema, visibleCols, selectFields,
    total, totalPages, pageNum, perPageNum,
    fromRow: offset + 1,
    toRow: Math.min(offset + perPageNum, total),
    q: q || '', category: category || '', sort, dir
  });
});

// ── Add ───────────────────────────────────────────────────────────────────────

router.get('/students/add', requireStaff, (req, res) => {
  const lang   = req.session.lang || 'en';
  const schema = getSchema('student');
  res.renderPage('students/add', { title: t(lang, 'students.add'), schema, values: {}, errors: {} });
});

router.post('/students', requireStaff, uploadAny, (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang     = req.session.lang || 'en';
  const schema   = getSchema('student');
  const filesMap = buildFilesMap(req);
  const errors   = {};

  const { category } = req.body;
  if (!['prospective', 'current', 'alumni'].includes(category)) {
    errors.category = 'Please select a category.';
  }

  // Profile photo
  const photoFile = filesMap['photo'];
  let photo = null;
  if (photoFile) {
    const err = validateFieldFile(photoFile, 'profile_photo');
    if (err) errors.photo = err;
    else photo = fileUrl(photoFile);
  }

  const { fieldValues, errors: fieldErrors } = processSchemaFields(schema, req, filesMap, lang, null);
  Object.assign(errors, fieldErrors);

  if (Object.keys(errors).length > 0) {
    cleanupFiles(filesMap);
    return res.renderPage('students/add', {
      title: t(lang, 'students.add'), schema, values: req.body, errors
    });
  }

  const result = db.prepare(
    `INSERT INTO students (category, photo, created_by, created_at) VALUES (?, ?, ?, datetime('now'))`
  ).run(category, photo, req.user.id);
  const studentId = result.lastInsertRowid;

  saveStudentFields(studentId, schema, fieldValues, null);

  writeAudit(req, 'student_add', 'student', studentId, category);
  req.flashMsg('success', t(lang, 'students.added'));
  res.redirect('/students/' + studentId);
});

// ── CSV Import (must be before :id wildcard) ──────────────────────────────────

router.get('/students/import/template', requireStaff, (req, res) => {
  const schema  = getSchema('student');
  const headers = ['category', ...schema.map(f => f.key)];
  const example = ['prospective', ...schema.map(f => {
    if (f.type === 'select' && f.options?.length) return f.options[0].value;
    if (f.type === 'date')   return '2000-01-01';
    if (f.type === 'number') return '2024';
    if (f.type === 'photo' || f.type === 'document') return '';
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
    previewRows: null, previewHeaders: null, errors: null
  });
});

router.post('/students/import', requireStaff, uploadCsv.single('csv_file'), (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang   = req.session.lang || 'en';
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
      previewRows: rows, previewHeaders: headers,
      validCount: rows.filter(r => r.valid).length,
      invalidCount: rows.filter(r => !r.valid).length,
      filePath: req.file.path, fileName: req.file.originalname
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
    const errorCount   = rows.filter(r => !r.valid).length;
    const errorRows    = rows.filter(r => !r.valid);

    db.prepare(`INSERT INTO import_logs (user_id, filename, total_rows, success_rows, error_rows, errors_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`)
      .run(req.user.id, fileName, rows.length, successCount, errorCount,
        JSON.stringify(errorRows.map(r => ({ row: r.rowIndex, errors: r.errors }))));

    try { fs.unlinkSync(filePath); } catch {}
    delete req.session.importFilePath;
    delete req.session.importFileName;

    writeAudit(req, 'student_import', 'student', null, `${successCount}/${rows.length}`);
    req.flashMsg('success',
      `${t(lang, 'import.success', { n: successCount })}${errorCount > 0 ? ' ' + t(lang, 'import.errors', { n: errorCount }) : ''}`);
    return res.redirect('/students');
  }

  res.redirect('/students/import');
});

// ── View ──────────────────────────────────────────────────────────────────────

router.get('/students/:id', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';
  const id   = parseInt(req.params.id);
  if (isNaN(id)) return res.status(404).renderPage('404', { title: 'Not Found' });

  const student = db.prepare(`SELECT s.*, u.name as creator_name, u2.name as updater_name
    FROM students s LEFT JOIN users u ON s.created_by = u.id
    LEFT JOIN users u2 ON s.updated_by = u2.id WHERE s.id = ?`).get(id);
  if (!student) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema = getSchema('student');
  const fields = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(id);
  const fieldMap = {};
  for (const f of fields) fieldMap[f.field_key] = f.value;

  res.renderPage('students/view', { title: fieldMap.full_name || `Student #${id}`, student, schema, fieldMap });
});

// ── Edit ──────────────────────────────────────────────────────────────────────

router.get('/students/:id/edit', requireStaff, (req, res) => {
  const lang    = req.session.lang || 'en';
  const id      = parseInt(req.params.id);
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

router.post('/students/:id', requireStaff, uploadAny, (req, res) => {
  if (!verifyCsrf(req, res)) return;
  const lang    = req.session.lang || 'en';
  const id      = parseInt(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.status(404).renderPage('404', { title: 'Not Found' });

  const schema   = getSchema('student');
  const filesMap = buildFilesMap(req);
  const errors   = {};

  // Load existing field values (needed for file field defaults + old-file cleanup)
  const existingFieldRows = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(id);
  const existingFields    = {};
  for (const f of existingFieldRows) existingFields[f.field_key] = f.value;

  const { category } = req.body;
  if (!['prospective', 'current', 'alumni'].includes(category)) errors.category = 'Please select a category.';

  // Profile photo
  const photoFile = filesMap['photo'];
  let photo = student.photo;
  if (photoFile) {
    const err = validateFieldFile(photoFile, 'profile_photo');
    if (err) errors.photo = err;
    else photo = fileUrl(photoFile);
  }

  const { fieldValues, errors: fieldErrors } = processSchemaFields(schema, req, filesMap, lang, existingFields);
  Object.assign(errors, fieldErrors);

  if (Object.keys(errors).length > 0) {
    cleanupFiles(filesMap);
    const vals = { category: student.category, ...existingFields, ...req.body };
    return res.renderPage('students/edit', {
      title: t(lang, 'common.edit'), schema, student, values: vals, errors
    });
  }

  // Delete old profile photo if replaced
  if (photoFile && student.photo) deleteUploadedFile(student.photo);

  db.prepare(`UPDATE students SET category = ?, photo = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(category, photo, req.user.id, id);

  saveStudentFields(id, schema, fieldValues, existingFields);

  writeAudit(req, 'student_edit', 'student', id, category);
  req.flashMsg('success', t(lang, 'students.updated'));
  res.redirect('/students/' + id);
});

// ── Delete ────────────────────────────────────────────────────────────────────

router.post('/students/:id/delete', requireVIP, (req, res) => {
  const lang    = req.session.lang || 'en';
  const id      = parseInt(req.params.id);
  const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
  if (!student) return res.redirect('/students');

  // Delete profile photo
  if (student.photo) deleteUploadedFile(student.photo);

  // Delete any uploaded field files (photo/document types)
  const schema     = getSchema('student');
  const fileFields = schema.filter(f => f.type === 'photo' || f.type === 'document');
  if (fileFields.length > 0) {
    const fieldRows = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(id);
    const fieldMap  = {};
    for (const f of fieldRows) fieldMap[f.field_key] = f.value;
    for (const field of fileFields) {
      if (fieldMap[field.key]) deleteUploadedFile(fieldMap[field.key]);
    }
  }

  writeAudit(req, 'student_delete', 'student', id, student.category);
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  req.flashMsg('success', t(lang, 'students.deleted'));
  res.redirect('/students');
});

// ── Export ────────────────────────────────────────────────────────────────────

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

// ── File serving ──────────────────────────────────────────────────────────────

router.get('/uploads/photos/:filename', requireStaff, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(__dirname, '../../uploads/photos', filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

router.get('/uploads/docs/:filename', requireStaff, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(DOCS_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
  res.sendFile(filePath);
});

module.exports = router;
