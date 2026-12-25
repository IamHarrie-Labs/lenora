import '@fontsource-variable/instrument-sans/standard.css'
import './style.css'
import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Home from './Home.jsx'
import { isLive, network } from './network.js'
import { Missing, Proof, Risks } from './Pages.jsx'
import { Mark } from './ui.jsx'

const App = lazy(() => import('./App.jsx'))

const PAGES = { '/': [Home, 'Lenora: borrow without letting go'], '/proof': [Proof, 'Proof · Lenora'], '/risks': [Risks, 'Risks · Lenora'] }
const APP = { '/app': 'Portfolio', '/app/lend': 'Lend', '/app/back': 'Buy', '/app/activity': 'Activity' }
const here = () => location.pathname.replace(/\/+$/, '') || '/'

function Site({ path, children }) {
  return (
    <>
      <header className="top">
        <a href="/" aria-label="Lenora home"><Mark /></a>
        <nav aria-label="Main">
          <a href="/#compare">Compare</a><a href="/#who">Who it’s for</a>
          <a href="/proof" aria-current={path === '/proof' ? 'page' : undefined}>Proof</a><a href="/risks" aria-current={path === '/risks' ? 'page' : undefined}>Risks</a>
        </nav>
        <a className="button" href="/app">Open app</a>
      </header>
      {children}
      <footer>
        <Mark dark height={40} />
        <nav aria-label="Footer"><a href="/app">Portfolio</a><a href="/app/lend">Lend</a><a href="/app/back">Buy</a><a href="/proof">Proof</a><a href="/risks">Risks</a></nav>
        <p>{isLive ? `Runs on Stellar ${network.label}.` : `Not open on Stellar ${network.label} yet.`} Not audited. Lenora is software, not a bank or an adviser.</p>
      </footer>
    </>
  )
}

function Root() {
  const [path, setPath] = useState(here)
  useEffect(() => {
    const go = (e) => {
      const a = e.target.closest?.('a')
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.origin !== location.origin) return
      const to = a.pathname.replace(/\/+$/, '') || '/'
      if (to === here() && a.hash) return
      e.preventDefault()
      history.pushState(null, '', a.pathname + a.hash)
      setPath(to)
      requestAnimationFrame(() => { const t = a.hash && document.getElementById(a.hash.slice(1)); t ? t.scrollIntoView() : scrollTo({ top: 0, behavior: 'instant' }) })
    }
    const back = () => setPath(here())
    addEventListener('click', go); addEventListener('popstate', back)
    return () => { removeEventListener('click', go); removeEventListener('popstate', back) }
  }, [])
  const app = APP[path], [Page, title] = PAGES[path] ?? [Missing, 'Not found · Lenora']
  useEffect(() => { document.title = app ? `${app} · Lenora` : title }, [app, title])
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      {app ? <Suspense fallback={<div className="loading full" />}><App path={path} /></Suspense>
        : <Site path={path}>{path === '/' ? <main id="main"><Home /></main> : <Page />}</Site>}
    </>
  )
}

createRoot(document.getElementById('root')).render(<Root />)
