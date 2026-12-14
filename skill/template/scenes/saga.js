// "Saga": the look of the viral "Saturday Show" story videos, for the daily bot (auto/make_story.py writes story.json for it).
// ONE narrated story told by NORA (pink dress with yellow stars, long blonde hair) about her little brother KIP (red spiky hair, striped
// sweater), her best friend IVY (teal jacket, bun) and the GIANT host (top hat, red coat) who claps ONCE for the best act and keeps his
// "stars" as wooden dolls on a high shelf. Every beat happens in one of three places (beat.place):
//   'stage'  the Saturday Show square: the giant, the stage, a crowd of 40, the shelf of dolls          -> scenes/show.js, untouched
//   'home'   Nora's living room: pink sofa, a big window with four rubber ducks on the sill, the stage in the view
//   'street' the bright town street where Nora meets Ivy
// beat = { place, who: 'host'|'kip'|'nora'|'friend', line, face, otherFace, emote, react, cast: ['nora','kip'], sign, bang, speaks,
//          shots: [one per camera cut], cuts: [seconds ...],
//          // stage beats take every show.js field: giant, giantAt, crowd, crowdFace, nora, mood, ivyLook, act, sfx ...
//          // home shots: homeWide | ducks | sofaLow | window | two | face | medium | wide | low | top | ots
//          // street shots: wide | two | face | medium | low | top | ots }
// story.show = { world, theme, seed, title, board, host, crowd, shelf }  (same as show.js)
import show from './show.js'
import { T, setThree, Classic, world, grade, loadMouth, renderShot, loadFonts, direct, captions, stage, LOOK, indoor, lights, mood, loadSurfaces, box, mat, life, D, ease, cl, whipBlur, dangerVignette } from '../lib/blocky/index.js'

const HX = 300   // the living room is built far away from the town
const NORA = { name: 'nora', skin: '#f0c9ac', seed: 8, scale: 0.92, top: { kind: 'tee', color: '#f7bcd6', print: 'stars', starColor: '#ffd23f' }, pants: { kind: 'skirt', color: '#f7bcd6', shoes: '#ffffff' }, hair: { style: 'long', color: '#f2d27c', seed: 3 } }
const KIP = { name: 'kip', skin: '#e8bea0', seed: 21, scale: 0.78, top: { kind: 'stripes', color: '#c41e2c', inner: '#14141a' }, pants: { kind: 'plain', color: '#14141a', shoes: '#2a2a30' }, hair: { style: 'messy', color: '#e8261c', seed: 5 } }
const IVY = { name: 'ivy', skin: '#d9a77c', seed: 14, scale: 0.9, top: { kind: 'jacket', color: '#2f9c8a', print: 'stars' }, pants: { kind: 'plain', color: '#2a3d6b' }, hair: { style: 'bun', color: '#4a2a1a', seed: 9 } }
const BLOCK = {   // [x, z, yaw] people stand on the floor (y 0); three arrangements, a different one every beat
  home: [
    { nora: [HX - 4, 1.6, 8], kip: [HX - 0.6, 2.2, -8], friend: [HX + 3.2, 2.6, -12] },
    { nora: [HX - 2.2, 2.7, -7], kip: [HX + 2.4, 1.5, 10], friend: [HX + 5, 2.6, -12] },
    { nora: [HX - 5.2, 0.9, 14], kip: [HX - 1.6, 3.1, -14], friend: [HX + 3.2, 2.6, -12] },
  ],
  street: [
    { nora: [-2.4, 6, 20], friend: [2.4, 6, -20], kip: [5.6, 7, -25] },
    { nora: [-3.4, 5.2, 26], friend: [1.4, 7.2, -14], kip: [5.6, 7, -25] },
    { nora: [-1.6, 6.8, 10], friend: [3.0, 5.4, -28], kip: [5.6, 7, -25] },
  ],
}
const ez = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
const lerp = (a, b, k) => a + (b - a) * k

const dress = (base, o) => !o ? base : { ...base, skin: o.skin ?? base.skin, top: { kind: 'tee', color: o.top ?? '#888888', print: 'none' }, pants: { kind: o.skirt ? 'skirt' : 'plain', color: o.pants ?? '#2a3d6b', shoes: base.pants.shoes }, hair: { ...base.hair, style: o.hairStyle ?? base.hair.style, color: o.hair ?? base.hair.color } }
const near = (c, hex) => { const k = new T.Color(hex); return Math.abs(c.r - k.r) + Math.abs(c.g - k.g) + Math.abs(c.b - k.b) < 0.02 }

/** Nora's living room: the repo's furnished 'living' room, cream walls, a PINK sofa, and the window with four rubber ducks and the town outside. */
function homeSet(a) {
  const room = indoor({ kind: 'living', at: [HX, 0, 0], seed: a.seed ?? 3, wall: a.homeWall ?? '#fff1c9', floor: a.homeFloor ?? '#c98a4b' })
  room.traverse((o) => {
    if (!o.isMesh || !o.material?.color) return
    const c = o.material.color, seat = near(c, '#3d6fd6'), arm = near(c, '#345fb8'), rug = near(c, '#d8433b') && o.geometry?.parameters?.height === 0.1
    if (seat) c.set('#d63a7a'); else if (arm) c.set('#b82d68'); else if (rug) o.visible = false   // the rug goes: people stand on the planks
  })
  // the town outside the glass: brick houses with green roofs
  for (const [x, wall, roof] of [[-6.4, '#b5553a', '#2f9c4f'], [-5, '#6b3fa0', '#1f3fae'], [-3.6, '#b5553a', '#2f9c4f']]) {
    box(room, 1.5, 1.3, 0.06, wall, x, 6.7, -9.72); box(room, 1.9, 0.55, 0.08, roof, x, 7.55, -9.71)
  }
  // four rubber ducks on the sill
  const duck = (x, col) => {
    const g = new T.Group(), m = mat(col, 0.5)
    const body = new T.Mesh(new T.SphereGeometry(0.46, 14, 10), m); body.scale.set(1.15, 0.85, 1); body.position.y = 0.38
    const head = new T.Mesh(new T.SphereGeometry(0.28, 12, 10), m); head.position.set(0, 0.95, 0.12)
    const beak = new T.Mesh(new T.BoxGeometry(0.3, 0.1, 0.22), mat('#ff8a1f', 0.5)); beak.position.set(0, 0.9, 0.46)
    for (const q of [body, head, beak]) { q.castShadow = true; g.add(q) }
    g.position.set(x, 5.8, -9.3); g.rotation.y = 0.18 * Math.sin(x * 3); g.userData.ry0 = g.rotation.y; room.add(g); (room.userData.ducks ??= []).push(g)
  }
  ;[[-6.6, '#7ed957'], [-5.4, '#ffd23f'], [-4.2, '#ff8a2a'], [-3, '#3fa7ff']].forEach(([x, c]) => duck(x, c))
  return room
}

export default {
  async create(env) {
    const place = env.story.beats[env.index]?.place ?? 'stage'
    if (place === 'stage') { const S = await show.create(env); S.place = 'stage'; return S }   // the stage: exactly the Saturday Show scene
    const { THREE, scene } = env
    setThree(THREE); await loadFonts()
    try { await loadSurfaces() } catch (e) { console.warn('surfaces:', e.message) }
    const a = env.story.show ?? {}
    const S = { place, mouth: await loadMouth() }
    if (place === 'home') {
      const room = homeSet(a); scene.add(room); S.ducks = room.userData.ducks; S.L = lights(scene)
    } else {
      const w = world({ kind: a.streetWorld ?? 'suburb', theme: a.theme ?? 'sunny', seed: (a.seed ?? 3) + 11 }); scene.add(w.root); scene.fog = w.fog
      S.w = w; S.mood = w.mood; S.rig = stage(scene)
      try { S.life = life(w, { people: 4, cars: 2, seed: (a.seed ?? 3) + 5, stage: [[0, 6, 9]] }); scene.add(S.life.root) } catch (e) { console.warn('life:', e.message) }
    }
    S.nora = Classic(dress(NORA, a.hero)); S.kip = Classic(KIP); S.friend = Classic(dress(IVY, a.friend))
    for (const c of [S.nora, S.kip, S.friend]) scene.add(c.root)
    LOOK.bg = 1.0; LOOK.env = 0.55
    return S
  },

  update(env) {
    const S = env.state
    if (S.place === 'stage') return show.update(env)
    const { globalT: t, index: k, story, camera } = env, b = story.beats[k], dur = env.beat?.dur ?? 3, home = S.place === 'home'
    const d = direct(env, [S.nora, S.kip, S.friend, ...(S.life?.people ?? [])])
    const who = String(b.who ?? 'nora').toLowerCase(), name = who === 'kip' ? 'kip' : who === 'friend' || who === 'ivy' ? 'friend' : 'nora'
    const cast = [...(b.cast ?? (home ? ['nora', 'kip'] : ['nora', 'friend']))]; if (!cast.includes(name)) cast.push(name)
    const spk = S[name], others = cast.filter((n) => n !== name).map((n) => S[n]), other = others[0]
    const danger = b.tone === 'danger', raw = env.raw, first = k === 0 || story.beats[k - 1]?.place !== b.place
    const sgn = (k + (env.beat?.index ?? 0)) % 2 ? 1 : -1

    // ---- blocking: a new standing arrangement every beat; on a change of place everybody RUNS in
    const V = BLOCK[S.place][(b.blocking ?? k) % 3]
    let idx = 0, entering = false
    for (const n of ['nora', 'kip', 'friend']) {
      const c = S[n]; if (!cast.includes(n)) { c.root.visible = false; continue }
      const [x, z, ry] = V[n], face = b[n + 'Face'] ?? (n === name ? b.face ?? 'smile' : b.otherFace ?? 'neutral'), dur2 = 1.2 + 0.15 * idx
      if (first && raw < dur2) {
        const from = home ? [x + (n === 'kip' || n === 'friend' ? 3 : -3), z] : [x + (n === 'nora' ? -9 : 9), z + 2], kk = Math.min(1, raw / dur2)
        d.show(c, lerp(from[0], x, kk), 0, lerp(from[1], z, kk), (Math.atan2(x - from[0], z - from[1]) * 180) / Math.PI, face); c.walk(t * 13, 40); entering = true
      } else d.show(c, x + 0.18 * Math.sin(t * 0.6 + idx * 2.1), 0, z, ry + 5 * Math.sin(t * 0.7 + idx), face)
      idx++
    }
    if (!entering) {
      const em = b.emote && b.emote !== 'none' ? b.emote : null
      if (em) d.emote(spk, em, b.emoteAt ?? 0.2); else d.gest(spk)
      const rc = b.react && b.react !== 'none' ? b.react : danger ? 'freeze' : null
      for (const o of others) { if (rc) d.emote(o, rc, 0.3 + 0.1 * (k % 3)); else o.idle(t, 0.7) }
    } else for (const o of others) o.idle(t, 0.7)
    if (b.sign) d.sign(spk, b.sign, 0.25, 2.2)
    if (b.bang && other) d.mark(other, '!', 0.3)
    if (b.speaks) d.talk(spk)
    for (const [n, at, g] of b.sfx ?? []) d.sfx(n, at, { gain: g ?? 0 })

    // ---- the set moves too: the rubber ducks bob and wiggle, and shake when something is wrong
    if (S.ducks) S.ducks.forEach((g, i) => { g.position.y = 5.8 + 0.05 * Math.sin(t * 2.2 + i * 1.7) + (danger ? 0.07 * Math.abs(Math.sin(t * 9 + i)) : 0); g.rotation.y = g.userData.ry0 + (danger ? 0.25 * Math.sin(t * 7 + i) : 0.14 * Math.sin(t * 0.9 + i)); g.rotation.z = danger ? 0.1 * Math.sin(t * 13 + i) : 0 })
    S.life?.step(t)

    // ---- camera: a cut every ~1-2 s (faster when the line is shouted or scary, slower on a whisper), a different move on every shot
    const pace = danger ? 1.9 : b.delivery === 'shout' || b.delivery === 'excited' ? 2.1 : b.delivery === 'whisper' || b.delivery === 'sad' ? 3.0 : 2.6
    const cuts = b.cuts ?? (() => { const c = []; for (let x = pace, i = 0; x < dur - 1.2; i++) { c.push(+x.toFixed(2)); x += pace * (0.85 + ((k * 7 + i * 5) % 4) * 0.15) } return c })()
    const n = d.cutAt(...cuts), list = b.shots ?? (home ? ['homeWide', 'dollyIn', 'two'] : ['wide', 'orbit', 'two']), kind = list[Math.min(n, list.length - 1)], side = (k + n) % 2 ? 12 : -12, u = d.u, sg = (k + n) % 2 ? 1 : -1
    const free = (pos, look, fov) => d.camFree(pos, look, fov, null)
    const HS = home ? {
      homeWide: () => free([HX - 1.5 + 1.4 * Math.sin(u * 0.5) * sg, 6.0, 15.5 - 0.8 * u], [HX - 3.5, 4.4, -2], 46),
      ducks: () => free([HX - 4.6 + 0.5 * u, 6.5, -3.2], [HX - 4.8, 6.1, -9.6], 28),
      window: () => free([HX - 2, 5.2, 7], [HX - 4.8, 6.6, -9.8], 40),
      windowPush: () => free([HX - 2, 5.2, 10 - 3.6 * ez(u / 3)], [HX - 4.8, 6.6, -9.8], 42 - 8 * ez(u / 3)),
      sofaLow: () => free([HX + 5 - 1.2 * ez(u / 3) * sg, 2.4, 11 - 0.5 * u], [HX - 3.6, 3.2, 0], 50),
    } : {}
    const MV = {   // moves that work in both places: orbit round the speaker, low hero angle, bird's eye, tracking, slow push-in
      dollyIn: () => { d.shot('medium', spk, { side: side * 0.7 }); camera.fov *= 1 - 0.32 * ez(u / 2.4); camera.updateProjectionMatrix() },
      orbit: () => d.shot('medium', spk, { side: sg * (-26 + 52 * ez(u / 3.2)) }),
      lowGround: () => d.shot('low', spk, { side: sg * (8 + 10 * ez(u / 3)) }),
      overhead: () => d.shot('top', spk),
      trackSide: () => d.shot('wide', spk, { side: sg * (-30 + 60 * ez(u / 3.4)) }),
    }
    if (HS[kind]) HS[kind]()
    else if (MV[kind]) MV[kind]()
    else if (kind === 'ots' && other) d.shot('ots', other, { at: spk, side: sg * 6 * Math.sin(u * 0.8) })
    else if (kind === 'two' && other) d.shot('two', spk, { with: other, side: side + 10 * Math.sin(u * 0.7) })
    else d.shot(['face', 'medium', 'wide', 'low', 'top'].includes(kind) ? kind : 'medium', spk, { side: side + 6 * Math.sin(u * 0.6) })
    if (kind !== 'dollyIn' && !HS[kind]) { camera.fov *= 1 - 0.08 * ez(u / 2.6) * ((k + n) % 3 === 0 ? -0.7 : 1); camera.updateProjectionMatrix() }   // a slow push (or pull) on every shot, nothing sits still
    if (!home) S.mood('day', [0, 0, 6])
    d.done()
  },

  render(env) {
    const { renderer, scene, camera, state } = env
    if (state.place === 'stage') return show.render(env)
    if (state.place === 'home') {
      mood(state.L, 'room', scene, camera, renderer)
      if (!renderer.shadowMap.enabled) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap }
      renderShot(renderer, scene, camera, { dof: null, blur: 0.014, aperture: 0.0016 })
    } else {
      const sun = state.w.sun; if (!sun.castShadow || !renderer.shadowMap.enabled) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 240 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03 }
      renderShot(renderer, scene, camera, { dof: null }) }
  },

  overlay(env) {
    const { ctx, W, H, globalT, index, raw, story } = env
    // a short soft dip when the story moves to another place, so the change reads as a transition
    const dip = () => { if (index > 0 && story.beats[index - 1]?.place !== story.beats[index]?.place && raw < 0.3) { ctx.save(); ctx.fillStyle = `rgba(8,6,14,${0.85 * (1 - raw / 0.3)})`; ctx.fillRect(0, 0, W, H); ctx.restore() } }
    if (env.state.place === 'stage') { show.overlay(env); return dip() }
    grade(ctx, W, H, { look: 'golden', amount: 0.5, bloom: 0.14, grain: 0.025, t: globalT, contrast: 1.1 })
    const st = env.state, bt = env.story.beats[env.index]
    if (st.whip > 0) whipBlur(ctx, W, H, st.whip, st.whipDir)
    if (bt?.tone === 'danger') dangerVignette(ctx, W, H, Math.min(1, env.raw / 0.35) * 0.65)
    if (st.flash > 0) { ctx.save(); ctx.fillStyle = `rgba(255,255,255,${0.55 * st.flash})`; ctx.fillRect(0, 0, W, H); ctx.restore() }
    dip()
    captions(env)
  },
}
