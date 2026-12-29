import { useEffect, useRef, useState } from 'react'
import { txUrl } from './chain.js'
import { part, plain, usd } from './format.js'

export * from './format.js'

const SHAPES = {
  out: 'M8 4H4v12h12v-4M11 4h5v5M16 4l-7 7',
  copy: 'M7 7h9v9H7ZM4 13V4h9',
  check: 'M4 10.500l4 4 8-9',
  leave: 'M8 4H4v12h4M9 10h8M13.500 6.500 17 10l-3.500 3.500',
  help: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM7.900 8a2.100 2.100 0 1 1 3.200 1.800c-.700.400-1.100.800-1.100 1.600M10 13.700v.1',
  plus: 'M10 4v12M4 10h12',
  down: 'M5 7.500l5 5 5-5',
  close: 'M5 5l10 10M15 5 5 15',
  calendar: 'M4 5h12v11H4ZM4 8.500h12M7 3v3.500M13 3v3.500',
  edit: 'M4 16l.700-3.200L13 4.500l2.500 2.500-8.300 8.300Z',
  person:
    'M10 10a3.200 3.200 0 1 0 0-6.400A3.200 3.200 0 0 0 10 10ZM4 16.500c.500-3 2.900-4.300 6-4.300s5.500 1.300 6 4.300',
  settings: 'M3 6h8M15 6h2M3 14h2M9 14h8M13 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  network:
    'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM3 10h14M10 3c2.500 2 3 4.500 3 7s-.500 5-3 7c-2.500-2-3-4.500-3-7s.500-5 3-7Z',
  shell:
    'M10 16.200C6 15.400 3 11.800 3 7.600 5 4.900 7.300 3.600 10 3.600s5 1.300 7 4c0 4.200-3 7.800-7 8.600ZM10 16.200V3.600M10 16.200 5.800 5M10 16.200 14.200 5',
  bonds: 'M3 8l7-4.500L17 8ZM5 8v6M8.300 8v6M11.700 8v6M15 8v6M3 16.500h14',
  growth: 'M3 16.500h14M4 12.500l4-4 3 3 5-6M12 5.500h4v4',
  proof: 'M3 5h14M3 5v10.500h14V5M6 8.500l2 2 3.500-3.500M6 13h8',
  lend: 'M10 16V4M5.500 8.500 10 4l4.500 4.500',
  buy: 'M4 6.500h12l-1 9.500H5ZM7 6.500a3 3 0 0 1 6 0',
  activity: 'M10 3.500a6.500 6.500 0 1 0 6.500 6.500M10 6.500V10l2.500 1.800M13.500 3.500l3 0 0 3',
  docs: 'M10 5.500C8.500 4.200 6 3.900 3 4v11c3-.1 5.500.200 7 1.500 1.500-1.300 4-1.600 7-1.500V4c-3-.1-5.500.200-7 1.500ZM10 5.500v11',
}
export const Icon = ({ name, size = 18 }) => (
  <svg className="icon" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
    <path d={SHAPES[name]} />
  </svg>
)

/** Copies text, then shows a tick for a moment. */
export function Copy({ text, label }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (done) {
      const t = setTimeout(setDone, 1600, false)
      return () => clearTimeout(t)
    }
  }, [done])
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={done ? 'Copied' : label}
      title={done ? 'Copied' : label}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setDone(true),
          () => {},
        )
      }
    >
      <Icon name={done ? 'check' : 'copy'} />
    </button>
  )
}

export function useNow(every = 1000) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), every)
    return () => clearInterval(t)
  }, [every])
  return now
}

const RIBS = 25
const SWEEP = 164

/** The shell as a gauge: each rib is a slice of the fund, coral when locked. */
export function Fan({ locked = 0, total = 0, preview = 0, label, children }) {
  const share = (n) => (total > 0 ? Math.round((n / total) * RIBS) : 0)
  const on = locked > 0 ? Math.max(1, share(locked)) : 0
  const next = preview > 0 ? Math.max(on + 1, share(locked + preview)) : on
  const step = SWEEP / RIBS,
    half = (step * 0.39 * Math.PI) / 180
  const ribs = Array.from({ length: RIBS }, (_, i) => {
    const across = (i - (RIBS - 1) / 2) / ((RIBS - 1) / 2)
    const from = 82,
      to = 218 - 34 * across * across
    const a = to * Math.tan(half),
      b = from * Math.tan(half)
    const d = `M${-b} ${-from}L${-a} ${-to}A${a} ${a} 0 0 1 ${a} ${-to}L${b} ${-from}Z`
    const state = i < on ? 'on' : i < next ? 'next' : ''
    return (
      <path
        key={i}
        d={d}
        className={state}
        style={{ '--i': i }}
        transform={`rotate(${(i - (RIBS - 1) / 2) * step})`}
      />
    )
  })
  return (
    <figure className="fan" role="img" aria-label={label}>
      <svg viewBox="-226 -230 452 262" aria-hidden="true">
        {ribs}
      </svg>
      <figcaption>{children}</figcaption>
    </figure>
  )
}

export function Mark({ dark = false, height = 34 }) {
  return (
    <img
      src={dark ? '/logo-dark.svg' : '/logo.svg'}
      alt="Lenora"
      height={height}
      width={Math.round(height * 3.632)}
    />
  )
}

/** An icon, or words if given. `test` links to testnet whatever this copy runs on, for the recorded comparison. */
export const TxLink = ({ hash, test, children }) => (
  <a
    className={children ? undefined : 'icon-button'}
    href={test ? `https://stellar.expert/explorer/testnet/tx/${hash}` : txUrl(hash)}
    target="_blank"
    rel="noreferrer"
    {...(!children && { 'aria-label': 'View transaction', title: 'View transaction' })}
  >
    {children ?? <Icon name="out" />}
  </a>
)

/** `whole` is everything they could enter, which adds quick 25%, 50% and Max buttons. */
export function Field({ label, unit, value, onChange, hint, error, whole = 0n, split = part, onMax, id }) {
  return (
    <div className="field">
      <div className="field-top">
        <label htmlFor={id}>{label}</label>
        {onMax && (
          <div className="parts">
            <button type="button" aria-label="The most you can borrow" onClick={onMax}>
              Max
            </button>
          </div>
        )}
        {whole > 0n && (
          <div className="parts">
            {[
              [4n, '25%'],
              [2n, '50%'],
              [1n, 'Max'],
            ].map(([n, name]) => (
              <button
                key={name}
                type="button"
                aria-label={`${name} of what you have`}
                onClick={() => onChange(plain(split(whole, n)))}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={error ? 'box wrong' : 'box'}>
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-note`}
        />
        <span>{unit}</span>
      </div>
      {(error || hint !== undefined) && (
        <p id={`${id}-note`} className={error ? 'note bad' : 'note'}>
          {error || hint}
        </p>
      )}
    </div>
  )
}

/** One choice from a few, side by side, or as a `list` when each needs a line of its own. */
export function Choices({ legend, options, value, onChange, list }) {
  const name = useRef(`c${Math.random().toString(36).slice(2)}`).current
  return (
    <fieldset className={list ? 'choices list' : 'choices'}>
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} className={o.value === value ? 'picked' : ''}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <b>{o.title}</b>
            {o.note && <small>{o.note}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Rows({ items }) {
  return (
    <dl className="rows">
      {items.filter(Boolean).map(([k, v, strong]) => (
        <div key={k} className={strong ? 'strong' : ''}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export const Empty = ({ children }) => <p className="empty">{children}</p>

/** Dollars with quieter cents, for the large figures. */
export function Money({ raw }) {
  const [whole, cents] = usd(raw).split('.')
  return (
    <>
      {whole}
      <span className="cents">.{cents}</span>
    </>
  )
}

/** A few figures in one row, each with an optional note. */
export const Stats = ({ items }) => (
  <dl className="stats">
    {items.filter(Boolean).map(([name, value, note]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
        {note && <dd className="note">{note}</dd>}
      </div>
    ))}
  </dl>
)

const TICKS = 48
/** A loan's whole life as a row of ticks. The dark ones have passed and the coral ones are left. */
export function Clock({ from, to, now }) {
  const gone = Math.min(TICKS, Math.max(0, Math.floor(((now - from) / (to - from)) * TICKS)))
  return (
    <svg className="clock" viewBox={`0 0 ${TICKS * 6 - 3} 16`} preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: TICKS }, (_, i) => (
        <rect key={i} className={i < gone ? '' : 'left'} x={i * 6} width="3" height="16" rx="1" />
      ))}
    </svg>
  )
}
