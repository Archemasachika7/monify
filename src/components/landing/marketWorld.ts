// A small WebGL2 world: one set of printed blocks that rebuilds itself at each stop of the landing journey.
// It has no dependencies, draws only when asked, and every number in it is made up.

type Vec3 = [number, number, number]
type Block = { at: Vec3; size: Vec3; color: Vec3 }

const COLUMNS = 44
const ROWS = 45
const COUNT = COLUMNS * ROWS
const FLOATS = 9
/** How far apart the stops are. The camera travels along negative z. */
const GAP = 78
const stopZ = (stop: number) => -GAP * stop

const rgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3
// The backgrounds take their names from the RBI's base colors for rupee notes. The exact shades are our own,
// and no note's design is used. Red is only for losses.
const INK = rgb('#2b1710')
const CHOCOLATE = rgb('#4a2a1d')
const BARK = rgb('#8a5638')
const LIME = rgb('#dfe650')
const LAVENDER = rgb('#c5aaf2')
const BLUE = rgb('#35b4f0')
const YELLOW = rgb('#ffc91f')
const MAGENTA = rgb('#b5135f')
const PAPER = rgb('#fdfdf6')
const LOSS = rgb('#e5322d')
/** The background color at each stop. */
const STOCK = [LIME, LAVENDER, BLUE, CHOCOLATE, YELLOW, LAVENDER, MAGENTA]

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const smooth = (t: number) => t * t * (3 - 2 * t)

/** Repeatable random numbers, so the market looks the same on every visit. */
function random(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A bar that stands on (or hangs from) a floor. */
const bar = (x: number, floor: number, z: number, height: number, width: number, depth: number, color: Vec3): Block => ({
  at: [x, floor + height / 2, z],
  size: [width, Math.max(0.06, Math.abs(height)), depth],
  color,
})

/** A tree with leaves like blank notes. Wood uses some of the blocks, and leaves use the rest. */
function moneyTree(z: number): Block[] {
  const next = random(20)
  const blocks: Block[] = []
  const tips: Vec3[] = []
  const grow = (from: Vec3, heading: Vec3, length: number, width: number, depth: number) => {
    const steps = Math.max(2, Math.round(length / (width * 0.62)))
    let at = from
    let aim = heading
    for (let i = 0; i < steps; i++) {
      const w = width * (1 - (0.32 * i) / steps)
      at = [at[0] + (aim[0] * length) / steps, at[1] + (aim[1] * length) / steps, at[2] + (aim[2] * length) / steps]
      aim = unit([aim[0] + (next() - 0.5) * 0.13, aim[1] + 0.02, aim[2] + (next() - 0.5) * 0.13])
      blocks.push({ at, size: [w, w, w], color: BARK })
    }
    if (depth === 0) {
      tips.push(at)
      return
    }
    const branches = depth === 3 ? 5 : 3
    const turn = next() * Math.PI
    for (let i = 0; i < branches; i++) {
      const angle = turn + (i / branches) * Math.PI * 2
      const spread = depth === 3 ? 0.95 : 0.8
      const way = unit([aim[0] * 0.5 + Math.cos(angle) * spread, aim[1] * 0.8 + 0.12, aim[2] * 0.5 + Math.sin(angle) * spread])
      grow(at, way, length * 0.6, width * 0.58, depth - 1)
    }
  }
  grow([0, -13, z], [0.05, 1, 0], 11.5, 2.5, 3)
  for (let i = 0; i < 4; i++) {
    const angle = 0.5 + (i * Math.PI) / 2
    grow([0, -12.4, z], unit([Math.cos(angle), -0.16, Math.sin(angle)]), 4.4, 1.25, 0)
    // Roots do not grow leaves.
    tips.pop()
  }
  const leaves = [PAPER, PAPER, MAGENTA, BLUE, LAVENDER, YELLOW]
  while (blocks.length < COUNT) {
    const color = leaves[Math.floor(next() * leaves.length)]
    const angle = next() * Math.PI * 2
    // A few leaves have already fallen.
    if (next() < 0.09) {
      const reach = 3 + next() * 17
      blocks.push({ at: [Math.cos(angle) * reach, -13.2, z + Math.sin(angle) * reach], size: [1.5, 0.14, 0.78], color })
      continue
    }
    const tip = tips[Math.floor(next() * tips.length)]
    const up = next() * 2 - 1
    const reach = 3.1 * Math.cbrt(next())
    const side = Math.sqrt(1 - up * up) * reach
    const size: Vec3 = next() < 0.5 ? [1.5, 0.14, 0.78] : [0.78, 1.5, 0.14]
    blocks.push({ at: [tip[0] + Math.cos(angle) * side, tip[1] + up * reach, tip[2] + Math.sin(angle) * side], size, color })
  }
  return blocks
}

/** Rows of candlestick charts, one behind another, with a valley to fly along. */
function canyon(z: number): Block[] {
  const next = random(7)
  const blocks: Block[] = []
  const rows = 15
  const candles = COUNT / 2 / rows
  for (let row = 0; row < rows; row++) {
    let price = next() * 3
    for (let i = 0; i < candles; i++) {
      const x = (i - (candles - 1) / 2) * 1.75
      const open = price
      price += (next() - 0.46) * 6.4
      price *= 0.93
      const close = price
      const side = Math.abs(x) / 56
      const ground = -9 + 30 * side ** 1.5 + Math.sin(i * 0.21 + row * 0.8) * 3 * side
      const low = Math.min(open, close)
      const height = Math.max(0.45, Math.abs(close - open))
      const up = close >= open
      const color = up ? (next() < 0.5 ? LIME : PAPER) : (next() < 0.6 ? BARK : MAGENTA)
      const depth = z + 15 - row * 5.5
      blocks.push({ at: [x, ground + low + height / 2, depth], size: [1.15, height, 1.15], color })
      const wick = height + 1 + next() * 2.6
      blocks.push({ at: [x, ground + low + height / 2 + (next() - 0.5) * 0.9, depth], size: [0.17, wick, 0.17], color })
    }
  }
  return blocks
}

/** An order book: buyers on the left, sellers on the right, and the gap between them. */
function orderBook(z: number): Block[] {
  const blocks: Block[] = []
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const buy = column < COLUMNS / 2
    const level = buy ? COLUMNS / 2 - 1 - column : column - COLUMNS / 2
    const x = (buy ? -1 : 1) * (1.9 + level * 1.02)
    const wave = 1 + 0.16 * Math.sin(row * 0.34 + (buy ? 0 : 1.9))
    // Steps, because an order book only changes at each price.
    const height = 0.5 + 0.34 * (Math.floor(level / 2) * 2) ** 1.18 * wave
    const color = buy ? mix3(LIME, YELLOW, clamp(level / 20)) : mix3(PAPER, LAVENDER, clamp(level / 20))
    blocks.push(bar(x, -5, z + (row - ROWS / 2) * 1.1, height, 0.86, 0.92, color))
  }
  return blocks
}

/** Height of the volatility surface. Nearer dates and prices far from today's price stand higher. */
function riskAt(days: number, strike: number) {
  const near = Math.exp(-2.6 * days)
  return 1.6 + 9 * strike * strike * (0.22 + 0.78 * near) + 3.2 * near - 1.5 * strike * (0.4 + near)
}
const RISK_WIDTH = (COLUMNS - 1) * 0.95
const RISK_DEPTH = (ROWS - 1) * 0.95
const riskSpot = (days: number, strike: number): Vec3 => [(days - 0.5) * RISK_WIDTH, -4.4 + riskAt(days, strike), (strike / 2) * RISK_DEPTH]

function volatility(z: number): Block[] {
  const blocks: Block[] = []
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const days = column / (COLUMNS - 1)
    const strike = (row / (ROWS - 1)) * 2 - 1
    const height = riskAt(days, strike)
    const color = height < 4.5 ? mix3(LAVENDER, YELLOW, clamp((height - 0.8) / 3.7)) : mix3(YELLOW, PAPER, clamp((height - 4.5) / 6))
    blocks.push(bar((column - (COLUMNS - 1) / 2) * 0.95, -5, z + (row - (ROWS - 1) / 2) * 0.95, height, 0.8, 0.8, color))
  }
  return blocks
}

const IDEA = [
  100, 100.8, 102.2, 103.4, 102.9, 104.1, 105.6, 106.9, 106.1, 107.8, 105.0, 101.2, 97.6,
  94.3, 92.8, 94.1, 96.7, 98.2, 99.9, 101.4, 102.8, 102.1, 103.0, 103.6, 102.9, 104.3,
]
const HOLD = [
  100, 101.2, 102.6, 102.1, 103.9, 105.2, 104.6, 106.4, 108.1, 109.0, 107.2, 104.8, 102.1,
  100.4, 98.9, 99.6, 101.5, 103.1, 102.6, 104.9, 106.8, 108.2, 107.5, 108.4, 109.1, 109.6,
]
/** The idea's worst fall runs between these two points. */
const PEAK = 9
const TROUGH = 14
const FLOOR = 90
const TEST_SCALE = 0.72
const testX = (i: number) => (i / (IDEA.length - 1) - 0.5) * 46

/** Two results as walls: the idea in front, and buy and hold behind it. */
function backtest(z: number): Block[] {
  const blocks: Block[] = []
  const across = 90
  const deep = COUNT / 2 / across
  for (const [values, offset, isIdea] of [[IDEA, 7.5, true], [HOLD, -7.5, false]] as const) {
    for (let row = 0; row < deep; row++) for (let column = 0; column < across; column++) {
      const i = (column / (across - 1)) * (values.length - 1)
      const left = Math.min(values.length - 2, Math.floor(i))
      const value = mix(values[left], values[left + 1], i - left)
      const falling = isIdea && i >= PEAK && i <= TROUGH
      const color = falling ? LOSS : isIdea ? BLUE : PAPER
      blocks.push(bar(testX(i), -5, z + offset + (row - (deep - 1) / 2) * 0.54, (value - FLOOR) * TEST_SCALE, 0.52, 0.5, color))
    }
  }
  return blocks
}

const growth = (bet: number, win: number) => win * Math.log(1 + bet) + (1 - win) * Math.log(1 - bet)
const MAX_BET = 0.55
const LOW_WIN = 0.52
const HIGH_WIN = 0.7
const GROWTH_SCALE = 62
const betX = (bet: number) => (bet / MAX_BET - 0.5) * 42
const winZ = (win: number) => ((win - LOW_WIN) / (HIGH_WIN - LOW_WIN) - 0.5) * -40

/** Long-run growth for each bet size and chance of winning. Bets that lose over time hang below the floor, in red. */
function betSizes(z: number): Block[] {
  const blocks: Block[] = []
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
    const bet = (column / (COLUMNS - 1)) * MAX_BET
    const win = mix(LOW_WIN, HIGH_WIN, row / (ROWS - 1))
    const height = growth(bet, win) * GROWTH_SCALE
    const color = height < 0 ? LOSS : mix3(YELLOW, PAPER, clamp(height / 4.6))
    blocks.push(bar(betX(bet), 0, z + winZ(win), height, 0.82, 0.8, color))
  }
  return blocks
}

/** The logo's shapes, on its own 64-unit grid: two candles joined by a line. */
function inLogo(x: number, y: number): Vec3 | null {
  if (x >= 14 && x <= 22 && y >= 23 && y <= 44) return LIME
  if (x >= 42 && x <= 50 && y >= 18 && y <= 41) return PAPER
  if (Math.abs(x - 18) <= 1.25 && y >= 17 && y <= 50) return PAPER
  if (Math.abs(x - 46) <= 1.25 && y >= 13 && y <= 47) return PAPER
  const points = [[18, 24], [31, 37], [46, 21]]
  for (let i = 0; i < 2; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[i + 1]
    const along = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))
    if (Math.hypot(x - mix(ax, bx, along), y - mix(ay, by, along)) <= 2.5) return PAPER
  }
  return null
}

function logo(z: number): Block[] {
  const step = 0.98
  const size = 0.6
  const blocks: Block[] = []
  for (let y = 12; y <= 52; y += step) for (let x = 12; x <= 52; x += step) {
    const color = inLogo(x, y)
    if (!color) continue
    for (let layer = 0; layer < 3 && blocks.length < COUNT; layer++) {
      blocks.push({ at: [(x - 32) * size, (32 - y) * size, z + (1 - layer) * step * size], size: [size * 0.9, size * 0.9, size * 0.9], color })
    }
  }
  // The rest become a quiet floor of small blocks, so the logo still has depth around it.
  const next = random(31)
  while (blocks.length < COUNT) {
    const angle = next() * Math.PI * 2
    const reach = 17 + next() * 34
    blocks.push(bar(Math.cos(angle) * reach, -13, z + Math.sin(angle) * reach * 0.8 - 8, 0.3 + next() * 2.2, 0.7, 0.7, next() < 0.3 ? YELLOW : BARK))
  }
  return blocks
}

const FORMATIONS = [moneyTree, canyon, orderBook, volatility, backtest, betSizes, logo]
const LAST_STOP = FORMATIONS.length - 1

/** Where the camera is at each stop and what it looks at, measured from that stop. */
const VIEWS: { eye: Vec3; target: Vec3 }[] = [
  { eye: [-10, -5, 43], target: [0, -0.5, 0] },
  { eye: [-3, 3.5, 40], target: [1, 1.5, -10] },
  { eye: [-12, 24, 56], target: [0, 1, 0] },
  { eye: [-39, 31, 52], target: [0, -2, 0] },
  { eye: [15, 21, 58], target: [0, 1.5, 0] },
  { eye: [32, 20, 50], target: [0, -3, 0] },
  { eye: [-11, 4, 41], target: [0, -0.5, 0] },
]

const WIN = 0.6
const BEST = 2 * WIN - 1
const betAt = (bet: number): Vec3 => [betX(bet), growth(bet, WIN) * GROWTH_SCALE + 0.8, winZ(WIN)]
const testAt = (values: number[], i: number, z: number): Vec3 => [testX(i), -5 + (values[i] - FLOOR) * TEST_SCALE + 0.9, z]

/** The visitor's dot at each stop. */
const YOU: Vec3[] = [
  [5.5, -12.2, 10],
  [0, -5.5, 12],
  [0, -2.6, 13],
  riskSpot(0.22, 0),
  testAt(IDEA, TROUGH, 10.2),
  betAt(BEST),
  [8.4, 7.6, 1],
]

const percent = (v: number) => `${v > 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`
const gain = (values: number[]) => percent(values[values.length - 1] / values[0] - 1)
export type Label = { stop: number; text: string; value?: string; at: Vec3 }
/** Short labels that stay attached to points in the world. Their figures come from the numbers above. */
export const LABELS: Label[] = [
  { stop: 2, text: 'Buyers', at: [-15, 7.5, 0] },
  { stop: 2, text: 'Sellers', at: [15, 8.2, 0] },
  { stop: 2, text: 'Your order', at: [0, -1.2, 13] },
  { stop: 3, text: 'Sooner', at: riskSpot(0.03, 0.86) },
  { stop: 3, text: 'Later', at: riskSpot(0.82, 0.86) },
  { stop: 4, text: 'Your idea', value: gain(IDEA), at: testAt(IDEA, 21, 10.2) },
  { stop: 4, text: 'Buy and hold', value: gain(HOLD), at: testAt(HOLD, 9, -7.5) },
  { stop: 4, text: 'Worst fall', value: percent(IDEA[TROUGH] / IDEA[PEAK] - 1), at: [testX(TROUGH), 0.2, 10.2] },
  { stop: 5, text: 'Best bet', value: `${Math.round(BEST * 100)}%`, at: [betX(BEST), 3.4, winZ(WIN)] },
  { stop: 5, text: 'Bet half: growth per bet', value: percent(Math.exp(growth(0.5, WIN)) - 1), at: [betX(0.5), -2.6, winZ(0.53)] },
]

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 corner;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 seed;
layout(location=3) in vec3 atA;
layout(location=4) in vec3 sizeA;
layout(location=5) in vec3 colorA;
layout(location=6) in vec3 atB;
layout(location=7) in vec3 sizeB;
layout(location=8) in vec3 colorB;
uniform mat4 camera;
uniform vec3 eye;
uniform float change;
uniform float intro;
out vec3 tint;
out vec3 face;
out vec3 local;
out vec3 scale;
out float away;
void main() {
  // Each block leaves at its own time, so the change moves like a flock.
  float t = clamp(change * 1.55 - seed.x * .55, 0., 1.);
  t = t * t * (3. - 2. * t);
  float flight = sin(t * 3.14159265);
  vec3 at = mix(atA, atB, t);
  vec3 size = mix(sizeA, sizeB, t);
  // In flight, blocks move out from the center and form a tunnel around the camera.
  float angle = seed.y * 6.2831853;
  vec2 ring = vec2(cos(angle), sin(angle)) * (11. + 15. * seed.z);
  at.xy = mix(at.xy, ring, flight * .92);
  size = mix(size, vec3(.34, .34, 3.4), flight * .8);
  float rise = clamp(intro * 1.7 - seed.x * .7, 0., 1.);
  rise = 1. - pow(1. - rise, 3.);
  at.y -= (1. - rise) * 9.;
  size *= rise;
  vec3 world = at + corner * size;
  tint = mix(colorA, colorB, t);
  face = normal;
  local = corner;
  scale = size;
  away = distance(world, eye);
  gl_Position = camera * vec4(world, 1.);
}`

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 tint;
in vec3 face;
in vec3 local;
in vec3 scale;
in float away;
uniform vec3 stock;
uniform vec3 ink;
uniform float density;
uniform vec2 screen;
uniform float narrow;
uniform float reach;
out vec4 result;
void main() {
  // Shadows are dots of ink, as on a risograph print. Nothing is smoothly shaded.
  float shade = face.y > .5 ? 0. : face.z > .5 ? .26 : abs(face.x) > .5 ? .52 : .7;
  vec2 grid = mat2(.866, -.5, .5, .866) * gl_FragCoord.xy / (4.6 * density);
  float radius = sqrt(shade / 3.14159);
  float soft = .9 / (4.6 * density) + .03;
  float dots = 1. - smoothstep(radius - soft, radius + soft, length(fract(grid) - .5));
  // Far away, the dots would shimmer, so they become one flat tone.
  dots = shade < .01 ? 0. : mix(dots, shade, smoothstep(70. * reach, 110. * reach, away));
  vec3 color = mix(tint, tint * mix(ink, vec3(1.), .22), dots * .82);
  // A thin ink line keeps nearby blocks clear.
  vec3 edge = (.5 - abs(local)) * scale + abs(face) * 9.;
  float near = min(edge.x, min(edge.y, edge.z));
  float line = 1. - smoothstep(.02, .02 + fwidth(near) * 1.3, near);
  color = mix(color, ink, line * .5 * (1. - smoothstep(18., 80. * reach, away)));
  color = mix(color, stock, smoothstep(56. * reach, 125. * reach, away));
  // Keep the area behind the words calm.
  vec2 at = gl_FragCoord.xy / screen;
  float clear = narrow > .5 ? smoothstep(.4, .6, at.y) : smoothstep(.31, .54, at.x);
  // Blocks also fade just before they reach the camera. They fade as printed dots, so the paper shows through.
  float keep = clear * smoothstep(1.5, 7., away);
  if (keep < .995 && length(fract(grid * .8) - .5) > .72 * sqrt(keep)) discard;
  result = vec4(color, 1.);
}`

const SHEET_VERTEX = `#version 300 es
void main() {
  // One large triangle covers the screen.
  vec2 at = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(at, 0., 1.);
}`

// An original sheet of paper in the style of a banknote. It is drawn from math and does not copy any real note.
const SHEET_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 screen;
uniform float density;
uniform vec3 stock;
uniform vec3 ink;
uniform float pattern;
uniform float drawn;
uniform float zoom;
uniform float tilt;
uniform float narrow;
out vec4 result;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
}
float stroke(float gap, float width) {
  float soft = fwidth(gap);
  return 1. - smoothstep(width, width + min(soft, width * 4.) + .0004, abs(gap));
}
void main() {
  float unit = min(screen.x, screen.y);
  vec2 center = narrow > .5 ? vec2(.5, .68) * screen : vec2(.67, .54) * screen;
  vec2 at = (gl_FragCoord.xy - center) / unit / zoom;
  // Soft paper pulp, with faint lines from the papermaking mesh.
  vec2 pulp = at * 210.;
  float grain = noise(pulp * vec2(.35, 1.)) * .6 + noise(pulp * 2.3) * .4;
  float mesh = sin(at.y * 520.) * .5 + .5;
  vec3 color = stock * (1. + (grain - .5) * .11 - mesh * .018);
  // Short colored fibers scattered through the paper. They are faint behind the words.
  vec2 place = gl_FragCoord.xy / screen;
  float calm = narrow > .5 ? smoothstep(.46, .54, place.y) : smoothstep(.36, .46, place.x);
  vec2 cells = at * 9.;
  vec2 cell = floor(cells);
  float pick = hash(cell + 4.);
  if (pick < .34) {
    float angle = hash(cell + 9.) * 6.2831853;
    vec2 f = fract(cells) - .5 - (vec2(hash(cell + 1.), hash(cell + 2.)) - .5) * .4;
    f = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * f;
    f.y += sin(f.x * 9. + pick * 20.) * .035;
    float fiber = stroke(f.y, .006) * step(abs(f.x), .17);
    vec3 dye = pick < .12 ? vec3(.04, .44, .72) : pick < .23 ? vec3(.71, .07, .37) : ink;
    color = mix(color, dye, fiber * mix(.12, .62, calm));
  }
  if (pattern > .003) {
    float r = length(at);
    float a = atan(at.y, at.x);
    float reach = (a / 6.2831853 + .5);
    float lines = 0.;
    // A looping rosette. Its rings cross each other, like lines cut by a geometric lathe.
    for (int i = 0; i < 12; i++) {
      float turn = float(i) * .5235988;
      float ring = .36 + .058 * sin(a * 12. + turn) + .034 * sin(a * 5. - turn * 2.);
      lines = max(lines, stroke(r - ring, .0007));
      float inner = .185 + .036 * sin(a * 8. - turn) + .02 * sin(a * 16. + turn);
      lines = max(lines, stroke(r - inner, .0006));
    }
    // Each line draws itself around the rosette.
    lines *= smoothstep(reach - .04, reach, drawn * 1.08);
    // Waves cross the rest of the sheet, above and below the rosette.
    float waves = 0.;
    for (int i = 0; i < 9; i++) {
      float turn = float(i) * .698;
      float wave = .043 * sin(at.x * 11. + turn) + .022 * sin(at.x * 27. - turn);
      waves = max(waves, stroke(abs(at.y) - .62 - wave, .0007));
    }
    if (narrow > .5) waves *= step(0., at.y);
    waves *= smoothstep(0., .1, drawn * 2.6 - (at.x + 1.3));
    color = mix(color, color * mix(ink, vec3(1.), .25), max(lines, waves) * pattern * .5);
    // A woven thread. Like a note you tilt, its color changes when the pointer moves.
    float threadX = at.x - (narrow > .5 ? .36 : .46);
    float thread = step(abs(threadX), .0085) * step(.36, fract(at.y * 5.2 + .2)) * step(1.2 - 2.4 * drawn, at.y);
    // On phones, keep the thread above the words.
    if (narrow > .5) thread *= step(-.42, at.y);
    float shift = .5 + .5 * sin(at.y * 7. + tilt * 3.2);
    vec3 foil = mix(vec3(.71, .07, .37), vec3(.04, .5, .82), shift);
    foil *= .86 + .28 * step(.5, fract((at.y + threadX) * 62.));
    color = mix(color, foil, thread * pattern * .92);
  }
  result = vec4(color, 1.);
}`

const DOT_VERTEX = `#version 300 es
uniform mat4 camera;
uniform vec3 at;
uniform float size;
void main() { gl_Position = camera * vec4(at, 1.); gl_PointSize = size; }`

const DOT_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 ink;
uniform vec3 fill;
uniform float visible;
out vec4 result;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float soft = fwidth(r);
  float outside = 1. - smoothstep(1. - soft, 1., r);
  float inside = 1. - smoothstep(.6 - soft, .6, r);
  result = vec4(mix(ink, fill, inside), outside * visible);
}`

/** A unit cube: 36 points, each with its side's direction. */
function cube() {
  const out: number[] = []
  for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
    const u = (axis + 1) % 3
    const v = (axis + 2) % 3
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
    for (const [a, b] of side > 0 ? corners : [...corners].reverse()) {
      const point = [0, 0, 0]
      const normal = [0, 0, 0]
      point[axis] = side / 2
      point[u] = a / 2
      point[v] = b / 2
      normal[axis] = side
      out.push(...point, ...normal)
    }
  }
  return new Float32Array(out)
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const made = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('The 3D view could not start.')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(made, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(made)
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) || 'The 3D view could not start.')
  return made
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function unit(a: Vec3): Vec3 {
  const length = Math.hypot(...a) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}
const curve = (a: Vec3, via: Vec3, b: Vec3, t: number): Vec3 => mix3(mix3(a, via, t), mix3(via, b, t), t)

export type Frame = { time: number; intro: number; pointerX: number; pointerY: number }
export type World = {
  resize(width: number, height: number, density: number): void
  draw(frame: Frame): void
  /** A label's place on screen in CSS pixels, or null when it is behind the camera. */
  place(label: Label): { x: number; y: number } | null
  destroy(): void
}

export function createWorld(canvas: HTMLCanvasElement): World {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
  if (!gl) throw new Error('This browser does not support the 3D view.')
  const blocks = program(gl, VERTEX, FRAGMENT)
  const you = program(gl, DOT_VERTEX, DOT_FRAGMENT)
  const sheet = program(gl, SHEET_VERTEX, SHEET_FRAGMENT)
  const find = (from: WebGLProgram, names: string[]) => Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(from, name)]))
  const set = find(blocks, ['camera', 'eye', 'change', 'intro', 'stock', 'ink', 'density', 'screen', 'narrow', 'reach'])
  const setSheet = find(sheet, ['screen', 'density', 'stock', 'ink', 'pattern', 'drawn', 'zoom', 'tilt', 'narrow'])
  const setYou = find(you, ['camera', 'at', 'size', 'ink', 'fill', 'visible'])

  const buffers: WebGLBuffer[] = []
  const buffer = (data: Float32Array) => {
    const made = gl.createBuffer()
    buffers.push(made)
    gl.bindBuffer(gl.ARRAY_BUFFER, made)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return made
  }
  const scene = gl.createVertexArray()
  const empty = gl.createVertexArray()
  gl.bindVertexArray(scene)
  buffer(cube())
  for (const [place, offset] of [[0, 0], [1, 12]]) {
    gl.enableVertexAttribArray(place)
    gl.vertexAttribPointer(place, 3, gl.FLOAT, false, 24, offset)
  }
  const next = random(99)
  buffer(Float32Array.from({ length: COUNT * 3 }, () => next()))
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0)
  gl.vertexAttribDivisor(2, 1)
  const formations = FORMATIONS.map((build, stop) => buffer(Float32Array.from(
    build(stopZ(stop)).slice(0, COUNT).flatMap(({ at, size, color }) => [...at, ...size, ...color]))))
  for (let place = 3; place <= 8; place++) {
    gl.enableVertexAttribArray(place)
    gl.vertexAttribDivisor(place, 1)
  }
  let bound = -1
  const bind = (stop: number) => {
    if (bound === stop) return
    bound = stop
    for (const [from, first] of [[stop, 3], [stop + 1, 6]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, formations[from])
      for (let i = 0; i < 3; i++) gl.vertexAttribPointer(first + i, 3, gl.FLOAT, false, FLOATS * 4, i * 12)
    }
  }

  let width = 1
  let height = 1
  let density = 1
  const camera = new Float32Array(16)

  const aim = (eye: Vec3, target: Vec3, roll: number, angle: number) => {
    const z = unit(minus(eye, target))
    const x = unit(cross([Math.sin(roll), Math.cos(roll), 0], z))
    const y = cross(z, x)
    const f = 1 / Math.tan(angle / 2)
    const near = 0.5
    const far = 300
    // Move the center of the view beside the words, or above them on narrow screens.
    const shiftX = width >= 1024 ? 0.36 : 0
    const shiftY = width >= 1024 ? -0.04 : 0.42
    const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]
    const lens = [(f * height) / width, 0, 0, 0, 0, f, 0, 0, -shiftX, -shiftY, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
    for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += lens[k * 4 + row] * view[column * 4 + k]
      camera[column * 4 + row] = sum
    }
  }

  // Step back on narrow screens, so the whole shape still fits. The fog moves back by the same amount.
  const stepBack = () => {
    const aspect = width / height
    return width >= 1024 ? Math.max(1, 1.5 / aspect) : Math.max(1, 1.22 / Math.sqrt(aspect))
  }
  const pose = (stop: number) => {
    const { eye, target } = VIEWS[stop]
    const back = stepBack()
    const look: Vec3 = [target[0], target[1], target[2] + stopZ(stop)]
    const from: Vec3 = [look[0] + (eye[0] - target[0]) * back, look[1] + (eye[1] - target[1]) * back, look[2] + (eye[2] - target[2]) * back]
    return { look, eye: from }
  }

  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  return {
    resize(nextWidth, nextHeight, nextDensity) {
      width = Math.max(1, nextWidth)
      height = Math.max(1, nextHeight)
      density = nextDensity
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
    },
    draw({ time, intro, pointerX, pointerY }) {
      const stop = Math.min(LAST_STOP - 1, Math.max(0, Math.floor(time)))
      const part = clamp(time - stop)
      const ride = smooth(part)
      const rush = Math.sin(part * Math.PI)
      const from = pose(stop)
      const to = pose(stop + 1)
      const eye = curve(from.eye, [0, 1, stopZ(stop) - 6], to.eye, ride)
      const target = curve(from.look, [0, 0, stopZ(stop + 1)], to.look, ride)
      // Moving the pointer shifts the view slightly. This stops while travelling.
      const calm = 1 - rush
      eye[0] += pointerX * 2.4 * calm
      eye[1] += pointerY * -1.3 * calm + (1 - intro) * 7
      aim(eye, target, rush * 0.16 * (stop % 2 ? -1 : 1), mix(0.8, 1.2, rush))

      // The background changes in the middle of each trip, when no words are showing.
      const turn = smooth(clamp((part - 0.28) / 0.4))
      const stock = mix3(STOCK[stop], STOCK[stop + 1], turn)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(...stock, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      // The first stop starts close to the paper, then pulls back as its lines appear. The patterns return at the end.
      const opening = stop === 0 ? 1 - smooth(clamp(part / 0.5)) : 0
      const ending = stop === LAST_STOP - 1 ? smooth(clamp((part - 0.6) / 0.4)) : 0
      const unroll = 1 - (1 - intro) ** 3
      gl.useProgram(sheet)
      gl.bindVertexArray(empty)
      gl.disable(gl.DEPTH_TEST)
      gl.uniform2f(setSheet.screen, canvas.width, canvas.height)
      gl.uniform1f(setSheet.density, density)
      gl.uniform3fv(setSheet.stock, stock)
      gl.uniform3fv(setSheet.ink, INK)
      gl.uniform1f(setSheet.pattern, Math.max(opening, ending * 0.75))
      gl.uniform1f(setSheet.drawn, stop === 0 ? unroll : ending)
      gl.uniform1f(setSheet.zoom, stop === 0 ? mix(5.5, 1, unroll) * (1 + part * 1.6) : 1)
      gl.uniform1f(setSheet.tilt, pointerX + pointerY * 0.5)
      gl.uniform1f(setSheet.narrow, width >= 1024 ? 0 : 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.DEPTH_TEST)

      gl.useProgram(blocks)
      gl.bindVertexArray(scene)
      bind(stop)
      gl.uniformMatrix4fv(set.camera, false, camera)
      gl.uniform3fv(set.eye, eye)
      gl.uniform1f(set.change, clamp((part - 0.06) / 0.88))
      gl.uniform1f(set.intro, clamp((intro - 0.3) / 0.7))
      gl.uniform3fv(set.stock, stock)
      gl.uniform3fv(set.ink, INK)
      gl.uniform1f(set.density, density)
      gl.uniform2f(set.screen, canvas.width, canvas.height)
      gl.uniform1f(set.narrow, width >= 1024 ? 0 : 1)
      gl.uniform1f(set.reach, stepBack())
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, COUNT)

      const spot = (at: number): Vec3 => [YOU[at][0], YOU[at][1], YOU[at][2] + stopZ(at)]
      // The dot leads the way: it leaves early and waits at the next stop.
      const lead = smooth(clamp(part * 1.25))
      const dotAt = curve(spot(stop), [0, 0.5, mix(stopZ(stop), stopZ(stop + 1), 0.5)], spot(stop + 1), lead)
      const distance = Math.hypot(...minus(dotAt, eye))
      gl.useProgram(you)
      gl.bindVertexArray(empty)
      gl.disable(gl.DEPTH_TEST)
      gl.enable(gl.BLEND)
      gl.uniformMatrix4fv(setYou.camera, false, camera)
      gl.uniform3fv(setYou.at, dotAt)
      gl.uniform1f(setYou.size, Math.min(46, Math.max(24, 900 / distance)) * density)

      gl.uniform3fv(setYou.ink, INK)
      gl.uniform3fv(setYou.fill, PAPER)
      gl.uniform1f(setYou.visible, clamp(intro * 3 - 2))
      gl.drawArrays(gl.POINTS, 0, 1)
      gl.disable(gl.BLEND)
      gl.enable(gl.DEPTH_TEST)
    },
    place({ stop, at }) {
      const [x, y] = at
      const z = at[2] + stopZ(stop)
      const w = camera[3] * x + camera[7] * y + camera[11] * z + camera[15]
      if (w <= 0.5) return null
      const px = (camera[0] * x + camera[4] * y + camera[8] * z + camera[12]) / w
      const py = (camera[1] * x + camera[5] * y + camera[9] * z + camera[13]) / w
      return { x: (px * 0.5 + 0.5) * width, y: (0.5 - py * 0.5) * height }
    },
    destroy() {
      for (const made of buffers) gl.deleteBuffer(made)
      gl.deleteVertexArray(scene)
      gl.deleteVertexArray(empty)
      gl.deleteProgram(blocks)
      gl.deleteProgram(you)
      gl.deleteProgram(sheet)
    },
  }
}
