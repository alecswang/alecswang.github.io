import { readDoc, listPosts, inline } from '@/lib/md'
import { listSections } from '@/lib/projects'

// Everything on this page comes from content/home.md. Posts come from content/writing/*.md.
// The links beside the name come from content/projects.md.
// Dates like "(since 2024-06)" stay in home.md but are not shown.
const Html = ({ as: Tag = 'span', text, ...rest }) => <Tag {...rest} dangerouslySetInnerHTML={{ __html: inline(text) }} />

function Label({ children }) {
  return (
    <div className="label">
      <span className="label-text">{children}</span>
    </div>
  )
}

export default function Home() {
  const { blocks } = readDoc('home.md')
  const posts = listPosts()
  let seenTitle = false
  let linksDone = false

  return (
    <div>
      {blocks.map((b, i) => {
        if (b.type === 'title') {
          seenTitle = true
          return (
            <header key={i} className="top">
              <h1 className="name">{b.text}</h1>
              <nav className="top-nav" aria-label="Projects">
                {listSections().map((s) => <a key={s.slug} href={`/${s.slug}/`}>{s.name}</a>)}
              </nav>
            </header>
          )
        }
        if (b.type === 'section') return <Label key={i}>{b.text}</Label>
        if (b.type === 'list') {
          return (
            <ul key={i} className="list">
              {b.items.map((it, j) => (
                <li key={j}>
                  <Html text={it.text} />
                </li>
              ))}
            </ul>
          )
        }
        // the first paragraph under the name is the links line
        if (seenTitle && !linksDone) { linksDone = true; return <Html key={i} as="div" className="links" text={b.text} /> }
        return <Html key={i} as="p" text={b.text} />
      })}

      {posts.length > 0 && <>
      <Label>Writing</Label>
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
