import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { preview } from './preview-production.mjs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const server = preview()
await once(server,'listening')
const base = `http://127.0.0.1:${server.address().port}`
let browser
try {
  browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']})
  const page = await browser.newPage({colorScheme:'dark',reducedMotion:'reduce'})
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if (new URL(r.url()).origin !== base) errors.push('unexpected external request')})
  page.setDefaultTimeout(8000)
  await page.goto(base)
  const frame = page.frameLocator('iframe')
  await frame.locator('#models').waitFor()
  await frame.locator('#docs').waitFor()
  for (const [width,height] of [[1440,900],[880,760],[390,844],[320,568]]) {
    await page.setViewportSize({width,height})
    for (const mode of ['dark','light']) {
      await frame.locator(`html[data-theme=${mode}]`).waitFor()
      const metrics = await frame.locator('body').evaluate(async body=>{
        await document.fonts.ready
        const boxes = ['.word','#theme','#login','#models','#docs','#explore'].map(sel=>body.querySelector(sel).getBoundingClientRect())
        return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,
          boxes.every(r=>r.width>0 && r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1),
          boxes.every((a,i)=>boxes.slice(i+1).every(b=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top))]
      })
      assert.deepEqual(metrics,[width,height,true,true],`${width} ${mode}: ${metrics}`)
      assert.equal(await frame.locator('#motion').getAttribute('aria-pressed'),'true')
      await frame.locator('#theme').click()
    }
    console.log('Layout OK',width)
  }
  await frame.locator('#motion').click()
  assert.equal(await frame.locator('#motion').getAttribute('aria-pressed'),'false')
  for (const [selector,path] of [['#models','/model-plaza'],['#docs','/docs'],['#login','/dashboard']]) {
    await frame.locator(selector).click()
    await page.waitForURL(base+path)
    await page.goto(base)
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const effect = await frame.locator('#theme').evaluate(async button => {
    const start = document.startViewTransition.bind(document)
    let running
    document.startViewTransition = cb => (running = start(cb))
    button.click()
    await running.ready
    const names = document.getAnimations().map(a => a.animationName)
    await running.finished
    return names
  })
  assert(effect.includes('iris-reveal'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
  await page.route('**/api/v1/settings/public',r=>r.fulfill({status:503,body:''}))
  await page.reload()
  await frame.locator('#login').waitFor()
  for (const selector of ['#models','#docs','#motion']) assert(await frame.locator(selector).isHidden())
  assert.deepEqual(errors,[])
  console.log('Top-level navigation, reduced motion, WebGL and settings fallback OK')
} finally {
  await browser?.close()
  server.close()
}
