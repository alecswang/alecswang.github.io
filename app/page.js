import { readDoc, listPosts, inline } from '@/lib/md'
import { readShelf } from '@/components/Shelf'

// Everything on this page comes from content/home.md. Posts come from content/writing/*.md.
const Html = ({ as: Tag = 'span', text, ...rest }) => <Tag {...rest} dangerouslySetInnerHTML={{ __html: inline(text) }} />

function Label({ n, children }) {
  return (
    <div className="label">
      <span className="label-text">{children}</span>
      <span className="label-n" aria-hidden="true">{String(n).padStart(2, '0')}</span>
    </div>
  )
}

// Two doors under the links line: content/games.md and content/tools.md.
function Doors() {
  return (
    <nav className="doors">
      {[['Games', '/games/', 'games.md'], ['Tools', '/tools/', 'tools.md']].map(([label, href, file]) => (
        <a key={href} className="door" href={href}>
          <span className="door-label">{label} <span aria-hidden="true">→</span></span>
          <span className="door-list">{readShelf(file).items.map((it) => it.name).join(' · ')}</span>
        </a>
      ))}
    </nav>
  )
}

export default function Home() {
  const { blocks } = readDoc('home.md')
  const posts = listPosts()
  let n = 0
  let seenTitle = false
  let linksDone = false

  return (
    <div>
      {blocks.map((b, i) => {
        if (b.type === 'title') { seenTitle = true; return <h1 key={i} className="name">{b.text}</h1> }
        if (b.type === 'section') return <Label key={i} n={++n}>{b.text}</Label>
        if (b.type === 'list') {
          return (
            <ul key={i} className="list">
              {b.items.map((it, j) => (
                <li key={j}>
                  <Html text={it.text} /> {it.since && <span className="meta">since {it.since}</span>}
                </li>
              ))}
            </ul>
          )
        }
        // the first paragraph under the name is the links line
        if (seenTitle && !linksDone) {
          linksDone = true
          return <div key={i}><Html as="div" className="links" text={b.text} /><Doors /></div>
        }
        return <Html key={i} as="p" text={b.text} />
      })}

      {posts.length > 0 && <>
      <Label n={++n}>Writing</Label>
      <ul className="list">
        {posts.map((p) => {
          const date = p.blocks.find((b) => b.type === 'p')?.text
          return (
            <li key={p.slug}>
              <a href={`/writing/${p.slug}/`}>{p.title}</a> {date && <span className="meta">{date}</span>}
            </li>
          )
        })}
      </ul>
      </>}
    </div>
  )
}
