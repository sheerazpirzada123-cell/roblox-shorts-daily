// "The Show": a GIANT host on a wooden stage, a packed crowd below, a few tiny named avatars on the stage, in the town.
// Everything comes from story.json (story.show + beats), same engine as scenes/auto.js (see story.show.json).
//   story.show = { world, theme, seed, title, board, host: { height, hat, coat, trim, skin, eye ... }, kids: [{ name, seed }], crowd: { rows, perRow } }
//   beats[i]   = { who: 'host' | kid name, face, emote (host: clapBig | loomForward | pointDown | laughBig; kids: any Roblox emote),
//                  shot: lowHero | wideStage | crowdPOV | overShoulder | insertHands | face, crowd: 'cheer' | 'none', sign, speaks }
// Camera: slow push-ins only, a cut every ~2-3 s; a small avatar or lamp post is always in frame next to the giant for scale. No flash, no shake except a tiny one on each big clap.
import { setThree, someone, giant, clapFx, showStage, crowd, world, grade, loadMouth, renderShot, loadFonts, direct, captions, stage, LOOK } from '../lib/blocky/index.js'

const ZS = -28, SHOTS_HOST = ['lowHero', 'crowdPOV', 'wideStage', 'lowHero'], SHOTS_KID = ['face', 'overShoulder', 'wideStage', 'crowdPOV']
const SLOT = [[-8, 5.5], [0, 7], [8, 5.5]]   // where the kids stand on the deck, in front of the giant (x, z from the stage centre)

export default {
  async create(env) {
    const { THREE, scene } = env
    setThree(THREE); await loadFonts()
    const a = env.story.show ?? {}
    const w = world({ kind: a.world ?? 'city', theme: a.theme, seed: a.seed ?? 3 }); scene.add(w.root); scene.fog = w.fog
    const S = { mouth: await loadMouth(), mood: w.mood, w }
    S.stage = showStage({ x: 0, z: ZS, w: 46, d: 22, title: a.title ?? 'THE SATURDAY SHOW', board: a.board ?? 'SATURDAY\nSHOW' }); scene.add(S.stage.root)
    S.G = giant({ name: 'host', height: 6, ...(a.host ?? {}) }); scene.add(S.G.root)
    S.kids = (a.kids ?? [{ name: 'mia', seed: 11 }, { name: 'leo', seed: 23 }, { name: 'sam', seed: 37 }]).slice(0, 3).map((k) => { const c = someone(k.seed ?? 5, { name: String(k.name).toLowerCase(), scale: 1 }); scene.add(c.root); return c })
    S.crowd = crowd(w, { rows: a.crowd?.rows ?? 6, perRow: a.crowd?.perRow ?? 10, center: [0, ZS + 21], facing: Math.PI, seed: a.seed ?? 3, gap: 4.0 }); scene.add(S.crowd.root)
    const lamp = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 11, 10), new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.5 })), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff3c4' }))
    pole.position.y = 5.5; bulb.position.y = 11.4; lamp.add(pole, bulb); lamp.userData.castRoot = true; lamp.visible = false; scene.add(lamp); S.lamp = lamp   // scale cue
    S.rig = stage(scene)
    LOOK.bg = 1.0; LOOK.env = 0.55
    return S
  },
  update(env) {
    const { state: S, globalT: t, index: k, story, camera } = env, b = story.beats[k], dur = env.beat?.dur ?? 3, top = S.stage.top
    const d = direct(env, [S.G, ...S.kids])
    const who = String(b.who ?? 'host').toLowerCase(), host = who === 'host', spk = host ? S.G : S.kids.find((c) => c.name === who) ?? S.kids[0]
    // places: the giant behind, the kids in front of him on the deck looking up at him (the speaker turns toward the camera)
    d.show(S.G, 0, top, ZS - 1, 0, host ? b.face ?? 'neutral' : 'neutral')
    S.kids.forEach((c, i) => { const [sx, sz] = SLOT[i], me = c === spk && !host; d.show(c, sx, top, ZS + sz, me ? 14 * (i - 1 || 1) : 180 + (i - 1) * 14, me ? b.face ?? 'smile' : b.react && b.react !== 'none' && i === (k + 1) % 3 ? 'oh' : 'stare') })
    S.G.idle(t, 1); for (const c of S.kids) c.idle(t, 0.8)   // everyone breathes; an emote below takes over the pose
    const act = b.emote && b.emote !== 'none' ? b.emote : null
    if (act) { d.emote(spk, act, b.emoteAt ?? 0.2); if (host && act === 'clapBig') clapFx(d, S.G, b.emoteAt ?? 0.2, b.claps ?? 3) }
    if (b.react && b.react !== 'none') d.emote(S.kids[(k + 1) % 3] === spk ? S.kids[(k + 2) % 3] : S.kids[(k + 1) % 3], b.react, 0.4)
    if (b.sign) d.sign(spk, b.sign, 0.3, 2.2)
    if (b.speaks) d.talk(spk)   // narrated stories keep mouths closed; set speaks: true on the beats where the host should talk

    // camera: a slow shot, a cut every 2.2-3.2 s, every shot drifts; the giant is never alone in frame (kids / lamp post give scale)
    const cuts = []; for (let x = 2.4, i = 0; x < dur - 1.0; i++) { cuts.push(+x.toFixed(2)); x += 2.2 + ((k * 3 + i * 5) % 5) * 0.25 }
    const n = d.cutAt(...cuts), list = host ? [b.shot && b.shot !== 'face' ? b.shot : 'lowHero', ...SHOTS_HOST] : [b.shot ?? 'face', ...SHOTS_KID]
    let kind = list[Math.min(n, list.length - 1)]; if (kind === 'insertHands' && b.emote !== 'clapBig') kind = 'lowHero'
    const side = (k + n) % 2 ? 1 : -1, other = S.kids.find((c) => c !== spk) ?? S.kids[0]
    let P = null
    if ((kind === 'face' || kind === 'medium') && !host) d.shot(kind, spk, { side: side * 10 }); else P = d.giantShot(S.G, kind === 'face' || kind === 'medium' ? 'lowHero' : kind, { avatar: other, side })
    S.lamp.visible = !!(P && P.cue && kind !== 'overShoulder'); if (S.lamp.visible) S.lamp.position.set(P.cue[0], 0, P.cue[1])
    env.state.camAmt = 0; env.state.flash = 0   // no handheld wobble, no white flash (the clap shake from clapFx stays, it is tiny)

    S.mood('day', [0, 0, ZS + 20]); S.stage.tick(t)
    d.done()
    S.crowd.step(t, { camera, excite: b.crowd === 'cheer' ? 0.85 : 0.12 })
  },
  render({ renderer, scene, camera }) { renderer.shadowMap.enabled = false; renderShot(renderer, scene, camera, { dof: null }) },
  overlay(env) {
    const { ctx, W, H, globalT } = env
    grade(ctx, W, H, { look: 'carnival', amount: 1, bloom: 0.1, grain: 0.03, t: globalT })
    captions(env)
  },
}
