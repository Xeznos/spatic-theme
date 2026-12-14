(() => {
  const root = document.documentElement;
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const byId = id => document.getElementById(id);

  function applyTheme(value) {
    const dark = value === 'dark' || (!value && system.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.classList.toggle('dark', dark);
    byId('theme')?.setAttribute('aria-label', dark ? '切换到浅色' : '切换到深色');
    window.dispatchEvent(new Event('palette'));
  }

  let siteMode;
  function syncTheme() {
    let saved;
    try { saved = localStorage.getItem('theme'); } catch {}
    applyTheme(saved === 'system' ? undefined : ['light', 'dark'].includes(saved) ? saved : siteMode);
  }

  // Borrow only the native palette declarations from the same-origin Vue shell.
  // Keep both schemes so a local switch also works before the parent repaints.
  function followSiteTheme() {
    let host;
    try { host = window.parent !== window && window.parent?.document; } catch { return; }
    if (!host?.head) return;
    const mirror = document.createElement('style');
    document.head.append(mirror);
    const update = () => {
      const rules = host.getElementById('site-theme-vars')?.sheet?.cssRules || [];
      const css = [];
      for (const rule of rules) {
        if (!['html:root.dark', 'html:root:not(.dark)'].includes(rule.selectorText)) continue;
        const props = ['--ui-primary', '--signal-text', '--signal-muted', '--signal-bg', '--ui-radius', '--font-sans'];
        const vars = props.filter(p => rule.style.getPropertyValue(p)).map(p => `${p}:${rule.style.getPropertyValue(p)}`);
        css.push(`${rule.selectorText}{${vars.join(';')}}`);
      }
      mirror.textContent = css.join('\n');
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(host.head, {childList:true, subtree:true, characterData:true});
    window.addEventListener('pagehide', () => observer.disconnect(), {once:true});
  }
  followSiteTheme();
  // Run before styles load so the canvas starts with the upstream palette.
  syncTheme();
  system.addEventListener('change', syncTheme);
  window.addEventListener('storage', event => {
    if (event.key === 'theme' || event.key === null) syncTheme();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) syncTheme();
  });

  function safeDocs(value) {
    if (typeof value !== 'string') return '';
    const text = value.trim();
    if (!/^https?:\/\/[^/?#]/i.test(text) || /[\\\u0000-\u001f\u007f]/.test(text)) return '';
    try {
      const url = new URL(text);
      return url.username || url.password ? '' : url.href;
    } catch {
      return '';
    }
  }

  async function loadLinks() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch('/api/v1/settings/public', {
        signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store'
      });
      if (!response.ok) return;
      const result = await response.json();
      if (result?.code !== 0 || !result.data) return;
      const settings = result.data;
      if (['light', 'dark'].includes(settings.theme_default_mode)) {
        siteMode = settings.theme_default_mode;
        syncTheme();
      }
      // This page has no auth store. Only advertise anonymous access.
      const publicPlaza = settings.model_plaza_enabled === true &&
        settings.model_plaza_require_auth === false && settings.backend_mode_enabled === false;
      const models = publicPlaza ? '/model-plaza' : '';
      const docs = safeDocs(settings.doc_url);
      for (const [id, href] of [['models', models], ['docs', docs]]) {
        if (!href) continue;
        byId(id).href = href;
        byId(id).hidden = false;
      }
      byId('explore').href = models || docs || '/login';
    } catch {
      // Keep the static login links when settings are unavailable.
    } finally {
      clearTimeout(timeout);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const button = byId('theme');
    applyTheme(root.dataset.theme);
    button.hidden = false;
    const motionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let active;
    button.addEventListener('click', () => {
      const change = () => {
        applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
        try { localStorage.setItem('theme', root.dataset.theme); } catch {}
      };
      if (!document.startViewTransition || !motionOK()) return change();
      active?.skipTransition();
      const box = button.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const r = Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y));
      root.style.setProperty('--origin', `${x}px ${y}px`);
      root.style.setProperty('--reach', `${Math.ceil(r)}px`);
      active = document.startViewTransition(change);
      active.ready.catch(() => {});
    });

    // Only opt into the host's router when it owns the destination. Ordinary
    // links still work in standalone previews and after upstream changes.
    for (const id of ['login', 'explore', 'models']) {
      byId(id)?.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
            event.shiftKey || event.altKey || !motionOK() || window.parent === window) return;
        const url = new URL(event.currentTarget.href);
        if (url.origin !== location.origin || !['/dashboard','/login','/model-plaza'].includes(url.pathname)) return;
        try {
          const host = window.parent.document;
          const router = host.querySelector('#app')?.__vue_app__?.config.globalProperties.$router;
          if (!host.startViewTransition || !router?.resolve(url.pathname).matched.length) return;
          const path = url.pathname + url.search + url.hash;
          if (host.documentElement.dataset.spaticMotion === 'ready') {
            const parent = window.parent;
            router.push(path).catch(() => parent.location.assign(url.href));
            event.preventDefault();
            return;
          }
          const transition = host.startViewTransition(() => router.push(path));
          transition.ready.catch(() => {});
          transition.updateCallbackDone.catch(() => window.parent.location.assign(url.href));
          event.preventDefault();
        } catch { /* Retain the anchor's native navigation. */ }
      });
    }
    loadLinks();
  });
})();
