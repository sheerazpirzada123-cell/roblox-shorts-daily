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
import { T, setThree, Classic, world, grade, loadMouth, renderShot, loadFonts, direct, captions, stage, LOOK, indoor, lights, mood, loadSurfaces, box, mat } from '../lib/blocky/index.js'

const HX = 300   // the living room is built far away from the town
const NORA = { name: 'nora', skin: '#f0c9ac', seed: 8, scale: 0.92, top: { kind: 'tee', color: '#f7bcd6', print: 'stars', starColor: '#ffd23f' }, pants: { kind: 'skirt', color: '#f7bcd6', shoes: '#ffffff' }, hair: { style: 'long', color: '#f2d27c', seed: 3 } }
const KIP = { name: 'kip', skin: '#e8bea0', seed: 21, scale: 0.78, top: { kind: 'stripes', color: '#c41e2c', inner: '#14141a' }, pants: { kind: 'plain', color: '#14141a', shoes: '#2a2a30' }, hair: { style: 'messy', color: '#e8261c', seed: 5 } }
const IVY = { name: 'ivy', skin: '#d9a77c', seed: 14, scale: 0.9, top: { kind: 'jacket', color: '#2f9c8a', print: 'stars' }, pants: { kind: 'plain', color: '#2a3d6b' }, hair: { style: 'bun', color: '#4a2a1a', seed: 9 } }
const SPOTS = {   // [x, z, yaw]  people stand on the floor (y 0) facing the camera
  home: { nora: [HX - 4, 1.6, 8], kip: [HX - 0.6, 2.2, -8], friend: [HX + 3.2, 2.6, -12] },
  street: { nora: [-2.4, 6, 20], friend: [2.4, 6, -20], kip: [5.6, 7, -25] },
}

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
    g.position.set(x, 5.8, -9.3); g.rotation.y = 0.18 * Math.sin(x * 3); room.add(g)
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
      scene.add(homeSet(a)); S.L = lights(scene)
    } else {
      const w = world({ kind: a.streetWorld ?? 'suburb', theme: a.theme ?? 'sunny', seed: (a.seed ?? 3) + 11 }); scene.add(w.root); scene.fog = w.fog
      S.w = w; S.mood = w.mood; S.rig = stage(scene)
    }
    S.nora = Classic(NORA); S.kip = Classic(KIP); S.friend = Classic(IVY)
    for (const c of [S.nora, S.kip, S.friend]) scene.add(c.root)
    LOOK.bg = 1.0; LOOK.env = 0.55
    return S
  },

  update(env) {
    const S = env.state
    if (S.place === 'stage') return show.update(env)
    const { globalT: t, index: k, story } = env, b = story.beats[k], dur = env.beat?.dur ?? 3, home = S.place === 'home'
    const d = direct(env, [S.nora, S.kip, S.friend])
    const who = String(b.who ?? 'nora').toLowerCase(), name = who === 'kip' ? 'kip' : who === 'friend' || who === 'ivy' ? 'friend' : 'nora'
    const cast = [...(b.cast ?? (home ? ['nora', 'kip'] : ['nora', 'friend']))]; if (!cast.includes(name)) cast.push(name)
    const spk = S[name], others = cast.filter((n) => n !== name).map((n) => S[n]), other = others[0]

    for (const n of ['nora', 'kip', 'friend']) {
      const c = S[n]; if (!cast.includes(n)) { c.root.visible = false; continue }
      const [x, z, ry] = SPOTS[S.place][n], face = b[n + 'Face'] ?? (n === name ? b.face ?? 'smile' : b.otherFace ?? 'neutral')
      d.show(c, x, 0, z, ry, face)
    }
    const em = b.emote && b.emote !== 'none' ? b.emote : null
    if (em) d.emote(spk, em, b.emoteAt ?? 0.2); else d.gest(spk)
    const rc = b.react && b.react !== 'none' ? b.react : b.tone === 'danger' ? 'freeze' : null
    for (const o of others) { if (rc) d.emote(o, rc, 0.3); else o.idle(t, 0.7) }
    if (b.sign) d.sign(spk, b.sign, 0.25, 2.2)
    if (b.bang && other) d.mark(other, '!', 0.3)
    if (b.speaks) d.talk(spk)
    for (const [n, at, g] of b.sfx ?? []) d.sfx(n, at, { gain: g ?? 0 })

    // camera: a cut every ~1.4-2.2 s through b.shots
    const cuts = b.cuts ?? (() => { const c = []; for (let x = 1.4, i = 0; x < dur - 0.6; i++) { c.push(+x.toFixed(2)); x += 1.4 + ((k * 7 + i * 5) % 4) * 0.2 } return c })()
    const n = d.cutAt(...cuts), list = b.shots ?? (home ? ['homeWide', 'two', 'face'] : ['wide', 'two', 'face']), kind = list[Math.min(n, list.length - 1)], side = (k + n) % 2 ? 12 : -12, u = d.u
    const free = (pos, look, fov) => d.camFree(pos, look, fov, null)
    const HS = home ? {
      homeWide: () => free([HX - 1.5, 6.0, 15.5 - 0.8 * u], [HX - 3.5, 4.4, -2], 46),
      ducks: () => free([HX - 4.6 + 0.5 * u, 6.5, -3.2], [HX - 4.8, 6.1, -9.6], 28),
      window: () => free([HX - 2, 5.2, 7], [HX - 4.8, 6.6, -9.8], 40),
      sofaLow: () => free([HX + 5, 2.4, 11 - 0.5 * u], [HX - 3.6, 3.2, 0], 50),
    } : {}
    if (HS[kind]) HS[kind]()
    else if (kind === 'ots' && other) d.shot('ots', other, { at: spk })
    else if (kind === 'two' && other) d.shot('two', spk, { with: other, side })
    else d.shot(['face', 'medium', 'wide', 'low', 'top'].includes(kind) ? kind : 'medium', spk, { side })

    if (!home) S.mood('day', [0, 0, 6])
    env.state.camAmt = 0; env.state.flash = 0
    d.done()
  },

  render(env) {
    const { renderer, scene, camera, state } = env
    if (state.place === 'stage') return show.render(env)
    if (state.place === 'home') {
      mood(state.L, 'room', scene, camera, renderer)
      if (!renderer.shadowMap.enabled) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap }
      renderShot(renderer, scene, camera, { dof: null, blur: 0.014, aperture: 0.0016 })
    } else { renderer.shadowMap.enabled = false; renderShot(renderer, scene, camera, { dof: null }) }
  },

  overlay(env) {
    if (env.state.place === 'stage') return show.overlay(env)
    const { ctx, W, H, globalT } = env
    grade(ctx, W, H, { look: 'golden', amount: 0.5, bloom: 0.14, grain: 0.025, t: globalT, contrast: 1.1 })
    captions(env)
  },
}
