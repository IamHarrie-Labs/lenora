// The Lenora shell, modelled in code: two hinged scallop valves and a pearl.
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  VSMShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'

const SPREAD = 1.36 // half the fan's angle, in radians
const RIBS = 13
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a + (b - a) * t

/** A point on a valve. `u` runs across the fan, `v` from the hinge to the lip. */
function surface(u, v, wave, lift) {
  const angle = u * SPREAD
  const rib = Math.cos(u * Math.PI * RIBS)
  const reach = 2.1 * Math.pow(Math.max(0.02, Math.cos(angle)), 0.42)
  const r = v * reach * (1 + 0.035 * rib * smooth(0.55, 1, v))
  const side = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)))
  const dome = 0.9 * Math.pow(v, 0.62) * (1 - Math.pow(v, 3.4)) * side
  const y = dome - lift * (1 - smooth(0.9, 1, v)) + wave * 0.05 * rib * Math.pow(v, 0.9)
  return [Math.sin(angle) * r, y, Math.cos(angle) * r]
}

function valve(wave) {
  const across = 390,
    along = 90
  const rows = along * 2 + 2,
    cols = across + 1
  const pos = new Float32Array(rows * cols * 3),
    col = new Float32Array(rows * cols * 3)
  const coral = new Color('#dd4a34'),
    deep = new Color('#b02f22'),
    pale = new Color('#f3a48c')
  const nacre = new Color('#fbeee8'),
    blush = new Color('#ee9a86'),
    c = new Color()
  for (let row = 0; row < rows; row++) {
    const outside = row <= along
    const v = 0.012 + 0.988 * (outside ? row / along : (rows - 1 - row) / along)
    for (let i = 0; i < cols; i++) {
      const u = (i / across) * 2 - 1,
        k = (row * cols + i) * 3
      const [x, y, z] = surface(u, v, wave, outside ? 0 : 0.055)
      pos[k] = x
      pos[k + 1] = y
      pos[k + 2] = z
      if (outside) {
        // Growth bands, a little irregular like the real thing.
        const wobble = 0.012 * Math.sin(u * 9) + 0.006 * Math.sin(u * 31)
        const band = 0.5 + 0.5 * Math.sin((v + wobble) * 46 + Math.sin(v * 17) * 1.6)
        c.copy(coral)
          .lerp(deep, 0.5 * band * smooth(0.1, 0.5, v))
          .lerp(pale, 0.55 * Math.pow(1 - band, 3))
        c.lerp(deep, 0.35 * (0.5 - 0.5 * Math.cos(u * Math.PI * RIBS)))
        c.lerp(pale, 0.6 * smooth(0.95, 1, v))
      } else {
        c.copy(nacre).lerp(blush, 0.85 * smooth(0.62, 0.99, v) + 0.3 * (1 - smooth(0, 0.3, v)))
      }
      col[k] = c.r
      col[k + 1] = c.g
      col[k + 2] = c.b
    }
  }
  const outer = [],
    inner = []
  for (let row = 0; row < rows - 1; row++)
    for (let i = 0; i < across; i++) {
      const a = row * cols + i,
        b = a + 1,
        d = a + cols,
        e = d + 1
      ;(row < along ? outer : inner).push(a, d, b, b, d, e)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('color', new BufferAttribute(col, 3))
  g.setIndex([...outer, ...inner])
  g.addGroup(0, outer.length, 0)
  g.addGroup(outer.length, inner.length, 1)
  g.computeVertexNormals()
  return g
}

export const PEARL = 0.43
const FLOOR = -0.7

/**
 * The pearl's way out: it rolls up the inside of the lower valve, over the lip
 * and down to the floor. Each height is the lowest the pearl can sit without
 * cutting into the shell. Returns a function from 0..1 to a position, at an even speed.
 */
export function wayOut() {
  const bowl = []
  for (let i = 0; i <= 240; i++)
    for (let j = 1; j <= 90; j++) {
      const [x, y, z] = surface((i / 240) * 2 - 1, j / 90, -1, 0.055)
      bowl.push([x, -y, z])
    }
  const rest = (x, z) => {
    let y = FLOOR + PEARL
    for (const [bx, by, bz] of bowl) {
      const gap = PEARL * PEARL - (bx - x) ** 2 - (bz - z) ** 2
      if (gap > 0) y = Math.max(y, by + Math.sqrt(gap))
    }
    return y + 0.004
  }
  const points = [],
    STEPS = 160
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS
    const x = 2.75 * Math.pow(t, 1.25),
      z = 1.21 + 1.75 * t
    points.push([x, rest(x, z), z])
  }
  const far = [0]
  for (let i = 1; i <= STEPS; i++)
    far.push(far[i - 1] + Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])))
  return (t) => {
    const goal = Math.min(1, Math.max(0, t)) * far[STEPS]
    let i = 1
    while (i < STEPS && far[i] < goal) i++
    const f = (goal - far[i - 1]) / (far[i] - far[i - 1])
    return points[i].map((v, k) => mix(points[i - 1][k], v, f))
  }
}

/** Soft white panels to reflect, like a product photographer's studio. */
function studio(renderer) {
  const room = new Scene()
  room.background = new Color('#6d6570')
  const panel = (color, power, w, h, x, y, z) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }),
    )
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    room.add(m)
  }
  panel('#ffffff', 7, 9, 5, 0, 9, 3)
  panel('#fff3ea', 5, 4, 8, -9, 3, 4)
  panel('#e6efff', 3.4, 3, 8, 9, 2, 2)
  panel('#ffd9cd', 1.6, 12, 4, 0, -7, 4)
  panel('#ffffff', 2.2, 8, 3, 0, 3, 10)
  const gen = new PMREMGenerator(renderer)
  const { texture } = gen.fromScene(room, 0.035)
  gen.dispose()
  return texture
}

/** Every value that changes as the story moves. */
export const POSES = {
  open: { open: 1.32, out: 0, turn: 0, tilt: 0, dist: 1, sx: 0, sy: 0 },
  shut: { open: 0, out: 0, turn: -0.5, tilt: 0.16, dist: 1.02, sx: 0, sy: 0 },
  free: { open: 1.42, out: 0, turn: 0.32, tilt: -0.02, dist: 0.95, sx: 0, sy: 0 },
  gone: { open: 1.22, out: 1, turn: 0.1, tilt: 0.1, dist: 1.12, sx: 0, sy: 0 },
}

export function createShell(canvas, { shadow = 0.2 } = {}) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap
  const scene = new Scene()
  scene.environment = studio(renderer)
  scene.environmentIntensity = 0.62

  const outside = {
    vertexColors: true,
    roughness: 0.5,
    clearcoat: 0.35,
    clearcoatRoughness: 0.45,
    side: DoubleSide,
  }
  const inside = {
    vertexColors: true,
    roughness: 0.24,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    side: DoubleSide,
    iridescence: 1,
    iridescenceIOR: 1.8,
    iridescenceThicknessRange: [200, 440],
    metalness: 0.12,
  }
  const skins = [new MeshPhysicalMaterial(outside), new MeshPhysicalMaterial(inside)]
  const add = (geometry, material, parent) => {
    const m = new Mesh(geometry, material)
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
  const shell = new Group(),
    top = new Group()
  add(valve(1), skins, top)
  const bottom = add(valve(-1), skins, shell)
  bottom.scale.y = -1
  shell.add(top)
  shell.position.z = -1.1

  const pearl = add(
    new SphereGeometry(PEARL, 96, 64),
    new MeshPhysicalMaterial({
      color: '#f5e6e6',
      roughness: 0.2,
      metalness: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      iridescence: 0.8,
      iridescenceIOR: 1.6,
      iridescenceThicknessRange: [300, 400],
    }),
    shell,
  )
  scene.add(shell)
  const path = wayOut()

  const sun = new DirectionalLight('#fff6ee', 2.3)
  sun.position.set(-3.2, 6.5, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 16 })
  sun.shadow.radius = 14
  sun.shadow.blurSamples = 25
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun, new AmbientLight('#ffffff', 0.25))
  const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: shadow, color: '#2a1420' }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = FLOOR
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new PerspectiveCamera(27, 1, 0.1, 60)
  const look = new Vector3()

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  /** Draw one moment: a pose, plus a small sway in radians. */
  function draw(pose, sway = { x: 0, y: 0 }, breath = 0) {
    top.rotation.x = -(pose.open + (pose.open > 0.3 ? breath * 0.02 : 0))
    pearl.position.set(...path(pose.out))
    // `away` rolls it on past the end of its path, out of the picture.
    pearl.position.x += pose.away ?? 0
    shell.rotation.y = pose.turn + sway.x
    const wide = Math.max(1, 1.25 / camera.aspect)
    const d = 9.6 * pose.dist * wide,
      lift = 0.36 + pose.tilt + sway.y
    look.set(0, 0.42 * Math.min(1, pose.open), 0)
    camera.position.set(0, look.y + Math.sin(lift) * d, Math.cos(lift) * d)
    camera.lookAt(look)
    // Slide the picture without changing the perspective.
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    camera.setViewOffset(w, h, -(pose.sx ?? 0) * w, -(pose.sy ?? 0) * h, w, h)
    renderer.render(scene, camera)
  }

  resize()
  return {
    draw,
    resize,
    dispose: () => {
      renderer.dispose()
      scene.environment.dispose()
    },
  }
}

export function between(a, b, t) {
  const e = smooth(0, 1, t),
    out = {}
  for (const k in a) out[k] = mix(a[k], b[k], e)
  return out
}
