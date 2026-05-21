const { db } = require('../db');

function getSchema(type) {
  const row = db.prepare('SELECT schema_json FROM form_schemas WHERE schema_type = ?').get(type);
  if (!row) return [];
  try {
    const schema = JSON.parse(row.schema_json);
    return schema.sort((a, b) => a.order - b.order);
  } catch {
    return [];
  }
}

function saveSchema(type, fields, userId) {
  db.prepare(`INSERT OR REPLACE INTO form_schemas (schema_type, schema_json, updated_by, updated_at)
    VALUES (?, ?, ?, datetime('now'))`).run(type, JSON.stringify(fields), userId);
}

module.exports = { getSchema, saveSchema };
