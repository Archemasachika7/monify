import { createServer } from 'node:http'
import { writeFileSync } from 'node:fs'

const page = `<!doctype html><html><head><title>Monify Rust test</title></head><body>
<script>
window.addEventListener('load', async () => {
  try {
    const native = window.Capacitor.Plugins.MonifyQuant
    const returns = Array.from({ length: 256 }, (_, i) => 0.01 * Math.sin(i))
    const result = await native.scenarios({ returns, horizon: 21, keepDrift: false })
    if (result.horizon !== 21 || result.paths !== 4000 || !result.bands.length ||
        !result.bands.every(b => Number.isFinite(b.p50) && b.p5 <= b.p50 && b.p50 <= b.p95)) throw Error('Invalid percentile output')
    await fetch('/pass', { method: 'POST' })
  } catch (error) { await fetch('/fail', { method: 'POST', body: String(error) }) }
})
</script></body></html>`
createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/pass') writeFileSync('android-smoke-pass', '4000 Rust paths, horizon 21')
  if (req.method === 'POST' && req.url === '/fail') {
    let error = ''
    for await (const chunk of req) error += chunk
    writeFileSync('android-smoke-fail', error.slice(0, 512))
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(page)
}).listen(8793, '127.0.0.1')
