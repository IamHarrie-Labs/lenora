// Turns ledger amounts and times into words, and typed amounts back into units.
import { ONE } from './money.js'

const format = (n, min, max) =>
  n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })
export const usd = (raw) => `$${format(Number(raw) / Number(ONE), 2, 2)}`
export const units = (raw) => format(Number(raw) / Number(ONE), 0, 2)
export const percent = (bps) => `${format(Number(bps) / 100, 0, 2)}%`
export const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`
export const day = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const clockTime = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** Today, Yesterday, or the date. */
export function dayName(ms, now = Date.now()) {
  const same = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()
  return same(ms, now) ? 'Today' : same(ms, now - 86_400_000) ? 'Yesterday' : day(ms)
}
export const dayTime = (ms) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Turn what someone typed into raw units, or null if it isn't an amount. */
export function parse(text) {
  const clean = String(text).replaceAll(',', '').trim()
  if (!/^\d{1,12}(\.\d{0,7})?$/.test(clean)) return null
  const [whole, part = ''] = clean.split('.')
  return BigInt(whole) * ONE + BigInt(part.padEnd(7, '0'))
}
export const plain = (raw) => {
  const part = String(raw % ONE)
    .padStart(7, '0')
    .replace(/0+$/, '')
  return `${raw / ONE}${part && `.${part}`}`
}

/** A tidy fraction of an amount, cut to whole units when there is more than one. */
export const part = (raw, n) => (n === 1n || raw / n < ONE ? raw / n : (raw / n / ONE) * ONE)

/** The same, to the cent, for paying a share of a debt. */
export const partInCents = (raw, n) => (n === 1n ? raw : (raw / n / 100_000n) * 100_000n)

export function term(secs) {
  const s = Number(secs)
  if (s >= 86_400) return `${format(s / 86_400, 0, 1)} ${s === 86_400 ? 'day' : 'days'}`
  if (s >= 3_600) return `${format(s / 3_600, 0, 1)} ${s === 3_600 ? 'hour' : 'hours'}`
  return `${format(s / 60, 0, 1)} minutes`
}

export function until(ms, now) {
  const s = Math.max(0, Math.round((ms - now) / 1000))
  if (s >= 86_400) return `${Math.floor(s / 86_400)} d ${Math.floor((s % 86_400) / 3_600)} h`
  if (s >= 3_600) return `${Math.floor(s / 3_600)} h ${Math.floor((s % 3_600) / 60)} min`
  if (s >= 60) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
  return `${s} s`
}
