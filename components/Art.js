// Line drawings for the project cards, keyed by the project's name in lowercase with dashes.
// A project without a drawing gets its first letter instead.
const DRAWINGS = {
  'updraft-duel': (
    <>
      <path d="M14 66h32l-6 9-7 2-4 8-6-9-5-2z" />
      <path d="M56 52h32l-5 8-6 2-5 9-6-10-5-2z" />
      <circle cx="29" cy="40" r="5" />
      <path d="M29 45v11M29 56l-6 10M29 56l6 10M29 49l10-5M29 49l-8 5" />
      <circle cx="72" cy="25" r="5" />
      <path d="M72 30v11M72 41l-7 10M72 41l6 10M72 34l-10-3M72 34l8 6" />
      <path d="M46 40l3-5M50 43l6-3M45 34l-1-6" />
      <path d="M50 90c0-8 8-6 8-13M60 92c0-6 6-5 6-11M40 92c0-5 4-5 4-10" />
    </>
  ),
  'bad-takes': (
    <>
      <path d="M16 18h50a5 5 0 0 1 5 5v24a5 5 0 0 1-5 5H36L25 63V52h-9a5 5 0 0 1-5-5V23a5 5 0 0 1 5-5z" />
      <path d="M22 30h38M22 40h24" />
      <path className="solid" d="M46 58h37a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5h-5v9l-10-9H46a5 5 0 0 1-5-5V63a5 5 0 0 1 5-5z" />
      <path d="M59 65l10 10M69 65l-10 10" />
    </>
  ),
  'card-hunt': (
    <>
      {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={15 + c * 25} y={11 + r * 27} width="20" height="23" rx="3" />
      )))}
      <path className="swipe" d="M25 22.5L50 49.5H75L50 76.5" />
      <circle className="dot" cx="50" cy="76.5" r="4.5" />
    </>
  ),
  'in-n-out-nutrition-calculator': (
    <>
      <path d="M16 44c0-17 15-26 34-26s34 9 34 26z" />
      <path d="M36 30l3-2M50 26h3M62 32l3 2M48 35l3-1" />
      <path d="M13 51c6-5 9 4 15 0s9 4 15 0 9 4 15 0 9 4 15 0 9 3 14 0" />
      <path d="M16 58h68v3l-12 0-9 8-9-8H16z" />
      <path d="M17 61v7a3 3 0 0 0 3 3h60a3 3 0 0 0 3-3v-7" />
      <path d="M16 76h68v3a8 8 0 0 1-8 8H24a8 8 0 0 1-8-8z" />
    </>
  ),
  'college-poker-bot-league': (
    <>
      <path d="M50 24V13" />
      <circle cx="50" cy="10" r="4" />
      <rect x="20" y="24" width="60" height="42" rx="9" />
      <path className="solid" d="M36 36c5 5 9 7 9 12 0 5-6 6-8 2l2 7h-6l2-7c-2 4-8 3-8-2 0-5 4-7 9-12z" />
      <path className="solid" d="M64 57L55 46c-3-5 5-10 9-4 4-6 12-1 9 4z" />
      <path d="M12 38v14M88 38v14" />
      <rect x="31" y="72" width="17" height="21" rx="3" />
      <rect x="52" y="72" width="17" height="21" rx="3" />
    </>
  ),
  'locked-pawn-draws': (
    <>
      <path d="M12 50h76" />
      <path className="solid" d="M36 46h28l-4-8H40zM43 38l3-14h8l3 14zM40 24h20" />
      <circle className="solid" cx="50" cy="15" r="8" />
      <path d="M36 92h28l-4-8H40zM43 84l3-14h8l3 14zM40 70h20" />
      <circle cx="50" cy="62" r="8" />
    </>
  ),
  'do-ai-agents-date-up': (
    <>
      <path d="M12 92h28V72h24V52h24v40z" />
      <rect x="15" y="50" width="22" height="18" rx="5" />
      <path d="M26 50v-7M22 58v2M30 58v2" />
      <rect className="solid" x="65" y="30" width="22" height="18" rx="5" />
      <path d="M76 30v-7M72 38v2M80 38v2" />
      <path className="solid" d="M48 40L38 28c-4-7 6-13 10-5 4-8 14-2 10 5z" />
    </>
  ),
  'please-hire-me': (
    <>
      <path d="M20 14h38l12 12v60H20z" />
      <path d="M58 14v12h12" />
      <path d="M29 36l3 3 6-7M29 51l3 3 6-7M29 66l3 3 6-7" />
      <path d="M45 37h16M45 52h16M45 67h9" />
      <path className="solid" d="M62 60l22 9-9 4 6 9-5 3-6-9-6 7z" />
    </>
  ),
}

export default function Art({ item }) {
  return (
    <span className="art" aria-hidden="true">
      {DRAWINGS[item.slug]
        ? <svg viewBox="0 0 100 100">{DRAWINGS[item.slug]}</svg>
        : <span className="art-letter">{item.name[0]}</span>}
    </span>
  )
}
