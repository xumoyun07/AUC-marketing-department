const ExcelJS = require('exceljs');
const { db } = require('../db');
const { getSchema } = require('./formSchema');

function formatDate(d) {
  if (!d) return '';
  return d.replace('T', ' ').slice(0, 16);
}

function getStudentRows(ids) {
  let students;
  if (ids && ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');
    students = db.prepare(`SELECT s.*, u.name as creator_name FROM students s LEFT JOIN users u ON s.created_by = u.id WHERE s.id IN (${placeholders})`).all(...ids);
  } else {
    students = db.prepare(`SELECT s.*, u.name as creator_name FROM students s LEFT JOIN users u ON s.created_by = u.id ORDER BY s.created_at DESC`).all();
  }

  const schema = getSchema('student');
  const fieldKeys = schema.map(f => f.key);

  return students.map(s => {
    const fields = db.prepare('SELECT field_key, value FROM student_fields WHERE student_id = ?').all(s.id);
    const fieldMap = {};
    for (const f of fields) fieldMap[f.field_key] = f.value;
    return { student: s, fieldMap, schema, fieldKeys };
  });
}

function getFilteredStudentIds(query) {
  const { q, category, sort = 'created_at', dir = 'desc' } = query;
  const allowedSort = ['created_at', 'category', 'id'];
  const allowedDir = ['asc', 'desc'];
  const safeSort = allowedSort.includes(sort) ? sort : 'created_at';
  const safeDir = allowedDir.includes(dir) ? dir : 'desc';

  let sql = `SELECT DISTINCT s.id FROM students s LEFT JOIN student_fields sf ON s.id = sf.student_id WHERE 1=1`;
  const params = [];

  if (category && ['prospective','current','alumni'].includes(category)) {
    sql += ' AND s.category = ?';
    params.push(category);
  }

  if (q) {
    sql += ' AND (sf.value LIKE ?)';
    params.push(`%${q}%`);
  }

  for (const [key, val] of Object.entries(query)) {
    if (key.startsWith('field_') && val) {
      const fieldKey = key.slice(6);
      sql += ` AND s.id IN (SELECT student_id FROM student_fields WHERE field_key = ? AND value LIKE ?)`;
      params.push(fieldKey, `%${val}%`);
    }
  }

  sql += ` ORDER BY s.${safeSort} ${safeDir}`;
  return db.prepare(sql).all(...params).map(r => r.id);
}

async function exportStudents(res, rows, filename) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');

  if (rows.length === 0) {
    const schema = getSchema('student');
    const headers = ['ID', 'Category', ...schema.map(f => f.label_en), 'Created At', 'Added By'];
    sheet.addRow(headers);
    sheet.getRow(1).font = { bold: true };
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    await workbook.xlsx.write(res);
    return;
  }

  const { schema } = rows[0];
  const headers = ['ID', 'Category', ...schema.map(f => f.label_en), 'Created At', 'Added By'];
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };

  const categoryLabels = { prospective: 'Prospective', current: 'Current', alumni: 'Alumni' };

  for (const { student, fieldMap, fieldKeys } of rows) {
    const rowData = [
      student.id,
      categoryLabels[student.category] || student.category,
      ...fieldKeys.map(k => fieldMap[k] || ''),
      formatDate(student.created_at),
      student.creator_name || ''
    ];
    sheet.addRow(rowData);
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  await workbook.xlsx.write(res);
}

async function exportAll(res) {
  const rows = getStudentRows(null);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await exportStudents(res, rows, `students_all_${date}.xlsx`);
}

async function exportFiltered(res, query) {
  const ids = getFilteredStudentIds(query);
  const rows = getStudentRows(ids);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await exportStudents(res, rows, `students_filtered_${date}.xlsx`);
}

async function exportSelected(res, ids) {
  const numIds = ids.map(Number).filter(n => !isNaN(n));
  const rows = getStudentRows(numIds);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await exportStudents(res, rows, `students_selected_${date}.xlsx`);
}

async function exportSingle(res, studentId) {
  const rows = getStudentRows([studentId]);
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await exportStudents(res, rows, `student_${studentId}_${date}.xlsx`);
}

module.exports = { exportAll, exportFiltered, exportSelected, exportSingle, getFilteredStudentIds };
