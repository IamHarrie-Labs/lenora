import { useEffect, useRef, useState } from 'react'
import { txUrl } from './chain.js'
import { ONE } from './lenora.js'
import { isTest } from './network.js'

export const FUND = isTest ? 'tFUND' : 'shares'

const format = (n, min, max) => n.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max })
export const usd = (raw) => `$${format(Number(raw) / Number(ONE), 2, 2)}`
export const units = (raw) => format(Number(raw) / Number(ONE), 0, 2)
export const percent = (bps) => `${format(Number(bps) / 100, 0, 2)}%`
export const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`
export const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export const dayTime = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Turn what someone typed into raw units, or null if it isn't an amount. */
export function parse(text) {
  const clean = String(text).replaceAll(',', '').trim()
  if (!/^\d{1,12}(\.\d{0,7})?$/.test(clean)) return null
  const [whole, part = ''] = clean.split('.')
  return BigInt(whole) * ONE + BigInt(part.padEnd(7, '0'))
}
export const plain = (raw) => {
  const part = String(raw % ONE).padStart(7, '0').replace(/0+$/, '')
  return `${raw / ONE}${part && `.${part}`}`
}

export function term(secs) {
  const s = Number(secs)
  if (s >= 86_400) return `${format(s / 86_400, 0, 1)} ${s === 86_400 ? 'day' : 'days'}`
  if (s >= 3_600) return `${format(s / 3_600, 0, 1)} hours`
  return `${format(s / 60, 0, 1)} minutes`
}

export function until(ms, now) {
  const s = Math.max(0, Math.round((ms - now) / 1000))
  if (s >= 86_400) return `${Math.floor(s / 86_400)} d ${Math.floor((s % 86_400) / 3_600)} h`
  if (s >= 3_600) return `${Math.floor(s / 3_600)} h ${Math.floor((s % 3_600) / 60)} min`
  if (s >= 60) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
  return `${s} s`
}

export function useNow(every = 1000) {
  const [now, set] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t) }, [every])
  return now
}

const RIBS = 25
const SWEEP = 164

/** The shell as a gauge: each rib is a slice of the fund, coral when locked. */
export function Fan({ locked = 0, total = 0, preview = 0, label, children }) {
  const share = (n) => (total > 0 ? Math.round((n / total) * RIBS) : 0)
  const on = locked > 0 ? Math.max(1, share(locked)) : 0
  const next = preview > 0 ? Math.max(on + 1, share(locked + preview)) : on
  const step = SWEEP / RIBS, half = (step * 0.39 * Math.PI) / 180
  const ribs = Array.from({ length: RIBS }, (_, i) => {
    const across = (i - (RIBS - 1) / 2) / ((RIBS - 1) / 2)
    const from = 82, to = 218 - 34 * across * across
    const a = to * Math.tan(half), b = from * Math.tan(half)
    const d = `M${-b} ${-from}L${-a} ${-to}A${a} ${a} 0 0 1 ${a} ${-to}L${b} ${-from}Z`
    const state = i < on ? 'on' : i < next ? 'next' : ''
    return <path key={i} d={d} className={state} style={{ '--i': i }} transform={`rotate(${(i - (RIBS - 1) / 2) * step})`} />
  })
  return (
    <figure className="fan" role="img" aria-label={label}>
      <svg viewBox="-226 -230 452 262" aria-hidden="true">{ribs}</svg>
      <figcaption>{children}</figcaption>
    </figure>
  )
}

export function Mark({ dark = false, height = 34 }) {
  return <img src={dark ? '/logo-dark.svg' : '/logo.svg'} alt="Lenora" height={height} width={Math.round(height * 3.632)} />
}

/** `test` links to testnet whatever this copy runs on, for the recorded comparison. */
export const TxLink = ({ hash, test, children = 'View transaction' }) => <a href={test ? `https://stellar.expert/explorer/testnet/tx/${hash}` : txUrl(hash)} target="_blank" rel="noreferrer">{children}</a>

export function Field({ label, unit, value, onChange, hint, error, max, onMax, id }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={error ? 'box wrong' : 'box'}>
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off"
          placeholder="0" aria-invalid={Boolean(error)} aria-describedby={`${id}-note`} />
        <span>{unit}</span>
        {onMax && <button type="button" className="max" onClick={onMax}>Max{max && <span className="sr"> {max}</span>}</button>}
      </div>
      <p id={`${id}-note`} className={error ? 'note bad' : 'note'}>{error || hint}</p>
    </div>
  )
}

export function Choices({ legend, options, value, onChange }) {
  const name = useRef(`c${Math.random().toString(36).slice(2)}`).current
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      <div>{options.map((o) => (
        <label key={o.value} className={o.value === value ? 'picked' : ''}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <b>{o.title}</b><small>{o.note}</small>
        </label>
      ))}</div>
    </fieldset>
  )
}

export function Rows({ items }) {
  return <dl className="rows">{items.filter(Boolean).map(([k, v, strong]) => <div key={k} className={strong ? 'strong' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}

export function Empty({ title, children }) {
  return <div className="empty"><h3>{title}</h3><p>{children}</p></div>
}
