// "For you": the personal order of the community feed. It ranks posts by what this person cares about,
// not by how much money a post made:
//  - people they follow or keep voting on and replying to
//  - communities and stock rooms they spend time in
//  - stocks in their watchlist or holdings
//  - how useful others found the post (votes and replies), and how fresh it is
// It then spreads authors and communities out so one person cannot fill the screen, and sinks posts the
// person has already seen. Returns are never a ranking signal (SOCIAL_PLAN.md, rule 5).

export interface Candidate {
  id: number
  authorId: number
  community: string
  symbol: string | null
  score: number
  comments: number
  ageHours: number
  seen: boolean
  following: boolean
}

export interface Signals {
  authors: Map<number, number>
  communities: Map<string, number>
  symbols: Set<string>
}

export interface Ranked { id: number; weight: number; reason: string | null }

const roomName = (c: string) => (c.startsWith('stock:') ? `$${c.slice(6).replace(/\.(NS|BO)$/, '')}` : `#${c[0].toUpperCase()}${c.slice(1)}`)

export function weigh(c: Candidate, s: Signals): Ranked {
  const authorTouches = s.authors.get(c.authorId) ?? 0
  const roomTouches = s.communities.get(c.community) ?? 0
  const symbol = c.symbol ?? (c.community.startsWith('stock:') ? c.community.slice(6) : null)
  const yours = !!symbol && s.symbols.has(symbol)
  const parts: [number, string | null][] = [
    [c.following ? 3 : 0, 'You follow this person'],
    [Math.log1p(authorTouches) * 1.2, 'You often reply to this person'],
    [Math.log1p(roomTouches) * 0.9, `You are active in ${roomName(c.community)}`],
    [yours ? 2.2 : 0, symbol ? `${symbol.replace(/\.(NS|BO)$/, '')} is in your watchlist or holdings` : null],
    [Math.log1p(Math.max(0, c.score)) * 1.1 + Math.log1p(c.comments) * 0.6, c.score >= 3 ? `Useful to others in ${roomName(c.community)}` : null],
  ]
  const interest = 1 + parts.reduce((sum, [w]) => sum + w, 0) - Math.max(0, -c.score) * 0.4
  // Fresh posts first, fading over about a day and a half. Posts already seen sink, but are not hidden.
  const fresh = Math.exp(-c.ageHours / 36)
  const weight = Math.max(0, interest) * (0.25 + fresh) * (c.seen ? 0.3 : 1)
  const top = parts.filter(([w, why]) => w >= 1 && why).sort((a, b) => b[0] - a[0])[0]
  return { id: c.id, weight, reason: top?.[1] ?? null }
}

/** Highest weight first, but no author twice in a row and no community three times in a row when there is a choice. */
export function rankForYou(candidates: Candidate[], signals: Signals): Ranked[] {
  const byId = new Map(candidates.map((c) => [c.id, c]))
  const pool = candidates.map((c) => weigh(c, signals)).sort((a, b) => b.weight - a.weight || b.id - a.id)
  const out: Ranked[] = []
  while (pool.length) {
    const prev = out[out.length - 1] && byId.get(out[out.length - 1].id)
    const prev2 = out[out.length - 2] && byId.get(out[out.length - 2].id)
    const pick = pool.findIndex((r) => {
      const c = byId.get(r.id)!
      if (prev && c.authorId === prev.authorId) return false
      if (prev && prev2 && c.community === prev.community && c.community === prev2.community) return false
      return true
    })
    out.push(...pool.splice(pick === -1 ? 0 : pick, 1))
  }
  return out
}
