import { notFound } from 'next/navigation'
import { listPosts, inline } from '@/lib/md'

// One page per file in content/writing. The file name is the URL: phone-stands.md -> /writing/phone-stands/
// Static export needs at least one path, so with no published posts we build one empty "not found" page.
export function generateStaticParams() {
  const slugs = listPosts().map((p) => ({ slug: p.slug }))
  return slugs.length ? slugs : [{ slug: 'none' }]
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const post = listPosts().find((p) => p.slug === slug)
  return { title: post ? `${post.title} · Alex Wang` : 'Alex Wang' }
}

export default async function Post({ params }) {
  const { slug } = await params
  const post = listPosts().find((p) => p.slug === slug)
  if (!post) notFound()

  const body = post.blocks.filter((b) => b.type !== 'title')
  const [dateLine, ...rest] = body

  return (
    <article>
      <a className="back" href="/">◀ Alex Wang</a>
      <h1 className="post-title">{post.title}</h1>
      {dateLine && <p className="post-date">{dateLine.text}</p>}
      {rest.map((b, i) =>
        b.type === 'list'
          ? <ul key={i}>{b.items.map((it, j) => <li key={j} dangerouslySetInnerHTML={{ __html: inline(it.text) }} />)}</ul>
          : b.type === 'section'
            ? <h2 key={i} className="post-h">{b.text}</h2>
            : <p key={i} dangerouslySetInnerHTML={{ __html: inline(b.text) }} />,
      )}
    </article>
  )
}
