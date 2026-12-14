// Story props for "The Show": the alpine festival town around the square, Kip's juggling balls / unicycle / tightrope,
// and the giant's high wooden shelf of frozen "star" dolls. Everything is a pure function of time (no state), like the rest of blocky/.
//   townSquare({ cx, cz, seed })      -> { root, tick(t) }          cobbles, pastel timber houses, stalls, string lights, trees, peaks
//   juggle(c, t, balls)               juggling arms + the balls' arcs (balls = juggleBalls())
//   unicycle()                        -> { root, ride(c, x, z, t, speed) }
//   tightrope({ x0, x1, y, z })       -> { root, y, z, x0, x1, sway(t) }
//   dollShelf({ x, y, z, w, slots })  -> { root, slot(i) -> [x, y, z], tick(t) }
//   woodDoll(c)                       a wooden, frozen, scaled-down copy of an avatar's look (gold star above its head)
import { T, D, ease, cl } from './core.js'
import { Classic } from './classic.js'

const rng = (seed) => { let s = 1 + ((seed * 7919) % 2147483646); return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const std = (color, rough = 0.6, extra = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra })
const mesh = (geo, mat, x = 0, y = 0, z = 0, sh = true) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = sh; m.receiveShadow = true; return m }
const canvasTex = (w, h, fn, rep = null) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...rep) } return t }

// ---------------------------------------------------------------- the town square
const PASTELS = ['#f2a9a0', '#f6d27a', '#9fd3c7', '#a7c4f2', '#f3b6d2', '#c7e29a', '#f4c08a', '#b9a7e8']
const ROOFS = ['#9a3b2e', '#7a4b2e', '#3f5f7a', '#5d3f6a', '#8a5a2c']

function cobbles() {   // painted cobblestones: warm greys with dark mortar, rounded stones in a brick-like staggered grid
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#4a4036'; g.fillRect(0, 0, w, h); const r = rng(9), S = 32
    for (let y = 0; y < h / S; y++) for (let x = 0; x < w / S + 1; x++) {
      const px = x * S + (y % 2 ? S / 2 : 0) + (r() - 0.5) * 3, py = y * S + (r() - 0.5) * 3, l = 54 + r() * 20, hue = 28 + r() * 12
      g.fillStyle = `hsl(${hue},${14 + r() * 10}%,${l}%)`; g.beginPath(); g.roundRect(px + 2, py + 2, S - 4, S - 4, 9); g.fill()
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.roundRect(px + 4, py + 4, S - 12, 7, 4); g.fill()   // soft top highlight on each stone
    }
  }, [14, 14])
}

function house(wall, roof, w = 14, d = 12, h = 12, seed = 1) {
  const g = new T.Group(), r = rng(seed), wm = std(wall, 0.8), beam = std('#5a3a22', 0.8), glass = std('#ffe3a0', 0.3, { emissive: '#ffb347', emissiveIntensity: 0.9 })
  g.add(mesh(new T.BoxGeometry(w, h, d), wm, 0, h / 2, 0))
  for (const x of [-w / 2, w / 2]) g.add(mesh(new T.BoxGeometry(0.5, h, 0.5), beam, x, h / 2, d / 2 + 0.05))   // timber frame: corner posts, a mid rail and diagonals
  g.add(mesh(new T.BoxGeometry(w + 0.2, 0.5, 0.5), beam, 0, h * 0.5, d / 2 + 0.05))
  const sh = new T.Shape([new T.Vector2(-w / 2 - 1, 0), new T.Vector2(w / 2 + 1, 0), new T.Vector2(0, 6.4)]), rg = new T.ExtrudeGeometry(sh, { depth: d + 2, bevelEnabled: false }); rg.translate(0, 0, -(d + 2) / 2)
  g.add(mesh(rg, std(roof, 0.7), 0, h, 0))
  for (const [x, y] of [[-w * 0.27, h * 0.7], [w * 0.27, h * 0.7], [-w * 0.27, h * 0.25 + 1], [w * 0.27, h * 0.25 + 1]]) {   // lit windows, shutters, flower boxes
    g.add(mesh(new T.BoxGeometry(2.4, 3.0, 0.3), glass, x, y, d / 2 + 0.2, false))
    for (const s of [-1, 1]) g.add(mesh(new T.BoxGeometry(0.9, 3.0, 0.25), std(['#2f7d6d', '#c0443a', '#3b5fa8'][Math.floor(r() * 3)], 0.7), x + s * 1.7, y, d / 2 + 0.22, false))
    g.add(mesh(new T.BoxGeometry(3, 0.7, 0.9), beam, x, y - 1.9, d / 2 + 0.6, false))
    for (let i = 0; i < 4; i++) g.add(mesh(new T.IcosahedronGeometry(0.42, 0), std(['#ff5a6e', '#ffd23f', '#ff8fb8', '#ffffff'][i % 4], 0.6), x - 1.1 + i * 0.75, y - 1.4, d / 2 + 0.7, false))
  }
  g.add(mesh(new T.BoxGeometry(3, 5, 0.4), std('#7a4a2a', 0.7), 0, 2.5, d / 2 + 0.15)); return g
}

function stall(color = '#c0443a', seed = 1) {   // wooden festival stall with a striped awning and a few goods on the counter
  const g = new T.Group(), r = rng(seed), wood = std('#8a5a2c', 0.75), W = 6, D2 = 3.4
  g.add(mesh(new T.BoxGeometry(W, 1.8, D2), wood, 0, 0.9, 0))
  for (const x of [-W / 2, W / 2]) for (const z of [-D2 / 2, D2 / 2]) g.add(mesh(new T.BoxGeometry(0.28, 6.4, 0.28), wood, x, 3.2, z))
  for (let i = 0; i < 10; i++) { const m = mesh(new T.BoxGeometry(W / 10 + 0.02, 0.18, D2 + 1.6), std(i % 2 ? '#fff6e6' : color, 0.8), -W / 2 + (i + 0.5) * W / 10, 6.7 - 0.0, 0.4); m.rotation.x = -0.22; g.add(m) }
  for (let i = 0; i < 5; i++) g.add(mesh(new T.SphereGeometry(0.4 + r() * 0.2, 10, 8), std(['#ff5a4a', '#ffd23f', '#7fd24a', '#ff9f43', '#8e6bd9'][i], 0.5), -2 + i, 2.3, 0.2))
  return g
}

function tree(s = 1, seed = 1) {   // round, friendly crowns on a trunk
  const g = new T.Group(), r = rng(seed); g.add(mesh(new T.CylinderGeometry(0.5, 0.75, 5, 8), std('#6b4426', 0.9), 0, 2.5, 0))
  for (const [x, y, z, rad] of [[0, 6.6, 0, 3], [1.5, 5.8, 0.6, 2.1], [-1.5, 5.6, -0.4, 2.2], [0.2, 8.2, 0.2, 2]]) g.add(mesh(new T.IcosahedronGeometry(rad, 1), std(['#4c9b3f', '#5fae48', '#3f8a4a'][Math.floor(r() * 3)], 0.8), x, y, z))
  g.scale.setScalar(s); return g
}

/**
 * The alpine festival square around the show stage: cobbles, pastel timber houses on both sides and across the back-left/right,
 * wooden stalls, trees, warm string lights criss-crossing the square on poles, snowy peaks far behind the stage.
 * o: { cx, cz (the square's centre), seed }. Returns { root, tick(t) } (tick twinkles the lights).
 */
export function townSquare({ cx = 0, cz = -8, seed = 3 } = {}) {
  const root = new T.Group(), r = rng(seed); root.position.set(cx, 0, cz); root.userData.castRoot = true
  const ground = mesh(new T.PlaneGeometry(130, 120), new T.MeshStandardMaterial({ map: cobbles(), roughness: 0.9 }), 0, 0.14, 6, false); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.userData.tex = 'none'; root.add(ground)
  const ring = mesh(new T.RingGeometry(9, 10.4, 48), std('#c9b48a', 0.8), 0, 0.17, 18, false); ring.rotation.x = -Math.PI / 2; root.add(ring)   // a paved ring in the middle of the crowd
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {   // house rows along both sides, facing the square, a little different each
    const h = house(PASTELS[(i * 2 + (side > 0 ? 1 : 0)) % PASTELS.length], ROOFS[(i + (side > 0 ? 2 : 0)) % ROOFS.length], 13 + (i % 2) * 2, 12, 11 + (i % 3) * 2.2, seed + i + side * 7)
    h.position.set(side * (40 + (i % 2) * 2), 0, -16 + i * 15); h.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; root.add(h) }
  for (const [x, z, c] of [[-30, 34, PASTELS[4]], [-12, 40, PASTELS[2]], [14, 40, PASTELS[1]], [32, 34, PASTELS[0]]]) { const h = house(c, ROOFS[Math.floor(r() * 5)], 15, 12, 13, seed + Math.round(x)); h.position.set(x, 0, z); h.rotation.y = Math.PI; root.add(h) }   // behind the camera, so the crowd shots have a lively backdrop
  ;[[-27, 12, '#c0443a'], [-27, 26, '#2f7d6d'], [27, 14, '#e0a02a'], [27, 28, '#3b5fa8']].forEach(([x, z, c], i) => { const s = stall(c, i + 2); s.position.set(x, 0, z); s.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; root.add(s) })
  for (const [x, z, s] of [[-33, 2, 1.25], [33, 0, 1.3], [-22, 40, 1.1], [24, 42, 1.15], [-34, 22, 1.2], [35, 22, 1.2]]) { const t = tree(s, Math.round(x + z)); t.position.set(x, 0, z); root.add(t) }
  for (const [x, z, i] of [[-44, -34, 0], [-28, -48, 1], [28, -48, 2], [44, -34, 3]]) { const h = house(PASTELS[(i + 2) % PASTELS.length], ROOFS[(i + 1) % ROOFS.length], 14, 12, 14 + (i % 2) * 3, seed + 40 + i); h.position.set(x, 0, z); h.rotation.y = x < 0 ? 0.45 : -0.45; root.add(h) }
  const wood2 = std('#8a5a2c', 0.8), leaf = std('#3f8f45', 0.9), BLOOM = ['#ff5a6e', '#ffd23f', '#b46cff', '#ffffff']
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) { const z = -8 + i * 11
      root.add(mesh(new T.CylinderGeometry(0.9, 0.8, 2, 10), wood2, side * 31, 1, z))   // barrels
      root.add(mesh(new T.BoxGeometry(1.8, 1.8, 1.8), wood2, side * 32.6, 0.9, z + 2))   // crates
      root.add(mesh(new T.BoxGeometry(1.6, 0.9, 4), wood2, side * 33, 0.45, z + 6)); for (let j = 0; j < 4; j++) { root.add(mesh(new T.SphereGeometry(0.55, 8, 6), leaf, side * 33, 1.1, z + 4.6 + j * 0.9)); root.add(mesh(new T.SphereGeometry(0.24, 8, 6), std(BLOOM[(i + j) % 4], 0.5), side * 32.6, 1.55, z + 4.6 + j * 0.9, false)) } }
    for (let i = 0; i < 30; i++) { const f = mesh(new T.ConeGeometry(0.55, 1.1, 3), std(BLOOM[i % 4], 0.6), side * 33.4, 11.5 - 0.9 * Math.abs(Math.sin(i * 0.63)), -18 + i * 1.8, false); f.rotation.x = Math.PI; root.add(f) }   // bunting along the house fronts
  }
  // string lights: poles at the square's corners, three sagging runs of warm bulbs between them
  const poles = [[-30, 6], [30, 6], [-30, 34], [30, 34]], bulbs = []
  for (const [x, z] of poles) root.add(mesh(new T.CylinderGeometry(0.22, 0.3, 13, 8), std('#3a2a1c', 0.8), x, 6.5, z))
  for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]]) { const A = poles[a], B = poles[b], pts = []
    for (let i = 0; i <= 26; i++) { const k = i / 26, p = [A[0] + (B[0] - A[0]) * k, 12.4 - 3.2 * 4 * k * (1 - k), A[1] + (B[1] - A[1]) * k]; pts.push(new T.Vector3(...p)); if (i && i < 26 && i % 2 === 0) bulbs.push(p) }
    root.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: '#241a12' }))) }
  const bulbMat = new T.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), inst = new T.InstancedMesh(new T.SphereGeometry(0.34, 8, 6), bulbMat, bulbs.length), m4 = new T.Matrix4()
  bulbs.forEach((p, i) => { m4.setPosition(...p); inst.setMatrixAt(i, m4); inst.setColorAt(i, new T.Color(['#ffd98a', '#ffb347', '#fff1c0', '#ff9f68'][i % 4])) }); root.add(inst)
  // far snowy peaks behind the stage (flat-shaded cones with a white cap) so the town reads as a mountain town
  const peaks = new T.Group(); peaks.userData.castRoot = true
  for (let i = 0; i < 9; i++) { const x = -170 + i * 42 + (r() - 0.5) * 20, h = 70 + r() * 60, rad = 46 + r() * 20
    const m = mesh(new T.ConeGeometry(rad, h, 7), std(['#6d86a8', '#7a93b4', '#5e7699'][i % 3], 1, { flatShading: true }), x, h / 2 - 4, -215 - r() * 30, false); m.castShadow = false; peaks.add(m)
    const cap = mesh(new T.ConeGeometry(rad * 0.38, h * 0.36, 7), std('#f4f8ff', 0.9, { flatShading: true }), x, h * 0.82 - 4, m.position.z, false); cap.castShadow = false; peaks.add(cap) }
  peaks.position.set(0, 0, -cz); root.add(peaks)
  return { root, tick(t) { bulbMat.color.setScalar(0.9 + 0.1 * Math.sin(t * 2.7)) } }
}

// ---------------------------------------------------------------- Kip's acts
/** Three juggling balls (bright colours) in a group. Position them each frame with juggle(). */
export function juggleBalls() {
  const g = new T.Group(); g.userData.castRoot = true
  const balls = ['#ff3b3b', '#ffd23f', '#3fa7ff'].map((c) => { const m = mesh(new T.SphereGeometry(0.42, 16, 12), std(c, 0.35, { emissive: c, emissiveIntensity: 0.18 })); g.add(m); return m })
  return { root: g, balls }
}
/**
 * Juggling pose + ball arcs for avatar c (any pose root: the avatar can stand or ride the unicycle). Hands alternate; the balls fly in a
 * three-ball cascade above chest height. t = seconds; rate = throws per second (1.7). Balls are placed in world space from c.root.
 */
export function juggle(c, t, B, { rate = 1.7 } = {}) {
  const s = c.root.scale.x, ph = t * rate, k = Math.sin(ph * Math.PI * 2)
  c.pose({ armL: [95 + 22 * k, 10], armR: [95 - 22 * k, 10], head: [-8, 0, 0] })
  c.root.updateMatrixWorld(true)
  const p = c.root.position, ry = c.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry)
  B.balls.forEach((b, i) => {
    const u = ((ph + i / 3) % 1 + 1) % 1, hand = ((Math.floor(ph + i / 3)) % 2) ? 1 : -1       // each ball: one hand to the other along a parabola
    const x0 = hand * 1.2 * s, x1 = -hand * 1.2 * s, x = x0 + (x1 - x0) * u, y = (4.1 + 5.6 * 4 * u * (1 - u)) * s, zf = 1.6 * s
    b.position.set(p.x + rx * x + fx * zf, p.y + y, p.z + rz * x + fz * zf); b.visible = true
  })
}

/** A tall red unicycle (wheel, fork, saddle). ride(c, x, y, z, t, speed) puts avatar c on it, pedalling, and returns the saddle height. */
export function unicycle() {
  const root = new T.Group(), R = 1.9, frame = std('#2a2a33', 0.4, { metalness: 0.4 }), red = std('#d6262c', 0.4)
  const pivot = new T.Group(); pivot.position.y = R; pivot.rotation.y = Math.PI / 2; root.add(pivot)   // the wheel's disc lies along the direction of travel (local +z)
  const wheel = new T.Group(); pivot.add(wheel)
  const tire = mesh(new T.TorusGeometry(R, 0.28, 10, 36), std('#18181d', 0.7)); wheel.add(tire)
  for (let i = 0; i < 8; i++) { const sp = mesh(new T.BoxGeometry(0.08, R * 2 - 0.5, 0.08), std('#c8c8d0', 0.3, { metalness: 0.6 }), 0, 0, 0, false); sp.rotation.z = (i / 8) * Math.PI; wheel.add(sp) }
  const hub = mesh(new T.CylinderGeometry(0.32, 0.32, 0.8, 12), red, 0, 0, 0); hub.rotation.x = Math.PI / 2; wheel.add(hub)
  const fork = mesh(new T.BoxGeometry(0.2, R + 1.3, 0.3), frame, 0, R + (R + 1.3) / 2 - 0.2, 0); root.add(fork)
  const seat = mesh(new T.BoxGeometry(1.5, 0.35, 0.9), red, 0, R * 2 + 1.1, 0); root.add(seat)
  root.userData.castRoot = true
  const seatY = R * 2 + 1.3
  return { root, seatY, ride(c, x, y, z, t, speed = 0) {
    root.position.set(x, y, z); wheel.rotation.z = -speed * t * 2.2
    c.root.position.set(x, y + seatY - 1.7 * c.root.scale.x, z); c.airborne = true   // hips on the saddle
    const pd = Math.sin(t * 6); c.pose({ legL: [-20 + 38 * pd, 3], legR: [-20 - 38 * pd, 3] })
    return seatY } }
}

/** A tightrope strung from post to post across the stage at height y (posts, rope, a little sag). sway(t) is the rope's wobble in studs. */
export function tightrope({ x0 = -19, x1 = 19, y = 17, z = 0 } = {}) {
  const root = new T.Group(), wood = std('#6b4426', 0.8); root.userData.castRoot = true
  for (const x of [x0, x1]) { root.add(mesh(new T.BoxGeometry(1.2, y + 3, 1.2), wood, x, (y + 3) / 2, z)); root.add(mesh(new T.BoxGeometry(2.6, 0.6, 1.6), std('#f2b233', 0.4, { metalness: 0.5 }), x, y + 3, z)) }
  const pts = []; for (let i = 0; i <= 40; i++) { const k = i / 40; pts.push(new T.Vector3(x0 + (x1 - x0) * k, y + 0.05 - 0.9 * 4 * k * (1 - k) * 0, z)) }
  const rope = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, 0.1, 6), std('#e8d6a8', 0.9), 0, 0, 0, true); root.add(rope)
  for (let i = 1; i < 12; i++) { const x = x0 + (x1 - x0) * (i / 12); root.add(mesh(new T.SphereGeometry(0.28, 8, 6), std(i % 2 ? '#ff5a4a' : '#ffd23f', 0.4, { emissive: '#ffb347', emissiveIntensity: 0.4 }), x, y + 0.7, z, false)) }   // pennant lights along the rope, so the line reads at distance
  return { root, x0, x1, y, z, sway: (t) => 0.25 * Math.sin(t * 5.3) + 0.12 * Math.sin(t * 11.1) }
}
/** Walk pose on the rope: arms out (balance pole optional), small wobble. u = distance along 0..1. Returns the avatar's x. */
export function ropeWalk(c, R, u, t, { fear = 0 } = {}) {
  const x = R.x0 + 4 + (R.x1 - R.x0 - 8) * cl(u), ph = t * 5.2, w = Math.sin(t * 3.1) * (4 + 10 * fear)
  c.root.position.set(x, R.y, R.z); c.root.rotation.set(0, D(90), D(w * 0.35)); c.airborne = true   // faces +x, a tiny lean
  c.pose({ legL: [18 * Math.sin(ph) , 0], legR: [-18 * Math.sin(ph), 0], armL: [4, 78 + 8 * Math.sin(t * 7)], armR: [4, 78 - 8 * Math.sin(t * 7)], head: [4, 0, -w * 0.4], torso: [0, 0, w * 0.5] })
  return x
}

// ---------------------------------------------------------------- the shelf of frozen star dolls
const gold = () => std('#ffcf3f', 0.3, { metalness: 0.5, emissive: '#ffb300', emissiveIntensity: 0.55 })
function starShape(R = 0.9, r = 0.4) { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) } s.closePath(); return s }
const STAR = () => new T.ExtrudeGeometry(starShape(), { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 })

/**
 * A wooden, frozen, miniature copy of an avatar (what the host keeps on his shelf): wood-brown skin and clothes, arms up in a
 * stopped cheer, a stitched-on smile, a gold star floating over the head. look = the avatar's Classic options (c.look).
 */
export function woodDoll(look, { scale = 0.55, tone = 0, name = 'doll' } = {}) {
  const woods = ['#b8864f', '#c99a5c', '#a87444', '#d0a46a']
  const w = woods[tone % woods.length], dk = '#8a5a2c'
  const c = Classic({ ...look, name, scale, skin: w, top: { kind: 'tee', color: look.top?.color ?? w, inner: dk, print: 'none' }, pants: { kind: 'plain', color: dk, shoes: '#5a3a22' }, hair: look.hair?.style === 'none' ? look.hair : { ...look.hair, color: dk } })
  c.setFace('smile'); c.pose({ armL: [150, 25], armR: [150, 25], head: [-4, 0, 0] })
  const star = new T.Mesh(STAR(), gold()); star.position.set(0, 7.3, 0); star.scale.setScalar(1.7); star.castShadow = false; star.name = 'star'; c.root.add(star)
  c.root.userData.castRoot = true; c.star = star; return c
}

/**
 * The high wooden shelf beside the giant's head: two tall posts, a back board, a plank, a gilded edge and slots for dolls.
 * o: { x, y (plank height), z, w (width, 15), slots (6), label (text on the plaque) }. Returns { root, slot(i) -> [x, y, z] world, tick(t) }.
 */
export function dollShelf({ x = 15, y = 21, z = -30, w = 16, slots = 6 } = {}) {
  const root = new T.Group(), wood = std('#8a5a2c', 0.65), dark = std('#5a3a22', 0.75); root.position.set(x, 0, z); root.userData.castRoot = true
  root.add(mesh(new T.BoxGeometry(w, 1.0, 4.2), wood, 0, y - 0.5, 0)); root.add(mesh(new T.BoxGeometry(w + 0.6, 0.5, 4.6), std('#f2b233', 0.4, { metalness: 0.4 }), 0, y - 1.15, 0))   // plank + gilded edge
  root.add(mesh(new T.BoxGeometry(w, 5.6, 0.5), dark, 0, y + 2.8, -1.9))                                                                                          // back board
  for (const s of [-1, 1]) { root.add(mesh(new T.BoxGeometry(1.2, y, 1.2), dark, s * (w / 2 - 0.5), y / 2 - 0.5, -0.9)); root.add(mesh(new T.BoxGeometry(0.9, 0.9, 3.4), wood, s * (w / 2 - 0.5), y - 2.2, 0)) }   // posts + brackets
  const cx = (i) => -w / 2 + 1.6 + (w - 3.2) * (i / (slots - 1))
  const plaque = canvasTex(256, 96, (g, W, H) => { g.fillStyle = '#4a2f18'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f2b233'; g.lineWidth = 6; g.strokeRect(6, 6, W - 12, H - 12); g.fillStyle = '#ffd98a'; g.font = '700 46px Montserrat, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('THE STARS', W / 2, H / 2 + 2) })
  const pl = new T.Mesh(new T.PlaneGeometry(6, 2.25), new T.MeshBasicMaterial({ map: plaque })); pl.position.set(0, y + 5.8, -1.6); root.add(pl)
  const light = new T.PointLight('#ffcf7a', 0, 40, 1.6); light.position.set(0, y + 6, 4); root.add(light)   // a small warm glow on the dolls (set intensity from the scene)
  return { root, light, w, y, slot: (i) => [x + cx(i), y, z + 0.3], tick(t) { light.intensity = 90 + 12 * Math.sin(t * 1.7) } }
}
