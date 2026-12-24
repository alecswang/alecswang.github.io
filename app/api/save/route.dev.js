// Local-only save endpoint for /edit. Never part of the built site (see pageExtensions in next.config.mjs).
import fs from 'fs'
import path from 'path'

const CONTENT = path.join(process.cwd(), 'content')
const ok = (p) => p === 'home.md' || /^writing\/[a-z0-9-]+\.md$/.test(p)

export async function POST(req) {
  const { file, content, remove } = await req.json()
  if (!ok(file)) return Response.json({ error: 'bad path' }, { status: 400 })
  const full = path.join(CONTENT, file)
  if (remove) fs.rmSync(full, { force: true })
  else fs.writeFileSync(full, content)
  return Response.json({ ok: true })
}
