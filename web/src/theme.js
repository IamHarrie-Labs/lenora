// Light or dark for the app. The rest of the site is always light.
// index.html makes the same choice before the first paint, so nothing flashes.
import { useSyncExternalStore } from 'react'

const KEY = 'lenora.look'
const night = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set()
let inApp = false

const saved = () => {
  try {
    const look = localStorage.getItem(KEY)
    return look === 'light' || look === 'dark' ? look : 'auto'
  } catch {
    return 'auto'
  }
}
let chosen = saved()

const look = () => (inApp && (chosen === 'dark' || (chosen === 'auto' && night.matches)) ? 'dark' : 'light')

function paint() {
  const now = look()
  document.documentElement.dataset.look = now
  document
    .querySelector('meta[name=theme-color]')
    ?.setAttribute('content', !inApp ? '#e7ebed' : now === 'dark' ? '#140a1e' : '#f5f5f6')
  listeners.forEach((tell) => tell())
}
night.addEventListener('change', paint)
// Another tab may have changed it.
addEventListener('storage', (e) => {
  if (e.key === KEY || e.key === null) {
    chosen = saved()
    paint()
  }
})

/** Say whether the app is on screen. */
export function enterApp(yes) {
  inApp = yes
  paint()
}

export function choose(next) {
  chosen = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Without storage the choice lasts until the page closes.
  }
  paint()
}

const listen = (tell) => {
  listeners.add(tell)
  return () => listeners.delete(tell)
}
export const useDark = () => useSyncExternalStore(listen, look) === 'dark'
export const useChoice = () => useSyncExternalStore(listen, () => chosen)
