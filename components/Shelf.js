import { readDoc, inline } from '@/lib/md'

// A shelf page (content/games.md, content/tools.md): a title and a list of "[Name](url): what it is" items.
export function readShelf(file) {
  const { title, blocks } = readDoc(file)
  const items = blocks.filter((b) => b.type === 'list').flatMap((b) => b.items).map((it) => {
    const m = it.text.match(/^\[([^\]]+)\]\(([^)\s]+)\)\s*:?\s*(.*)$/)
    return m ? { name: m[1], href: m[2], about: m[3] } : null
  }).filter(Boolean)
  return { title, items }
}

const hostOf = (href) => href.startsWith('/') ? null : new URL(href).hostname.replace(/^www\./, '')

export default function Shelf({ file }) {
  const { title, items } = readShelf(file)
  return (
    <div>
      <a className="back" href="/">◀ Alex Wang</a>
      <h1 className="post-title">{title}</h1>
      <div className="shelf">
        {items.map((it) => {
          const host = hostOf(it.href)
          return (
            <a key={it.href} className="tile" href={it.href} {...(host ? { target: '_blank', rel: 'noreferrer' } : {})}>
              <span className="tile-name">{it.name}</span>
              <span className="tile-about" dangerouslySetInnerHTML={{ __html: inline(it.about) }} />
              {host && <span className="meta tile-host">{host} ↗</span>}
            </a>
          )
        })}
      </div>
    </div>
  )
}
