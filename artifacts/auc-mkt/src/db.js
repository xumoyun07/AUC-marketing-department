const { Database } = require('node-sqlite3-wasm');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const uploadsDir = path.join(__dirname, '..', 'uploads', 'photos');
const csvDir = path.join(__dirname, '..', 'uploads', 'csv');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(csvDir)) fs.mkdirSync(csvDir, { recursive: true });

const _db = new Database(path.join(dataDir, 'mkt.db'));
_db.run('PRAGMA journal_mode = WAL');
_db.run('PRAGMA foreign_keys = ON');

// ─── Compatibility wrapper ────────────────────────────────────────────────────
// node-sqlite3-wasm has a slightly different API from better-sqlite3.
// We expose a `db` object with the same interface as better-sqlite3 so that
// route code can stay identical.

function wrapParams(params) {
  // Better-sqlite3 accepts positional spread args; node-sqlite3-wasm wants an array.
  // Also handle the case of a single spread item that is already an array.
  if (params.length === 0) return null;
  if (params.length === 1 && Array.isArray(params[0])) return params[0];
  return params;
}

function makePrepared(rawStmt) {
  return {
    run(...args) {
      const p = wrapParams(args);
      return p !== null ? rawStmt.run(p) : rawStmt.run();
    },
    get(...args) {
      const p = wrapParams(args);
      const rows = p !== null ? rawStmt.all(p) : rawStmt.all();
      return rows[0];
    },
    all(...args) {
      const p = wrapParams(args);
      return p !== null ? rawStmt.all(p) : rawStmt.all();
    },
  };
}

// Split and run each DDL statement individually (WASM doesn't run multi-stmts)
function execMulti(sql) {
  // Split on `;` but ignore `;` inside quoted strings
  const stmts = sql.split(/;\s*\n/).map(s => s.trim()).filter(Boolean);
  for (const stmt of stmts) {
    if (stmt) _db.run(stmt);
  }
}

const db = {
  // Prepare returns a better-sqlite3-compatible object
  prepare(sql) {
    return makePrepared(_db.prepare(sql));
  },

  // exec runs potentially multi-statement DDL
  exec(sql) {
    execMulti(sql);
  },

  // run is a convenience single-statement runner (returns {changes, lastInsertRowid})
  run(sql, ...args) {
    const p = wrapParams(args);
    return p !== null ? _db.run(sql, p) : _db.run(sql);
  },

  // get is a convenience single-row query
  get(sql, ...args) {
    const p = wrapParams(args);
    const rows = p !== null ? _db.prepare(sql).all(p) : _db.prepare(sql).all();
    return rows[0];
  },

  // all is a convenience multi-row query
  all(sql, ...args) {
    const p = wrapParams(args);
    return p !== null ? _db.prepare(sql).all(p) : _db.prepare(sql).all();
  },

  // transaction wraps a function in BEGIN/COMMIT
  transaction(fn) {
    return function(...args) {
      _db.run('BEGIN');
      try {
        const result = fn(...args);
        _db.run('COMMIT');
        return result;
      } catch (e) {
        _db.run('ROLLBACK');
        throw e;
      }
    };
  },

  // pragma convenience
  pragma(str) {
    _db.run(`PRAGMA ${str}`);
  },
};

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      email         TEXT    NOT NULL UNIQUE,
      name          TEXT    NOT NULL,
      role          TEXT    NOT NULL CHECK(role IN ('vip','staff')),
      password_hash TEXT    NOT NULL,
      photo         TEXT,
      lang          TEXT    NOT NULL DEFAULT 'en',
      theme         TEXT    NOT NULL DEFAULT 'light',
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      created_by    INTEGER,
      last_login_at TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS students (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      category      TEXT    NOT NULL CHECK(category IN ('prospective','current','alumni')),
      photo         TEXT,
      created_by    INTEGER NOT NULL,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_by    INTEGER,
      updated_at    TEXT
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS student_fields (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      field_key  TEXT    NOT NULL,
      value      TEXT,
      UNIQUE(student_id, field_key)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_fields (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      field_key TEXT    NOT NULL,
      value     TEXT,
      UNIQUE(staff_id, field_key)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS form_schemas (
      schema_type TEXT PRIMARY KEY CHECK(schema_type IN ('student','staff')),
      schema_json TEXT NOT NULL,
      updated_by  INTEGER,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER,
      user_name  TEXT,
      action     TEXT NOT NULL,
      entity     TEXT NOT NULL,
      entity_id  INTEGER,
      detail     TEXT,
      ip         TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS import_logs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL,
      filename     TEXT    NOT NULL,
      total_rows   INTEGER NOT NULL DEFAULT 0,
      success_rows INTEGER NOT NULL DEFAULT 0,
      error_rows   INTEGER NOT NULL DEFAULT 0,
      errors_json  TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  // Performance indexes for audit_log filtering/search
  const safeIndexes = [
    'CREATE INDEX IF NOT EXISTS idx_audit_user_id   ON audit_log(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_audit_action    ON audit_log(action)',
    'CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_log(created_at)',
    'CREATE INDEX IF NOT EXISTS idx_audit_entity    ON audit_log(entity)',
  ];
  for (const sql of safeIndexes) {
    try { db.run(sql); } catch {}
  }

  // Safe column additions (ignore errors if column already exists)
  const safeAlters = [
    "ALTER TABLE users ADD COLUMN photo TEXT",
    "ALTER TABLE users ADD COLUMN lang TEXT NOT NULL DEFAULT 'en'",
    "ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'light'",
  ];
  for (const sql of safeAlters) {
    try { db.run(sql); } catch {}
  }
}

module.exports = { db, initSchema };
