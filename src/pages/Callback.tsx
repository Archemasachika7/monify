// Angel One SmartAPI redirect target. The skill logs in with PIN + TOTP and never needs this,
// but if Angel ever redirects here with tokens in the URL we wipe them from the address bar
// and history at once, never render, store or send them anywhere.
import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'

function scrub(): boolean {
  const had = window.location.search.length > 1 || window.location.hash.length > 1
  if (had) window.history.replaceState(null, '', '/callback')
  return had
}

export function Callback() {
  const [hadParams] = useState(scrub)
  return (
    <div className="mx-auto grid min-h-[70dvh] max-w-md place-items-center px-4">
      <div className="text-center">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', bounce: 0.35, duration: 0.4 }} className="mx-auto w-fit text-up">
          <CheckCircle2 size={44} strokeWidth={1.5} />
        </motion.div>
        <h1 className="mt-5 text-xl font-semibold">Angel One redirect received</h1>
        <p className="mt-2 text-sm text-muted">
          {hadParams
            ? 'Any login parameters were cleared from this page right away. Nothing was saved or sent.'
            : 'This is the redirect address for the KellyOS SmartAPI app. Nothing to do here.'}
        </p>
        <p className="mt-2 text-sm text-muted">You can close this tab.</p>
        <Link to="/dashboard" className="mt-6 inline-block text-sm font-medium text-accent hover:underline">Go to stocks</Link>
      </div>
    </div>
  )
}
