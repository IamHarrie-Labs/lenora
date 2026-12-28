import { useEffect, useRef, useState } from 'react'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Draws the 3D shell. `poseAt(shapes, canvas)` says how it should look right now
 * and is asked again every frame while the canvas is on screen.
 */
export function Stage({ poseAt, className, shadow }) {
  const canvas = useRef(null),
    ask = useRef(poseAt),
    [state, setState] = useState('loading')
  ask.current = poseAt
  useEffect(() => {
    let shell,
      frame = 0,
      gone = false,
      visible = true,
      last = ''
    const sway = { x: 0, y: 0 },
      aim = { x: 0, y: 0 }
    const node = canvas.current
    const move = (e) => {
      aim.x = (e.clientX / innerWidth - 0.5) * 0.34
      aim.y = (e.clientY / innerHeight - 0.5) * 0.1
    }
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && shell && !frame) frame = requestAnimationFrame(tick)
    })
    const sized = new ResizeObserver(() => {
      last = ''
      shell?.resize()
    })
    let shapes
    function tick(time) {
      frame = 0
      if (gone || !visible) return
      const calm = still()
      if (!calm) {
        sway.x += (aim.x - sway.x) * 0.05
        sway.y += (aim.y - sway.y) * 0.05
      }
      const pose = ask.current(shapes, node)
      const breath = calm ? 0 : Math.sin(time / 1400)
      // Skip frames that would look the same.
      const key = `${Object.values(pose).map((v) => v.toFixed(4))}|${sway.x.toFixed(4)}|${sway.y.toFixed(4)}|${pose.open > 0.3 ? breath.toFixed(2) : 0}`
      if (key !== last) {
        shell.draw(pose, sway, breath)
        last = key
      }
      frame = requestAnimationFrame(tick)
    }
    import('./scene/shell.js')
      .then((m) => {
        if (gone) return
        shapes = m
        shell = m.createShell(node, { shadow })
        setState('ready')
        frame = requestAnimationFrame(tick)
      })
      .catch(() => setState('failed'))
    seen.observe(node)
    sized.observe(node)
    addEventListener('pointermove', move, { passive: true })
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      seen.disconnect()
      sized.disconnect()
      removeEventListener('pointermove', move)
      shell?.dispose()
    }
  }, [])
  return (
    <div className={`stage ${state} ${className ?? ''}`} aria-hidden="true">
      <canvas ref={canvas} />
      {state === 'failed' && <img src="/shell.webp" alt="" />}
    </div>
  )
}
