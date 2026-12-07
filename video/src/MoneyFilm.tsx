// "What is money?" A 24-second silent film. The story and rules are in video/TREATMENT.md.
// It is drawn like a risograph print: flat inks, dots for shadows, and ink layers that don't quite line up.
// The page adds the paper grain, because grain inside a video makes the file many times bigger.
// The first and last frames are full pictures, because scrolling also plays the film backwards.
import { loadFont } from '@remotion/google-fonts/RozhaOne'
import { useLayoutEffect, useRef, useState } from 'react'
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion'

const { fontFamily: DISPLAY, waitUntilDone } = loadFont('normal', { weights: ['400'], subsets: ['latin'] })

export const FPS = 24
export const FRAMES = 24 * FPS

// The same colors as the landing page. They are named after rupee notes, but no real note is drawn.
const INK = '#2b1710'
const CHOCOLATE = '#4a2a1d'
const BARK = '#8a5638'
const LIME = '#dfe650'
const LAVENDER = '#c5aaf2'
const BLUE = '#35b4f0'
const YELLOW = '#ffc91f'
const MAGENTA = '#b5135f'
const PAPER = '#fdfdf6'

const TAU = Math.PI * 2
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const part = (t: number, from: number, to: number) => clamp((t - from) / (to - from))
const easeOut = (v: number) => 1 - (1 - v) ** 3
const easeIn = (v: number) => v ** 3
const smooth = (v: number) => v * v * (3 - 2 * v)
/** Goes a little too far, then settles. */
const pop = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : 1 - Math.exp(-6.5 * v) * Math.cos(11 * v))

function random(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Ctx = CanvasRenderingContext2D
type Stage = { ctx: Ctx; W: number; H: number; U: number; tall: boolean; t: number; slip: number }

const circle = (x: number, y: number, r: number) => {
  const path = new Path2D()
  path.arc(x, y, r, 0, TAU)
  return path
}
const box = (x: number, y: number, w: number, h: number, r = 0) => {
  const path = new Path2D()
  path.roundRect(x, y, w, h, r)
  return path
}
const line = (...points: [number, number][]) => {
  const path = new Path2D()
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
  return path
}

const tiles = new Map<number, HTMLCanvasElement>()
/** A repeating screen of ink dots. "amount" is how much of the area they cover. */
function dots(ctx: Ctx, amount: number, size: number) {
  let tile = tiles.get(amount)
  if (!tile) {
    tile = document.createElement('canvas')
    tile.width = tile.height = 48
    const pen = tile.getContext('2d')!
    pen.fillStyle = INK
    pen.fill(circle(24, 24, 48 * Math.sqrt(amount / Math.PI)))
    tiles.set(amount, tile)
  }
  const pattern = ctx.createPattern(tile, 'repeat')!
  pattern.setTransform(new DOMMatrix().rotate(30).scale(size / 48))
  return pattern
}

/** One flat ink. A thin edge of paper shows where it does not line up. */
function print({ ctx, slip }: Stage, path: Path2D, color: string, scale = 1) {
  ctx.save()
  ctx.translate(-slip / scale, (-slip * 0.6) / scale)
  ctx.fillStyle = PAPER
  ctx.fill(path)
  ctx.restore()
  ctx.fillStyle = color
  ctx.fill(path)
}

/** Dots of ink inside a shape. */
function shade({ ctx }: Stage, inside: Path2D, area: Path2D, amount: number, size: number) {
  ctx.save()
  ctx.clip(inside)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = dots(ctx, amount, size)
  ctx.fill(area)
  ctx.restore()
}

function background({ ctx, W, H }: Stage, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, W, H)
}

/** Looping lines like a banknote's, made from math. */
function rosette({ ctx, U }: Stage, x: number, y: number, radius: number, color: string, alpha: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = alpha
  ctx.strokeStyle = color
  ctx.lineWidth = U * 0.012
  for (let ring = 0; ring < 14; ring++) {
    const turn = (ring / 14) * TAU
    ctx.beginPath()
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * TAU
      const r = radius * (1 + 0.16 * Math.sin(a * 12 + turn) + 0.09 * Math.sin(a * 5 - turn * 2))
      if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.stroke()
  }
  ctx.restore()
}

/** Printed words. A roller reveals them, and a second ink sits slightly behind them. */
function words({ ctx, U, W, H, tall, t, slip }: Stage, lines: string[], from: number, color: string, second: string, move = 0) {
  const shown = easeOut(part(t, from, from + 0.5))
  if (shown <= 0) return
  let size = tall ? U * 1.32 : U * 1.42
  ctx.font = `400 ${size}px ${DISPLAY}`
  const room = tall ? W - U * 1.1 : W * 0.43
  const widest = Math.max(...lines.map((text) => ctx.measureText(text).width))
  size *= Math.min(1, room / widest)
  ctx.font = `400 ${size}px ${DISPLAY}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const x = tall ? U * 0.55 : U * 0.8
  const top = tall ? U * 1.75 : H * 0.5 - ((lines.length - 1) * size) / 2 + size * 0.3 + move
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, (x + room + size) * shown, H)
  ctx.clip()
  lines.forEach((text, i) => {
    const y = top + i * size * 0.98
    ctx.fillStyle = second
    ctx.fillText(text, x + size * 0.035 + slip * 0.5, y + size * 0.035)
    ctx.fillStyle = color
    ctx.fillText(text, x, y)
  })
  ctx.restore()
}

function coin(stage: Stage, x: number, y: number, r: number, turn = 0) {
  const { ctx } = stage
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(Math.max(0.12, Math.abs(Math.cos(turn))), 1)
  print(stage, circle(0, 0, r), INK)
  const face = circle(0, 0, r * 0.93)
  ctx.fillStyle = YELLOW
  ctx.fill(face)
  // The shadow is everything outside a circle that has been moved up and to the left.
  const shadow = new Path2D()
  shadow.rect(-r * 2, -r * 2, r * 4, r * 4)
  shadow.arc(-r * 0.2, -r * 0.22, r * 0.9, 0, TAU, true)
  shade(stage, face, shadow, 0.34, r * 0.085)
  ctx.strokeStyle = INK
  ctx.lineWidth = r * 0.028
  ctx.stroke(circle(0, 0, r * 0.76))
  ctx.fillStyle = INK
  ctx.font = `400 ${r * 1.25}px ${DISPLAY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('?', 0, r * 0.08)
  ctx.restore()
}

type Pose = { left: [number, number]; right: [number, number]; lean?: number; step?: number; flip?: boolean }
/** The gardener is about 10 units tall. The feet are at 0, and each arm reaches for a point. */
function gardener(stage: Stage, x: number, y: number, scale: number, { left, right, lean = 0, step = 0, flip = false }: Pose) {
  const { ctx } = stage
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(flip ? -scale : scale, scale)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const hip = -3.5
  const chest: [number, number] = [lean * 0.6, -6.1]
  const head: [number, number] = [lean, -8]
  const elbow = (hand: [number, number], side: number): [number, number] =>
    [(chest[0] + hand[0]) / 2 + side * 0.45, (chest[1] + hand[1]) / 2 + 0.35]
  const body = new Path2D()
  body.moveTo(chest[0] - 1.05, chest[1] - 0.45)
  body.quadraticCurveTo(chest[0], chest[1] - 0.95, chest[0] + 1.05, chest[1] - 0.45)
  body.lineTo(1.4, hip + 0.55)
  body.quadraticCurveTo(0, hip + 0.95, -1.4, hip + 0.55)
  body.closePath()
  const skull = circle(head[0], head[1], 1.12)
  const brim = new Path2D()
  brim.ellipse(head[0], head[1] - 0.62, 2.15, 0.42, -0.06, 0, TAU)
  const crown = new Path2D()
  crown.moveTo(head[0] - 1.1, head[1] - 0.7)
  crown.quadraticCurveTo(head[0] - 1, head[1] - 2.15, head[0] + 0.05, head[1] - 2.1)
  crown.quadraticCurveTo(head[0] + 1.1, head[1] - 2.1, head[0] + 1.1, head[1] - 0.7)
  crown.closePath()
  const parts: { path: Path2D; color: string; width?: number }[] = [
    { path: line([chest[0] - 0.8, chest[1]], elbow(left, -1), left), color: CHOCOLATE, width: 0.74 },
    { path: line([-0.62, hip], [-0.8 - step, -0.4]), color: INK, width: 0.98 },
    { path: line([0.62, hip], [0.8 + step, -0.4]), color: INK, width: 0.98 },
    { path: line([-0.95 - step, -0.28], [-0.2 - step, -0.28]), color: BARK, width: 0.66 },
    { path: line([0.65 + step, -0.28], [1.4 + step, -0.28]), color: BARK, width: 0.66 },
    { path: body, color: MAGENTA },
    { path: skull, color: BARK },
    { path: crown, color: PAPER },
    { path: brim, color: PAPER },
    { path: line([chest[0] + 0.8, chest[1]], elbow(right, 1), right), color: CHOCOLATE, width: 0.74 },
    { path: circle(left[0], left[1], 0.46), color: BARK },
    { path: circle(right[0], right[1], 0.46), color: BARK },
  ]
  // A paper-colored edge keeps the gardener clear on every background.
  ctx.strokeStyle = PAPER
  for (const { path, width = 0 } of parts) {
    ctx.lineWidth = width + 0.42
    ctx.stroke(path)
  }
  for (const { path, color, width } of parts) {
    if (width) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke(path)
    } else {
      ctx.fillStyle = color
      ctx.fill(path)
    }
  }
  shade(stage, body, box(chest[0] + 0.15, -8, 4, 8), 0.34, 0.3)
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.13
  ctx.stroke(brim)
  ctx.stroke(crown)
  ctx.fillStyle = MAGENTA
  ctx.fill(box(head[0] - 1.1, head[1] - 1.2, 2.2, 0.36))
  ctx.fillStyle = INK
  ctx.fill(circle(head[0] + 0.48, head[1] + 0.05, 0.14))
  ctx.restore()
}

/** A leaf shaped like a blank note. */
function leaf(stage: Stage, x: number, y: number, size: number, angle: number, color: string, face = 1) {
  const { ctx } = stage
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(Math.max(0.06, Math.abs(face)), 1)
  const note = box(-size, -size * 0.52, size * 2, size * 1.04, size * 0.09)
  ctx.fillStyle = color
  ctx.fill(note)
  ctx.strokeStyle = INK
  ctx.lineWidth = size * 0.05
  ctx.stroke(note)
  ctx.restore()
}

type Branch = { a: [number, number]; b: [number, number]; width: number; order: number }
type Leaf = { x: number; y: number; angle: number; size: number; color: string; order: number; drift: number }
function makeTree() {
  const next = random(12)
  const branches: Branch[] = []
  const tips: [number, number][] = []
  const grow = (a: [number, number], angle: number, length: number, width: number, depth: number) => {
    const b: [number, number] = [a[0] + Math.cos(angle) * length, a[1] + Math.sin(angle) * length]
    branches.push({ a, b, width, order: 4 - depth })
    if (depth === 0) {
      tips.push(b)
      return
    }
    const count = depth === 4 ? 4 : depth === 1 ? 2 : 3
    for (let i = 0; i < count; i++) {
      const spread = (i / (count - 1) - 0.5) * (depth === 4 ? 2.1 : 1.35)
      grow(b, angle + spread + (next() - 0.5) * 0.22, length * (0.64 + next() * 0.13), width * 0.6, depth - 1)
    }
  }
  grow([0, 0], -Math.PI / 2, 3, 0.92, 4)
  // Most leaves are blank paper.
  const colors = [PAPER, PAPER, PAPER, PAPER, YELLOW, MAGENTA]
  const leaves: Leaf[] = tips.flatMap(([x, y]) => Array.from({ length: 3 }, () => ({
    x: x + (next() - 0.5) * 0.9, y: y + (next() - 0.5) * 0.8, angle: (next() - 0.5) * 2.4,
    size: 0.2 + next() * 0.11, color: colors[Math.floor(next() * colors.length)], order: next(), drift: next(),
  })))
  return { branches, leaves }
}
const TREE = makeTree()

function tree(stage: Stage, x: number, y: number, scale: number, grown: number, sway: number, wind: number) {
  const { ctx, t } = stage
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.lineCap = 'round'
  // Higher parts of the tree move more.
  const bend = (px: number, py: number): [number, number] => [px + sway * (py / 8) ** 2, py]
  for (const color of [INK, BARK]) {
    for (const { a, b, width, order } of TREE.branches) {
      const shown = easeOut(part(grown, order * 0.15, order * 0.15 + 0.25))
      if (!shown) continue
      ctx.strokeStyle = color
      ctx.lineWidth = width * shown + (color === INK ? 0.1 : 0)
      ctx.stroke(line(bend(...a), bend(mix(a[0], b[0], shown), mix(a[1], b[1], shown))))
    }
  }
  for (const item of TREE.leaves) {
    const size = item.size * pop(part(grown, 0.68 + item.order * 0.2, 0.95 + item.order * 0.05))
    if (size <= 0.01) continue
    // Each leaf lets go at its own time, then the wind carries it to the side.
    const fall = Math.max(0, wind - item.order * 1.6)
    const [px, py] = bend(item.x, item.y)
    const flutter = Math.sin(fall * 5 + item.drift * 9)
    leaf(stage, px + fall * fall * (1 + item.drift * 1.4) + flutter * Math.min(0.4, fall), Math.min(0.15, py + fall * fall * 1.25 + fall * 0.3),
      size, item.angle + fall * 2.4 * (item.drift - 0.3) + Math.sin(t * 2 + item.drift * 9) * 0.04, item.color, fall ? Math.cos(fall * 4) : 1)
  }
  ctx.restore()
}

function ground(stage: Stage, y: number, color: string) {
  const { W, H, U } = stage
  const path = new Path2D()
  path.moveTo(-U, y)
  path.bezierCurveTo(W * 0.3, y - U * 0.3, W * 0.65, y + U * 0.22, W + U, y - U * 0.08)
  path.lineTo(W + U, H + U)
  path.lineTo(-U, H + U)
  path.closePath()
  print(stage, path, color)
  shade(stage, path, box(-U, y + U * 0.55, W + U * 2, H), 0.2, U * 0.1)
}

function logo({ ctx }: Stage, x: number, y: number, size: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 64, size / 64)
  ctx.fillStyle = INK
  ctx.fill(box(0, 0, 64, 64, 14))
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = PAPER
  // The KellyOS "K": a lime candle as the upright and two price lines as the arms (public/favicon.svg).
  ctx.lineWidth = 2.5
  ctx.stroke(new Path2D('M19 11v42'))
  ctx.fillStyle = LIME
  ctx.fill(box(14, 17, 10, 30, 1.5))
  ctx.lineWidth = 5
  ctx.stroke(new Path2D('M26 33 47 14M30 30 48 50'))
  ctx.restore()
}

/** The gardener moves 12 times a second, like a printed flipbook. */
const onTwos = (t: number) => Math.floor(t * 12 + 1e-6) / 12

function question(stage: Stage) {
  const { ctx, W, H, U, tall, t } = stage
  const x = tall ? W * 0.5 : W * 0.72
  const floor = tall ? H * 0.93 : H * 0.91
  const size = U * (tall ? 0.39 : 0.42)
  const coinY = floor - size * 13.2
  const radius = U * 1.3
  // Start so close that the coin's dots fill the frame, then pull back.
  const close = 1 - smooth(part(t, 0.15, 2.3))
  const zoom = Math.exp(Math.log(9) * close)
  background(stage, LIME)
  ctx.save()
  ctx.translate(mix(x, W / 2, close), mix(coinY, H / 2, close))
  ctx.scale(zoom, zoom)
  ctx.translate(-(x + radius * 0.5 * close), -(coinY + radius * 0.5 * close))
  rosette(stage, x, coinY, radius * 1.65, INK, 0.36)
  ground(stage, floor - U * 0.15, BARK)
  const bob = Math.sin(onTwos(t) * 4) * 0.12
  gardener(stage, x, floor, size, { left: [-1.75, -10.15 + bob], right: [1.75, -10.15 + bob] })
  coin(stage, x, coinY + bob * size, radius)
  ctx.restore()
  words(stage, ['What is', 'money?'], 1.5, INK, MAGENTA)
}

function planting(stage: Stage) {
  const { ctx, W, H, U, tall, t } = stage
  const x = W * (tall ? 0.6 : 0.56)
  const floor = H * 0.72
  const size = U * (tall ? 0.46 : 0.5)
  const a = onTwos(t)
  const person = x - size * 5.4
  background(stage, LIME)
  rosette(stage, x, floor, U * 2.8, INK, 0.2)
  const drop = part(t, 4.15, 4.95)
  coin(stage, mix(person + size * 3.2, x, drop), mix(floor - size * 7.5, floor + U * 0.75, easeIn(drop)) - Math.sin(drop * Math.PI) * U * 0.5, U * 0.6, drop * 7)
  ground(stage, floor, BARK)
  // Soil piles up over the coin.
  const mound = new Path2D()
  mound.ellipse(x, floor + U * 0.12, U * 1.02, U * 0.42 * pop(part(t, 4.9, 5.5)), 0, Math.PI, TAU)
  print(stage, mound, CHOCOLATE)
  // The shoot appears after the water.
  const shoot = pop(part(t, 6.45, 7.7))
  if (shoot > 0) {
    ctx.strokeStyle = INK
    ctx.lineWidth = U * 0.12
    ctx.lineCap = 'round'
    ctx.stroke(line([x, floor - U * 0.2], [x, floor - U * (0.2 + 1.5 * shoot)]))
    leaf(stage, x - U * 0.4 * shoot, floor - U * (0.2 + 1.3 * shoot), U * 0.36 * shoot, 0.5, PAPER)
    leaf(stage, x + U * 0.42 * shoot, floor - U * (0.2 + 1.55 * shoot), U * 0.36 * shoot, -0.5, PAPER)
  }
  const pour = smooth(part(a, 5.3, 5.8)) * (1 - smooth(part(a, 7.3, 7.8)))
  const lower = part(a, 4.2, 4.6)
  const hand: [number, number] = t < 5 ? [mix(3, 1.9, lower), mix(-7, -5, lower)] : [2.6, -5.5 - pour * 0.4]
  gardener(stage, person, floor + U * 0.1, size, { left: [-1.9, -4], right: hand, lean: 0.35 + pour * 0.35 })
  if (t > 5) {
    // The watering can.
    const shown = pop(part(t, 5, 5.4))
    ctx.save()
    ctx.translate(person + hand[0] * size, floor + U * 0.1 + hand[1] * size)
    ctx.rotate(pour * 0.52)
    ctx.scale(size * shown, size * shown)
    ctx.lineCap = 'round'
    ctx.strokeStyle = INK
    ctx.lineWidth = 0.34
    ctx.stroke(line([1.6, 1], [3.1, -0.15]))
    ctx.stroke(line([3, -0.45], [3.3, 0.1]))
    ctx.beginPath()
    ctx.arc(0.5, 0.25, 0.85, Math.PI, TAU)
    ctx.stroke()
    const can = box(-0.65, 0.2, 2.3, 1.8, 0.2)
    print(stage, can, BLUE, size)
    shade(stage, can, box(0.6, 0, 2, 3), 0.34, 0.28)
    ctx.restore()
    if (pour > 0.6) for (let i = 0; i < 9; i++) {
      const along = (a * 1.6 + i / 9) % 1
      const from = person + (hand[0] + 2.8) * size
      const dropX = mix(from, x + ((i % 3) - 1) * U * 0.2, Math.min(1, along * 1.3))
      print(stage, circle(dropX, mix(floor - size * 4, floor - U * 0.2, along * along), U * 0.07), BLUE)
    }
  }
}

function growing(stage: Stage) {
  const { W, H, U, tall, t } = stage
  const x = tall ? W * 0.5 : W * 0.73
  const floor = tall ? H * 0.94 : H * 0.93
  background(stage, BLUE)
  rosette(stage, x, floor - U * 4, U * 2.9, INK, 0.24)
  ground(stage, floor, BARK)
  tree(stage, x, floor + U * 0.1, U * (tall ? 0.7 : 0.8), part(t, 7.75, 9.7), Math.sin(t * 1.5) * 0.08, 0)
  // One leaf comes forward. Its front promises something, but its back is blank.
  const near = smooth(part(t, 10, 10.9))
  if (near > 0) {
    const turn = smooth(part(t, 10.95, 11.6)) * Math.PI
    const front = turn < Math.PI / 2
    const leafX = mix(x + U, x, near)
    const leafY = mix(floor - U * 5.6, tall ? H * 0.62 : H * 0.5, near)
    const size = U * mix(0.2, tall ? 2.9 : 2.7, near)
    leaf(stage, leafX, leafY, size, -0.1 + Math.sin(t * 1.3) * 0.025, front ? YELLOW : PAPER, Math.cos(turn))
    if (front) coin(stage, leafX, leafY, size * 0.36, turn)
  }
  words(stage, tall ? ['It never grows', 'on trees.'] : ['It never', 'grows', 'on trees.'], 8.6, INK, YELLOW)
}

function shaking(stage: Stage) {
  const { W, H, U, tall, t } = stage
  const x = (tall ? W * 0.55 : W * 0.72) - smooth(part(t, 12.5, 16)) * U * 0.5
  const floor = tall ? H * 0.94 : H * 0.93
  const a = onTwos(t)
  const shake = Math.sin(a * 17) * smooth(part(t, 12.5, 12.9)) * (1 - smooth(part(t, 14.9, 15.4)))
  background(stage, LAVENDER)
  rosette(stage, x, floor - U * 4, U * 2.9, INK, 0.2)
  ground(stage, floor, CHOCOLATE)
  tree(stage, x, floor + U * 0.1, U * (tall ? 0.7 : 0.8), 1, shake * 0.22, Math.max(0, t - 12.7))
  const size = U * 0.32
  const away = tall ? 1.7 : 1.85
  const reach = (-(away - 0.4) * U) / size
  gardener(stage, x + U * away, floor + U * 0.12, size, {
    left: [reach + shake * 0.25, -6.4], right: [reach + 0.5 + shake * 0.25, -5], lean: -0.6 + shake * 0.2, step: 0.35,
  })
  words(stage, tall ? ['Not mine.'] : ['Not', 'mine.'], 12.8, INK, PAPER)
}

function yours(stage: Stage) {
  const { W, H, U, tall, t } = stage
  const x = tall ? W * 0.5 : W * 0.74
  const floor = tall ? H * 0.94 : H * 0.92
  background(stage, YELLOW)
  rosette(stage, x, H * 0.56, U * 2.8, INK, 0.22)
  ground(stage, floor, BARK)
  const wave = Math.sin(onTwos(t) * 9) * 0.4
  gardener(stage, x, floor + U * 0.1, U * 0.36, { left: [-2, -4], right: [2.7 + wave, -9.5], lean: 0.2 })
  words(stage, ['Not yours,', 'at least.'], 16.15, INK, PAPER)
  // One blank leaf flies towards us until it becomes the next page.
  const near = part(t, 16.1, 18.95)
  const size = Math.exp(mix(Math.log(U * 0.35), Math.log(Math.hypot(W, H) * 1.1), near ** 3.4))
  const calm = 1 - smooth(part(t, 18, 18.8))
  const flight = smooth(part(t, 17.9, 18.95))
  leaf(stage, mix(x + U * 1.7 + Math.sin(t * 2.4) * U * 0.6, W / 2, flight), mix(H * (tall ? 0.46 : 0.32) + Math.cos(t * 2) * U * 0.3, H / 2, flight),
    size, (Math.sin(t * 2.1) * 0.35 - 0.2) * calm, PAPER, mix(1, 0.75 + 0.25 * Math.cos(t * 4), calm))
}

// The last price is close to the first. This story must never promise a profit.
const CANDLES = [[3, 4.1], [4.1, 3.4], [3.4, 5], [5, 4.3], [4.3, 2.9], [2.9, 3.7], [3.7, 3.2]] as const

function practice(stage: Stage) {
  const { ctx, W, H, U, tall, t } = stage
  background(stage, PAPER)
  const left = tall ? U * 0.95 : W * 0.5
  const room = tall ? W - U * 2.5 : W * 0.41
  const gap = room / (CANDLES.length - 1)
  const floor = tall ? H * 0.97 : H * 0.95
  const scale = U * (tall ? 0.94 : 1.02)
  const shown = easeOut(part(t, 19, 19.8))
  rosette(stage, left + room / 2, floor - U * 3.6, U * 2.8, MAGENTA, 0.34 * shown)
  ctx.strokeStyle = INK
  ctx.lineWidth = U * 0.02
  ctx.globalAlpha = 0.28
  for (let i = 1; i <= 5; i++) {
    const y = floor - i * scale
    ctx.stroke(line([left - gap * 0.6, y], [left - gap * 0.6 + (room + gap * 1.2) * shown, y]))
  }
  ctx.globalAlpha = 1
  CANDLES.forEach(([open, close], i) => {
    const from = 19.35 + i * 0.22
    const fall = part(t, from, from + 0.42)
    if (!fall) return
    // Each candle arrives as a blank leaf, then becomes a printed candle.
    const high = Math.max(open, close)
    const low = Math.min(open, close)
    const turned = easeOut(part(t, from + 0.4, from + 0.7))
    ctx.save()
    ctx.translate(left + gap * i + (1 - fall) * U * 1.4, floor - ((high + low) / 2) * scale - (1 - easeIn(fall)) * U * 8)
    ctx.rotate((1 - easeOut(fall)) * 1.6)
    ctx.strokeStyle = INK
    ctx.lineWidth = U * 0.07
    ctx.lineCap = 'round'
    const reach = ((high - low) / 2 + 0.42) * scale * turned
    if (reach) ctx.stroke(line([0, -reach], [0, reach]))
    const w = gap * 0.58
    const h = mix(w * 0.55, (high - low) * scale, turned)
    const body = box(-w / 2, -h / 2, w, h, U * 0.05)
    print(stage, body, turned ? (close >= open ? BLUE : CHOCOLATE) : PAPER)
    if (close >= open && turned) shade(stage, body, box(0, -h, w, h * 2), 0.32, U * 0.1)
    ctx.lineWidth = U * 0.035
    ctx.stroke(body)
    ctx.restore()
  })
  // The gardener jumps onto the last candle.
  const last = CANDLES[CANDLES.length - 1]
  const seat = floor - (Math.max(...last) + 0.42) * scale
  const a = onTwos(t)
  const jump = part(a, 21.15, 21.75)
  if (jump > 0) {
    const cheer = pop(part(a, 21.75, 22.6))
    gardener(stage, left + gap * (CANDLES.length - 1), mix(-U * 0.5, seat, easeIn(jump)), U * (tall ? 0.27 : 0.28), {
      left: [-2.1, mix(-9, -4, cheer)], right: [2.2, mix(-9, -8.6, cheer)], step: 0.1, flip: true,
    })
  }
  words(stage, ['So try', 'here.'], 19.5, INK, LIME, tall ? 0 : -U * 0.6)
  const name = easeOut(part(t, 21.6, 22.2))
  if (name > 0) {
    const size = U * (tall ? 0.8 : 0.9)
    const x = tall ? W - U * 4.3 : U * 0.85
    const y = tall ? U * 2.3 : H * 0.5 + U * 1.55
    ctx.save()
    ctx.globalAlpha = name
    logo(stage, x, y, size)
    ctx.fillStyle = INK
    ctx.font = `400 ${size * 0.82}px ${DISPLAY}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('KellyOS', x + size * 1.25, y + size * 0.53)
    ctx.restore()
  }
}

export function draw(ctx: Ctx, W: number, H: number, frame: number) {
  const t = frame / FPS
  const tall = H > W
  const U = tall ? W / 9 : H / 9
  // The inks slip only on three story beats, then line up again.
  const kick = [4.95, 11.3, 20.9].reduce((most, at) => Math.max(most, t >= at ? Math.exp(-(t - at) * 8) : 0), 0)
  const stage: Stage = { ctx, W, H, U, tall, t, slip: U * (0.022 + kick * 0.09) }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  if (t < 4) question(stage)
  else if (t < 7.9) planting(stage)
  else if (t < 12.5) growing(stage)
  else if (t < 16) shaking(stage)
  else if (t < 19) yours(stage)
  else practice(stage)
}

export function MoneyFilm() {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [waiting] = useState(() => delayRender('Loading the heading font'))

  useLayoutEffect(() => {
    // Draw only after the font loads, or the first frames could use the wrong one.
    void waitUntilDone().then(() => document.fonts.load(`400 100px ${DISPLAY}`)).then(() => setReady(true))
  }, [])
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !ready) return
    draw(ctx, width, height, frame)
    continueRender(waiting)
  }, [frame, width, height, ready, waiting])

  return <AbsoluteFill><canvas ref={canvas} width={width} height={height} /></AbsoluteFill>
}
