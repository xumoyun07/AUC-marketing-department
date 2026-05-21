const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db');
const { writeAudit } = require('../middleware/auth');
const { loginLimiter } = require('../lib/security');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/students');
  const inactive = req.query.inactive === '1';
  res.renderPage('auth/login', { layout: false, title: 'Sign In', inactive });
});

router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    req.flashMsg('error', res.locals.t('auth.invalid'));
    return res.redirect('/login');
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());

  if (!user) {
    req.flashMsg('error', res.locals.t('auth.invalid'));
    return res.redirect('/login');
  }

  if (!user.active) {
    req.flashMsg('error', res.locals.t('auth.inactive'));
    return res.redirect('/login');
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    req.flashMsg('error', res.locals.t('auth.invalid'));
    return res.redirect('/login');
  }

  req.session.userId = user.id;
  if (user.lang) req.session.lang = user.lang;

  db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(user.id);

  req.user = user;
  writeAudit(req, 'login', 'user', user.id, null);

  res.redirect('/students');
});

router.post('/logout', (req, res) => {
  if (req.user) {
    writeAudit(req, 'logout', 'user', req.user.id, null);
  }
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

router.post('/lang', (req, res) => {
  const lang = req.body.lang === 'ms' ? 'ms' : 'en';
  req.session.lang = lang;
  if (req.session.userId) {
    db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, req.session.userId);
  }
  const referer = req.headers.referer || '/';
  res.redirect(referer);
});

router.get('/auth/change-password', (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) return res.redirect('/login');
  req.user = user;
  res.renderPage('auth/change-password', { title: res.locals.t('account.change_pw') });
});

router.post('/auth/change-password', async (req, res) => {
  if (!req.session.userId) return res.redirect('/login');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.userId);
  if (!user) return res.redirect('/login');
  req.user = user;

  const { current_password, new_password, confirm_password } = req.body;
  const lang = req.session.lang || 'en';
  const { t } = require('../i18n');

  if (!current_password || !new_password || !confirm_password) {
    req.flashMsg('error', 'All fields are required.');
    return res.redirect('/auth/change-password');
  }

  const match = await bcrypt.compare(current_password, user.password_hash);
  if (!match) {
    req.flashMsg('error', t(lang, 'account.pw_wrong'));
    return res.redirect('/auth/change-password');
  }

  if (new_password !== confirm_password) {
    req.flashMsg('error', t(lang, 'account.pw_mismatch'));
    return res.redirect('/auth/change-password');
  }

  if (new_password.length < 8) {
    req.flashMsg('error', t(lang, 'account.pw_short'));
    return res.redirect('/auth/change-password');
  }

  const hash = await bcrypt.hash(new_password, 12);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);

  writeAudit(req, 'change_password', 'user', user.id, null);
  req.flashMsg('success', t(lang, 'account.pw_changed'));
  res.redirect('/auth/change-password');
});

module.exports = router;
