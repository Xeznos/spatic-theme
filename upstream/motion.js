// Optional enhancement for the native Sub2API shell. No auth or API access.
(() => {
  if (!document.startViewTransition) return;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const enabled = () => !reduce.matches && !document.hidden;

  // Let Vue handle the same change inside the browser's snapshot boundary.
  let iris;
  document.addEventListener('change', event => {
    const input = event.target;
    if (!event.isTrusted || !enabled() || !input.matches('#customer-theme-picker input[name="customer-mode"]')) return;
    const box = input.getBoundingClientRect();
    const x = box.left + box.width/2, y = box.top + box.height/2;
    const radius = Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y));
    iris?.skipTransition();
    root.style.setProperty('--origin', `${x}px ${y}px`);
    root.style.setProperty('--reach', `${Math.ceil(radius)}px`);
    root.classList.add('sp-iris');
    const transition = document.startViewTransition(() => input.dispatchEvent(new Event('change', {bubbles:true})));
    event.stopImmediatePropagation();
    iris = transition;
    transition.ready.catch(() => {});
    transition.finished.finally(() => { if (iris === transition) root.classList.remove('sp-iris'); });
  }, true);

  // Start after lazy imports and permission guards. Only wait for Vue to commit
  // the next DOM, never for a data request or for the animation to finish.
  function install() {
    const router = document.querySelector('#app')?.__vue_app__?.config.globalProperties.$router;
    if (!router?.beforeResolve || !router.afterEach) return false;
    let pending;
    function finish(to) {
      if (pending?.to !== to) return;
      const {done, timer} = pending;
      pending = undefined;
      clearTimeout(timer);
      queueMicrotask(done);
    }
    router.afterEach(finish);
    router.beforeResolve((to, from) => {
      if (!enabled() || !from.matched.length || to.path === from.path || pending || root.classList.contains('sp-iris')) return;
      return new Promise(resume => {
        const timer = setTimeout(() => { resume(); finish(to); }, 400);
        try {
          const transition = document.startViewTransition(() => new Promise(done => {
            if (pending?.to !== to) return done();
            pending.done = done;
            resume();
          }));
          pending = {to, timer, done:()=>{}};
          transition.ready.catch(() => {});
        } catch { clearTimeout(timer); resume(); }
      });
    });
    root.dataset.spaticMotion = 'ready';
    return true;
  }
  if (!install()) {
    const observer = new MutationObserver(() => { if (install()) observer.disconnect(); });
    observer.observe(document.body, {childList:true, subtree:true});
    setTimeout(() => observer.disconnect(), 12000);
  }
})();

// Native model plaza. Independent of view transitions and Vue internals.
(() => {
  if (!window.MutationObserver) return;
  const pins = {
    gpt: ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol'],
    claude: ['claude-opus-5-6', 'claude-fable-5-2', 'claude-opus-5-5']
  };
  const expanded = new Set();
  let root, filters, queued = false;

  function version(id) {
    const match = id.match(/^(?:gpt-|claude-(?:[a-z]+-)?)(\d{1,2}(?:[.-]\d{1,2}(?!\d))*)(?!\d)/);
    return match ? match[1].split(/[.-]/).map(Number) : [];
  }

  function newestFirst(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const delta = (b[i] || 0) - (a[i] || 0);
      if (delta) return delta;
    }
    return 0;
  }

  // The catalog has no release dates. Promote versions newer than the first
  // featured entry of the same series. Don't compare Fable's number to Opus's.
  const series = id => id.match(/^gpt-\d+(?:\.\d+)*-(astra|sol|terra)$/)?.[1]
    || id.match(/^claude-(opus|fable|sonnet|haiku)-\d+(?:-\d+)*$/)?.[1];
  // Vue can reinsert equal-version rows in a different order after a search.
  const seriesOrder = ['astra', undefined, 'sol', 'terra', 'opus', 'fable', 'sonnet', 'haiku'];
  function priority(id, family, parts) {
    const featured = pins[family];
    const rank = featured.indexOf(id);
    if (rank !== -1) return rank;
    const name = series(id);
    const latest = name && featured.find(item => series(item) === name);
    return latest && newestFirst(parts, version(latest)) < 0 ? -1 : featured.length;
  }

  function toggle(parent, name, open, text, click) {
    let button = parent.querySelector(`:scope > .${name}`);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = name;
      parent.append(button);
    }
    button.onclick = click;
    button.setAttribute('aria-expanded', String(open));
    if (button.textContent !== text) button.textContent = text;
    return button;
  }

  function reset(section) {
    section.classList.remove('sp-compact');
    section.removeAttribute('data-sp-family');
    section.querySelector('.sp-plaza-toggle')?.remove();
    section.querySelectorAll('tr.sp-extra').forEach(row => row.classList.remove('sp-extra'));
  }

  function enhance(section, searching, zh) {
    const bar = section.querySelector(':scope > header > div:first-child');
    const body = section.querySelector(':scope > header + div > .plaza-pricing-table > table > tbody');
    if (!bar || !body) return reset(section);
    const models = new Map();
    let family;
    for (const row of body.rows) {
      const id = row.cells[0]?.querySelector('[data-model-name]')?.textContent.trim().toLowerCase();
      if (!id) return reset(section);
      const prefix = id.match(/^(gpt|claude)-/)?.[1];
      if (prefix && family && prefix !== family) return reset(section);
      if (prefix) family = prefix;
      if (!models.has(id)) models.set(id, []);
      models.get(id).push(row);
    }
    if (!family) return reset(section);

    // A search can unmount the entire section. Use the native group badge across remounts.
    const key = family + ':' + bar.firstElementChild?.textContent.trim();
    const open = expanded.has(key);
    const ordered = Array.from(models, ([id, rows]) => {
      const parts = version(id);
      return {id, rows, rank:priority(id, family, parts), parts, line:seriesOrder.indexOf(series(id))};
    }).sort((a, b) => a.rank - b.rank || newestFirst(a.parts, b.parts) || a.line - b.line || a.id.localeCompare(b.id, 'en'));
    // Per-image and per-request rows can have merged cells. Leave those tables native.
    if (ordered.slice(0, 3).some(item => item.rows.some(row => row.cells.length !== 8))) return reset(section);
    let next = body.firstElementChild;
    ordered.forEach(({rows}, index) => {
      for (const row of rows) {
        if (row !== next) body.insertBefore(row, next);
        else next = next.nextElementSibling;
        row.classList.toggle('sp-extra', index >= 3);
      }
    });
    section.dataset.spFamily = family;
    section.classList.toggle('sp-compact', !open && !searching);
    if (searching) return bar.querySelector('.sp-plaza-toggle')?.remove();
    const count = models.size - 3;
    const more = count > 0 ? (zh ? `更多 ${count} 款` : `Show ${count} more`) : (zh ? '展开详情' : 'Show details');
    const button = toggle(bar, 'sp-plaza-toggle', open, open ? (zh ? '收起' : 'Collapse') : more, () => {
      if (open) expanded.delete(key);
      else expanded.add(key);
      schedule();
    });
    const name = bar.querySelector('.truncate')?.textContent || family;
    button.title = open ? (zh ? '收起完整价目表' : 'Collapse the full price list')
      : (zh ? '查看全部模型、缓存价格和倍率' : 'See all models, cache pricing and rates');
    button.setAttribute('aria-label', `${button.textContent} · ${name} · ${button.title}`);
  }

  function restore() {
    root.classList.remove('sp-plaza');
    root.querySelector('.sp-filter-toggle')?.remove();
    root.querySelector('.sp-plaza-filters')?.classList.remove('sp-plaza-filters', 'sp-filters-open');
    root.querySelector('.sp-plaza-groups')?.classList.remove('sp-plaza-groups');
    root.querySelectorAll('section[data-sp-family]').forEach(reset);
  }

  function update() {
    const input = filters?.querySelector(':scope > div:last-child input[type="text"]');
    if (!input || filters.children.length !== 4) return restore();
    const zh = /[\u4e00-\u9fff]/.test(input.placeholder || filters.firstElementChild.textContent);
    const active = filters.querySelector('button.chip-tinted-active, button:not(:first-child).from-primary-500');
    const open = filters.classList.contains('sp-filters-open');
    const label = (zh ? '筛选' : 'Filters') + (active ? (zh ? '（使用中）' : ' (active)') : '');
    toggle(filters.lastElementChild, 'sp-filter-toggle', open, label, () => {
      filters.classList.toggle('sp-filters-open', !open);
      schedule();
    });
    filters.classList.add('sp-plaza-filters');
    root.classList.add('sp-plaza');
    const groups = root.querySelector(':scope > div.space-y-5');
    if (!groups) return;
    groups.classList.add('sp-plaza-groups');
    for (const section of groups.querySelectorAll(':scope > section')) {
      try { enhance(section, !!input.value.trim(), zh); }
      catch { reset(section); }
    }
  }

  const onPlaza = () => /^\/model-plaza\/?$/.test(location.pathname);
  const observer = new MutationObserver(() => {
    if (root || onPlaza()) schedule();
  });
  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      // Ignore our own row moves, labels and class changes.
      observer.disconnect();
      try {
        const current = onPlaza() ? document.querySelector('[data-testid="plaza-currency"]')?.parentElement : null;
        if (root !== current) {
          if (root?.isConnected) restore();
          expanded.clear();
        }
        root = current;
        const bar = root?.querySelector(':scope > div.space-y-3');
        if (filters !== bar) {
          filters?.removeEventListener('input', schedule);
          filters = bar;
          filters?.addEventListener('input', schedule);
        }
        if (root) update();
      } catch {
        if (root) restore();
      } finally {
        observer.observe(document, {childList:true, subtree:true});
        if (filters) observer.observe(filters, {childList:true, subtree:true, characterData:true, attributeFilter:['class', 'placeholder']});
      }
    });
  }
  schedule();
})();
