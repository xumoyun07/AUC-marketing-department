(function() {
  'use strict';

  // ── Dark mode ──
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const icon = document.querySelector('.theme-icon');
    if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
  }

  const savedTheme = localStorage.getItem('auc-theme');
  if (savedTheme) applyTheme(savedTheme);

  document.addEventListener('DOMContentLoaded', function() {
    const htmlTheme = document.documentElement.getAttribute('data-theme');
    if (htmlTheme) localStorage.setItem('auc-theme', htmlTheme);

    // Theme toggle
    const themeBtn = document.getElementById('themeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function() {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        localStorage.setItem('auc-theme', next);
        // Persist theme via profile form if user is logged in
        fetch('/account/theme', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': window.__csrf || '' },
          body: JSON.stringify({ theme: next })
        }).catch(() => {});
      });
    }

    // ── Sidebar / hamburger ──
    const hamburger = document.getElementById('hamburger');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    const closeBtn = document.getElementById('sidebarClose');

    function openSidebar() {
      if (!sidebar) return;
      sidebar.classList.add('open');
      overlay && overlay.classList.add('show');
      document.body.style.overflow = 'hidden';
    }

    function closeSidebar() {
      if (!sidebar) return;
      sidebar.classList.remove('open');
      overlay && overlay.classList.remove('show');
      document.body.style.overflow = '';
    }

    if (hamburger) hamburger.addEventListener('click', openSidebar);
    if (closeBtn) closeBtn.addEventListener('click', closeSidebar);
    if (overlay) overlay.addEventListener('click', closeSidebar);

    // ── Flash auto-dismiss ──
    const flashMsgs = document.querySelectorAll('.flash-msg');
    flashMsgs.forEach(function(el) {
      setTimeout(function() {
        el.style.transition = 'opacity .3s';
        el.style.opacity = '0';
        setTimeout(function() { el.remove(); }, 350);
      }, 5000);
    });

    // ── Schema drag-to-reorder (for schema editor pages) ──
    // Handled inline in schema views

    // ── Table sort links ──
    // Handled server-side via query params

    // ── Confirm dialogs ──
    // Forms with data-confirm="message" show a confirmation dialog before submit
    document.addEventListener('submit', function(e) {
      var msg = e.target.getAttribute('data-confirm');
      if (msg && !window.confirm(msg)) {
        e.preventDefault();
      }
    });

    // ── Flash close buttons ──
    document.addEventListener('click', function(e) {
      if (e.target.matches('.flash-close')) {
        e.target.parentElement.remove();
      }
    });

    // ── Select-all checkboxes ──
    // Handled inline in list view

    // ── Export selected ──
    // Handled inline in list view

    // ── Apply stored theme on page load ──
    const stored = localStorage.getItem('auc-theme');
    if (stored) {
      applyTheme(stored);
    }

    // ── CSRF token for fetch requests ──
    const csrfInput = document.querySelector('input[name="_csrf"]');
    if (csrfInput) window.__csrf = csrfInput.value;

    // ── Filter form: apply dynamic filter dropdowns ──
    const filterForm = document.getElementById('filterForm');
    if (filterForm) {
      const dynamicSelects = filterForm.querySelectorAll('select[name^="field_"]');
      dynamicSelects.forEach(function(sel) {
        sel.addEventListener('change', function() {
          filterForm.submit();
        });
      });
    }
  });
})();
