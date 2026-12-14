import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL(`../landing/${name}`, import.meta.url), 'utf8');
const html = read('index.html');
const script = read('home.js');
const open = { model_plaza_enabled: true, model_plaza_require_auth: false, backend_mode_enabled: false };
const docs = 'https://docs.example.org/guide?q=1#start';

test('standalone assets, canvas hooks and top-level links without inline code', () => {
  for (const name of ['site.css', 'type.css', 'serif.css', 'space.css', 'home.css', 'home.js', 'flow.js']) {
    assert.ok(html.includes(`"./${name}"`), name);
  }
  for (const id of ['login', 'theme', 'motion', 'flow', 'home']) assert.ok(html.includes(`id="${id}"`));
  assert.match(html, /class="word"/);
  assert.doesNotMatch(html, /<script[^>]*>\s*[^<\s]|<style|\s(?:on\w+|style)=|dashboard\.html|site\.js|#models|#docs|访客/i);
  for (const [tag] of html.matchAll(/<a\s[^>]+>/g)) assert.match(tag, /target="_top"/);
  assert.match(html, /id="login"[^>]+href="\/dashboard"/);
});

async function boot(payload, { ok = true, storage = new Map(), timeout = false } = {}) {
  const window = new EventTarget();
  const system = Object.assign(new EventTarget(), { matches: true });
  window.matchMedia = () => system;
  const elements = {};
  for (const [, tag, id] of html.matchAll(/(<[^>]+\sid="([^"]+)"[^>]*>)/g)) {
    elements[id] = Object.assign(new EventTarget(), {
      hidden: tag.includes(' hidden'), href: tag.match(/href="([^"]+)"/)?.[1],
      setAttribute(key, value) { this[key] = value; }
    });
  }
  const root = { dataset: {}, classList: { toggle(key, value) { root[key] = value; } } };
  const document = Object.assign(new EventTarget(), {
    documentElement: root, getElementById: id => elements[id]
  });
  let request;
  runInNewContext(script, {
    window, document, Event, URL, AbortController, clearTimeout,
    setTimeout: timeout ? queueMicrotask : setTimeout,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    async fetch(url, options) {
      request = { url, options };
      if (timeout) return new Promise((_, reject) => options.signal.addEventListener('abort', reject));
      if (payload instanceof Error) throw payload;
      return { ok, json: async () => payload };
    }
  });
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(request.url, '/api/v1/settings/public');
  assert.equal(request.options.credentials, 'omit');
  assert.equal(request.options.signal.aborted, timeout);
  return { ...elements, root, window, system };
}

test('public plaza takes priority, restricted plaza falls back to configured docs', async () => {
  const load = overrides => boot({ code: 0, data: { ...open, doc_url: docs, ...overrides } });
  const page = await load();
  assert.equal(page.models.hidden, false);
  assert.equal(page.models.href, '/model-plaza');
  assert.equal(page.explore.href, '/model-plaza');
  assert.equal(page.docs.href, docs);
  for (const flags of [{ model_plaza_enabled: false }, { model_plaza_enabled: 'true' },
    { model_plaza_require_auth: true }, { model_plaza_require_auth: undefined }, { backend_mode_enabled: true }]) {
    const { models, explore, docs: link } = await load(flags);
    assert.equal(models.hidden, true);
    assert.equal(models.href, undefined);
    assert.equal(link.hidden, false);
    assert.equal(explore.href, docs);
  }
});

test('reject unsafe or ambiguous documentation URLs', async () => {
  for (const doc_url of ['javascript:alert(1)', 'data:text/html,abc', '//example.org', '/docs',
    'https://user:pass@example.org', 'https:///bad', 'http://a\\b', 'https://a\nb', 'http://[', 42]) {
    const page = await boot({ code: 0, data: { doc_url } });
    assert.equal(page.docs.hidden, true);
    assert.equal(page.explore.href, '/login');
  }
});

test('HTTP, timeout, network and envelope failures leave login available', async () => {
  const success = { code: 0, data: open };
  for (const args of [[success, { ok: false }], [success, { timeout: true }], [new Error()],
    [null], [open], [{ code: 1, data: open }], [{ code: 0 }]]) {
    const page = await boot(...args);
    assert.ok(page.docs.hidden && page.models.hidden);
    assert.equal(page.explore.href, '/login');
    assert.equal(page.login.href, '/dashboard');
  }
});

test('visitor preference overrides site mode, which overrides the OS', async () => {
  const payload = { code: 0, data: { theme_default_mode: 'light' } };
  assert.equal((await boot(payload)).root.dataset.theme, 'light');
  const storage = new Map([['theme','system']]);
  assert.equal((await boot(payload,{storage})).root.dataset.theme, 'dark');
  storage.set('theme','dark');
  assert.equal((await boot(payload,{storage})).root.dataset.theme, 'dark');
});

test('theme follows upstream storage, system preference and canvas palette events', async () => {
  const storage = new Map([['theme', 'light']]);
  const { root, theme, window, system } = await boot(null, { storage });
  assert.equal(root.dataset.theme, 'light');
  let changes = 0;
  window.addEventListener('palette', () => changes++);
  theme.dispatchEvent(new Event('click'));
  assert.equal(storage.get('theme'), 'dark');
  assert.equal(root.dark, true);
  storage.clear();
  system.matches = false;
  window.dispatchEvent(Object.assign(new Event('storage'), { key: 'theme' }));
  assert.equal(root.dataset.theme, 'light');
  system.matches = true;
  system.dispatchEvent(new Event('change'));
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(changes, 3);
  const blocked = await boot(null, { storage: null });
  blocked.theme.dispatchEvent(new Event('click'));
  assert.equal(blocked.root.dataset.theme, 'light');
});
