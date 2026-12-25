import { useLayoutEffect, useRef } from 'react'

const ICONS = {
  home: 'M3.500 9.200 10 3.800l6.500 5.400V16h-4.300v-4.200H7.800V16H3.500Z',
  proof: 'M3 5h14M3 5v10.500h14V5M6 8.500l2 2 3.500-3.500M6 13h8',
  shield: 'M10 2.800 16 5v4.800c0 3.700-2.500 6.200-6 7.500-3.500-1.300-6-3.800-6-7.500V5ZM7.400 9.900l1.900 1.900 3.400-3.700',
  shell: 'M10 16.200C6 15.400 3 11.800 3 7.600 5 4.900 7.300 3.600 10 3.600s5 1.300 7 4c0 4.200-3 7.800-7 8.600ZM10 16.200V3.600M10 16.200 5.800 5M10 16.200 14.200 5',
  lend: 'M10 16V4M5.500 8.500 10 4l4.500 4.500',
  buy: 'M4 6.500h12l-1 9.500H5ZM7 6.500a3 3 0 0 1 6 0',
  activity: 'M10 3.500a6.500 6.500 0 1 0 6.500 6.500M10 6.500V10l2.500 1.800M13.500 3.500l3 0 0 3',
}

/** A pill whose marker slides to the current page. On phones it docks under the thumb. */
export function Menu({ items, path, label }) {
  const nav = useRef(null)
  useLayoutEffect(() => {
    const place = () => {
      const on = nav.current?.querySelector('[aria-current]')
      if (!nav.current) return
      nav.current.style.setProperty('--x', `${on?.offsetLeft ?? 0}px`)
      nav.current.style.setProperty('--w', `${on?.offsetWidth ?? 0}px`)
    }
    place()
    document.fonts?.ready.then(place)
    const frame = requestAnimationFrame(() => nav.current?.classList.add('ready'))
    addEventListener('resize', place)
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', place) }
  }, [path])
  return (
    <nav className="menu-bar" aria-label={label} ref={nav}>
      <i aria-hidden="true" />
      {items.map(([href, name, icon]) => (
        <a key={href} href={href} aria-label={name} aria-current={path === href ? 'page' : undefined}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d={ICONS[icon]} /></svg><span>{name}</span>
        </a>
      ))}
    </nav>
  )
}
