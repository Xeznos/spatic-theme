import { readFile, writeFile, mkdir, lstat, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { createHash } from 'node:crypto'

const root = fileURLToPath(new URL('.', import.meta.url))
const files = {
  'index.html': 'landing/index.html',
  'home.js': 'landing/home.js',
  'home.css': 'landing/home.css',
  'motion.js': 'upstream/motion.js',
  'flow.js': 'flow.js',
  'site.css': 'site.css',
  'space.css': 'space.css',
  'serif.css': 'serif.css',
  'type.css': 'type.css',
  'theme/spatic.css': 'upstream/spatic.css'
}
const dist = resolve(root, 'dist')
// Do not silently ship stale files or follow output symlinks into another project.
async function inspect(dir, prefix = '') {
  const stat = await lstat(dir).catch(err => { if (err.code !== 'ENOENT') throw err })
  if (!stat) return
  if (!stat.isDirectory()) throw Error(`Expected directory: ${dir}`)
  for (const entry of await readdir(dir, {withFileTypes:true})) {
    const path = prefix + entry.name
    if (path === 'theme' && entry.isDirectory()) await inspect(resolve(dir, entry.name), 'theme/')
    else if (!entry.isFile() || !Object.hasOwn(files, path)) throw Error(`Unexpected dist entry: ${path}`)
  }
}
await inspect(dist)
const sources = await Promise.all(Object.entries(files).map(async ([path, src]) => {
  const data = await readFile(resolve(root,src))
  if (!data.length) throw Error(`Empty asset: ${src}`)
  return [path, data]
}))
for (const [path, data] of sources) {
  const out = resolve(dist, path)
  await mkdir(dirname(out), {recursive:true})
  await writeFile(out, data)
  console.log(createHash('sha256').update(data).digest('hex').slice(0,12),path)
}
