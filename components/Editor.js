'use client'

// The site, but every piece of text is editable. Click to edit, Publish to save.
// On localhost, Publish writes the files in content/ directly.
// On the live site, Publish commits them to GitHub with your token, and the Deploy action rebuilds the site.
import { useEffect, useMemo, useRef, useState } from 'react'
import { parse, serialize, inline } from '@/lib/parse'

const REPO = 'alecswang/alecswang.github.io'
const BRANCH = 'main'
const API = `https://api.github.com/repos/${REPO}/contents/content/`

// Loaded blocks get ids from their position (same on server and browser); new ones get 'n1', 'n2', ...
let uid = 0
const nid = () => `n${++uid}`
const withIds = (file, blocks) => blocks.map((b, i) => ({ ...b, id: `${file}#${i}`, items: b.items?.map((it, j) => ({ ...it, id: `${file}#${i}.${j}` })) }))
const toDoc = (file, raw, sha) => ({ file, saved: raw, sha, blocks: withIds(file, parse(raw).blocks) })
const label = (d) => (d.file === 'home.md' ? 'Home' : d.blocks.find((b) => b.type === 'title')?.text || d.file)
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), (c) => c.charCodeAt(0)))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// One editable piece of text. Shows the finished look until you click it, then the raw text (links as [text](url)).
function Edit({ as: Tag = 'span', value, onChange, onEnter, onEmptyBackspace, focus, className, hint, rich = true }) {
  const ref = useRef(null)
  const show = (v) => {
    const el = ref.current
    if (!el) return
    if (!v) { el.innerHTML = ''; return }
    if (rich) el.innerHTML = inline(v)
    else el.textContent = v
  }
  useEffect(() => { if (document.activeElement !== ref.current) show(value) })
  useEffect(() => { if (focus) ref.current?.focus() }, [focus])
  return (
    <Tag
      ref={ref}
      className={`ed ${className || ''}`}
      data-hint={hint}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      onFocus={() => { ref.current.textContent = value }}
      onBlur={() => {
        const v = ref.current.innerText.replace(/\s*\n\s*/g, ' ').trim()
        onChange(v)
        show(v)
      }}
      onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); ref.current.blur(); onEnter?.() }
        if (e.key === 'Backspace' && !ref.current.innerText.trim() && onEmptyBackspace) { e.preventDefault(); onEmptyBackspace() }
        if (e.key === 'Escape') ref.current.blur()
      }}
    />
  )
}

export default function Editor({ initial }) {
  const [docs, setDocs] = useState(() => initial.map((d) => toDoc(d.file, d.raw)))
  const [cur, setCur] = useState('home.md')
  const [focusId, setFocusId] = useState(null)
  const [status, setStatus] = useState('')
  const [token, setToken] = useState('')
  const [local, setLocal] = useState(true)
  const [busy, setBusy] = useState(false)
  const lastFocus = useRef(null)

  useEffect(() => {
    const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname)
    setLocal(isLocal)
    const t = localStorage.getItem('gh-token') || ''
    setToken(t)
    if (!isLocal && t) loadFromGitHub(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const gh = (url, t, init = {}) => fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', ...(init.headers || {}) } })

  async function loadFromGitHub(t) {
    setStatus('Loading the latest from GitHub…')
    try {
      const home = await (await gh(`${API}home.md?ref=${BRANCH}`, t)).json()
      if (!home.content) throw new Error(home.message || 'no access')
      const list = await (await gh(`${API}writing?ref=${BRANCH}`, t)).json()
      const posts = await Promise.all(list.filter((f) => f.name.endsWith('.md')).map(async (f) => {
        const j = await (await gh(`${API}writing/${f.name}?ref=${BRANCH}`, t)).json()
        return toDoc(`writing/${f.name}`, unb64(j.content), j.sha)
      }))
      setDocs([toDoc('home.md', unb64(home.content), home.sha), ...posts])
      setStatus('Up to date.')
    } catch (e) {
      setStatus(`Couldn't load from GitHub (${e.message}). Check the token.`)
    }
  }

  const doc = docs.find((d) => d.file === cur) || docs[0]
  const dirty = docs.filter((d) => d.removed || serialize(d.blocks) !== d.saved)
  const posts = docs.filter((d) => d.file !== 'home.md' && !d.removed)

  // warn before leaving with unpublished changes
  useEffect(() => {
    const h = (e) => { if (dirty.length) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty.length])

  const setBlocks = (fn) => setDocs((all) => all.map((d) => (d.file === doc.file ? { ...d, blocks: fn(d.blocks) } : d)))
  const patch = (id, change) => setBlocks((bs) => bs.map((b) => (b.id === id ? { ...b, ...change } : b)))
  const patchItem = (bid, iid, change) => setBlocks((bs) => bs.map((b) => (b.id === bid ? { ...b, items: b.items.map((it) => (it.id === iid ? { ...it, ...change } : it)) } : b)))
  const removeBlock = (id) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.id === id)
    if (i > 0) setFocusId(bs[i - 1].id)
    return bs.filter((b) => b.id !== id)
  })

  // new block goes after the one you last clicked, or at the end
  function addBlock(type) {
    const nb = type === 'list'
      ? { type, id: nid(), items: [{ id: nid(), text: '' }] }
      : { type, id: nid(), text: '' }
    setBlocks((bs) => {
      const at = bs.findIndex((b) => b.id === lastFocus.current)
      const i = at < 0 ? bs.length : at + 1
      return [...bs.slice(0, i), nb, ...bs.slice(i)]
    })
    setFocusId(type === 'list' ? nb.items[0].id : nb.id)
  }
  function addAfter(id) {
    const nb = { type: 'p', id: nid(), text: '' }
    setBlocks((bs) => { const i = bs.findIndex((b) => b.id === id); return [...bs.slice(0, i + 1), nb, ...bs.slice(i + 1)] })
    setFocusId(nb.id)
  }
  function addItemAfter(bid, iid) {
    const ni = { id: nid(), text: '' }
    setBlocks((bs) => bs.map((b) => {
      if (b.id !== bid) return b
      const i = b.items.findIndex((it) => it.id === iid)
      return { ...b, items: [...b.items.slice(0, i + 1), ni, ...b.items.slice(i + 1)] }
    }))
    setFocusId(ni.id)
  }
  function removeItem(bid, iid) {
    setBlocks((bs) => bs.flatMap((b) => {
      if (b.id !== bid) return [b]
      const i = b.items.findIndex((it) => it.id === iid)
      const items = b.items.filter((it) => it.id !== iid)
      if (!items.length) return []
      setFocusId(items[Math.max(0, i - 1)].id)
      return [{ ...b, items }]
    }))
  }

  function newPost() {
    const title = window.prompt('Title of the new post?')
    if (!title) return
    let slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'post'
    while (docs.some((d) => d.file === `writing/${slug}.md` && !d.removed)) slug += '-2'
    const now = new Date()
    const raw = `# ${title}\n\n${MONTHS[now.getMonth()]} ${now.getFullYear()} · draft\n\nStart writing here.\n`
    const d = toDoc(`writing/${slug}.md`, raw)
    d.saved = '' // new file: counts as a change until published
    setDocs((all) => [...all, d])
    setCur(d.file)
  }

  function deletePost() {
    if (doc.file === 'home.md') return
    if (!window.confirm(`Delete "${label(doc)}"? It goes away when you press Publish.`)) return
    setDocs((all) => all.map((d) => (d.file === doc.file ? { ...d, removed: true } : d)))
    setCur('home.md')
  }

  async function publish() {
    document.activeElement?.blur?.()
    await new Promise((r) => setTimeout(r, 0))
    if (!dirty.length) { setStatus('Nothing to publish.'); return }
    if (!local && !token) { setStatus('Paste your GitHub token first.'); return }
    setBusy(true)
    setStatus('Publishing…')
    try {
      const done = []
      for (const d of dirty) {
        const content = serialize(d.blocks)
        if (local) {
          const r = await fetch('/api/save/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: d.file, content, remove: !!d.removed }) })
          if (!r.ok) throw new Error(`${d.file}: ${r.status}`)
          done.push({ file: d.file, content })
        } else {
          // fetch the current sha so we never overwrite a newer copy blindly
          const head = await gh(`${API}${d.file}?ref=${BRANCH}`, token)
          const sha = head.ok ? (await head.json()).sha : undefined
          const msg = `${d.removed ? 'Delete' : 'Update'} ${d.file} from the site editor`
          const r = d.removed
            ? (sha ? await gh(`${API}${d.file}`, token, { method: 'DELETE', body: JSON.stringify({ message: msg, sha, branch: BRANCH }) }) : { ok: true })
            : await gh(`${API}${d.file}`, token, { method: 'PUT', body: JSON.stringify({ message: msg, content: b64(content), sha, branch: BRANCH }) })
          if (!r.ok) throw new Error(`${d.file}: ${(await r.json()).message}`)
          done.push({ file: d.file, content })
        }
      }
      setDocs((all) => all.filter((d) => !d.removed).map((d) => { const x = done.find((y) => y.file === d.file); return x ? { ...d, saved: x.content } : d }))
      setStatus(local ? `Saved ${done.length} file${done.length > 1 ? 's' : ''}. Refresh the site to see it.` : `Published ${done.length} file${done.length > 1 ? 's' : ''}. The live site updates in about a minute.`)
    } catch (e) {
      setStatus(`Didn't publish: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  // ---- the page, same markup and classes as the real one ----
  let n = 0
  let seenTitle = false
  let linksDone = false
  const isHome = doc.file === 'home.md'

  const body = doc.blocks.map((b, i) => {
    const common = { focus: focusId === b.id }
    const track = { onFocusCapture: () => { lastFocus.current = b.id } }
    if (b.type === 'title') {
      seenTitle = true
      return <div key={b.id} {...track}><Edit {...common} as="h1" className={isHome ? 'name' : 'post-title'} value={b.text} rich={false} hint="Title" onChange={(v) => patch(b.id, { text: v })} onEnter={() => addAfter(b.id)} /></div>
    }
    if (b.type === 'section') {
      n++
      return (
        <div key={b.id} {...track} className="label">
          <Edit {...common} className="label-text" value={b.text} rich={false} hint="Section name" onChange={(v) => patch(b.id, { text: v })} onEnter={() => addBlock('list')} onEmptyBackspace={() => removeBlock(b.id)} />
          <span className="label-n" aria-hidden="true">{String(n).padStart(2, '0')}</span>
        </div>
      )
    }
    if (b.type === 'list') {
      return (
        <ul key={b.id} {...track} className={isHome ? 'list' : ''}>
          {b.items.map((it) => (
            <li key={it.id}>
              <Edit focus={focusId === it.id} value={it.text} hint="List item" onChange={(v) => patchItem(b.id, it.id, { text: v })} onEnter={() => addItemAfter(b.id, it.id)} onEmptyBackspace={() => removeItem(b.id, it.id)} />
              {isHome && <> <span className="meta">since <Edit value={it.since || ''} rich={false} hint="yyyy-mm" className="since" onChange={(v) => patchItem(b.id, it.id, { since: v })} /></span></>}
            </li>
          ))}
        </ul>
      )
    }
    // paragraphs
    if (isHome && seenTitle && !linksDone) { linksDone = true; return <div key={b.id} {...track}><Edit {...common} as="div" className="links" value={b.text} hint="Links" onChange={(v) => patch(b.id, { text: v })} /></div> }
    if (!isHome && i === 1) return <div key={b.id} {...track}><Edit {...common} as="p" className="post-date" value={b.text} rich={false} hint="Date" onChange={(v) => patch(b.id, { text: v })} onEnter={() => addAfter(b.id)} /></div>
    return <div key={b.id} {...track}><Edit {...common} as="p" value={b.text} hint="Write something" onChange={(v) => patch(b.id, { text: v })} onEnter={() => addAfter(b.id)} onEmptyBackspace={() => removeBlock(b.id)} /></div>
  })

  return (
    <>
      <div className="bar">
        <span>
          <b>Edit</b>{' '}
          <select value={doc.file} onChange={(e) => setCur(e.target.value)}>
            {docs.filter((d) => !d.removed).map((d) => <option key={d.file} value={d.file}>{label(d)}{dirty.includes(d) ? ' *' : ''}</option>)}
          </select>{' '}
          <button onClick={newPost}>New post</button>{' '}
          {!isHome && <button onClick={deletePost}>Delete post</button>}
        </span>
        <span>
          Add: <button onClick={() => addBlock('p')}>Paragraph</button> <button onClick={() => addBlock('section')}>Section</button> <button onClick={() => addBlock('list')}>List</button>
        </span>
        <span>
          {!local && (
            <input
              type="password"
              placeholder="GitHub token"
              value={token}
              onChange={(e) => { setToken(e.target.value); localStorage.setItem('gh-token', e.target.value) }}
              onBlur={() => token && loadFromGitHub(token)}
              size={14}
            />
          )}{' '}
          <a href="/" target="_blank" rel="noreferrer">View site</a>{' '}
          <button className="publish" onClick={publish} disabled={busy}>Publish{dirty.length ? ` (${dirty.length})` : ''}</button>
        </span>
        {status && <span className="bar-status">{status}</span>}
      </div>

      <div className="editing" onClick={(e) => { if (e.target.closest('a')) e.preventDefault() }}>
        {!isHome && <a className="back" href="/">◀ Alex Wang</a>}
        {body}
        {isHome && posts.length > 0 && (
          <>
            <div className="label"><span className="label-text">Writing</span><span className="label-n" aria-hidden="true">{String(n + 1).padStart(2, '0')}</span></div>
            <ul className="list">
              {posts.map((p) => (
                <li key={p.file}>
                  <a href="#" onClick={() => setCur(p.file)}>{label(p)}</a> <span className="meta">{p.blocks.find((b) => b.type === 'p')?.text}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  )
}
