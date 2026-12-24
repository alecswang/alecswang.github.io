// Markdown for this site, shared by the pages and the editor (no Node imports here).
// Supports: "# title", "## section", paragraphs (blank line between), "- list items",
// [links](https://...), *italic*, **bold**, and a trailing "(since 2024-06)" on list items.

// Blocks: { type: 'title' | 'section' | 'p' | 'list', text?, items? }
export function parse(src) {
  const blocks = []
  for (const chunk of src.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = chunk.trim().split('\n')
    if (!lines[0]) continue
    if (lines[0].startsWith('## ')) blocks.push({ type: 'section', text: lines[0].slice(3).trim() })
    else if (lines[0].startsWith('# ')) blocks.push({ type: 'title', text: lines[0].slice(2).trim() })
    else if (lines.every((l) => /^\s*-\s+/.test(l))) {
      blocks.push({
        type: 'list',
        items: lines.map((l) => {
          const t = l.replace(/^\s*-\s+/, '').trim()
          const m = t.match(/^(.*?)\s*\(since ([^)]+)\)$/)
          return m ? { text: m[1], since: m[2] } : { text: t }
        }),
      })
    } else blocks.push({ type: 'p', text: lines.join(' ') })
  }
  const title = blocks.find((b) => b.type === 'title')?.text
  return { title, blocks }
}

export function serialize(blocks) {
  return blocks
    .map((b) => {
      if (b.type === 'title') return `# ${b.text.trim()}`
      if (b.type === 'section') return `## ${b.text.trim()}`
      if (b.type === 'list') return b.items.filter((it) => it.text.trim()).map((it) => `- ${it.text.trim()}${it.since?.trim() ? ` (since ${it.since.trim()})` : ''}`).join('\n')
      return b.text.replace(/\s*\n\s*/g, ' ').trim()
    })
    .filter(Boolean)
    .join('\n\n') + '\n'
}

// Inline markup to HTML. Text comes only from my own content files.
export function inline(text) {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return esc
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (_, t, href) =>
      href.startsWith('/') ? `<a href="${href}">${t}</a>` : `<a href="${href}" target="_blank" rel="noreferrer">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}
