import { useEffect, useRef, useState } from 'react'
import { txUrl } from './chain.js'
import { ONE } from './lenora.js'

export const FUND = 'shares'

const SHAPES = {
  out: 'M8 4H4v12h12v-4M11 4h5v5M16 4l-7 7',
  copy: 'M7 7h9v9H7ZM4 13V4h9',
  check: 'M4 10.500l4 4 8-9',
  leave: 'M8 4H4v12h4M9 10h8M13.500 6.500 17 10l-3.500 3.500',
  help: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM7.900 8a2.100 2.100 0 1 1 3.200 1.800c-.700.400-1.100.800-1.100 1.600M10 13.700v.1',
  plus: 'M10 4v12M4 10h12',
  down: 'M5 7.500l5 5 5-5',
  close: 'M5 5l10 10M15 5 5 15',
  edit: 'M4 16l.700-3.200L13 4.500l2.500 2.500-8.300 8.300Z',
  person: 'M10 10a3.200 3.200 0 1 0 0-6.400A3.200 3.200 0 0 0 10 10ZM4 16.500c.500-3 2.900-4.300 6-4.300s5.500 1.300 6 4.300',
  settings: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  network: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM3 10h14M10 3c2.500 2 3 4.500 3 7s-.500 5-3 7c-2.500-2-3-4.500-3-7s.500-5 3-7Z',
  shell: 'M10 16.200C6 15.400 3 11.800 3 7.600 5 4.900 7.300 3.600 10 3.600s5 1.300 7 4c0 4.200-3 7.800-7 8.600ZM10 16.200V3.600M10 16.200 5.800 5M10 16.200 14.200 5',
  proof: 'M3 5h14M3 5v10.500h14V5M6 8.500l2 2 3.500-3.500M6 13h8',
  docs: 'M10 5.500C8.500 4.200 6 3.900 3 4v11c3-.1 5.500.200 7 1.500 1.500-1.300 4-1.600 7-1.500V4c-3-.1-5.500.200-7 1.500ZM10 5.500v11',
}
export const Icon = ({ name, size = 18 }) => <svg className="icon" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"><path d={SHAPES[name]} /></svg>

/** Copies text, then shows a tick for a moment. */
export function Copy({ text, label }) {
  const [done, setDone] = useState(false)
  useEffect(() => { if (done) { const t = setTimeout(setDone, 1600, false); return () => clearTimeout(t) } }, [done])
  return <button type="button" className="icon-button" aria-label={done ? 'Copied' : label} title={done ? 'Copied' : label} onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true), () => {})}><Icon name={done ? 'check' : 'copy'} /></button>
}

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

/** A tidy fraction of an amount, cut to whole units when there is more than one. */
export const part = (raw, n) => (n === 1n || raw / n < ONE ? raw / n : ((raw / n) / ONE) * ONE)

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

/** An icon, or words if given. `test` links to testnet whatever this copy runs on, for the recorded comparison. */
export const TxLink = ({ hash, test, children }) => (
  <a className={children ? undefined : 'icon-button'} href={test ? `https://stellar.expert/explorer/testnet/tx/${hash}` : txUrl(hash)} target="_blank" rel="noreferrer"
    {...(!children && { 'aria-label': 'View transaction', title: 'View transaction' })}>{children ?? <Icon name="out" />}</a>
)

/** `whole` is everything they could enter, which adds quick 25%, 50% and Max buttons. */
export function Field({ label, unit, value, onChange, hint, error, whole = 0n, onMax, id }) {
  return (
    <div className="field">
      <div className="field-top"><label htmlFor={id}>{label}</label>
        {whole > 0n && <div className="parts">{[[4n, '25%'], [2n, '50%'], [1n, 'Max']].map(([n, name]) => <button key={name} type="button" aria-label={`${name} of what you have`} onClick={() => onChange(plain(part(whole, n)))}>{name}</button>)}</div>}</div>
      <div className={error ? 'box wrong' : 'box'}>
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off"
          placeholder="0" aria-invalid={Boolean(error)} aria-describedby={`${id}-note`} />
        <span>{unit}</span>
        {onMax && <button type="button" className="max" onClick={onMax}>Max</button>}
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
