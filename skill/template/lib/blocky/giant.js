// A GIANT host (ringmaster style): top hat, long red coat with gold epaulettes and buttons, white bow tie, long arms,
// big white gloves, grey skull-like face with glowing eyes and a wide stitched grin. Same API as Classic, so direct() drives it.
//   const G = giant({ name: 'host', height: 6 })       height = how many normal avatars tall (default 6)
//   G.pose({ head, lean, aL, aR }) | G.setFace(n) | G.speak(mouth) | G.idle(t) | G.emote(kind, u, t)
// Giant emotes: clapBig | clapOnce (ONE slow clap, then the gloves stay together: the best act) | loomForward | pointDown (the worst act) | laughBig | liftHand (right glove raised toward the shelf, to place a doll)
// (anything else falls back to the normal emotes).
// Every motion is a pure function of time. clapFx(d, G, at, n) adds the dust puff + a small camera shake on each big clap.
import { T, D, cl, ease } from './core.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { emotePose } from './roblox.js'

const UNIT = 10.4   // the giant's unscaled height; height 6 => 6 normal avatars (5.3 studs each)
export const GIANT_EMOTES = ['clapBig', 'clapOnce', 'loomForward', 'pointDown', 'laughBig', 'liftHand']
export const CLAP_PERIOD = 1.6, CLAP_HIT = 0.95   // seconds between claps, and when the gloves meet inside one period

const FACES = { neutral: 'grin', smile: 'grin', smirk: 'grin', creepy: 'grin', talk: 'grin', laugh: 'laugh', happy: 'laugh', angry: 'angry', determined: 'angry', shocked: 'shock', oh: 'shock', scared: 'shock', freezing: 'shock', scream: 'shock', shout: 'grin', squint: 'grin', blink: 'grin' }
const faceCache = {}

/** The canvas face: grey skull skin, dark sockets (the eyes themselves are separate glowing planes), nose slits, wide stitched grin. */
function faceTex(skin, kind, level) {
  const key = `${skin}|${kind}|${level}`; if (faceCache[key]) return faceCache[key]
  const W = 256, H = 296, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')
  g.fillStyle = skin; g.fillRect(0, 0, W, H)
  for (const [x, y, r, a] of [[60, 175, 70, 0.22], [196, 175, 70, 0.22], [128, 60, 110, 0.12]]) { const q = g.createRadialGradient(x, y, 4, x, y, r); q.addColorStop(0, `rgba(30,34,40,${a})`); q.addColorStop(1, 'rgba(30,34,40,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H) }
  g.fillStyle = '#111419'   // eye sockets
  const sock = kind === 'angry' ? [[-0.5, 1], [0.5, 1]] : [[0, 1], [0, 1]]
  for (const [i, sx] of [[0, 72], [1, 184]]) { g.save(); g.translate(sx, 112); g.rotate((kind === 'angry' ? (i ? -0.28 : 0.28) : (i ? 0.1 : -0.1))); g.beginPath(); g.ellipse(0, 0, 40, kind === 'laugh' ? 22 : 33, 0, 0, 7); g.fill(); g.restore() }
  g.fillStyle = '#20242b'; for (const x of [117, 139]) { g.beginPath(); g.ellipse(x, 168, 5, 11, 0, 0, 7); g.fill() }   // nose slits
  g.fillStyle = 'rgba(20,22,28,0.55)'; g.fillRect(122, 140, 12, 18)
  // grin: the corners climb to the cheeks, teeth top and bottom with a dark gap that opens while talking
  const gap = [3, 14, 28, 46][level] + (kind === 'laugh' ? 26 : kind === 'shock' ? 30 : 0), cy = 226, half = 108, rise = kind === 'angry' ? -6 : 30
  const lip = (dy) => { g.beginPath(); g.moveTo(128 - half, cy - rise + dy); g.quadraticCurveTo(128, cy + rise * 0.9 + dy, 128 + half, cy - rise + dy) }
  g.fillStyle = '#0b0b0e'; lip(-gap / 2 - 8); g.lineTo(128 + half, cy - rise + gap / 2 + 14); g.quadraticCurveTo(128, cy + rise * 0.9 + gap / 2 + 26, 128 - half, cy - rise + gap / 2 + 14); g.closePath(); g.fill()
  g.save(); g.clip()
  g.fillStyle = '#f2efe6'   // teeth: two rows
  for (let i = -8; i <= 8; i++) { const x = 128 + i * 12.5, yy = cy + rise * 0.9 * (1 - (i / 8.6) ** 2) - rise * 0.0
    g.fillRect(x - 5.5, yy - gap / 2 - 11, 11, 17); g.fillRect(x - 5.5, yy + gap / 2 - 2, 11, 17) }
  g.restore()
  g.strokeStyle = '#1a1a1f'; g.lineWidth = 4; lip(-gap / 2 - 8); g.stroke()
  g.lineWidth = 3.2; g.strokeStyle = '#25242a'   // stitches across the lips + running out to the cheeks
  for (let i = -6; i <= 6; i++) { const x = 128 + i * 15, yy = cy + rise * 0.9 * (1 - (i / 7.2) ** 2) - rise * 0.0; g.beginPath(); g.moveTo(x, yy - gap / 2 - 22); g.lineTo(x, yy + gap / 2 + 24); g.stroke() }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = 128 + s * (118 + k * 4), y = cy - rise + (k - 1.5) * 7; g.beginPath(); g.moveTo(x - 7, y - 4); g.lineTo(x + 7, y + 4); g.stroke() }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return (faceCache[key] = t)
}

/**
 * o: { name, height (6), hat ('tophat' | 'none'), hatColor, coat (#b3121c), trim (#f2b233), skin (#9aa1a8), glove (#f6f6f6),
 *      eye (#ffe14a glow colour), grin (true), pants, scale? (overrides height) }
 */
export function giant(o = {}) {
  const hatKind = o.hat ?? 'tophat', coatC = o.coat ?? '#b3121c', trimC = o.trim ?? '#f2b233', skinC = o.skin ?? '#9aa1a8', gloveC = o.glove ?? '#f6f6f6', eyeC = o.eye ?? '#ffe14a'
  const root = new T.Group(); root.scale.setScalar(o.scale ?? ((o.height ?? 6) * 5.3) / UNIT)
  const gm = (color, rough = 0.5, extra = {}) => new T.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.1, clearcoatRoughness: 0.55, ...extra })
  const blk = (w, h, d, mat, bevel = 0.1) => { const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(bevel, 0.4 * Math.min(w, h, d))), mat); m.castShadow = m.receiveShadow = true; return m }
  const cyl = (rt, rb, h, mat, seg = 24) => { const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), mat); m.castShadow = true; return m }
  const mCoat = gm(coatC, 0.55), mGold = gm(trimC, 0.32, { metalness: 0.55 }), mGlove = gm(gloveC, 0.6), mPants = gm(o.pants ?? '#17171d', 0.7), mWhite = gm('#f6f6f6', 0.55), mBlack = gm(o.hatColor ?? '#121217', 0.4)
  const parts = {}, hip = {}, sh = {}
  // legs: long, black trousers and big shoes (pivot at the hip, y = 3.2)
  for (const [s, x] of [['L', 0.72], ['R', -0.72]]) {
    const g = new T.Group(); g.position.set(x, 3.2, 0); root.add(g); hip[s] = g
    const leg = blk(1.25, 3.2, 1.25, mPants); leg.position.y = -1.6; g.add(leg); parts['leg' + s] = leg
    const shoe = blk(1.35, 0.5, 2.0, mBlack, 0.18); shoe.position.set(0, -2.95, 0.35); g.add(shoe)
  }
  // body: torso + coat tail + arms + head, all lean together around the waist
  const body = new T.Group(); body.position.y = 3.2; root.add(body)
  const torso = blk(2.7, 2.6, 1.5, mCoat, 0.16); torso.position.y = 1.3; body.add(torso); parts.torso = torso
  const tail = blk(2.85, 2.5, 1.62, mCoat, 0.14); tail.position.y = -0.5; body.add(tail); parts.tail = tail
  const placket = blk(0.34, 4.6, 0.06, mGold, 0.02); placket.position.set(0, 0.7, 0.8); body.add(placket)
  for (let i = 0; i < 5; i++) for (const sx of [-0.55, 0.55]) { const b = cyl(0.17, 0.17, 0.1, mGold, 14); b.rotation.x = Math.PI / 2; b.position.set(sx, 2.15 - i * 0.62, 0.8); body.add(b) }   // gold buttons
  const collar = blk(1.5, 0.34, 1.1, mWhite, 0.08); collar.position.set(0, 2.62, 0.05); body.add(collar)
  const bow = new T.Group(); bow.position.set(0, 2.5, 0.78); body.add(bow)   // white bow tie
  for (const sx of [-1, 1]) { const w = new T.Mesh(new T.ConeGeometry(0.42, 0.8, 4), mWhite); w.rotation.z = sx * Math.PI / 2; w.position.x = sx * 0.42; w.castShadow = true; bow.add(w) }
  const knot = blk(0.28, 0.3, 0.3, mWhite, 0.05); bow.add(knot)
  // arms: sleeve + gold cuff + big glove; shoulder pivot with a gold epaulette and fringe
  for (const [s, x] of [['L', 2.05], ['R', -2.05]]) {
    const g = new T.Group(); g.position.set(x, 2.3, 0); body.add(g); sh[s] = g
    const arm = blk(1.05, 3.0, 1.05, mCoat, 0.12); arm.position.y = -1.15; g.add(arm); parts['arm' + s] = arm
    const cuff = blk(1.15, 0.3, 1.15, mGold, 0.06); cuff.position.y = -2.55; g.add(cuff)
    const glove = blk(1.45, 1.5, 1.4, mGlove, 0.3); glove.position.y = -3.35; g.add(glove); parts['glove' + s] = glove
    const thumb = blk(0.4, 0.8, 0.5, mGlove, 0.14); thumb.position.set(-Math.sign(x) * 0.8, -3.0, 0.3); g.add(thumb)
    const epa = blk(1.7, 0.2, 1.35, mGold, 0.06); epa.position.set(0, 0.45, 0); g.add(epa)
    for (let i = 0; i < 6; i++) { const f = cyl(0.06, 0.06, 0.42, mGold, 8); f.position.set(Math.sign(x) * 0.85, 0.2, -0.55 + i * 0.22); g.add(f) }
  }
  // neck + head (pivot at the neck, y = 2.6)
  const neck = new T.Group(); neck.position.y = 2.6; body.add(neck)
  const headMat = new T.MeshStandardMaterial({ roughness: 0.6, color: '#ffffff' }), skinMat = gm(skinC, 0.6)
  const head = blk(2.0, 2.3, 1.8, skinMat, 0.3); head.position.y = 1.15; neck.add(head); parts.head = head
  const face = new T.Mesh(new T.PlaneGeometry(1.94, 2.24), headMat); face.position.set(0, 1.15, 0.906); neck.add(face)
  const glowMat = new T.MeshBasicMaterial({ color: eyeC, toneMapped: false }), haloMat = new T.MeshBasicMaterial({ color: eyeC, transparent: true, opacity: 0.32, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })
  const eyes = []
  for (const [i, sx] of [[0, -0.55], [1, 0.55]]) {   // glowing eyes: an emissive disc + a soft halo, in front of the sockets
    const e = new T.Mesh(new T.CircleGeometry(0.2, 20), glowMat); e.position.set(sx, 1.32, 0.915); e.scale.set(1, 1.35, 1); neck.add(e)
    const h = new T.Mesh(new T.CircleGeometry(0.62, 20), haloMat); h.position.set(sx, 1.32, 0.912); neck.add(h); eyes.push([e, h, i])
  }
  if (hatKind === 'tophat') {   // tall black top hat with a red band
    const hat = new T.Group(); hat.position.y = 2.27; neck.add(hat)
    const brim = cyl(1.45, 1.45, 0.14, mBlack, 32); brim.position.y = 0.05; const top = cyl(0.92, 0.98, 2.3, mBlack, 32); top.position.y = 1.2
    const band = cyl(1.0, 1.0, 0.36, gm('#c4171f', 0.5), 32); band.position.y = 0.38; const lid = cyl(0.9, 0.9, 0.06, mBlack, 32); lid.position.y = 2.35
    hat.add(brim, top, band, lid); parts.hat = hat
  }
  const size = { HW: 2.0, HD: 1.8 }   // so faceCam() works on a giant too
  let lvl = 0, kind = 'grin', talkKey = ''
  const show = () => { headMat.map = faceTex(skinC, kind, lvl); headMat.needsUpdate = true
    const squint = kind === 'laugh' ? 0.45 : kind === 'angry' ? 0.7 : 1, wide = kind === 'shock' ? 1.3 : 1
    for (const [e, h, i] of eyes) { e.scale.set(wide, 1.35 * squint * wide, 1); h.scale.set(1, squint, 1); e.rotation.z = kind === 'angry' ? (i ? 0.3 : -0.3) : 0 } }
  const G = { root, parts, size, head, joints: { sh, hip }, name: o.name ?? 'host', standing: true, airborne: false, allow: [], face: null, giant: true,
    width: 2.7 * root.scale.x, height: UNIT * root.scale.x,
    setFace(name) { const k = o.grin === false && (FACES[name] ?? 'grin') === 'grin' ? 'grin' : FACES[name] ?? 'grin'; if (name !== G.face) { G.face = name; if (k !== kind) { kind = k; show() } } },
    speak(m) { const l = !m || m.open < 0.12 ? 0 : m.open < 0.4 ? 1 : m.open < 0.7 ? 2 : 3; if (l !== lvl) { lvl = l; show() } },
    /** { head:[nod,turn,tilt], lean (deg, + = toward the camera), aL, aR ([forward, out] deg), torso, armL, armR, legL, legR, bob } */
    pose(p = {}) {
      const set = (g, a) => { if (a) g.rotation.set(-D(a[0] ?? 0), 0, D(a[1] ?? 0)) }
      set(sh.L, p.armL ?? p.aL); const aR = p.armR ?? p.aR; set(sh.R, aR && [aR[0], -(aR[1] ?? 0)]); set(hip.L, p.legL); set(hip.R, p.legR && [p.legR[0], -(p.legR[1] ?? 0)])
      if (p.head) neck.rotation.set(D(p.head[0] ?? 0), D(p.head[1] ?? 0), D(p.head[2] ?? 0))
      const tr = p.torso ?? (p.lean != null ? [p.lean, 0, 0] : null); if (tr) body.rotation.set(D(tr[0] ?? 0), D(tr[1] ?? 0), D(tr[2] ?? 0))
      body.position.y = 3.2 + (p.bob ?? 0)
    },
    nudge(h) { neck.rotation.x += D(h[0] ?? 0); neck.rotation.y += D(h[1] ?? 0); neck.rotation.z += D(h[2] ?? 0) },
    /** Slow, heavy idle (no jitter): a deep breath, a weight shift, a head that tilts like it is studying the crowd; the eyes pulse. */
    idle(t, amt = 1) {
      const sd = o.seed ?? 0, br = Math.sin(t * 1.3 + sd), sw = Math.sin(t * 0.4 + sd * 2), tl = Math.sin(t * 0.27 + 1 + sd)
      G.pose({ armL: [3 + 2 * br * amt, 7 + 3 * sw * amt], armR: [3 - 2 * br * amt, 7 - 3 * sw * amt], torso: [1.2 * br * amt, 3 * sw * amt, 1.5 * sw * amt], head: [2 * Math.sin(t * 0.5) * amt, 7 * tl * amt, 5 * tl * amt], bob: 0.05 * br * amt })
      G.glow(t)
    },
    glow(t) { const k = 0.9 + 0.1 * Math.sin(t * 2.1 + (o.seed ?? 0)); for (const [e, h] of eyes) { glowMat.color.set(eyeC).multiplyScalar(k); haloMat.opacity = 0.26 + 0.1 * k } },
    walk(phase, amp = 22) { G.walking = true; const s = Math.sin(phase) * amp; G.pose({ legL: [s], legR: [-s], armL: [-s * 0.6, 6], armR: [s * 0.6, 6], torso: [2, 0, 0], bob: 0.1 * Math.abs(Math.sin(phase)) }) },
    emote(kind2, u, t) {
      const P = giantPose(kind2, u, t); if (P) { G.pose(P.pose); if (P.face) G.setFace(P.face); G.glow(t); return P }
      const e = emotePose(kind2, u, t); if (!e) return null; G.pose(e.pose); return e   // normal emotes (wave, point, cheer ...) work as well
    },
  }
  G.setFace('neutral'); show(); G.glow(0)
  return G
}

const lerp = (a, b, k) => a + (b - a) * k
/** How closed the clap is (0 = hands apart, 1 = gloves together) u seconds into clapBig. */
export const clapK = (u) => { const p = (((u % CLAP_PERIOD) + CLAP_PERIOD) % CLAP_PERIOD) / CLAP_PERIOD; return p < 0.5 ? 0 : p < 0.6 ? ease((p - 0.5) / 0.1) : Math.max(0, 1 - (p - 0.6) / 0.3) }
function giantPose(kind, u, t) {
  if (kind === 'clapBig') {   // slow, huge clap: arms swing wide, slam together, the head tilts and nods on each hit
    const k = clapK(u), appear = ease(u / 0.5), tilt = Math.sin(u * 1.9) * 7
    return { face: 'smile', pose: { armL: [lerp(25, 78, appear) + 4 * k, lerp(34, -24, k) * appear + 8 * (1 - appear)], armR: [lerp(25, 78, appear) + 4 * k, lerp(34, -24, k) * appear + 8 * (1 - appear)], torso: [lerp(2, 8, appear) + 3 * k, 0, 0], head: [-3 + 6 * k, 0, tilt], bob: -0.12 * k } }
  }
  if (kind === 'clapOnce') {   // arms swing wide, ONE huge slam at CLAP_HIT, then the gloves rest together under the chin while the face beams
    const appear = ease(u / 0.5), k = u < CLAP_HIT ? 0 : ease((u - CLAP_HIT) / 0.1), tilt = Math.sin(u * 1.9) * 5
    return { face: 'laugh', pose: { armL: [lerp(25, 78, appear) + 4 * k, lerp(34, -24, k) * appear + 8 * (1 - appear)], armR: [lerp(25, 78, appear) + 4 * k, lerp(34, -24, k) * appear + 8 * (1 - appear)], torso: [lerp(2, 8, appear) + 3 * k, 0, 0], head: [-3 + 6 * k, 0, tilt], bob: -0.12 * k } }
  }
  if (kind === 'liftHand') {   // the right glove rises to shelf height (beside the head), the head turns to follow it
    const a = ease(u / 0.9)
    return { face: 'smile', pose: { armL: [lerp(4, 8, a), lerp(8, 120, a)], armR: [lerp(4, 30, a), lerp(8, 20, a)], torso: [lerp(1, 6, a), lerp(0, 10, a), 0], head: [lerp(0, 8, a), lerp(0, 28, a), lerp(0, 4, a)] } }   // the LEFT glove (screen right) goes to the shelf
  }
  if (kind === 'loomForward') {   // leans toward the camera, head dropping, glove hanging open
    const a = ease(u / 1.3)
    return { face: 'smile', pose: { torso: [lerp(1, 30, a), 0, 0], head: [lerp(0, 16, a), 0, lerp(0, 5, a)], armL: [lerp(4, 38, a), lerp(8, 22, a)], armR: [lerp(4, 50, a), lerp(8, 18, a)], bob: -0.2 * a } }
  }
  if (kind === 'pointDown') {   // right arm out, one huge finger-glove aimed down at the little avatars; the other hand on the hip
    const a = ease(u / 0.5)
    return { face: 'angry', pose: { armR: [lerp(4, 62, a) + 2 * Math.sin(u * 2.5) * a, lerp(8, 4, a)], armL: [lerp(4, 18, a), lerp(8, 40, a)], torso: [lerp(1, 16, a), lerp(0, -8, a), 0], head: [lerp(0, 18, a), lerp(0, -6, a), 0] } }
  }
  if (kind === 'laughBig') {   // head back, chest heaving slowly, a hand on the belly
    const a = ease(u / 0.35), hv = Math.sin(u * 7)
    return { face: 'laugh', pose: { torso: [lerp(1, -13, a) + 2 * hv * a, 0, 0], head: [lerp(0, -20, a) - 2 * hv * a, 0, 0], armL: [lerp(4, 40, a), lerp(8, 12, a)], armR: [lerp(4, 36, a), lerp(8, 10, a)], bob: 0.12 * Math.abs(hv) * a } }
  }
  return null
}

/**
 * Dust puff + a small camera shake on each big clap. at = when clapBig starts (same value you gave d.emote), n = how many claps.
 * Call it once in the scene's update for the line; positions are in front of the giant's feet.
 */
export function clapFx(d, G, at = 0, n = 3, { shake = 0.1 } = {}) {
  const p = G.root.position, s = G.root.scale.x
  for (let i = 0; i < n; i++) { const tt = at + (i + CLAP_PERIOD * 0 + 0) * CLAP_PERIOD + CLAP_HIT
    d.burst('puff', tt, [p.x + (i % 2 ? 1 : -1) * 2.5 * s, p.y + 0.6, p.z + 3.2 * s], { size: 2.6, n: 8, seed: 40 + i })
    d.shake(tt, shake, 0.22) }
}
