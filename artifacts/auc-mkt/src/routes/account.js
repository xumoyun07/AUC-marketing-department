const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const { requireStaff, writeAudit } = require('../middleware/auth');
const { t } = require('../i18n');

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

router.get('/account/profile', requireStaff, (req, res) => {
  res.renderPage('account/profile', { title: t(req.session.lang || 'en', 'account.profile') });
});

router.post('/account/profile', requireStaff, uploadPhoto.single('photo'), (req, res) => {
  const lang = req.session.lang || 'en';
  const { name, lang: newLang, theme } = req.body;

  if (!name || !name.trim()) {
    req.flashMsg('error', 'Name is required.');
    return res.redirect('/account/profile');
  }

  let photo = req.user.photo;
  if (req.file) {
    if (photo) {
      const oldPath = path.join(__dirname, '../../uploads/photos', path.basename(photo));
      try { fs.unlinkSync(oldPath); } catch {}
    }
    photo = '/uploads/photos/' + req.file.filename;
  }

  const validLang = newLang === 'ms' ? 'ms' : 'en';
  const validTheme = theme === 'dark' ? 'dark' : 'light';

  db.prepare('UPDATE users SET name = ?, photo = ?, lang = ?, theme = ? WHERE id = ?')
    .run(name.trim(), photo, validLang, validTheme, req.user.id);

  req.session.lang = validLang;
  writeAudit(req, 'profile_update', 'user', req.user.id, null);
  req.flashMsg('success', t(lang, 'account.saved'));
  res.redirect('/account/profile');
});

router.get('/account/password', requireStaff, (req, res) => {
  res.renderPage('account/password', { title: t(req.session.lang || 'en', 'account.change_pw') });
});

router.post('/account/password', requireStaff, async (req, res) => {
  const lang = req.session.lang || 'en';
  const { current_password, new_password, confirm_password } = req.body;

  if (!current_password || !new_password || !confirm_password) {
    req.flashMsg('error', 'All fields are required.');
    return res.redirect('/account/password');
  }

  const match = await bcrypt.compare(current_password, req.user.password_hash);
  if (!match) {
    req.flashMsg('error', t(lang, 'account.pw_wrong'));
    return res.redirect('/account/password');
  }

  if (new_password !== confirm_password) {
    req.flashMsg('error', t(lang, 'account.pw_mismatch'));
    return res.redirect('/account/password');
  }

  if (new_password.length < 8) {
    req.flashMsg('error', t(lang, 'account.pw_short'));
    return res.redirect('/account/password');
  }

  const hash = await bcrypt.hash(new_password, 12);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id);

  writeAudit(req, 'change_password', 'user', req.user.id, null);
  req.flashMsg('success', t(lang, 'account.pw_changed'));
  res.redirect('/account/password');
});

module.exports = router;
