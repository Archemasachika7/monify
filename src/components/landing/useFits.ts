import { useEffect, useState, useSyncExternalStore } from 'react'

export function useMedia(query: string) {
  return useSyncExternalStore((changed) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, () => window.matchMedia(query).matches)
}

function fits(wide: number, narrow: number) {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return window.innerHeight >= (window.innerWidth >= 64 * rem ? wide : narrow) * rem
}

/** Is the window tall enough? Heights are in rem. Wide and narrow layouts need different amounts of room. */
export function useFits(wide: number, narrow: number) {
  const [room, setRoom] = useState(() => fits(wide, narrow))
  useEffect(() => {
    let width = window.innerWidth
    const check = () => {
      // A phone's address bar changes only the height. Ignore that, or the page would change while scrolling.
      if (window.innerWidth === width && window.matchMedia('(pointer: coarse)').matches) return
      width = window.innerWidth
      setRoom(fits(wide, narrow))
    }
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [wide, narrow])
  return room
}
