// Games and tools, read from content/projects.md at build time.
// To add one, add a line under its section: "- [Name](url): what it is".
// Nothing to link to yet? Leave the link off: "- Name: what it is".
// A "### 2 players" line tags every project below it, shown on the right. Tags are optional.
// It shows up on that section's page. A drawing is optional (components/Art.js).
import { readDoc } from './md'

const SITE = 'https://alecswang.github.io'
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Next's dev server doesn't serve folders like /card-hunt/, so while running locally these open the live copy.
const resolve = (href) => (href.startsWith('/') && process.env.NODE_ENV !== 'production' ? SITE + href : href)

export function listSections() {
  const sections = []
  let group = null
  for (const b of readDoc('projects.md').blocks) {
    if (b.type === 'section') { sections.push({ name: b.text, slug: slug(b.text), items: [] }); group = null }
    if (b.type === 'p' && b.text.startsWith('### ')) group = b.text.slice(4).trim()
    if (b.type !== 'list') continue
    for (const { text } of b.items) {
      const m = text.match(/^\[([^\]]+)\]\(([^)\s]+)\)\s*:?\s*(.*)$/) || text.match(/^([^[:]+)():\s*(.*)$/)
      if (!m || !sections.length) throw new Error(`content/projects.md: can't read "${text}". Use "- [Name](url): what it is" under a "## Section".`)
      const host = !m[2] || m[2].startsWith('/') ? null : new URL(m[2]).hostname.replace(/^www\./, '')
      sections.at(-1).items.push({ name: m[1], slug: slug(m[1]), href: resolve(m[2]), host, about: m[3], group })
    }
  }
  return sections
}
