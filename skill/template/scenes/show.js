// "The Show": a GIANT ringmaster behind a wooden stage in a colourful alpine festival town, a dense crowd of 40 distinct villagers,
// and three named avatars: KIP (11, red spiky hair, striped sweater: juggling, unicycle, tightrope), his sister NORA (pink dress with yellow
// stars, in the crowd: worried -> proud -> hidden smirk) and MILO (the bad act). The giant points a finger at the WORST act, leans down and
// claps ONCE for the BEST act, then keeps its star on the high wooden shelf beside his head, among the frozen wooden "star" dolls (Ivy ...).
// Everything comes from story.json (see story.show.json); the engine, voice and caption pipeline are unchanged (same as scenes/auto.js).
//   story.show = { world, theme, seed, title, board, host: { height, hat, coat, trim, skin, eye, grin }, crowd: { rows, perRow }, shelf: { ivy: 2, kip: 3 } }
//   beats[i]   = { who: 'host' | 'kip' | 'nora' | 'milo', line, seconds, speaks, face,
//                  act:    'juggle' | 'unicycle' | 'rope' | 'bow' | 'carry' | 'doll'     (what Kip is doing; 'doll' = Kip is a wooden doll on the shelf)
//                  ropeFrom / ropeTo: 0..1 along the tightrope during the beat,      fear: 0..1 (the rope wobbles more)
//                  giant:  'clapOnce' | 'clapBig' | 'pointDown' | 'loomForward' | 'liftHand' | 'laughBig'   (default: host's `emote`)
//                  nora:   'worried' | 'hope' | 'proud' | 'smirk' | 'cheer' | 'laugh',    crowd: 'cheer' | 'none',   crowdFace: 'oh' | ['scared', 'nervous'] ...
//                  shots:  one name per camera cut (see SHOTS below),   cuts: [seconds ...] (default: a cut every ~2.4 s),   spot: 'kip' | 'milo' | 'none'
//                  sfx:    [[name, seconds, gainDb?] ...]  (whoosh | pop | ting | hit | drop | snap | camera | click | break),   mood: 0..1 (the light turns cold and dim) }
// Camera: low angles up at the giant, tight close-ups on faces / eyes, tracking shots on the stage act, a slow push-in on Nora's smirk to end on.
// Light: golden-hour sun with real soft shadows, warm string lights, rim lights, a bloom + golden grade, depth of field on close shots.
import { T, D, ease, cl, setThree, Classic, someone, giant, clapFx, showStage, crowd, world, grade, loadMouth, renderShot, loadFonts, direct, captions, stage, spotOn, LOOK, whipBlur, dangerVignette, faceCam, crowdPath, townSquare, juggleBalls, juggle, unicycle, tightrope, ropeWalk, woodDoll, dollShelf } from '../lib/blocky/index.js'

const ZS = -28, RING = 12            // the stage centre (z), and the tightrope height above the deck
const KIP = { name: 'kip', skin: '#e8bea0', seed: 21, scale: 0.78, top: { kind: 'stripes', color: '#c41e2c', inner: '#14141a' }, pants: { kind: 'plain', color: '#14141a', shoes: '#2a2a30' }, hair: { style: 'messy', color: '#e8261c', seed: 5 } }
const NORA = { name: 'nora', skin: '#f0c9ac', seed: 8, scale: 0.92, top: { kind: 'tee', color: '#f7bcd6', print: 'stars', starColor: '#ffd23f' }, pants: { kind: 'skirt', color: '#f7bcd6', shoes: '#ffffff' }, hair: { style: 'long', color: '#f2d27c', seed: 3 } }
const IVY = { name: 'ivy', skin: '#d9a77c', seed: 14, scale: 0.9, top: { kind: 'jacket', color: '#2f9c8a', print: 'stars' }, pants: { kind: 'plain', color: '#2a3d6b' }, hair: { style: 'bun', color: '#4a2a1a', seed: 9 } }
const NORA_STATE = { worried: ['nervous', null], hope: ['smile', null], proud: ['happy', 'clap'], smirk: ['smirk', null], cheer: ['smile', 'clap'], laugh: ['smirk', null] }
const lerp = (a, b, k) => a + (b - a) * k

export default {
  async create(env) {
    const { THREE, scene } = env
    setThree(THREE); await loadFonts()
    const a = env.story.show ?? {}
    const w = world({ kind: a.world ?? 'meadow', theme: a.theme, seed: a.seed ?? 3 }); scene.add(w.root); scene.fog = w.fog
    // the sun shadows the whole square softly (the default frustum only covered a small patch), and warm golden light fills the shadows
    Object.assign(w.sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 240 }); w.sun.shadow.camera.updateProjectionMatrix(); w.sun.shadow.bias = -0.0004; w.sun.shadow.normalBias = 0.03
    const S = { mouth: await loadMouth(), mood: w.mood, w }
    // our own town replaces whatever the meadow scattered inside the square (ponds, paths, rocks, trees)
    const cut = new T.Box3(new T.Vector3(-46, -5, -66), new T.Vector3(46, 60, 52)), bb = new T.Box3(), sz = new T.Vector3()
    for (const o of w.root.children) { if (o.userData.skyDome || o.isLight) continue; bb.setFromObject(o); bb.getSize(sz); if (sz.x > 120 || sz.z > 120 || bb.isEmpty()) continue; if (cut.containsBox(bb) || (cut.intersectsBox(bb) && sz.x < 40 && sz.z < 40)) o.visible = false }
    S.town = townSquare({ cx: 0, cz: ZS + 8, seed: a.seed ?? 3 }); scene.add(S.town.root)
    S.stage = showStage({ x: 0, z: ZS, w: 46, d: 22, title: a.title ?? 'THE SATURDAY SHOW', board: a.board ?? 'SATURDAY\nSHOW' }); scene.add(S.stage.root)
    S.G = giant({ name: 'host', height: 6, ...(a.host ?? {}) }); scene.add(S.G.root)
    const top = S.stage.top
    // Kip, Nora, Milo: the three named avatars (Milo is the bad act the giant points at)
    S.kip = Classic(KIP); S.kip.look = KIP; S.nora = Classic(NORA); S.milo = someone(55, { name: 'milo', scale: 0.95 }); for (const c of [S.kip, S.nora, S.milo]) scene.add(c.root)
    S.kip.riding = true   // on the rope / unicycle his feet are not on the floor: skip the floor check
    S.balls = juggleBalls(); scene.add(S.balls.root); S.uni = unicycle(); scene.add(S.uni.root)
    S.rope = tightrope({ x0: -19, x1: 19, y: top + RING, z: ZS + 7 }); scene.add(S.rope.root)
    // the high wooden shelf beside the giant's head, with the frozen wooden "star" dolls of earlier performers (Ivy among them)
    const sh = a.shelf ?? {}, ivyAt = sh.ivy ?? 2, kipAt = sh.kip ?? 3
    S.shelf = dollShelf({ x: 15.5, y: top + 19.3, z: ZS - 2.5, w: 15, slots: 6 }); scene.add(S.shelf.root); S.shelf.light.intensity = 90
    S.dolls = []
    for (let i = 0; i < 6; i++) { if (i === kipAt) continue; const look = i === ivyAt ? IVY : someone(300 + i * 7).look, d = woodDoll(look, { tone: i, name: i === ivyAt ? 'ivy' : 'doll' + i }); const [x, y, z] = S.shelf.slot(i); d.root.position.set(x, y, z); d.root.rotation.y = D(-8 + i * 3); scene.add(d.root); S.dolls.push(d); if (i === ivyAt) S.ivy = d }
    S.kipDoll = woodDoll(KIP, { tone: 1, name: 'kipdoll' }); { const [x, y, z] = S.shelf.slot(kipAt); S.kipDoll.root.position.set(x, y, z) } S.kipDoll.root.visible = false; scene.add(S.kipDoll.root); S.kipAt = kipAt
    // 40 distinct villagers, every one a full character with their own outfit, hat and reactions
    const cr = a.crowd ?? {}; S.crowd = crowd(w, { rows: cr.rows ?? 5, perRow: cr.perRow ?? 12, center: [0, ZS + 21], facing: Math.PI, seed: a.seed ?? 3, gap: 3.5, live: 40, cap: 60 }); scene.add(S.crowd.root)
    S.rig = stage(scene)
    w.sun.shadow.mapSize.set(3072, 3072)
    // Kip's flute, and the hollow-timber joints that creep over him (beat.wood 0..1)
    const timber = new T.MeshStandardMaterial({ color: '#b98a52', roughness: 0.55 })
    S.cuffs = ['armL', 'armR'].map((n) => { const m = new T.Mesh(new T.BoxGeometry(1.08, 0.5, 1.08), timber); m.position.y = -0.95; m.visible = false; m.castShadow = true; S.kip.parts[n]?.add(m); return m })
    S.flute = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 2.3, 10), timber); S.flute.rotation.z = Math.PI / 2; S.flute.position.set(0.5, 3.75, 1.15); S.flute.castShadow = true; S.flute.visible = false; S.kip.root.add(S.flute)
    LOOK.bg = 1.0; LOOK.env = 0.6
    return S
  },

  update(env) {
    const { state: S, globalT: t, index: k, story, camera } = env, b = story.beats[k], dur = env.beat?.dur ?? 3, top = S.stage.top
    const d = direct(env, [S.G, S.kip, S.nora, S.milo]), lt = t - d.when(0)
    const who = String(b.who ?? 'host').toLowerCase(), host = who === 'host', act = b.act ?? 'none'
    const spk = host ? S.G : who === 'nora' ? S.nora : who === 'milo' ? S.milo : S.kip, kip = S.kip, nora = S.nora, G = S.G
    const doll = act === 'doll', carry = act === 'carry'

    // ---- the giant: always behind the stage; points at the worst act, claps ONCE for the best, then lifts its star to the shelf
    d.show(G, 0, top, ZS - 1, 0, host ? b.face ?? 'neutral' : 'neutral')
    G.idle(t, 1)
    const gAct = b.giant ?? (host && b.emote !== 'none' ? b.emote : null)
    if (gAct) { d.emote(G, gAct, b.giantAt ?? 0.2); if (gAct === 'clapBig') clapFx(d, G, b.giantAt ?? 0.2, b.claps ?? 3); if (gAct === 'clapOnce') clapFx(d, G, b.giantAt ?? 0.2, 1, { shake: 0.14 }) }
    if (!host && !gAct && b.giantFace) G.setFace(b.giantFace)

    // ---- Kip: expressive face + the act of the beat (stand / juggle / unicycle / tightrope / bow / carried / wooden doll)
    kip.root.visible = !doll; S.kipDoll.root.visible = doll; S.balls.root.visible = false; S.uni.root.visible = false; kip.root.scale.setScalar(KIP.scale); kip.airborne = false
    kip.root.rotation.set(0, 0, 0); kip.idle(t, 0.4)   // a clean base pose each frame (the acts below override arms / legs)
    const kFace = b.kipFace ?? (who === 'kip' ? b.face ?? 'smile' : 'neutral'), kx = 0, kz = ZS + 8
    if (act === 'rope') { const u0 = b.ropeFrom ?? 0, u1 = b.ropeTo ?? 1, u = lerp(u0, u1, cl(lt / dur)); ropeWalk(kip, S.rope, ease(u), t, { fear: b.fear ?? 0 }); kip.root.visible = true; kip.setFace(b.kipFace ?? (who === 'kip' ? b.face : null) ?? 'nervous') }
    else if (act === 'unicycle') { const wv = 0.9, px = 7 * Math.sin(t * wv), pz = kz - 2 + 3 * Math.cos(t * wv), vx = 7 * wv * Math.cos(t * wv), vz = -3 * wv * Math.sin(t * wv)
      S.uni.root.visible = true; S.uni.root.rotation.y = Math.atan2(vx, vz); kip.root.rotation.y = Math.atan2(vx, vz); S.uni.ride(kip, px, top, pz, t, 1); kip.root.rotation.y = Math.atan2(vx, vz); S.uni.root.rotation.y = kip.root.rotation.y
      juggle(kip, t, S.balls); S.balls.root.visible = true; kip.setFace(kFace) }
    else if (act === 'juggle') { d.show(kip, kx, top, kz, 12 * Math.sin(t * 0.8), kFace); juggle(kip, t, S.balls); S.balls.root.visible = true }
    else if (act === 'bow') { d.show(kip, kx, top, kz, 10, b.kipFace ?? 'happy'); kip.idle(t, 0.8); d.emote(kip, 'cheer', 0.1) }
    else if (carry) {   // the giant lifts him: Kip shrinks as he rides the glove up to his slot, a ting as the wood sets
      const slot = S.shelf.slot(S.kipAt), p0 = [kx, top, kz], k2 = ease(cl((lt - 0.3) / Math.max(0.5, dur - 0.9))), arc = 8 * Math.sin(Math.PI * k2)
      d.show(kip, lerp(p0[0], slot[0], k2), lerp(p0[1], slot[1] + 0.6, k2) + arc, lerp(p0[2], slot[2] + 1.6, k2), lerp(0, -20, k2), 'scared'); kip.root.scale.setScalar(lerp(KIP.scale, 0.55, k2)); kip.pose({ armL: [150, 25], armR: [150, 25], legL: [14 * Math.sin(t * 9)], legR: [-14 * Math.sin(t * 9)] }); kip.airborne = true
      if (lt > dur - 0.35) { kip.root.visible = false; S.kipDoll.root.visible = true } }
    else if (act === 'flute') { d.show(kip, kx, top, kz, 4 * Math.sin(t * 0.7), b.kipFace ?? 'neutral'); const stiff = cl(b.wood ?? 0), sway = (1 - stiff) * Math.sin(t * 2.4); kip.pose({ armL: [92 + 3 * sway, -28], armR: [92 - 3 * sway, -28], head: [6 + 2 * sway, 0, 6], torso: [0, 3 * sway, 2 * sway] }) }
    else if (!doll && act !== 'none') d.show(kip, kx, top, kz, 0, kFace)
    else if (!doll) { kip.root.visible = who === 'kip' || b.kipShown !== false; d.show(kip, -6, top, kz + 3, who === 'kip' ? 8 : 150, kFace); kip.idle(t, 0.8) }
    if (doll) { S.kipDoll.root.rotation.y = D(-14 + 6 * Math.sin(t * 0.4) * 0); if (S.kipDoll.star) S.kipDoll.star.rotation.y = t * 1.2 }
    S.flute.visible = act === 'flute'
    const wood = cl(b.wood ?? 0); for (const m of S.cuffs) { m.visible = wood > 0; m.scale.y = 0.6 + 1.6 * wood * ease(cl(lt / dur + 0.3)) }
    if (wood > 0) d.sfx('click', 0.4, { gain: -4 })
    if (kip.root.visible && who === 'kip' && act === 'none') { if (b.emote && b.emote !== 'none') d.emote(kip, b.emote, b.emoteAt ?? 0.2); else d.gest(kip) }
    else if (kip.root.visible && act === 'none' && b.react && b.react !== 'none') d.emote(kip, b.react, 0.3)
    if (kip.root.visible && who === 'kip' && b.speaks) d.talk(kip)
    if (kip.root.visible && who === 'kip' && b.sign) d.sign(kip, b.sign, 0.3, 2.2)

    // ---- Milo: the worst act (the giant's finger points at him)
    const onMilo = who === 'milo' || b.milo; S.milo.root.visible = !!onMilo
    if (onMilo) { d.show(S.milo, -5, top, ZS + 6, 14, b.miloFace ?? 'sad'); S.milo.idle(t, 0.6); if (b.miloEmote) d.emote(S.milo, b.miloEmote, 0.5) }

    // ---- Nora in the crowd: worried -> hopeful -> proud -> a hidden smirk -> cheering and laughing as her brother is shelved
    const [nFace, nEmote] = NORA_STATE[b.nora ?? 'worried'] ?? NORA_STATE.worried
    d.show(nora, -5.5, 0.25, ZS + 17.6, 180 + 8 * Math.sin(t * 0.5), nFace)
    const nAct = who === 'nora' && b.emote && b.emote !== 'none' ? b.emote : who !== 'nora' && b.react && b.react !== 'none' && b.tone !== 'danger' ? b.react : b.tone === 'danger' && who !== 'nora' ? 'freeze' : nEmote
    if (nAct) d.emote(nora, nAct, 0.1 + 0.05 * (k % 3)); else nora.idle(t, 0.7)
    if (who === 'nora' && !nAct) d.gest(nora)
    if (who === 'nora' && b.speaks) d.talk(nora)

    // ---- the shelf of dolls (frozen; Ivy slowly turns her head toward the new star near the end)
    S.shelf.tick(t); for (const q of S.dolls) q.star.rotation.y = t * 1.1 + q.root.position.x
    if (b.ivyLook != null) S.ivy.pose({ head: [-3, lerp(-6, b.ivyLook, ease(cl(lt / dur))), 0] })

    // ---- sounds that land on the action (the engine mixes d.sfx under the voice; the bed music is audio/bg.mp3)
    for (const [n, at, g] of b.sfx ?? []) d.sfx(n, at, { gain: g ?? 0 })
    if (gAct === 'clapOnce') d.sfx('hit', (b.giantAt ?? 0.2) + 0.95, { gain: 2 })
    if (carry) { d.sfx('whoosh', 0.3); d.sfx('ting', dur - 0.35, { gain: 2 }); d.burst('sparkle', dur - 0.35, [...S.shelf.slot(S.kipAt)].map((v, i) => (i === 1 ? v + 2.4 : v)), { size: 1.6, n: 14, seed: 7 }) }

    // ---- camera: a shot per cut; low angles on the giant, tight eyes / faces, tracking on the act, a push-in on Nora to end
    const pace = b.tone === 'danger' ? 1.9 : b.delivery === 'shout' || b.delivery === 'excited' ? 2.2 : b.delivery === 'whisper' || b.delivery === 'sad' ? 3.2 : 2.7
    const cuts = b.cuts ?? (() => { const c = []; for (let x = pace, i = 0; x < dur - 1.2; i++) { c.push(+x.toFixed(2)); x += pace * (0.85 + ((k * 3 + i * 5) % 4) * 0.15) } return c })()
    const n = d.cutAt(...cuts), list = b.shots ?? (host ? ['lowHero', 'wideStage'] : ['kipFace', 'kipWide']), kind = list[Math.min(n, list.length - 1)], side = (k + n) % 2 ? 1 : -1, u = d.u
    const kp = kip.root.position, np = nora.root.position, free = (pos, look, fov, dof = null) => d.camFree(pos, look, fov, dof)
    const SHOTS = {
      lowHero: () => d.giantShot(G, 'lowHero', { avatar: kip, side }), wideStage: () => d.giantShot(G, 'wideStage', { avatar: kip, side }), crowdPOV: () => d.giantShot(G, 'crowdPOV', { avatar: kip, side }),
      overShoulder: () => d.giantShot(G, 'overShoulder', { avatar: kip, side }), insertHands: () => d.giantShot(G, 'insertHands', { avatar: kip, side }),
      crowdHigh: () => { const P = crowdPath(u, { side, center: [0, ZS + 4] }); free(P.pos, P.look, P.fov) },
      kipFace: () => d.shot('face', kip, { side: side * 12 }),
      kipEyes: () => { const dist = faceCam(camera, kip, { fill: 0.7 - 0.08 * cl(u / 2), fov: 34, height: 0.05, side: side * 0.4 }); env.state.dof = dist },   // extreme close-up on the eyes, slowly easing out
      kipWide: () => free([kp.x * 0.5 + side * 5, top + 6 + 0.4 * Math.sin(t * 0.5), ZS + 27 - 2 * ease(cl(u / 3))], [kp.x, top + 4.2, kz], 50),
      kipTrack: () => free([kp.x * 0.85 + 6 * side, kp.y + 5, kp.z + 15 - 1.2 * u], [kp.x, kp.y + 4, kp.z], 46),                     // a smooth tracking shot that follows him along the stage
      ropeSide: () => free([kp.x * 0.75 - 10 * side, top + 3.4, ZS + 26], [kp.x, S.rope.y + 2, S.rope.z], 44),                     // low from the crowd side, rope against the golden sky
      ropeBelow: () => free([kp.x + 6, top + 1.2, ZS + 15 - 0.8 * u], [kp.x, S.rope.y + 1.4, S.rope.z], 56),                         // looking UP at him (dizzy)
      ropeDown: () => free([kp.x + 1.5, S.rope.y + 7, S.rope.z + 9], [kp.x, top + 1, S.rope.z + 8], 58),                          // looking DOWN past his feet to the crowd and the stage
      miloWide: () => free([-3, top + 5, ZS + 24], [-5, top + 4, ZS + 6], 50),
      noraFace: () => d.shot('face', nora, { side: side * 10 }),
      noraZoom: () => { const e = ease(cl(u / Math.max(1.5, dur - (cuts.at(-1) ?? 0)))), dist = faceCam(camera, nora, { fill: 0.35 + 0.25 * e, fov: 38 - 4 * e, height: -0.15 + 0.15 * e, side: 0.8 - 0.8 * e }); env.state.dof = dist },   // the slow, dramatic zoom on her smirk
      shelfPOV: () => { const s = S.shelf.slot(S.kipAt); free([s[0] - 7 + 1.5 * Math.sin(u * 0.6), s[1] - 2.5, ZS + 13 - 2 * u * 0.4], [s[0] - 1.5, s[1] + 2.4, s[2]], 34) },     // up at the dolls, Ivy next to the newest star
      shelfWide: () => { const s = S.shelf.slot(2); free([s[0] - 19, s[1] - 7, ZS + 30 - 2.5 * ease(cl(u / 3))], [s[0] - 4, s[1] + 0.5, s[2]], 46) },
      shelfFinal: () => { const s = S.shelf.slot(S.kipAt), h = nora.head.getWorldPosition(new T.Vector3()), pos = [h.x + 0.9, h.y + 0.4, h.z + 3.2], dist = Math.hypot(s[0] - pos[0], s[1] - pos[1], s[2] - pos[2]); free(pos, [s[0], s[1] + 2.4, s[2]], 28, dist) },   // over Nora's shoulder, her blurred head in front, the shelf sharp ahead
    }
    ;(SHOTS[kind] ?? SHOTS.wideStage)()
    // light: golden-hour sun + warm fill; on the twist beats the light cools and dims (b.mood 0..1)
    S.mood('dusk', [0, 0, ZS + 8]); S.w.sun.intensity *= 1.15; S.w.hemi.intensity *= 0.78; S.stage.tick(t); S.town.tick(t)   // stronger key, softer fill: depth instead of flat light
    const cold = cl(b.mood ?? 0); if (cold > 0) { S.w.sun.color.lerp(new T.Color('#8fa8ff'), 0.55 * cold); S.w.sun.intensity *= 1 - 0.3 * cold; S.w.hemi.color.lerp(new T.Color('#9db6ff'), 0.5 * cold) }
    spotOn(S.rig, b.spot === 'milo' ? S.milo : b.spot === 'none' ? null : act !== 'none' && !doll ? kip : null, b.spot === 'none' || doll || act === 'none' ? 0 : 0.55)
    camera.fov *= 1 - 0.05 * ease(cl(u / 3)); camera.updateProjectionMatrix()   // camera life: only a gentle push-in (shake is reserved for the giant's clap)
    d.done()
    const subject = /^nora/.test(kind) ? nora.head : /Hero|Stage|Hands|Shoulder|POV/.test(kind) ? G.parts.head : /^shelf|crowdHigh/.test(kind) ? null : kip.head
    S.crowd.step(t, { camera, excite: b.crowd === 'cheer' ? 0.85 : 0.1, focus: subject?.getWorldPosition(new T.Vector3()) })
    // reactive faces: the crowd mirrors the act (oh on the rope, scared when the giant points, delighted at the clap, frozen at the end)
    const cf = [].concat(b.crowdFace ?? []); if (cf.length) S.crowd.people.forEach((c, i) => c.setFace(cf[i % cf.length]))
  },

  render({ renderer, scene, camera, state }) {
    if (!renderer.shadowMap.enabled) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap }   // soft volumetric-looking shadows from the golden sun
    renderShot(renderer, scene, camera, { dof: state?.dof ?? null, blur: 0.014, aperture: 0.0016 })   // close shots get a blurred background; wides stay crisp
  },
  overlay(env) {
    const { ctx, W, H, globalT } = env
    grade(ctx, W, H, { look: 'golden', amount: 1, bloom: 0.2, grain: 0.025, t: globalT, contrast: 1.12 })   // golden-hour grade, bloom on the string lights and glowing eyes
    const st = env.state, bt = env.story.beats[env.index]
    if (st.whip > 0) whipBlur(ctx, W, H, st.whip, st.whipDir)
    if (bt?.tone === 'danger') dangerVignette(ctx, W, H, Math.min(1, env.raw / 0.35) * 0.65)
    if (st.flash > 0) { ctx.save(); ctx.fillStyle = `rgba(255,255,255,${0.55 * st.flash})`; ctx.fillRect(0, 0, W, H); ctx.restore() }
    captions(env)
  },
}
