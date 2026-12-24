import { readRaw, listPosts } from '@/lib/md'
import Editor from '@/components/Editor'

export const metadata = { title: 'Edit · Alex Wang', robots: { index: false, follow: false } }

// Hands the editor the content as it was at build time. On the live site the editor
// re-reads the files from GitHub before you edit, so it never works from a stale copy.
export default function EditPage() {
  const docs = [{ file: 'home.md', raw: readRaw('home.md') }, ...listPosts().map((p) => ({ file: `writing/${p.slug}.md`, raw: p.raw }))]
  return <Editor initial={docs} />
}
