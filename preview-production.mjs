import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'

// Exercise the iframe boundary without proxying any real accounts or requests.
export function preview(port = 0) {
  return http.createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    function send(status, type, body) {
      res.writeHead(status, {'Content-Type': `${type}; charset=utf-8`, 'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff', 'X-Frame-Options':'SAMEORIGIN',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'self'; base-uri 'none'"})
      res.end(body)
    }
    if (!['GET','HEAD'].includes(req.method)) return send(405,'text/plain','Method not allowed')
    if (!['127.0.0.1','localhost'].includes(req.headers.host?.split(':')[0])) return send(403,'text/plain','Forbidden')
    if (path === '/') return send(200,'text/html',`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Spatic · 本地预览</title><style>*{margin:0;border:0}iframe{display:block;width:100%;height:100dvh}</style><iframe src="/spatic/" title="Spatic"></iframe>`)
    if (path === '/api/v1/settings/public') return send(200,'application/json',JSON.stringify({code:0,data:{model_plaza_enabled:true,model_plaza_require_auth:false,backend_mode_enabled:false,doc_url:`http://${req.headers.host}/docs`,theme_default_mode:'system'}}))
    if (['/dashboard','/login','/docs','/model-plaza'].includes(path)) return send(200,'text/html',`<!doctype html><title>Spatic</title><p>本地预览已跳转至 ${path}。正式部署由 Sub2API 接管。</p><a href="/">返回首页</a>`)
    if (!/^\/spatic\/(?:[a-z]+\.(?:html|css|js)|theme\/spatic\.css)?$/.test(path)) return send(404,'text/plain','Not found')
    const file = path.slice(8) || 'index.html'
    try {
      const body = await readFile(new URL(`./dist/${file}`,import.meta.url))
      send(200, {'.html':'text/html','.css':'text/css','.js':'text/javascript'}[extname(file)],body)
    } catch { send(404,'text/plain','Run node build.mjs first') }
  }).listen(port,'127.0.0.1')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = preview(Number(process.env.PORT || 4174))
  server.on('listening',()=>console.log(`http://127.0.0.1:${server.address().port}/`))
}
