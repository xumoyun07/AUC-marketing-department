const Papa = require('papaparse');
const fs = require('fs');
const { db } = require('../db');
const { getSchema } = require('./formSchema');

function parseAndValidate(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const result = Papa.parse(content, { header: true, skipEmptyLines: true });
  const schema = getSchema('student');
  const requiredKeys = schema.filter(f => f.required).map(f => f.key);
  const emailField = schema.find(f => f.key === 'email');

  const rows = [];
  for (let i = 0; i < result.data.length; i++) {
    const row = result.data[i];
    const errors = {};

    if (!['prospective', 'current', 'alumni'].includes(row.category)) {
      errors.category = 'Must be prospective, current, or alumni';
    }

    for (const key of requiredKeys) {
      if (!row[key] || !row[key].trim()) {
        errors[key] = 'Required field is empty';
      }
    }

    if (emailField && row.email && row.email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(row.email.trim())) {
        errors.email = 'Invalid email format';
      }
    }

    rows.push({ data: row, errors, valid: Object.keys(errors).length === 0, rowIndex: i + 1 });
  }

  return { rows, headers: result.meta.fields || [] };
}

function importValidRows(rows, userId) {
  const schema = getSchema('student');
  const fieldKeys = schema.map(f => f.key);

  const insertStudent = db.prepare(`INSERT INTO students (category, photo, created_by, created_at) VALUES (?, NULL, ?, datetime('now'))`);
  const insertField = db.prepare(`INSERT OR REPLACE INTO student_fields (student_id, field_key, value) VALUES (?, ?, ?)`);

  const validRows = rows.filter(r => r.valid);
  const transaction = db.transaction(() => {
    for (const row of validRows) {
      const result = insertStudent.run(row.data.category, userId);
      const studentId = result.lastInsertRowid;
      for (const key of fieldKeys) {
        if (row.data[key] !== undefined) {
          insertField.run(studentId, key, row.data[key] || '');
        }
      }
    }
  });

  transaction();
  return validRows.length;
}

module.exports = { parseAndValidate, importValidRows };
