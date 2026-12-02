import { ArrowRight } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { CountUp } from '../CountUp'
import { HandBack, HandThumb, Note } from './MoneyHand'

type Point = [number, number]
const OUT = [0.23, 1, 0.32, 1] as const
const IN_OUT = [0.65, 0, 0.35, 1] as const
const FALL = [0.4, 0, 0.7, 1] as const

/** When each part starts, in seconds, at sign-up speed. The login movie plays faster. */
const AT = { gust: 2.2, hand: 2.3, grip: 4.35, wallet: 4.6, drop: 5.15, close: 6.65, total: 7.1, end: 9.4 }
const LOGIN_SPEED = 0.81
const NOTES = 8

// The drawing is 600 by 480, but wide and tall screens also show the space around it. Parts must wait and finish far outside.
const BRANCHES = [
  'M300 452C296 390 304 330 300 262', 'M301 330C262 296 224 270 168 238', 'M300 318C338 286 380 264 436 236',
  'M300 272C276 222 248 186 226 136', 'M300 272C322 222 350 184 372 132', 'M300 270C300 220 298 172 300 108',
]
/** Leaves are spread around the top of the tree. The first eight become the notes that the hand catches. */
const LEAVES = Array.from({ length: 34 }, (_, i) => {
  const angle = i * 2.399963
  const reach = Math.sqrt((i + 0.6) / 34)
  return { x: 300 + Math.cos(angle) * reach * 182, y: 170 + Math.sin(angle) * reach * 92, rotate: ((i * 53) % 100) - 50 }
})
const LEAF_COLORS = ['#fdfdf6', '#cfcdbd', '#ffc91f', '#b5135f', '#35b4f0']
const inHand = (i: number): Point => [322 + ((i * 37) % 13) - 6, 362 - i * 6]
const WALLET: Point = [300, 372]

const BITS = Array.from({ length: 22 }, (_, i) => {
  const angle = -Math.PI * (0.06 + (0.88 * i) / 21)
  const reach = 170 + ((i * 47) % 90)
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.95, rotate: ((i * 91) % 360) + 120 }
})
const ROSETTE = Array.from({ length: 9 }, (_, ring) => {
  const turn = (ring / 9) * Math.PI * 2
  const points = Array.from({ length: 145 }, (_, i) => {
    const a = (i / 144) * Math.PI * 2
    const r = 168 * (1 + 0.16 * Math.sin(a * 10 + turn) + 0.08 * Math.sin(a * 4 - turn * 2))
    return `${(300 + Math.cos(a) * r).toFixed(1)} ${(250 + Math.sin(a) * r).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

/**
 * A short movie after login or sign-up. Notes leave the tree, land in a hand, then jump into the wallet.
 * Each note is the same drawing throughout. "speed" below 1 makes the movie shorter.
 */
function Movie({ speed }: { speed: number }) {
  const s = (seconds: number) => seconds * speed
  return (
    <svg viewBox="0 0 600 480" className="money-movie" aria-hidden>
      {ROSETTE.map((d) => (
        <motion.path key={d} d={d} className="money-movie-lines" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 0.5 }}
          transition={{ delay: s(AT.wallet), duration: s(2), ease: IN_OUT }} />
      ))}

      {/* 1. The tree grows, then sinks away after the wind takes its leaves. */}
      <motion.g initial={{ y: 0 }} animate={{ y: 1800 }} transition={{ delay: s(AT.gust + 0.55), duration: s(1), ease: FALL }}>
        {['tree-edge', 'tree-wood'].map((name) => BRANCHES.map((d, i) => (
          <motion.path key={name + d} d={d} className={name} strokeWidth={(i ? 15 : 34) + (name === 'tree-edge' ? 6 : 0)}
            initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }}
            transition={{ delay: s(i ? 0.5 + i * 0.05 : 0.05), duration: s(0.6), ease: OUT, opacity: { delay: s(i ? 0.5 + i * 0.05 : 0.05), duration: 0.01 } }} />
        )))}
      </motion.g>
      {LEAVES.slice(NOTES).map((leaf, i) => {
        // 2. These leaves blow away to the right.
        const grown = 0.95 + i * 0.022
        const leaves = AT.gust - 0.15 + (i % 9) * 0.06
        const end = leaves + 1.5
        const times = [0, grown / end, (grown + 0.35) / end, leaves / end, 1]
        return (
          <motion.rect key={i} x="-17" y="-9" width="34" height="18" rx="2" fill={LEAF_COLORS[i % LEAF_COLORS.length]} className="money-movie-leaf"
            initial={{ ...leaf, scale: 0.5, opacity: 0 }}
            animate={{
              x: [leaf.x, leaf.x, leaf.x, leaf.x, leaf.x + 1500], y: [leaf.y, leaf.y, leaf.y, leaf.y, leaf.y - 70 + (i % 5) * 60],
              rotate: [leaf.rotate, leaf.rotate, leaf.rotate, leaf.rotate + 8, leaf.rotate + 360], scale: [0.5, 0.5, 1, 1, 0.9], opacity: [0, 0, 1, 1, 0],
            }}
            transition={{ duration: s(end), times, ease: ['linear', OUT, 'linear', 'easeIn'] }} />
        )
      })}

      {/* 3. The hand slides in from the left, then leaves once the wallet has the notes. */}
      <motion.g initial={{ x: -1500, y: 190 }} animate={{ x: [-1500, 96, 96, -1500], y: 190 }}
        transition={{ delay: s(AT.hand), duration: s(4.2), times: [0, 0.16, 0.86, 1], ease: [OUT, 'linear', 'easeIn'] }}>
        <HandBack />
      </motion.g>

      <motion.g initial={{ y: 1800 }} animate={{ y: 0 }} transition={{ delay: s(AT.wallet), duration: s(0.6), ease: OUT }}>
        <path d="M168 338Q168 322 184 322H416Q432 322 432 338V466H168Z" className="wallet-back" />
      </motion.g>

      {Array.from({ length: NOTES }, (_, i) => {
        // Each note grows as a leaf, swirls into the hand, then jumps into the wallet. The top note goes first.
        const leaf = LEAVES[i]
        const [handX, handY] = inHand(i)
        const grown = 0.9 + i * 0.03
        const leaves = AT.gust + i * 0.13
        const caught = leaves + 0.9
        const jumps = AT.drop + (NOTES - 1 - i) * 0.1
        const end = jumps + 0.75
        const side = i % 2 ? 1 : -1
        const times = [0, grown, grown + 0.4, leaves, leaves + 0.45, caught, jumps, jumps + 0.38, end].map((at) => at / end)
        return (
          <motion.g key={i} initial={{ x: leaf.x, y: leaf.y, rotate: leaf.rotate, scale: 0.12, opacity: 0 }}
            animate={{
              x: [leaf.x, leaf.x, leaf.x, leaf.x, 300 + side * 190, handX, handX, WALLET[0], WALLET[0]],
              y: [leaf.y, leaf.y, leaf.y, leaf.y, 120 + (i % 4) * 22, handY, handY, 210, WALLET[1] + 34],
              rotate: [leaf.rotate, leaf.rotate, leaf.rotate, leaf.rotate + 10, side * 190, -7 + ((i * 37) % 9) - 4, -7, 0, 0],
              scale: [0.12, 0.12, 0.27, 0.27, 0.62, 1, 1, 1, 0.96],
              opacity: [0, 0, 1, 1, 1, 1, 1, 1, 1],
            }}
            transition={{ duration: s(end), times, ease: ['linear', OUT, 'linear', 'easeOut', FALL, 'linear', 'easeOut', 'easeIn'] }}>
            <Note />
          </motion.g>
        )
      })}

      {/* The thumb moves with the hand and closes over the notes. */}
      <motion.g initial={{ x: -1500, y: 190 }} animate={{ x: [-1500, 96, 96, -1500], y: 190 }}
        transition={{ delay: s(AT.hand), duration: s(4.2), times: [0, 0.16, 0.86, 1], ease: [OUT, 'linear', 'easeIn'] }}>
        <motion.g initial={{ rotate: -18 }} animate={{ rotate: [-18, 0, 0, -18] }} style={{ originX: 0, originY: 1 }}
          transition={{ delay: s(AT.grip - 0.15), duration: s(1), times: [0, 0.25, 0.7, 1], ease: OUT }}>
          <HandThumb />
        </motion.g>
      </motion.g>

      {/* 4. The front of the wallet hides the notes as they go in. */}
      <motion.g initial={{ y: 1800 }} animate={{ y: [1800, 0, 0, 9, 0] }}
        transition={{ delay: s(AT.wallet), duration: s(2.5), times: [0, 0.24, 0.82, 0.88, 1], ease: OUT }}>
        <path d="M160 362H440V456Q440 476 420 476H180Q160 476 160 456Z" className="wallet-front" />
        <path d="M174 376H426M174 462H426" className="wallet-stitch" />
        {/* 5. The flap folds down and closes. */}
        <motion.path d="M160 362V340Q160 322 180 322H420Q440 322 440 340V362L300 424Z" className="wallet-flap"
          initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: 1 }} style={{ originX: 0.5, originY: 0 }}
          transition={{ delay: s(AT.close), duration: s(0.32), ease: FALL, opacity: { delay: s(AT.close), duration: 0.01 } }} />
        <motion.circle cx="300" cy="402" r="13" className="wallet-clasp" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: [0.5, 1.35, 1], opacity: 1 }}
          transition={{ delay: s(AT.close + 0.28), duration: s(0.4), ease: OUT }} />
      </motion.g>
      <g transform="translate(300 350)">
        {BITS.map((bit, i) => (
          <motion.rect key={i} x="-9" y="-5" width="18" height="10" rx="1.5" fill={LEAF_COLORS[i % LEAF_COLORS.length]} className="money-movie-leaf"
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0 }}
            animate={{ x: [0, 0, bit.x, bit.x * 1.12], y: [0, 0, bit.y, bit.y + 150], rotate: [0, 0, bit.rotate, bit.rotate * 1.6], opacity: [0, 1, 1, 0] }}
            transition={{ delay: s(AT.close + 0.3), duration: 1.7, times: [0, 0.01, 0.35, 1], ease: ['linear', OUT, 'easeIn'] }} />
        ))}
      </g>
    </svg>
  )
}

/** The finished scene, for people who prefer less motion. */
function StillWallet() {
  return (
    <svg viewBox="0 0 600 480" className="money-movie" aria-hidden>
      {ROSETTE.map((d) => <path key={d} d={d} className="money-movie-lines" opacity=".5" />)}
      <path d="M160 340Q160 322 180 322H420Q440 322 440 340V456Q440 476 420 476H180Q160 476 160 456Z" className="wallet-front" />
      <path d="M160 362V340Q160 322 180 322H420Q440 322 440 340V362L300 424Z" className="wallet-flap" />
      <circle cx="300" cy="402" r="13" className="wallet-clasp" />
      <g transform="translate(300 262) rotate(-5)"><Note /></g>
    </svg>
  )
}

const LINES = ['It never grows on trees…', '…but practice money? Catch!', 'Straight into your wallet.']

/**
 * Shown after someone signs up or logs in. It opens their account by itself, and they can skip it at any time.
 * New accounts show the starting money. For existing accounts, "cash" is their real practice balance,
 * or null if it has not loaded, so it never looks like another deposit.
 */
export function MoneyArrives({ signup, cash, onDone }: { signup: boolean; cash: number | null; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const still = useReducedMotion() ?? false
  const speed = signup ? 1 : LOGIN_SPEED
  const [line, setLine] = useState(0)
  const [landed, setLanded] = useState(still)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone }, [onDone])

  useEffect(() => {
    const element = dialog.current
    // showModal keeps keyboard focus inside, and Esc closes it.
    if (element && !element.open) element.showModal()
    const later = (seconds: number, run: () => void) => window.setTimeout(run, seconds * 1000)
    // Without the movie, people only need time to read the amount.
    const timers = still ? [later(4, () => done.current())] : [
      later(AT.hand * speed, () => setLine(1)),
      later(AT.wallet * speed, () => setLine(2)),
      // Start counting when the wallet closes, or the count would finish before anyone saw it.
      later(AT.total * speed, () => setLanded(true)),
      later(AT.end * speed, () => done.current()),
    ]
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [speed, still])

  return (
    <dialog ref={dialog} className="money-arrives" aria-label={signup ? 'Account created' : 'Logged in'} onCancel={(event) => { event.preventDefault(); onDone() }}>
      <motion.div className="money-arrives-paper" initial={{ backgroundColor: still ? '#35b4f0' : '#dfe650' }}
        animate={{ backgroundColor: still ? '#35b4f0' : ['#dfe650', '#dfe650', '#f4b48f', '#c5aaf2', '#c5aaf2', '#f6b36b', '#ffc91f', '#ffc91f', '#8fd0a8', '#35b4f0'] }}
        transition={{ duration: AT.total * speed, times: still ? undefined : [0, 0.25, 0.31, 0.38, 0.5, 0.56, 0.63, 0.82, 0.9, 1], ease: 'linear' }} />

      <div className="money-arrives-scene">{still ? <StillWallet /> : <Movie speed={speed} />}</div>

      <div className="money-arrives-words">
        <AnimatePresence mode="wait" initial={false}>
          {landed ? (
            <motion.div key="wallet" role="status" className="money-arrives-wallet" initial={still ? false : { opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.4, ease: OUT }}>
              <h2>{signup ? 'Practice money added' : 'Welcome back, boss.'}</h2>
              {cash === null
                ? <p>Your practice wallet is open.</p>
                : <>
                  <p className="money-arrives-amount">
                    {/* Screen readers get the final amount, not every number in the count. */}
                    <span className="sr-only">₹{cash.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                    <span aria-hidden>₹<CountUp key={cash} value={cash} digits={0} /></span>
                  </p>
                  <p>{signup ? 'in your practice wallet, plus $10,000 for US stocks. None of it is real money.' : 'cash in your practice wallet. None of it is real money.'}</p>
                </>}
            </motion.div>
          ) : (
            <motion.p key={line} aria-hidden className="money-arrives-line" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.22, ease: OUT }}>{LINES[line]}</motion.p>
          )}
        </AnimatePresence>
      </div>

      <button type="button" autoFocus onClick={onDone} className="landing-primary">
        {landed ? <>{signup ? 'Start practising' : 'Open my account'} <ArrowRight size={17} aria-hidden /></> : 'Skip'}
      </button>
    </dialog>
  )
}
