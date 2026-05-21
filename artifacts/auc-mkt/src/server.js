require('dotenv').config();
const express = require('express');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const path = require('path');
const fs = require('fs');

const { db, initSchema } = require('./db');
const { seed } = require('./seed');
const { setupRender } = require('./render');
const { helmetConfig, writeLimiter, csrfMiddleware } = require('./lib/security');

const authRoutes = require('./routes/auth');
const vipRoutes = require('./routes/vip');
const studentsRoutes = require('./routes/students');
const analyticsRoutes = require('./routes/analytics');
const accountRoutes = require('./routes/account');

// Init DB
initSchema();

// Ensure session dir exists
const sessionDir = path.join(__dirname, '..', 'data', 'sessions');
if (!fs.existsSync(sessionDir)) fs.mkdirSync(sessionDir, { recursive: true });

const app = express();

// Security headers
app.use(helmetConfig);

// Trust proxy (for Replit)
app.set('trust proxy', 1);

// Static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Body parsing
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));

// Session with file store
app.use(session({
  store: new FileStore({ path: sessionDir, ttl: 7 * 24 * 3600, retries: 0, reapInterval: 3600 }),
  secret: process.env.SESSION_SECRET || 'auc-mkt-secret-change-in-prod',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

// Setup render helpers (two-pass EJS layout)
setupRender(app);

// Settings middleware - inject app settings into res.locals
app.use((req, res, next) => {
  try {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const settings = {};
    for (const row of rows) settings[row.key] = row.value;
    res.locals.appSettings = settings;
    res.locals.appName = settings.app_name || 'AUC Marketing Repository';
    res.locals.accentColour = settings.accent_colour || '#a3232c';
  } catch {
    res.locals.appSettings = {};
    res.locals.appName = 'AUC Marketing Repository';
    res.locals.accentColour = '#a3232c';
  }
  next();
});

// CSRF protection
app.use(csrfMiddleware);

// Rate limit on writes
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    return writeLimiter(req, res, next);
  }
  next();
});

// Routes
app.use(authRoutes);
app.use(vipRoutes);
app.use(studentsRoutes);
app.use(analyticsRoutes);
app.use(accountRoutes);

// Root redirect
app.get('/', (req, res) => {
  if (req.session.userId) return res.redirect('/students');
  res.redirect('/login');
});

// 404
app.use((req, res) => {
  if (res.renderPage) res.status(404).renderPage('404', { title: 'Page Not Found' });
  else res.status(404).send('Not Found');
});

// 500
app.use((err, req, res, next) => {
  console.error(err);
  if (res.renderPage) {
    res.status(500).renderPage('500', { title: 'Server Error', error: err.message });
  } else {
    res.status(500).send('<h1>Server Error</h1><pre>' + err.message + '</pre>');
  }
});

// Seed and start
seed().then(() => {
  const port = parseInt(process.env.PORT) || 4000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AUC-MKT running on port ${port}`);
  });
}).catch(err => {
  console.error('Seed error:', err);
  const port = parseInt(process.env.PORT) || 4000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AUC-MKT running on port ${port}`);
  });
});
