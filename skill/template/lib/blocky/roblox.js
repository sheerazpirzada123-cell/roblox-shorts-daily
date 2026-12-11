// Roblox machinima feel: snappy stepped keyframes with overshoot, signature emotes (freeze / flinch / fall / panic / smug /
// hips / point / cheer), floating "!" / "?" / sweat / rule-sign billboards, soft contact shadows, a rim light and a
// spotlight for "a rule was broken" moments. Everything is a pure function of time, so every re-render agrees.
import { T, D, cl } from './core.js'

/** Ease out with overshoot (the Roblox "pop"): 0 -> 1 with a bump past 1. */
export const snap = (x, k = 1.9) => { x = cl(x); const c = x - 1; return 1 + c * c * ((k + 1) * c + k) }
/** Quantise time to n poses a second: held keyframes instead of smooth in-betweens. */
export const hold = (t, fps = 12) => Math.floor(t * fps) / fps
/** Piecewise track [[t, v], ...] with overshoot easing between keys (stepped feel, springy arrivals). */
export function track(u, keys, k = 1.6) {
  if (u <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i], [t0, v0] = keys[i - 1]
    if (u <= t1) return v0 + (v1 - v0) * snap((u - t0) / Math.max(1e-4, t1 - t0), k)
  }
  return keys[keys.length - 1][1]
}

// ---------------------------------------------------------------- walk / run (classic bouncy R6)
/** Pose for a walk or run cycle: wide arm and leg swing, torso bounce, stepped to 12 poses a second. */
export function walkPose(phase, { run = false } = {}) {
  const ph = hold(phase / (2 * Math.PI), run ? 16 : 12) * 2 * Math.PI, s = Math.sin(ph), sg = Math.sign(s) * Math.abs(s) ** 0.7
  const leg = (run ? 52 : 38) * sg, arm = (run ? 78 : 52) * sg
  // the hips drop as the legs spread (feet stay on the floor) and spring back at mid-stance: the vertical bounce
  const drop = 2 * (1 - Math.cos((Math.abs(leg) * Math.PI) / 180)) * 0.92, bounce = Math.abs(Math.cos(ph)) * (run ? 0.32 : 0.2)
  return { armL: [-arm, 6], armR: [arm, 6], legL: [leg], legR: [-leg], torso: [run ? 14 : 5, Math.sin(ph) * (run ? 8 : 5), Math.sin(ph) * 2.5], head: [-(run ? 6 : 2) * Math.cos(ph * 2), -Math.sin(ph) * 3, 0], yOff: bounce * 0.6 - drop }
}

// ---------------------------------------------------------------- emotes
export const EMOTES = ['none', 'freeze', 'flinch', 'fall', 'panic', 'smug', 'hips', 'point', 'cheer', 'wave', 'laugh', 'shrug', 'think', 'sad', 'clap', 'dance', 'jump', 'facepalm']
/** The pose of an emote u seconds after it began. Returns { pose, root: { dz, lift, rx }, face?, impact? } (null for none). */
export function emotePose(kind, u, t) {
  const sh = (a) => Math.sin(t * a)
  if (kind === 'freeze') { // double take: head snaps away, snaps back, then the whole body locks stiff and trembles
    const turn = track(u, [[0, 0], [0.09, 38], [0.3, 38], [0.42, -16], [0.6, 0]]), nod = track(u, [[0, 0], [0.09, -8], [0.42, 6], [0.6, 0]])
    const tr = u > 0.45 ? sh(70) * 0.8 : 0
    return { pose: { head: [nod, turn + tr, 0], armL: [4, 5], armR: [4, 5], legL: [0], legR: [0], torso: [track(u, [[0, 0], [0.1, -6], [0.5, 0]]), 0, 0] }, face: u < 0.08 ? 'oh' : 'freezing' }
  }
  if (kind === 'flinch') { // sudden backward recoil, hands up, little hop back
    const a = snap(u / 0.14, 2.6), rec = u > 0.5 ? cl(1 - (u - 0.5) / 0.4) * 0.5 + 0.5 : 1
    return { pose: { armL: [100 * a, 34 * a], armR: [100 * a, 34 * a], legL: [-16 * a], legR: [14 * a], torso: [-20 * a * rec, 0, 0], head: [-10 * a, 0, sh(55) * 3 * (u > 0.2 ? 1 : 0)] }, root: { dz: -0.9 * a, lift: Math.sin(cl(u / 0.22) * Math.PI) * 0.5 }, face: 'scream' }
  }
  if (kind === 'fall') { // flinch, then tips over backward like a ragdoll and lands with a bounce
    const fl = snap(u / 0.12, 2.4), tip = track(u, [[0.12, 0], [0.4, 90], [0.5, 80], [0.58, 90]], 2.4)
    const land = u > 0.4 ? 1 : 0, flop = land ? sh(40) * 6 * cl(1 - (u - 0.4) / 0.5) : 0
    return { pose: { armL: [110 * fl + 40 * land, 40 + 30 * land + flop], armR: [110 * fl + 40 * land, 40 + 30 * land - flop], legL: [-14 + 28 * land], legR: [12 + 10 * land], head: [-14 * fl, 0, flop], torso: [0, 0, 0] },
      root: { dz: -1.2 * snap(u / 0.4), lift: 0.5 * cl(tip / 90) + (u < 0.4 ? Math.sin(cl(u / 0.4) * Math.PI) * 0.7 : 0), rx: -tip, flat: tip }, face: land ? 'dizzy' : 'scream', impact: 0.4 }
  }
  if (kind === 'panic') { // frantic arm flailing, head shaking, bouncing on the spot
    return { pose: { armL: [125 + sh(31) * 55, 28 + sh(17) * 22], armR: [125 + Math.cos(t * 29) * 55, 28 + Math.cos(t * 19) * 22], legL: [sh(26) * 32], legR: [-sh(26) * 32], head: [sh(23) * 5, sh(37) * 15, sh(21) * 9], torso: [sh(18) * 5, 0, sh(14) * 6] }, root: { lift: Math.abs(sh(13)) * 0.3 }, face: 'scream', sweat: true }
  }
  if (kind === 'smug') { // arms crossed, chin up, slow confident sway
    const a = snap(u / 0.2)
    return { pose: { armL: [76 * a, -30 * a], armR: [76 * a, -30 * a], head: [-7 * a, 12 * a + sh(1.6) * 3, 6 * a], torso: [-4 * a, sh(1.1) * 5, 0], legL: [0], legR: [0] }, face: 'smirk' }
  }
  if (kind === 'hips') { // hands on hips
    const a = snap(u / 0.2)
    return { pose: { armL: [-12 * a, 42 * a], armR: [-12 * a, 42 * a], head: [-4 * a, sh(1.3) * 8, 5 * a], torso: [-3 * a, sh(1.1) * 4, sh(1.1) * 2], legL: [0], legR: [0] }, face: 'smirk' }
  }
  if (kind === 'point') { // pointing hard with little jabs, other hand on hip
    const a = snap(u / 0.16, 2.4), jab = Math.max(0, Math.sin(u * 14)) * 7 * cl(1 - u / 1.4)
    return { pose: { armR: [92 * a + jab, 5], armL: [-10 * a, 24 * a], head: [0, 0, 4 * a], torso: [7 * a, -8 * a, 0], legL: [0], legR: [0] }, face: 'shout' }
  }
  if (kind === 'cheer') { // both arms up, hopping
    const a = snap(u / 0.15)
    return { pose: { armL: [165 * a, 14], armR: [165 * a, 14], head: [-6, sh(9) * 6, sh(7) * 5], legL: [sh(18) * 12], legR: [-sh(18) * 12], torso: [0, 0, sh(9) * 3] }, root: { lift: Math.abs(sh(9)) * 0.55 }, face: 'grin' }
  }
  if (kind === 'wave') { // friendly hello: arm up, forearm waggles, head tilts, little lean
    const a = snap(u / 0.16, 2.2), w = Math.sin(u * 16) * 22 * a
    return { pose: { armR: [150 * a, 22 * a + w], armL: [4, 5], head: [-3 * a, 10 * a, 7 * a], torso: [-2 * a, -6 * a, 0], legL: [0], legR: [0] }, root: { lift: 0 }, face: 'happy' }
  }
  if (kind === 'laugh') { // shaking with laughter: head thrown back, hands on belly, bouncing
    const a = snap(u / 0.18, 2.0), b = Math.abs(sh(17))
    return { pose: { armL: [28 * a, -8 * a], armR: [28 * a, -8 * a], head: [-18 * a + sh(17) * 4, sh(5) * 6, sh(11) * 7], torso: [-9 * a + sh(17) * 3, 0, sh(8) * 3], legL: [sh(17) * 4], legR: [-sh(17) * 4] }, root: { lift: b * 0.22 }, face: 'laugh' }
  }
  if (kind === 'shrug') { // "who knows": both palms out, head tilt, quick up-down
    const a = snap(u / 0.18, 2.4), up = Math.max(0, Math.sin(u * 7)) * 6 * cl(1 - u / 1.4)
    return { pose: { armL: [48 * a + up, 38 * a], armR: [48 * a + up, 38 * a], head: [2 * a, -8 * a, -10 * a], torso: [0, 4 * a, 0], legL: [0], legR: [0] }, face: 'worried' }
  }
  if (kind === 'think') { // hand on chin, eyes drifting, slow head sway
    const a = snap(u / 0.22)
    return { pose: { armR: [118 * a, -34 * a], armL: [46 * a, -22 * a], head: [6 * a, 18 * a + sh(1.4) * 5, 8 * a], torso: [3 * a, -6 * a, 0], legL: [0], legR: [0] }, face: u > 0.5 ? 'stare' : 'neutral' }
  }
  if (kind === 'sad') { // shoulders drop, head hangs, sniffles
    const a = snap(u / 0.3, 1.2), sob = Math.max(0, Math.sin(u * 9)) * 3 * a
    return { pose: { armL: [-6 * a, 4], armR: [-6 * a, 4], head: [26 * a + sob, sh(0.9) * 4, 3 * a], torso: [10 * a + sob * 0.5, 0, 0], legL: [0], legR: [0] }, face: 'cry' }
  }
  if (kind === 'clap') { // hands slap together on a steady beat
    const a = snap(u / 0.14), c = 0.5 + 0.5 * Math.sin(u * 22)
    return { pose: { armL: [74 * a, 2 + 26 * c * a], armR: [74 * a, 2 + 26 * c * a], head: [-4, sh(2.5) * 4, 0], torso: [2, 0, sh(11) * 1.5], legL: [0], legR: [0] }, root: { lift: Math.max(0, sh(11)) * 0.06 }, face: 'grin' }
  }
  if (kind === 'dance') { // side-step bounce, arms pumping alternately
    const b = Math.abs(sh(10)), sw = sh(5)
    return { pose: { armL: [100 + sh(10) * 50, 20], armR: [100 - sh(10) * 50, 20], head: [sh(10) * 5, sw * 16, sw * 10], torso: [sh(10) * 5, sw * 14, sw * 7], legL: [sw * 26], legR: [-sw * 26] }, root: { lift: b * 0.34 }, face: 'grin' }
  }
  if (kind === 'jump') { // crouch, spring, hang at the top, land with a squash
    const cr = u < 0.14 ? snap(u / 0.14) : 0, air = u >= 0.14 && u < 0.7 ? Math.sin(cl((u - 0.14) / 0.56) * Math.PI) : 0, ld = u >= 0.7 ? Math.max(0, 1 - (u - 0.7) / 0.18) : 0
    return { pose: { armL: [-30 * cr + 150 * air, 14 + 18 * air], armR: [-30 * cr + 150 * air, 14 + 18 * air], legL: [34 * cr - 16 * air + 22 * ld], legR: [34 * cr + 10 * air + 22 * ld], torso: [18 * cr + 18 * ld, 0, 0], head: [-6 * air - 8 * cr, 0, 0] }, root: { lift: air * 2.6 }, face: air > 0.2 ? 'grin' : 'determined', impact: ld > 0.9 ? 0.3 : undefined }
  }
  if (kind === 'facepalm') { // hand slaps the face, head drops, slow shake: "really?"
    const a = snap(u / 0.2, 1.8)
    return { pose: { armR: [128 * a, -30 * a], armL: [-8 * a, 6], head: [20 * a, sh(2.2) * 9 * a, -5 * a], torso: [8 * a, 0, 0], legL: [0], legR: [0] }, face: 'worried' }
  }
  return null
}

// ---------------------------------------------------------------- talking: head nods and tilts on every syllable
/** Extra head rotation [nod, turn, tilt] (degrees) for a speaking character: a snap on each syllable, a lean on loud ones. */
export function talkHead(m, syl, t, seed = 0) {
  if (!m) return [0, 0, 0]
  const nod = syl * 7 - 1 + m.open * 3, side = Math.sin(t * 2.3 + seed) * 5 + (m.wide > 0.5 ? 3 : 0), tilt = Math.sin(t * 3.7 + seed * 2) * 3 + syl * (Math.sin(seed * 5) > 0 ? 4 : -4)
  return [nod, side, tilt]
}

// ---------------------------------------------------------------- billboards: "!" / "?" / sweat drops / rule signs
const BB = {}
function bbTexture(kind, text) {
  const key = kind + '|' + (text ?? ''); if (BB[key]) return BB[key]
  const sign = kind === 'rule', c = document.createElement('canvas'); c.width = sign ? 768 : 256; c.height = sign ? 256 : 256; const g = c.getContext('2d')
  g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'
  if (kind === '!' || kind === '?') { g.font = '900 220px Montserrat, Arial Black, Arial'; g.lineWidth = 34; g.strokeStyle = '#000'; g.strokeText(kind, 128, 140); g.fillStyle = kind === '!' ? '#ff2d2d' : '#ffe81e'; g.fillText(kind, 128, 140) }
  else if (kind === 'sweat') { for (const [x, y, s] of [[70, 150, 1], [180, 100, 0.8], [200, 200, 0.6]]) { g.save(); g.translate(x, y); g.scale(s, s); g.beginPath(); g.moveTo(0, -70); g.bezierCurveTo(50, -10, 46, 52, 0, 56); g.bezierCurveTo(-46, 52, -50, -10, 0, -70); g.fillStyle = '#7fd3ff'; g.fill(); g.lineWidth = 10; g.strokeStyle = '#0b3b66'; g.stroke(); g.beginPath(); g.ellipse(-14, 8, 8, 16, 0.3, 0, 7); g.fillStyle = '#fff'; g.fill(); g.restore() } }
  else { // rule sign: clean translucent plate with a bold line of text
    g.beginPath(); g.roundRect(10, 24, 748, 208, 34); g.fillStyle = 'rgba(10,14,28,0.72)'; g.fill(); g.lineWidth = 8; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.stroke()
    const words = String(text || 'RULE').toUpperCase(); let size = 104; g.font = `700 ${size}px Montserrat, Arial`; while (g.measureText(words).width > 690 && size > 34) { size -= 4; g.font = `700 ${size}px Montserrat, Arial` }
    g.fillStyle = '#ffe81e'; g.fillText(words, 384, 128)
  }
  const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; return (BB[key] = tx)
}
/** Show a billboard over a character this frame: it pops in with overshoot after `u` seconds and floats. Call each frame it should show. */
export function badge(c, kind, u, { text, lift = 0 } = {}) {
  const key = kind + '|' + (text ?? ''), set = (c.root.userData.bb ??= {})
  if (!set[key]) { const s = new T.Sprite(new T.SpriteMaterial({ map: bbTexture(kind, text), transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 50; c.root.add(s); set[key] = s }
  const s = set[key], k = snap(u / 0.18, 2.6), sign = kind === 'rule', w = sign ? 6.4 : kind === 'sweat' ? 2.4 : 2.2, h = sign ? 2.13 : w
  s.visible = u >= 0; s.scale.set(w * Math.max(0.001, k), h * Math.max(0.001, k), 1)
  s.position.set(kind === 'sweat' ? 1.3 : 0, (sign ? 7.4 : 6.2) + lift + Math.sin(u * 7) * 0.12, 0)
}
/** Hide every billboard of the cast (direct() calls this at the start of every frame). */
export const clearBadges = (cast) => { for (const c of cast) { const b = c.root.userData.bb; if (b) for (const k in b) b[k].visible = false } }

// ---------------------------------------------------------------- contact shadows, rim light, spotlight, danger tint
let SHADOW_TEX = null
/** A soft dark blob under a character: grounds it like a Roblox "shadow" under each part. */
export function contactShadow(c) {
  SHADOW_TEX ??= (() => { const k = document.createElement('canvas'); k.width = k.height = 128; const g = k.getContext('2d'), r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(0.55, 'rgba(0,0,0,0.3)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(k) })()
  const m = new T.Mesh(new T.PlaneGeometry(4.6, 3.4), new T.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  m.rotation.x = -Math.PI / 2; m.position.y = 0.05; m.renderOrder = 2; c.root.add(m); c.root.userData.shadow = m; return m
}
/** Keep the blob on the floor while the character jumps or falls (call after posing, every frame). */
export function shadowTick(c) {
  const m = c.root.userData.shadow; if (!m) return; const r = c.root, s = r.scale.x || 1, up = Math.max(0, r.position.y - (r.userData.floorY ?? 0))
  m.visible = r.visible && !r.rotation.x; m.position.y = 0.05 - r.position.y / s + (r.userData.floorY ?? 0) / s; const k = 1 / (1 + up * 0.18); m.scale.set(k, k, 1); m.material.opacity = 0.35 + 0.65 * k
}
/** Rim light from behind-and-above (crisp bright edges on shoulders and heads) and a spotlight for rule-broken beats. */
export function stage(scene) {
  const rim = new T.DirectionalLight('#fff3dc', 1.7); rim.position.set(-6, 11, -14); rim.target.position.set(0, 3, 6); scene.add(rim, rim.target)
  const rim2 = new T.DirectionalLight('#bfe0ff', 0.7); rim2.position.set(8, 6, -12); rim2.target.position.set(0, 3, 6); scene.add(rim2, rim2.target)
  const spot = new T.SpotLight('#ff8a6a', 0, 60, 0.34, 0.6, 2); spot.position.set(0, 16, 12); scene.add(spot, spot.target)
  return { rim, rim2, spot }
}
/** Aim the spotlight at a character with strength k (0..1). */
export function spotOn(S, c, k) { S.spot.intensity = 520 * k; if (c) S.spot.target.position.set(c.root.position.x, 3, c.root.position.z); S.spot.position.set((c?.root.position.x ?? 0) * 0.5, 16, 14) }
/** Tint the world's own lights red and dark (call after w.mood('day'), which resets them). k 0..1. */
export function dangerTint(w, k) {
  if (k <= 0) return; const lerp = (col, hex) => col.lerp(new T.Color(hex), k)
  lerp(w.sun.color, '#ff4a2a'); lerp(w.hemi.color, '#ff6a4a'); w.sun.intensity *= 1 - 0.35 * k; w.hemi.intensity *= 1 - 0.5 * k; if (w.fog) lerp(w.fog.color, '#4a0a0a')
}
/** Red vignette + darkened edges for the "town rule broken" moment, drawn over the finished frame. k 0..1. */
export function dangerVignette(ctx, W, H, k) {
  if (k <= 0) return
  const g = ctx.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.2, W / 2, H * 0.5, Math.max(W, H) * 0.72)
  g.addColorStop(0, 'rgba(255,40,30,0)'); g.addColorStop(0.55, `rgba(120,0,0,${0.28 * k})`); g.addColorStop(1, `rgba(20,0,0,${0.78 * k})`)
  ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore()
}
/** Whip-pan smear: ghost copies of the frame pushed sideways, strongest at the cut. k 0..1, dir +1 / -1. */
export function whipBlur(ctx, W, H, k, dir = 1) {
  if (k <= 0.02) return; const cv = ctx.canvas
  ctx.save(); ctx.globalAlpha = 0.28 * k; for (const f of [0.03, 0.07, 0.12]) ctx.drawImage(cv, 0, 0, cv.width, cv.height, dir * W * f * k, 0, W, H); ctx.restore()
}
