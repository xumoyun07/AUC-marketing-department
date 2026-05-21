const express = require('express');
const { db } = require('../db');
const { requireStaff } = require('../middleware/auth');
const { t } = require('../i18n');

const router = express.Router();

router.get('/analytics', requireStaff, (req, res) => {
  const lang = req.session.lang || 'en';

  const totalStudents = db.prepare('SELECT COUNT(*) as cnt FROM students').get().cnt;
  const prospective = db.prepare("SELECT COUNT(*) as cnt FROM students WHERE category = 'prospective'").get().cnt;
  const current = db.prepare("SELECT COUNT(*) as cnt FROM students WHERE category = 'current'").get().cnt;
  const alumni = db.prepare("SELECT COUNT(*) as cnt FROM students WHERE category = 'alumni'").get().cnt;

  const now = new Date();
  const firstOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const addedThisMonth = db.prepare("SELECT COUNT(*) as cnt FROM students WHERE created_at >= ?").get(firstOfMonth).cnt;
  const staffCount = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'staff' AND active = 1").get().cnt;

  const monthlyData = db.prepare(`
    SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as count
    FROM students GROUP BY month ORDER BY month DESC LIMIT 12
  `).all().reverse();

  const recentActivity = db.prepare(`
    SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 20
  `).all();

  const recentImports = db.prepare(`
    SELECT il.*, u.name as user_name FROM import_logs il
    LEFT JOIN users u ON il.user_id = u.id
    ORDER BY il.created_at DESC LIMIT 10
  `).all();

  const schemaRow = db.prepare("SELECT schema_json FROM form_schemas WHERE schema_type = 'student'").get();
  let programmeDist = [];
  if (schemaRow) {
    const schema = JSON.parse(schemaRow.schema_json);
    const hasProgramme = schema.some(f => f.key === 'programme');
    if (hasProgramme) {
      programmeDist = db.prepare(`
        SELECT sf.value as programme,
          SUM(CASE WHEN s.category = 'prospective' THEN 1 ELSE 0 END) as prospective,
          SUM(CASE WHEN s.category = 'current' THEN 1 ELSE 0 END) as current_count,
          SUM(CASE WHEN s.category = 'alumni' THEN 1 ELSE 0 END) as alumni
        FROM students s
        LEFT JOIN student_fields sf ON s.id = sf.student_id AND sf.field_key = 'programme'
        WHERE sf.value IS NOT NULL AND sf.value != ''
        GROUP BY sf.value ORDER BY sf.value
      `).all();
    }
  }

  const actionLabels = {
    en: {
      login: 'Logged in', logout: 'Logged out', student_add: 'Added student',
      student_edit: 'Edited student', student_delete: 'Deleted student',
      student_import: 'Imported students', student_export: 'Exported students',
      staff_add: 'Added staff', staff_edit: 'Edited staff', staff_delete: 'Deleted staff',
      staff_toggle: 'Toggled staff status', schema_student_update: 'Updated student schema',
      schema_staff_update: 'Updated staff schema', settings_update: 'Updated settings',
      profile_update: 'Updated profile', change_password: 'Changed password',
      export_all: 'Exported all students', export_filtered: 'Exported filtered students',
      export_selected: 'Exported selected students', export_single: 'Exported student profile'
    },
    ms: {
      login: 'Log masuk', logout: 'Log keluar', student_add: 'Tambah pelajar',
      student_edit: 'Edit pelajar', student_delete: 'Padam pelajar',
      student_import: 'Import pelajar', student_export: 'Eksport pelajar',
      staff_add: 'Tambah kakitangan', staff_edit: 'Edit kakitangan', staff_delete: 'Padam kakitangan',
      staff_toggle: 'Togol status kakitangan', schema_student_update: 'Kemaskini skema pelajar',
      schema_staff_update: 'Kemaskini skema kakitangan', settings_update: 'Kemaskini tetapan',
      profile_update: 'Kemaskini profil', change_password: 'Tukar kata laluan',
      export_all: 'Eksport semua pelajar', export_filtered: 'Eksport pelajar ditapis',
      export_selected: 'Eksport pelajar dipilih', export_single: 'Eksport profil pelajar'
    }
  };

  res.renderPage('analytics/index', {
    title: t(lang, 'analytics.title'),
    totalStudents, prospective, current, alumni, addedThisMonth, staffCount,
    monthlyData, recentActivity, recentImports, programmeDist,
    actionLabels: actionLabels[lang] || actionLabels.en
  });
});

module.exports = router;
