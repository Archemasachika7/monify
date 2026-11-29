import CodeMirror from '@uiw/react-codemirror'
import { javascript } from '@codemirror/lang-javascript'
import { useEffect, useState } from 'react'

const isDark = () => document.documentElement.dataset.theme === 'dark'

export default function CodeEditor({ value, onChange, readOnly }: { value: string; onChange: (v: string) => void; readOnly?: boolean }) {
  const [dark, setDark] = useState(isDark)
  useEffect(() => {
    const f = () => setDark(isDark())
    window.addEventListener('themechange', f)
    return () => window.removeEventListener('themechange', f)
  }, [])
  return (
    <CodeMirror value={value} onChange={onChange} readOnly={readOnly} height="380px" theme={dark ? 'dark' : 'light'}
      extensions={[javascript()]} basicSetup={{ foldGutter: false }} className="text-[13px]" aria-label="Strategy code" />
  )
}
