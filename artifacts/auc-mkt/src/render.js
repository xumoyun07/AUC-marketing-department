const ejs = require('ejs');
const path = require('path');
const { t } = require('./i18n');
const crypto = require('crypto');

const viewsDir = path.join(__dirname, 'views');

function setupRender(app) {
  app.set('view engine', 'ejs');
  app.set('views', viewsDir);

  app.use((req, res, next) => {
    // Regenerate CSRF token per session
    if (!req.session.csrfToken) {
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }

    req.flashMsg = function(type, message) {
      req.session.flash = req.session.flash || {};
      req.session.flash[type] = message;
    };

    // Two-pass layout rendering: view → string, then inject into layout.ejs as `body`
    res.renderPage = function(view, data = {}) {
      const lang = req.session.lang || (req.user && req.user.lang) || 'en';
      const flash = req.session.flash || {};
      delete req.session.flash;

      // Pull layout flag out before spreading into locals
      const { layout = true, ...restData } = data;

      const locals = {
        user: req.user || null,
        lang,
        t: (key, params) => t(lang, key, params),
        csrf: req.session.csrfToken,
        flash,
        currentPath: req.path,
        appSettings: res.locals.appSettings || {},
        appName: res.locals.appName || 'AUC Marketing Repository',
        accentColour: res.locals.accentColour || '#a3232c',
        ...restData
      };

      const viewPath = path.join(viewsDir, view + '.ejs');
      ejs.renderFile(viewPath, locals, (err, rendered) => {
        if (err) {
          console.error('View render error:', err);
          if (!res.headersSent) {
            res.status(500).send('<h1>Server Error</h1><pre>' + err.message + '</pre>');
          }
          return;
        }

        // layout: false → send the rendered view directly (standalone pages like login)
        if (!layout) {
          if (!res.headersSent) res.send(rendered);
          return;
        }

        // Two-pass: inject rendered content as `body` into layout.ejs
        const layoutPath = path.join(viewsDir, 'layout.ejs');
        ejs.renderFile(layoutPath, { ...locals, body: rendered }, (err2, html) => {
          if (err2) {
            console.error('Layout render error:', err2);
            if (!res.headersSent) {
              res.status(500).send('<h1>Layout Error</h1><pre>' + err2.message + '</pre>');
            }
            return;
          }
          if (!res.headersSent) res.send(html);
        });
      });
    };

    next();
  });
}

module.exports = { setupRender };
