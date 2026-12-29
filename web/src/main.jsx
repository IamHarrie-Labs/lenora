import '@fontsource-variable/plus-jakarta-sans/wght.css'
import './style.css'
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check } from './Check.jsx'
import Home from './Home.jsx'
import { Docs } from './Docs.jsx'
import { Menu } from './Menu.jsx'
import { Missing, Proof, Security } from './Pages.jsx'
import { isTest } from './network.js'
import { enterApp } from './theme.js'
import { Try } from './Try.jsx'
import { Mark } from './ui.jsx'

const App = lazy(() => import('./App.jsx'))

const PAGES = {
  '/': [Home, 'Lenora: borrow without letting go'],
  '/proof': [Proof, 'Proof · Lenora'],
  // Taking shares back needs the test fund's stand-in issuer.
  ...(isTest && { '/try': [Try, 'Take the shares back · Lenora'] }),
  '/check': [Check, 'What your wallet could borrow · Lenora'],
  '/docs': [Docs, 'Docs · Lenora'],
  '/security': [Security, 'Security · Lenora'],
  '/safety': [Security, 'Security · Lenora'],
}
const APP = {
  '/app': 'Portfolio',
  '/app/lend': 'Lend',
  '/app/buy': 'Buy',
  '/app/back': 'Buy',
  '/app/activity': 'Activity',
  '/app/profile': 'Profile',
}
const here = () => location.pathname.replace(/\/+$/, '') || '/'

function Site({ path, children }) {
  return (
    <>
      <header className="top">
        <a href="/" aria-label="Lenora home">
          <Mark />
        </a>
        <Menu
          label="Main"
          path={path}
          items={[
            ['/', 'Home', 'home'],
            ...(isTest ? [['/try', 'Try it', 'take']] : []),
            ['/proof', 'Proof', 'proof'],
            ['/docs', 'Docs', 'docs'],
          ]}
        />
        <a className="button" href="/app">
          Open app
        </a>
      </header>
      {children}
      <footer>
        <Mark dark height={40} />
        <nav aria-label="Footer">
          {isTest && <a href="/try">Take the shares back</a>}
          <a href="/check">Check a wallet</a>
          <a href="/proof">Proof</a>
          <a href="/security">Security</a>
          <a href="/docs">Docs</a>
          <a href="/app">Open app</a>
        </nav>
        <p>Borrow without letting go.</p>
      </footer>
    </>
  )
}

function Root() {
  const [path, setPath] = useState(here)
  useEffect(() => {
    const go = (e) => {
      const a = e.target.closest?.('a')
      if (
        !a ||
        e.defaultPrevented ||
        e.button ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        a.target ||
        a.origin !== location.origin
      )
        return
      const to = a.pathname.replace(/\/+$/, '') || '/'
      if (to === here() && a.hash) return
      e.preventDefault()
      history.pushState(null, '', a.pathname + a.hash)
      setPath(to)
      requestAnimationFrame(() => {
        const t = a.hash && document.getElementById(a.hash.slice(1))
        t ? t.scrollIntoView() : scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    const back = () => setPath(here())
    addEventListener('click', go)
    addEventListener('popstate', back)
    return () => {
      removeEventListener('click', go)
      removeEventListener('popstate', back)
    }
  }, [])
  const app = APP[path],
    [Page, title] = PAGES[path] ?? [Missing, 'Not found · Lenora']
  useLayoutEffect(() => enterApp(Boolean(app)), [app])
  useEffect(() => {
    document.title = app ? `${app} · Lenora` : title
  }, [app, title])
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {app ? (
        <Suspense fallback={<div className="loading full" />}>
          <App path={path} />
        </Suspense>
      ) : (
        <Site path={path}>
          {path === '/' ? (
            <main id="main">
              <Home />
            </main>
          ) : (
            <Page />
          )}
        </Site>
      )}
    </>
  )
}

createRoot(document.getElementById('root')).render(<Root />)
