import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

test('adaptive renderer follows 120Hz, recovers quality and preserves manual pause',()=>{
  const canvas=Object.assign(new EventTarget(),{clientWidth:1000,clientHeight:600})
  let draws=0, pending, now=0
  const gl=new Proxy({getProgramParameter:()=>true,drawArrays:()=>draws++},{get:(o,k)=>o[k]||(()=>{})})
  canvas.getContext=()=>gl
  const home={}, toggle=Object.assign(new EventTarget(),{setAttribute(k,v){this[k]=v}})
  const document=Object.assign(new EventTarget(),{documentElement:Object.assign(new EventTarget(),{dataset:{theme:'dark'}}),getElementById:id=>({home,flow:canvas,motion:toggle})[id]})
  const reduced=Object.assign(new EventTarget(),{matches:false})
  class Observer {observe(){}}
  runInNewContext(readFileSync(new URL('../flow.js',import.meta.url),'utf8'),{window:new EventTarget(),document,matchMedia:()=>reduced,devicePixelRatio:1,ResizeObserver:Observer,MutationObserver:Observer,requestAnimationFrame:fn=>{pending=fn;return 1},cancelAnimationFrame:()=>{pending=null}})
  function advance(count,dt){for(let i=0;i<count;i++)pending(now+=dt)}
  advance(240,1000/120)
  assert.equal(draws,241)
  advance(150,40)
  assert.ok(canvas.width<1000)
  advance(960,1000/60)
  assert.equal(canvas.width,1000)
  toggle.dispatchEvent(new Event('click'))
  reduced.dispatchEvent(new Event('change'))
  assert.equal(pending,null)
  toggle.dispatchEvent(new Event('click'))
  advance(10,16)
  document.hidden=true
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(pending,null)
})
