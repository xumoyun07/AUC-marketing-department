const bcrypt = require('bcryptjs');
const { db } = require('./db');

const DEFAULT_STUDENT_SCHEMA = [
  { key: 'full_name', label_en: 'Full Name', label_ms: 'Nama Penuh', type: 'text', required: true, placeholder_en: 'Enter full name', placeholder_ms: 'Masukkan nama penuh', order: 1 },
  { key: 'ic_number', label_en: 'IC / Passport Number', label_ms: 'No. IC / Pasport', type: 'text', required: true, placeholder_en: '', placeholder_ms: '', order: 2 },
  { key: 'date_of_birth', label_en: 'Date of Birth', label_ms: 'Tarikh Lahir', type: 'date', required: false, order: 3 },
  { key: 'gender', label_en: 'Gender', label_ms: 'Jantina', type: 'select', required: false, options: [
    { value: 'male', label_en: 'Male', label_ms: 'Lelaki' },
    { value: 'female', label_en: 'Female', label_ms: 'Perempuan' },
    { value: 'other', label_en: 'Other', label_ms: 'Lain-lain' }
  ], order: 4 },
  { key: 'nationality', label_en: 'Nationality', label_ms: 'Kewarganegaraan', type: 'text', required: false, order: 5 },
  { key: 'phone', label_en: 'Phone Number', label_ms: 'Nombor Telefon', type: 'tel', required: false, order: 6 },
  { key: 'email', label_en: 'Email Address', label_ms: 'Alamat E-mel', type: 'email', required: false, order: 7 },
  { key: 'programme', label_en: 'Programme', label_ms: 'Program', type: 'text', required: false, order: 8 },
  { key: 'intake_year', label_en: 'Intake Year', label_ms: 'Tahun Pengambilan', type: 'number', required: false, order: 9 },
  { key: 'graduation_year', label_en: 'Graduation Year', label_ms: 'Tahun Graduasi', type: 'number', required: false, order: 10 },
  { key: 'notes', label_en: 'Notes', label_ms: 'Nota', type: 'textarea', required: false, order: 11 }
];

const DEFAULT_STAFF_SCHEMA = [
  { key: 'name', label_en: 'Full Name', label_ms: 'Nama Penuh', type: 'text', required: true, order: 1 },
  { key: 'email', label_en: 'Email Address', label_ms: 'Alamat E-mel', type: 'email', required: true, order: 2 },
  { key: 'phone', label_en: 'Phone Number', label_ms: 'Nombor Telefon', type: 'tel', required: false, order: 3 },
  { key: 'position', label_en: 'Position / Job Title', label_ms: 'Jawatan', type: 'text', required: false, order: 4 }
];

async function seed() {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get();
  if (userCount.cnt > 0) return;

  const passwordHash = await bcrypt.hash('Director@2026', 12);

  db.prepare(`INSERT INTO users (id, email, name, role, password_hash, active, lang, theme)
    VALUES (1, 'director@alfa.edu.my', 'Marketing Director', 'vip', ?, 1, 'en', 'light')`
  ).run(passwordHash);

  const schemaExists = db.prepare('SELECT COUNT(*) as cnt FROM form_schemas').get();
  if (schemaExists.cnt === 0) {
    db.prepare(`INSERT INTO form_schemas (schema_type, schema_json, updated_by) VALUES ('student', ?, 1)`)
      .run(JSON.stringify(DEFAULT_STUDENT_SCHEMA));
    db.prepare(`INSERT INTO form_schemas (schema_type, schema_json, updated_by) VALUES ('staff', ?, 1)`)
      .run(JSON.stringify(DEFAULT_STAFF_SCHEMA));
  }

  const settingCount = db.prepare('SELECT COUNT(*) as cnt FROM settings').get();
  if (settingCount.cnt === 0) {
    db.prepare(`INSERT INTO settings (key, value) VALUES ('app_name', 'AUC Marketing Repository')`).run();
    db.prepare(`INSERT INTO settings (key, value) VALUES ('accent_colour', '#a3232c')`).run();
  }

  console.log('Database seeded: VIP account created (director@alfa.edu.my / Director@2026)');
}

module.exports = { seed };
