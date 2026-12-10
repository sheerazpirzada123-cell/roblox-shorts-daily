// Generic scene for the daily bot: everything comes from story.json (no per-video scene code).
// story.auto = { world, theme, seed, hero:{...}, friend:{...} }; beats[i] = { who, face, move, shot }
import { setThree, Classic, world, grade, loadMouth, renderShot, loadFonts, direct, captions } from '../lib/blocky/index.js'

const SPOT = { hero: [-2.4, 6], friend: [2.4, 6] }

export default {
  async create(env) {
    const { THREE, scene } = env
    setThree(THREE); await loadFonts()
    const a = env.story.auto
    const w = world({ kind: a.world, theme: a.theme, seed: a.seed }); scene.add(w.root); scene.fog = w.fog
    const S = { mouth: await loadMouth(), mood: w.mood }
    for (const k of ['hero', 'friend']) { S[k] = Classic(a[k]); scene.add(S[k].root) }
    return S
  },
  update(env) {
    const { state: S, globalT: t, index: k, raw, story } = env, b = story.beats[k]
    const d = direct(env, [S.hero, S.friend])
    const who = b.who === 'friend' ? 'friend' : 'hero', other = who === 'hero' ? 'friend' : 'hero'
    const c = d.show(S[who], SPOT[who][0], 0, SPOT[who][1], who === 'hero' ? 20 : -20, b.face)
    d.show(S[other], SPOT[other][0], 0, SPOT[other][1], other === 'hero' ? 20 : -20, 'stare')
    if (b.move === 'jump') d.jump(c, [SPOT[who][0], 0, 6], [SPOT[who][0], 0, 6], 0.3, { height: 2.5 })
    if (b.move === 'sparkle' || b.move === 'confetti') d.burst(b.move, 0.3, [SPOT[who][0], 6, 6])
    if (b.move === 'shake') d.shake(0.3, 0.4)
    // two cuts per line so the picture keeps changing
    d.shot(raw < 1.3 ? (b.shot ?? 'medium') : 'face', c)
    d.talk(c)
    S.mood('day', [0, 0, 6]); d.done()
  },
  render({ renderer, scene, camera }) { renderer.shadowMap.enabled = false; renderShot(renderer, scene, camera, { dof: null }) },
  overlay(env) { grade(env.ctx, env.W, env.H, { look: 'none' }); captions(env) },
}
