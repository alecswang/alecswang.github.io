// Reads content/*.md at build time. Parsing lives in lib/parse.js so the editor can share it.
import fs from 'fs'
import path from 'path'
import { parse } from './parse'
export { parse, inline, serialize } from './parse'

const CONTENT = path.join(process.cwd(), 'content')

export function readRaw(rel) {
  return fs.readFileSync(path.join(CONTENT, rel), 'utf8')
}

export function readDoc(rel) {
  return parse(readRaw(rel))
}

// Newest first, by the date line under each title ("December 2026 · draft"); file age breaks ties.
const when = (doc) => Date.parse((doc.blocks.find((b) => b.type === 'p')?.text || '').split('·')[0].trim()) || 0
// A post is a draft when its date line says "draft". Drafts show while running locally, never in the built site.
const isDraft = (doc) => /\bdraft\b/i.test(doc.blocks.find((b) => b.type === 'p')?.text || '')
const SHOW_DRAFTS = process.env.NODE_ENV !== 'production'

export function listPosts() {
  const dir = path.join(CONTENT, 'writing')
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ slug: f.replace(/\.md$/, ''), born: fs.statSync(path.join(dir, f)).birthtimeMs, raw: readRaw(path.join('writing', f)) }))
    .map(({ slug, born, raw }) => ({ slug, born, raw, ...parse(raw) }))
    .filter((p) => SHOW_DRAFTS || !isDraft(p))
    .sort((a, b) => when(b) - when(a) || b.born - a.born)
}
