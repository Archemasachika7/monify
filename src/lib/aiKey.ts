// The user's own AI key for "Ask about this". It stays on this device (localStorage). The server passes it on
// for one request to the provider the user picked and never saves or logs it. No key means no AI.
export interface AiKey { provider: string; model: string; key: string }

export const AI_PROVIDERS: Record<string, { label: string; model: string; free: boolean; keys: string }> = {
  groq: { label: 'Groq', model: 'llama-3.3-70b-versatile', free: true, keys: 'https://console.groq.com/keys' },
  gemini: { label: 'Google Gemini', model: 'gemini-2.5-flash', free: true, keys: 'https://aistudio.google.com/apikey' },
  openrouter: { label: 'OpenRouter', model: 'meta-llama/llama-3.3-70b-instruct:free', free: true, keys: 'https://openrouter.ai/keys' },
  anthropic: { label: 'Claude (Anthropic)', model: 'claude-haiku-5-5', free: false, keys: 'https://console.anthropic.com/settings/keys' },
  openai: { label: 'OpenAI', model: 'gpt-4o-mini', free: false, keys: 'https://platform.openai.com/api-keys' },
}

const STORE = 'monify:ai-key'

export function loadAiKey(): AiKey | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? 'null') as AiKey | null
    return v && AI_PROVIDERS[v.provider] && v.key && v.model ? v : null
  } catch { return null }
}
export function saveAiKey(v: AiKey | null) {
  try { if (v) localStorage.setItem(STORE, JSON.stringify(v)); else localStorage.removeItem(STORE) } catch { /* ignore */ }
}
