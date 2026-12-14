import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { preview } from './preview.mjs'

const pinned = 'e76addf4c913ce55be0996c3ec7e359e93d7984e' // v2.29.4
const css = readFileSync(new URL('spatic.css', import.meta.url), 'utf8')
const home = readFileSync(new URL('home.html', import.meta.url), 'utf8')
const [mode, arg, extra] = process.argv.slice(2)
const ref = arg ?? pinned
const usage = '用法: node check.mjs [--github [tag或sha] | --frontend <目录>]'
assert(extra === undefined && (mode === undefined ||
  (mode === '--frontend' && arg?.trim() && !arg.startsWith('--')) ||
  (mode === '--github' && /^[\w][\w.+-]*(?:\/[\w][\w.+-]*)*$/.test(ref) && !ref.includes('..'))), usage)

const run = promisify(execFile)
async function source(file) {
  if (mode === '--frontend') return readFileSync(join(arg, 'src', file), 'utf8')
  const url = `https://raw.githubusercontent.com/ranxi2001/sub2api/${ref}/frontend/src/${file}`
  const { stdout } = await run('curl', ['-q', '-fsS', '--max-time', '20', '--retry', '2', url],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
  return stdout
}
const hooks = 'btn-primary btn-secondary input input-error card stat-card stat-value table-wrapper sidebar-link-active badge-success badge-warning badge-danger modal-content dialog-container tab-active switch-active'.split(' ')
function checkHooks(text) {
  for (const name of hooks) assert(new RegExp(`\\.${name}(?![\\w-])`).test(text), `缺失 .${name}`)
}
checkHooks(css)
assert.match(css, /:focus-visible/)
assert.doesNotMatch(css, /@import|url\s*\(/i)
assert.doesNotMatch(home, /<(script|iframe|form|base)\b|https?:|\son\w+=/i)
const stack = []
for (const c of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
  if ('{[('.includes(c)) stack.push(c)
  if ('}])'.includes(c)) assert.equal(stack.pop(), '{[('['}])'.indexOf(c)])
}
assert.equal(stack.length, 0)
for (const [, key] of css.matchAll(/var\(--sp-([\w-]+)/g)) assert(css.includes(`--sp-${key}:`), key)

function luminance(rgb) {
  return rgb.reduce((sum, value, i) => {
    const v = value / 255
    return sum + [0.2126, 0.7152, 0.0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  }, 0)
}
for (const selector of [':root', 'html.dark']) {
  const block = css.split(`${selector} {`)[1].split('}')[0]
  const colors = Object.fromEntries([...block.matchAll(/--sp-(\w+): #([a-f\d]{6});/gi)].map(([, key, hex]) =>
    [key, hex.match(/../g).map(v => parseInt(v, 16))]))
  const ratios = []
  for (const key of ['ink', 'muted', 'good', 'warn', 'bad', 'focus']) {
    const fg = colors[key]
    const backgrounds = [colors.paper, colors.panel, colors.wash]
    if (['good', 'warn', 'bad'].includes(key)) backgrounds.push(colors.panel.map((v, i) => .92 * v + .08 * fg[i]))
    for (const bg of backgrounds) {
      const a = luminance(fg) + .05, b = luminance(bg) + .05
      const ratio = Math.max(a / b, b / a)
      assert(ratio >= (key === 'focus' ? 3 : 4.5), `${selector} ${key} ${ratio}`)
      if (key !== 'focus') ratios.push(ratio)
    }
  }
  console.log(`${selector} 受测文字最低对比度 ${Math.min(...ratios).toFixed(2)}:1`)
}

const server = preview().listen(0, '127.0.0.1')
await once(server, 'listening')
function probe(path, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    request({ hostname: '127.0.0.1', port: server.address().port, path, method, headers }, res => {
      let body = ''
      res.setEncoding('utf8').on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ body, status: res.statusCode, policy: res.headers['content-security-policy'] }))
    }).on('error', reject).end()
  })
}
try {
  assert.equal((await probe('/')).body, home)
  const dark = await probe('/dark')
  assert.match(dark.body, /<html class="dark"/)
  assert.match(dark.body, /href="\/"/)
  for (const rule of ['default-src', 'connect-src', 'form-action']) assert(dark.policy.includes(`${rule} 'none'`))
  assert.equal((await probe('/spatic.css')).body, css)
  for (const path of ['/layout.css', '/logo.svg']) assert.equal((await probe(path)).status, 200)
  for (const path of ['/login', '/api', '/../check.mjs', '/?token=x']) assert.equal((await probe(path)).status, 404)
  assert.equal((await probe('/', 'POST')).status, 405)
  assert.equal((await probe('/', 'GET', { Host: 'invalid.example' })).status, 403)
  console.log('静态资源、明暗入口、请求隔离通过')
} finally { server.close() }

if (mode) {
  const main = await source('main.ts')
  const modern = /useSiteTheme|applySiteTheme/.test(main)
  const checks = {
    'views/HomeView.vue': ['appStore.cachedPublicSettings?.home_content', 'appStore.cachedPublicSettings?.compact_home_enabled',
      'appStore.fetchPublicSettings()', /<iframe\s+[^>]*v-if="isHomeContentUrl"[^>]*:src="homeContent\.trim\(\)"/,
      "content.startsWith('http://')", "content.startsWith('https://')", 'v-html="homeContent"'],
    'api/auth.ts': [/function getPublicSettings\(\)[^{]*\{\s*const\s*\{ data \}\s*=\s*await apiClient\.get<PublicSettings>\(['"]\/settings\/public['"]\)/],
    'stores/app.ts': ['getPublicSettings as fetchPublicSettingsAPI', 'fetchPublicSettingsAPI()',
      'applySettings(window.__APP_CONFIG__)', 'cachedPublicSettings.value = config'],
    'types/index.ts': [/interface PublicSettings\s*\{[^}]*home_content:\s*string/, 'site_name:', 'site_logo:', 'site_subtitle:', 'compact_home_enabled:'],
    'components/common/DataTable.vue': ['class="table-wrapper"'],
    'components/layout/AppLayout.vue': ['bg-mesh-gradient', '<AppSidebar', '<AppHeader'],
    'components/layout/AppSidebar.vue': ['sidebar-link-active', 'sidebarCollapsed'],
    'components/layout/AuthLayout.vue': ['card-glass', 'text-gradient'],
    'views/auth/LoginView.vue': ['<AuthLayout', 'input-error', 'btn-primary'],
    'views/KeyUsageView.vue': ['input-ring', 'queryKey', 'bg-primary-500']
  }
  const routes = {
    '/home': 'Home', '/login': 'auth/Login', '/register': 'auth/Register', '/key-usage': 'KeyUsage',
    '/dashboard': 'user/Dashboard', '/keys': 'user/Keys', '/usage': 'user/UsageEntry',
    '/profile': 'user/Profile', '/subscriptions': 'user/Subscriptions',
    '/admin/dashboard': 'admin/Dashboard', '/admin/users': 'admin/Users', '/admin/groups': 'admin/Groups',
    '/admin/accounts': 'admin/Accounts', '/admin/usage': 'admin/Usage', '/admin/settings': 'admin/Settings'
  }
  assert.match(main, /import\s*['"]\.\/style\.css['"]/)
  assert(main.includes('appStore.initFromInjectedConfig()'), 'main.ts 初始化公共设置')
  if (modern) {
    assert.match(main, /import\s*\{\s*applySiteTheme\s*\}\s*from\s*['"]@\/composables\/useSiteTheme['"]/)
    assert.match(main, /initFromInjectedConfig\(\)[\s\S]*applySiteTheme\(appStore\.cachedPublicSettings,\s*\{\s*colorMode:\s*true\s*\}\)[\s\S]*app\.mount\(/)
    checks['composables/useSiteTheme.ts'] = [
      /function applySiteTheme\b[\s\S]*?if\s*\(options\.colorMode\)\s*\{[^}]*setDark\(resolveSiteThemeDark\(theme\)\)/,
      /function setDark\([^)]*\)[^{]*\{[^}]*document\.documentElement\.classList\.toggle\(['"]dark['"],\s*dark\)/,
      'savedVisitorMode() ?? theme.theme_default_mode', 'prefers-color-scheme: dark'
    ]
    checks['types/index.ts'].push('theme_default_mode', 'theme_primary', 'model_plaza_enabled', 'model_plaza_require_auth', 'backend_mode_enabled', 'doc_url')
    Object.assign(routes, { '/model-plaza': 'ModelPlaza', '/connect': 'user/ConnectHub', '/billing': 'user/Billing' })
  } else {
    assert.match(main, /document\.documentElement\.classList\.toggle\(['"]dark['"],\s*\w+\)/)
  }
  for (const marker of ['data-testid="compact-home"', 'bg-primary-600', 'bg-gray-900', 'AI API Gateway Platform']) {
    assert(home.includes(marker), marker)
    checks['views/HomeView.vue'].push(marker)
  }
  const router = await source('router/index.ts')
  assert(/path:\s*['"]\/['"],\s*redirect:\s*['"]\/home['"]/.test(router), '/ → /home')
  for (const [path, component] of Object.entries(routes)) {
    const route = new RegExp(`path:\\s*['"]${path}['"],[^{}]*component:\\s*\\(\\)\\s*=>\\s*import\\(['"]@/views/${component}View\\.vue['"]\\)`)
    assert(route.test(router), `${path} → ${component}View`)
  }
  checkHooks(await source('style.css'))
  const files = Object.keys(checks)
  for (let i = 0; i < files.length; i += 4) {
    await Promise.all(files.slice(i, i + 4).map(async file => {
      const text = await source(file)
      for (const pattern of checks[file]) {
        assert(typeof pattern === 'string' ? text.includes(pattern) : pattern.test(text), `${file} 缺失或变更: ${pattern}`)
      }
    }))
  }
  console.log(mode === '--github' ? ref : arg, modern ? 'useSiteTheme' : 'main.ts 直接切换',
    files.length + 3, '个文件，首页 iframe、公共设置、组件及', Object.keys(routes).length, '条页面路由通过')
} else console.log('离线检查通过。加 --github 可核对固定提交。')
