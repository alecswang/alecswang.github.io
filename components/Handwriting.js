'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

// Loads the cheat-sheet stroke engine once, then rewrites every word inside .page as SVG pen strokes.
// The original text stays in a visually hidden span, so screen readers, search and copy-find still see it.
let engine
function loadEngine() {
  if (!engine) {
    const add = (src) => new Promise((ok, bad) => {
      const s = document.createElement('script')
      s.src = src
      s.onload = ok
      s.onerror = bad
      document.head.appendChild(s)
    })
    engine = add('/hand/glyphs.js').then(() => add('/hand/hand.js'))
  }
  return engine
}

function write(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest('.hw, .hw-text') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  })
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const node of nodes) {
    const text = node.nodeValue
    const wrap = document.createElement('span')
    const hidden = document.createElement('span')
    hidden.className = 'hw-text'
    hidden.textContent = text
    const ink = document.createElement('span')
    ink.className = 'hw'
    ink.setAttribute('aria-hidden', 'true')
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue
      ink.appendChild(/\s/.test(part) ? document.createTextNode(' ') : window.HW.renderWord(part))
    }
    wrap.append(hidden, ink)
    node.replaceWith(wrap)
  }
  if (window.HW.missing.size) console.warn('handwriting: no glyph for', [...window.HW.missing].join(' '))
}

export default function Handwriting() {
  const pathname = usePathname()
  useEffect(() => {
    const root = document.querySelector('.page')
    if (!root) return
    let alive = true
    loadEngine()
      .then(() => { if (alive) { write(root); root.classList.add('hw-done') } })
      .catch(() => {})
      .finally(() => alive && root.classList.remove('hw-pending'))
    return () => { alive = false }
  }, [pathname])
  return null
}
