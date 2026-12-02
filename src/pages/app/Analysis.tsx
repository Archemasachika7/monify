import { Dashboard } from '../Dashboard'

// Market-structure checks: HFT / dealer footprints + retail-winner setups from the market-structure-edge skill.
export function Analysis() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="page-title">Market-structure analysis</h1>
        <p className="text-sm text-muted">Checks for big-player footprints and winning setups, ending in a plain verdict and a sized plan. Add your own report.json from the skill, or explore the demos.</p>
      </div>
      <Dashboard />
    </div>
  )
}
