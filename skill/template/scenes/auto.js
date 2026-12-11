// Generic scene for the daily bot: everything comes from story.json (no per-video scene code).
// story.auto = { world, theme, seed, hero:{...}, friend:{...} }
// beats[i] = { who, face, move, shot, emote, react, tone, sign, bang, punch }  (see auto/make_story.py)
// The Roblox machinima grammar: a cut every ~1-2 s (whip-pans, crash zooms into shocked faces), snappy emotes, plastic look with
// rim light + contact shadows, "!" / sweat / rule-sign billboards, red danger flash when a town rule is broken.
import { setThree, Classic, world, grade, loadMouth, renderShot, loadFonts, direct, captions, snap, stage, spotOn, dangerTint, dangerVignette, whipBlur, LOOK } from '../lib/blocky/index.js'

const SPOT = { hero: [-2.4, 6], friend: [2.4, 6], boss: [0, -9] }   // the giant boss looms behind the kids
const SHOCKED = ['shock', 'scared', 'oh', 'scream', 'freezing']

export default {
  async create(env) {
    const { THREE, scene } = env
    setThree(THREE); await loadFonts()
    const a = env.story.auto
    const w = world({ kind: a.world, theme: a.theme, seed: a.seed }); scene.add(w.root); scene.fog = w.fog
    const S = { mouth: await loadMouth(), mood: w.mood, w, kd: 0 }
    for (const k of ['hero', 'friend']) { S[k] = Classic(a[k]); scene.add(S[k].root) }
    // the giant host: pale, tall, top hat, always smiling wrong (story.auto.boss = { color, scale })
    const bs = a.boss ?? {}
    S.boss = Classic({ name: 'boss', skin: '#b9c4c0', top: { kind: 'tee', color: bs.color ?? '#8b1e2d' }, pants: { kind: 'jeans' }, hair: { style: 'none', color: '#111111' }, scale: bs.scale ?? 4.2, seed: 7 })
    try { S.boss.wear('tophat', '#16161a', bs.color ?? '#8b1e2d') } catch (e) { console.warn('boss hat:', e.message) }
    scene.add(S.boss.root)
    S.stage = stage(scene)   // rim light behind the cast + a spotlight for rule-broken moments
    LOOK.bg = 1.0; LOOK.env = 0.55
    return S
  },
  update(env) {
    const { state: S, globalT: t, index: k, raw, story } = env, b = story.beats[k], dur = env.beat?.dur ?? 3
    const d = direct(env, [S.hero, S.friend, S.boss])
    const who = b.who === 'friend' || b.who === 'boss' ? b.who : 'hero', big = who === 'boss'
    const other = who === 'hero' ? 'friend' : 'hero', spk = S[who], lis = S[other]   // the giant is always watched over the kids' shoulders
    const [sx, sz] = SPOT[who], yaw = who === 'hero' ? 20 : who === 'friend' ? -20 : 0, shocked = SHOCKED.includes(b.face)
    const punch = b.punch ?? (shocked || ['freeze', 'flinch', 'fall'].includes(b.emote) || b.tone === 'danger')

    // a cut every 1.1-1.9 s so no frame sits still
    const cuts = []; for (let x = 1.1, i = 0; x < dur - 0.55; i++) { cuts.push(+x.toFixed(2)); x += 1.1 + ((k * 7 + i * 5) % 4) * 0.2 }
    const n = d.cutAt(...cuts)

    // the speaker: runs in from the side, or stands and acts; the listener stares or reacts
    if (b.move === 'run' && !big && raw < 0.8) d.enter(spk, [sx, sz], [sx + (who === 'hero' ? -9 : 9), sz + 2], 0.8, b.face, raw)
    else d.show(spk, sx, 0, sz, yaw, big && b.face === 'neutral' ? 'creepy' : b.face)
    d.show(lis, SPOT[other][0], 0, SPOT[other][1], other === 'hero' ? 20 : -20, 'stare')
    if (b.boss && !big) { d.show(S.boss, 0, 0, SPOT.boss[1] - 2, 0, 'creepy'); d.gest(S.boss) }   // the giant is in the background of this beat

    const act = b.emote && b.emote !== 'none' ? b.emote : (k % 4 === 3 ? 'hips' : null)
    if (act) d.emote(spk, act, b.emoteAt ?? 0.18); else d.gest(spk)
    const react = b.react && b.react !== 'none' ? b.react : b.tone === 'danger' ? 'freeze' : null
    if (react) d.emote(lis, react, 0.3)
    if (b.sign) d.sign(spk, b.sign, 0.25, 2.2)
    if (b.bang) d.mark(lis, '!', 0.3)

    if (b.move === 'jump') d.jump(spk, [sx, 0, sz], [sx, 0, sz], 0.3, { height: 2.5 })
    if (b.move === 'sparkle' || b.move === 'confetti') d.burst(b.move, 0.3, [sx, 6, sz])
    if (b.move === 'shake') d.shake(0.3, 0.6)
    if (b.speaks) d.talk(spk)   // narrated stories: mouths stay closed

    // camera: speaker -> crash zoom on the face -> over the shoulder / low / two-shot -> wide
    const kinds = big ? [['top', 'wide'].includes(b.shot) ? 'low' : (b.shot ?? 'low'), 'face', 'low', 'medium'] : [b.shot ?? 'medium', 'face', ['ots', 'low', 'two'][k % 3], 'wide'], kind = kinds[Math.min(n, 3)], side = (k + n) % 2 ? 12 : -12
    if (kind === 'ots') d.shot('ots', lis, { at: spk }); else if (kind === 'two') d.shot('two', spk, { with: lis, side }); else d.shot(kind, spk, { side })
    if (n === 1 && kind === 'face' && punch) d.crash(0.6)
    else if (n > 0 || (k > 0 && b.tone === 'danger')) { if ((k + n) % 2 === 0 || n === 2) d.whip((k + n) % 4 < 2 ? 1 : -1) }

    // the town rule is broken: sudden red/dark shift + spotlight on whoever did it, easing back to a warm tint
    const kd = 0   // red danger flash / vignette / spotlight switched off
    S.mood('day', [0, 0, 6]); dangerTint(S.w, kd); spotOn(S.stage, spk, kd); S.kd = kd
    env.state.camAmt = 0; env.state.shakes = []; env.state.flash = 0   // no camera vibration, no white flash
    d.done()
  },
  render({ renderer, scene, camera }) { renderer.shadowMap.enabled = false; renderShot(renderer, scene, camera, { dof: null }) },
  overlay(env) {
    const { ctx, W, H, state } = env, kd = state.kd ?? 0
    grade(ctx, W, H, { look: kd > 0.02 ? 'danger' : 'none', amount: 0.5 * kd, sat: 1.14, contrast: 1.12, bloom: 0.1, grain: 0.035, t: env.globalT })
    dangerVignette(ctx, W, H, kd); whipBlur(ctx, W, H, state.whip ?? 0, state.whipDir ?? 1)
    if ((state.flash ?? 0) > 0) { ctx.save(); ctx.globalAlpha = Math.min(0.85, state.flash); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore() }
    captions(env)
  },
}
