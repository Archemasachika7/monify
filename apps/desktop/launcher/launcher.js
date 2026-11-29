const statusText = document.querySelector('#status')
const help = document.querySelector('#help')
const retry = document.querySelector('#retry')

async function open() {
  retry.disabled = true
  statusText.textContent = 'Looking for Monify on this PC…'
  try {
    await window.__TAURI__.core.invoke('open_monify')
    statusText.textContent = 'Opening Monify…'
  } catch (error) {
    statusText.textContent = typeof error === 'string' ? error : 'Monify could not be opened.'
    help.hidden = false
  } finally {
    retry.disabled = false
  }
}

retry.addEventListener('click', open)
open()
