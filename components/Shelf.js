import Art from './Art'
import { inline } from '@/lib/md'
import { listSections } from '@/lib/projects'

// A section page: every project in that section of content/projects.md, one short row each.
export default function Shelf({ section }) {
  const { name, items } = listSections().find((s) => s.slug === section)
  return (
    <div>
      <a className="back" href="/">◀ Alex Wang</a>
      <h1 className="post-title">{name}</h1>
      <div className="shelf">
        {items.map((it) => {
          const Tag = it.href ? 'a' : 'div'
          return (
            <Tag key={it.slug} className="item" href={it.href || undefined} {...(it.host ? { target: '_blank', rel: 'noreferrer' } : {})}>
              <Art item={it} />
              <span className="item-text">
                <span className="item-name">{it.name}</span>
                <span className="item-about" dangerouslySetInnerHTML={{ __html: inline(it.about) }} />
              </span>
              {it.group && <span className="meta">{it.group}</span>}
            </Tag>
          )
        })}
      </div>
    </div>
  )
}
