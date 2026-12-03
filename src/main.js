// ===== MAIN APP =====
import { inject } from '@vercel/analytics';
import { router, navigateTo } from './router.js';
import { renderNavbar } from './components/navbar.js';
import { renderToolSidebar } from './components/tool-sidebar.js';
import { renderFooter } from './components/footer.js';
import { renderToastContainer, showToast } from './components/toast.js';
import { categories, tools } from './tools-data.js';
import { bindV2Tool } from './v2/tool-ui.js';
import { escapeHtml } from './v2/fields.js';
import './v2/tool-ui.css';
import './components/universal-drop.css';
import { bindUniversalDrop } from './components/universal-drop.js';
import { activeFileInput, applyToolInput, queueToolInput, setToolFiles } from './tool-input.js';

// Initialize Vercel Analytics
inject();

const app = document.getElementById('app');

/* ── Theme Management ── */
// ALWAYS start light unless user has explicitly toggled dark in this session
function getInitialTheme() {
  const saved = localStorage.getItem('wherearemytools-theme');
  // Only honour 'dark' if the user explicitly set it via the toggle button
  if (saved === 'dark') return 'dark';
  // Clear any stale 'light' entry so we start clean
  localStorage.removeItem('wherearemytools-theme');
  return 'light';
}

function applyTheme(theme, persist = false) {
  document.documentElement.setAttribute('data-theme', theme);
  if (persist) localStorage.setItem('wherearemytools-theme', theme);
}

// Apply default theme (light) — does NOT write to localStorage
applyTheme(getInitialTheme());


let disposeTool = () => {};
let disposeDrop = () => {};
let searchDestination;

function render() {
  disposeTool();
  disposeDrop();
  document.body.style.overflow = '';
  const sidebarScroll = app.querySelector('.tool-sidebar nav')?.scrollTop;
  const page = router();
  app.innerHTML = renderNavbar() + '<div class="site-layout">' + renderToolSidebar() +
    '<div class="site-content">' + page + renderFooter() + '</div></div>' + renderToastContainer();
  if (sidebarScroll) app.querySelector('.tool-sidebar nav').scrollTop = sidebarScroll;
  bindNavbar();
  const toolId = app.querySelector('[data-v2-tool]')?.dataset.v2Tool;
  disposeTool = bindV2Tool(tools.find(tool => tool.id === toolId));
  disposeDrop = bindUniversalDrop(navigateTo);
  window.dispatchEvent(new Event('page-rendered'));
  const route = window.location.hash;
  const activeId = route.startsWith('#/tool/') ? route.slice(7) : undefined;
  if (searchDestination === route) {
    const heading = app.querySelector('.tool-page h1');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }
  searchDestination = undefined;
  void applyToolInput(activeId, app.querySelector('.tool-page'));
}

/* ── Lightbox Modal Helper ── */
window.openLightbox = function(target) {
  let src = '';
  if (typeof target === 'string') {
    src = target;
  } else if (target instanceof HTMLCanvasElement) {
    src = target.toDataURL();
  } else if (target instanceof HTMLImageElement) {
    src = target.src;
  } else if (target && target.querySelector) {
    const img = target.querySelector('img, canvas');
    if (img) src = img.tagName === 'CANVAS' ? img.toDataURL() : img.src;
  }
  if (!src) return;

  let modal = document.getElementById('globalLightboxModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'globalLightboxModal';
    modal.className = 'lightbox-modal';
    modal.innerHTML = `
      <div class="lightbox-content">
        <button class="lightbox-close" type="button" aria-label="Close lightbox">&times;</button>
        <img class="lightbox-img" id="lightboxImg" alt="Enlarged Preview" />
        <div class="lightbox-caption">🔍 Full Resolution View — Click outside to close</div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.classList.contains('lightbox-close')) {
        modal.classList.remove('open');
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') modal.classList.remove('open');
    });
  }

  const lightboxImg = modal.querySelector('#lightboxImg');
  if (lightboxImg) lightboxImg.src = src;
  modal.classList.add('open');
};

// Global click delegate for image previews
document.addEventListener('click', (e) => {
  const trigger = e.target.closest('#previewImg, #origPreviewImg, .preview-area img, .preview-thumbnail-wrapper, .btn-enlarge-preview, .comparison-img-wrapper img');
  if (trigger) {
    const img = trigger.tagName === 'IMG' ? trigger : trigger.querySelector('img, canvas');
    const src = img ? (img.tagName === 'CANVAS' ? img.toDataURL() : img.src) : null;
    if (src && (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('http'))) {
      e.preventDefault();
      window.openLightbox(src);
    }
  }
});

/* ── Search helpers ── */
const catMeta = { image:'#d6c0a2', pdf:'#c4ae8d', audio:'#9D4EDD', social:'#b09c7a', text:'#8c7d62' };
const catLabel = Object.fromEntries(categories.map(category => [category.id, category.name]));

function searchTerms(value) {
  return value.toLowerCase().trim().split(/[\s_-]+/).filter(Boolean);
}

function highlightMatch(text, query, terms) {
  const lower = text.toLowerCase();
  const match = [query, ...terms].find(term => lower.includes(term));
  if (!match) return escapeHtml(text);
  const start = lower.indexOf(match);
  const end = start + match.length;
  return escapeHtml(text.slice(0, start)) + '<mark>' + escapeHtml(text.slice(start, end)) + '</mark>' + escapeHtml(text.slice(end));
}

function renderSearchResults(query) {
  const results = document.getElementById('searchResults');
  const status = document.getElementById('searchStatus');
  if (!results || !status) return;
  const q = query.trim().toLowerCase();
  const terms = searchTerms(q);

  if (!terms.length) {
    status.textContent = '';
    results.innerHTML = `
      <div class="search-placeholder">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".35"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <p>Type to search ${tools.length} tools…</p>
      </div>`;
    return;
  }

  function score(tool) {
    const name = tool.name.toLowerCase();
    if (tool.id === q) return 4;
    if (name === q) return 3;
    if (terms.every(term => name.includes(term))) return 2;
    const metadata = [tool.id, name, tool.desc, tool.category, catLabel[tool.category]].join(' ').toLowerCase();
    return terms.every(term => metadata.includes(term)) ? 1 : 0;
  }
  const matched = tools.map(tool => ({ tool, rank: score(tool) })).filter(({ rank }) => rank > 0)
    .sort((a, b) => b.rank - a.rank).map(({ tool }) => tool);
  status.textContent = matched.length === 1 ? '1 tool found' : matched.length + ' tools found';

  if (!matched.length) {
    results.innerHTML = `
      <div class="search-placeholder search-empty">
        <span class="empty-icon">🔍</span>
        <p>No tools found for "<strong>${escapeHtml(q)}</strong>"</p>
        <span class="empty-hint">Try "pdf", "image", or "compress"</span>
      </div>`;
    return;
  }

  results.innerHTML = matched.map((t, i) => {
    const catClr = catMeta[t.category] || '#888';
    const catLbl = catLabel[t.category] || t.category;
    return `
      <a class="search-result ${i === 0 ? 'active' : ''}" href="#/tool/${t.id}">
        <span class="sr-icon">${t.icon}</span>
        <div class="sr-text">
          <span class="sr-name">${highlightMatch(t.name, q, terms)}</span>
          <span class="sr-desc">${highlightMatch(t.desc, q, terms)}</span>
        </div>
        <span class="sr-cat" style="--cat-clr:${catClr}">${catLbl}</span>
      </a>`;
  }).join('');
}

function bindSearch() {
  const trigger = document.getElementById('navSearchBtn');
  const overlay = document.getElementById('searchOverlay');
  const input = document.getElementById('globalSearch');
  const closeButton = document.getElementById('searchCloseBtn');
  const results = document.getElementById('searchResults');
  let returnFocus;
  let previousOverflow = '';
  const isOpen = () => overlay.classList.contains('open');

  function open() {
    if (isOpen()) return;
    returnFocus = document.activeElement;
    previousOverflow = document.body.style.overflow;
    overlay.inert = false;
    overlay.setAttribute('aria-hidden', 'false');
    overlay.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    input.focus();
  }

  function close(restoreFocus = true) {
    if (!isOpen()) return;
    overlay.classList.remove('open');
    overlay.inert = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = previousOverflow;
    input.value = '';
    renderSearchResults('');
    if (restoreFocus) (returnFocus?.isConnected && returnFocus !== document.body ? returnFocus : trigger).focus();
    overlay.setAttribute('aria-hidden', 'true');
  }

  function openResult(link) {
    const hash = link.hash;
    if (hash === window.location.hash) {
      close();
      return;
    }
    searchDestination = hash;
    close(false);
    navigateTo(hash.slice(1));
  }

  function activate(link) {
    results.querySelector('.active')?.classList.remove('active');
    link.classList.add('active');
  }

  trigger.addEventListener('click', open);
  closeButton.addEventListener('click', () => close());
  overlay.addEventListener('click', event => {
    if (event.target === overlay) close();
  });
  input.addEventListener('input', () => renderSearchResults(input.value));
  results.addEventListener('focusin', event => {
    const link = event.target.closest('.search-result');
    if (link) activate(link);
  });
  results.addEventListener('pointerover', event => {
    const link = event.target.closest('.search-result');
    if (link) activate(link);
  });
  results.addEventListener('click', event => {
    const link = event.target.closest('.search-result');
    if (!link || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    openResult(link);
  });

  overlay.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const links = [...results.querySelectorAll('.search-result')];
    const last = links.at(-1) || closeButton;
    const target = event.target;
    if (event.key === 'Tab') {
      const wrapTo = event.shiftKey && target === input ? last : !event.shiftKey && target === last ? input : null;
      if (wrapTo) {
        event.preventDefault();
        wrapTo.focus();
      }
      return;
    }
    if (!links.length || (target !== input && !links.includes(target))) return;
    const current = target === input ? results.querySelector('.active') : target;
    if (event.key === 'Enter' && target === input && current) {
      event.preventDefault();
      openResult(current);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const move = event.key === 'ArrowDown' ? 1 : -1;
      const next = links[(links.indexOf(current) + move + links.length) % links.length];
      next.focus();
      next.scrollIntoView({ block: 'nearest' });
    }
  });

  document.onkeydown = event => {
    if (event.isComposing || event.defaultPrevented) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!event.repeat) isOpen() ? close() : open();
    } else if (event.key === 'Escape' && isOpen()) {
      event.preventDefault();
      close();
    }
  };
}

/* ── Bind everything ── */
function bindNavbar() {
  // Logo
  const logo = document.querySelector('.logo');
  if (logo) logo.addEventListener('click', (e) => { e.preventDefault(); navigateTo('/'); });

  // Nav links
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigateTo(el.getAttribute('data-nav')); });
  });

  // ── Theme Toggle ──
  document.querySelectorAll('#themeToggleBtn, .theme-toggle-btn, .top-theme-toggle').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      // Persist ONLY when the user explicitly clicks the toggle
      applyTheme(next, true);
      showToast(`Switched to ${next === 'dark' ? 'Dark 🌙' : 'Light ☀️'} Mode`, 'info');
    });
  });

  bindSearch();

  // Hamburger
  const hamburger = document.querySelector('.hamburger');
  const navLinks = document.querySelector('.nav-links');
  if (hamburger && navLinks) hamburger.addEventListener('click', () => {
    const expanded = navLinks.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', String(expanded));
  });
}

window.addEventListener('hashchange', () => {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  render();
});
window.addEventListener('load', () => {
  render();
  setupGlobalDragAndDrop();
});

/* ── Global Drag and Drop Integration ── */
function setupGlobalDragAndDrop() {
  let dragCounter = 0;

  function showGlobalDragOverlay() {
    let overlay = document.getElementById('global-drag-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'global-drag-overlay';
      overlay.className = 'global-drag-overlay';
      overlay.innerHTML = `
        <div class="global-drag-content">
          <div class="global-drag-icon"><svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>
          <h2>DROP IT LIKE IT'S HOT!</h2>
          <p>Drop your Image or Document here to start processing instantly!</p>
          <div class="global-drag-formats">
            <span class="format-badge badge-image"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg> Images (JPG, PNG, WEBP)</span>
            <span class="format-badge badge-pdf"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> PDF Documents</span>
            <span class="format-badge badge-word"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Word Docs (DOCX)</span>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);
    }
    overlay.classList.add('active');
  }

  function hideGlobalDragOverlay() {
    const overlay = document.getElementById('global-drag-overlay');
    if (overlay) {
      overlay.classList.remove('active');
    }
  }

  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.types.includes('Files')) {
      dragCounter++;
      if (!document.getElementById('universal-drop')) showGlobalDragOverlay();
    }
  });

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    // Only decrement if we're leaving the window/overlay
    dragCounter--;
    if (dragCounter <= 0) {
      hideGlobalDragOverlay();
      dragCounter = 0;
    }
  });

  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCounter = 0;
    hideGlobalDragOverlay();

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleDroppedFiles(e.dataTransfer.files);
    }
  });
}

function handleDroppedFiles(list) {
  const files = [...list];
  const localInput = activeFileInput();
  if (setToolFiles(localInput, files)) {
    showToast('File loaded into active tool!', 'success');
    return;
  }

  // Keep instant drop shortcuts outside the Universal Drop box.
  const file = files[0];
  const rules = [
    [/\.(jpe?g|png|webp)$/i, 'compress-image'], [/\.pdf$/i, 'compress-pdf'], [/\.docx$/i, 'word-to-pdf'],
    [/\.(mp4|mov|webm|mkv|m4v)$/i, 'mp4-to-mp3'], [/\.(mp3|wav|m4a|ogg|flac|aac)$/i, 'mp3-to-text'],
  ];
  const tool = file && rules.find(([pattern]) => pattern.test(file.name))?.[1];
  if (tool) {
    queueToolInput(tool, { files:[file], label:file.name });
    navigateTo('/tool/' + tool);
  } else {
    showToast('No matching tool for this drop. Open Universal Drop to try file detection.', 'warning');
  }
}

// ===== GLOBAL PAGE TRANSITION CLICK INTERCEPTOR =====
document.addEventListener('click', (e) => {
  const card = e.target.closest('.tool-card');
  const navLink = e.target.closest('[data-nav]');
  
  const target = card || navLink;
  if (!target) return;

  const href = target.getAttribute('href') || (target.tagName === 'A' ? target.href : '');
  const dataNav = target.getAttribute('data-nav');
  const path = dataNav || (href && href.startsWith('#') ? href.slice(1) : href);

  if (!path) return;

  // We want to trigger transitions if navigating to tools, home page, or filters
  const isTool = path.includes('/tool/');
  const isHome = path === '/' || path === '' || ['/image', '/pdf', '/social', '/text'].includes(path);

  if (card || isTool || isHome) {
    e.preventDefault();
    e.stopPropagation();

    // 1. Tactile click feedback
    if (card) {
      card.classList.add('clicked-anim');
    }

    // 2. Play exit transition on app contents
    app.classList.add('page-exit-active');

    // 3. Complete navigation after delay
    setTimeout(() => {
      app.classList.remove('page-exit-active');
      if (card) {
        card.classList.remove('clicked-anim');
      }
      navigateTo(path);
    }, 250);
  }
}, { capture: true });
