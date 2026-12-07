// Setup steps for AI apps and the terminal. Tokens come from an environment variable or a hidden prompt,
// so they stay out of shell history and project files.
export interface GuideStep { text: string; label?: string; code?: string }
export interface Guide { id: string; label: string; steps: GuideStep[] }

const json = (value: unknown) => JSON.stringify(value, null, 2)

const token: GuideStep = { text: 'Log in to KellyOS, then open the account menu and choose Connect AI. Create a token and copy it. It is shown only once.' }
const setToken: GuideStep[] = [
  {
    text: 'Paste the token when asked. It lasts until you close this terminal. On Mac, Linux or SSH:',
    label: 'Mac, Linux or SSH (bash or zsh)',
    code: "printf 'KellyOS token: '; read -rs MONIFY_TOKEN; export MONIFY_TOKEN; echo",
  },
  {
    text: 'On Windows, use PowerShell instead:',
    label: 'Windows PowerShell',
    code: "$env:MONIFY_TOKEN = [Net.NetworkCredential]::new('', (Read-Host 'KellyOS token' -AsSecureString)).Password",
  },
]

export function guides(origin: string): Guide[] {
  const url = `${origin}/mcp`
  return [
    {
      id: 'claude', label: 'Claude Code', steps: [
        token, ...setToken,
        {
          text: 'Save this as .mcp.json in your project folder. If the file exists, add "monify" to its "mcpServers" section.',
          label: '.mcp.json',
          code: json({ mcpServers: { monify: { type: 'http', url, headers: { Authorization: 'Bearer ${MONIFY_TOKEN}' } } } }),
        },
        { text: 'Start claude in the same terminal and approve the KellyOS server. Type /mcp to check that it is connected.' },
      ],
    },
    {
      id: 'plugin', label: 'Claude plugin', steps: [
        token,
        { text: 'Download the plugin .zip from this site and unzip it. You should get a folder named monify. Open a terminal in the folder that contains it.' },
        { text: 'Set the KellyOS address. On Mac, Linux or SSH:', label: 'Mac, Linux or SSH (bash or zsh)', code: `export MONIFY_URL=${origin}` },
        { text: 'On Windows, use PowerShell instead:', label: 'Windows PowerShell', code: `$env:MONIFY_URL = '${origin}'` },
        ...setToken,
        { text: 'Start Claude Code with the plugin. Type /mcp to check that KellyOS is connected.', label: 'Terminal', code: 'claude --plugin-dir ./monify' },
      ],
    },
    {
      id: 'codex', label: 'Codex', steps: [
        token, ...setToken,
        { text: 'Add KellyOS. Codex saves the name of the variable, not the token.', label: 'Terminal', code: `codex mcp add monify --url ${url} --bearer-token-env-var MONIFY_TOKEN` },
        { text: 'Start codex in the same terminal. Type /mcp to check that it is connected.' },
      ],
    },
    {
      id: 'gemini', label: 'Gemini CLI', steps: [
        token, ...setToken,
        {
          text: 'Add this to ~/.gemini/settings.json. If "mcpServers" is already there, add "monify" inside it.',
          label: 'settings.json',
          code: json({ mcpServers: { monify: { httpUrl: url, headers: { Authorization: 'Bearer $MONIFY_TOKEN' } } } }),
        },
        { text: 'Start gemini in the same terminal. Type /mcp to check that it is connected.' },
      ],
    },
    {
      id: 'cursor', label: 'Cursor', steps: [
        token,
        { text: 'Set MONIFY_TOKEN as an environment variable on your computer, then restart Cursor so it can read it.' },
        {
          text: 'Add this to ~/.cursor/mcp.json. If "mcpServers" is already there, add "monify" inside it.',
          label: 'mcp.json',
          code: json({ mcpServers: { monify: { url, headers: { Authorization: 'Bearer ${env:MONIFY_TOKEN}' } } } }),
        },
        { text: 'Open Cursor’s MCP settings and check that KellyOS is connected.' },
      ],
    },
    {
      id: 'vscode', label: 'VS Code', steps: [
        token,
        {
          text: 'Save this as .vscode/mcp.json. If the file exists, add these entries to its "inputs" and "servers" sections.',
          label: '.vscode/mcp.json',
          code: json({
            inputs: [{ type: 'promptString', id: 'monify-token', description: 'KellyOS token', password: true }],
            servers: { monify: { type: 'http', url, headers: { Authorization: 'Bearer ${input:monify-token}' } } },
          }),
        },
        { text: 'Start the KellyOS server from that file, and paste your token when VS Code asks.' },
      ],
    },
    {
      id: 'terminal', label: 'Terminal and SSH', steps: [
        { ...token, text: `${token.text} You also need Node.js 20 or newer. To use SSH, connect to your server first and run these steps there.` },
        {
          text: 'Download the KellyOS command. You can read the file before you run it. On Mac, Linux or SSH:',
          label: 'Mac, Linux or SSH (bash or zsh)',
          code: `curl -fsSL ${origin}/cli/monify.mjs -o monify.mjs\nexport MONIFY_URL=${origin}`,
        },
        {
          text: 'On Windows, use PowerShell instead:',
          label: 'Windows PowerShell',
          code: `curl.exe -fsSL ${origin}/cli/monify.mjs -o monify.mjs\n$env:MONIFY_URL = '${origin}'`,
        },
        ...setToken,
        { text: 'Try it:', label: 'Terminal', code: 'node monify.mjs analyze RELIANCE.NS\nnode monify.mjs help' },
      ],
    },
    {
      id: 'other', label: 'Other AI apps', steps: [
        token,
        { text: 'Choose an app that supports MCP over Streamable HTTP and lets you set a bearer token. Enter this address:', label: 'Server address', code: url },
        { text: 'Set the Authorization header to Bearer, a space, then your token. Use the app’s secret storage if it has one.' },
        { text: 'Apps that only support OAuth sign-in cannot connect yet. These may include web chat apps. An AI model needs an app like this to use KellyOS.' },
      ],
    },
  ]
}
