// Lip-sync data for scenes. `voice.mjs make` writes voice/mouth.json from the voice itself: for every video frame, how
// open the mouth is (loudness) and whether the sound is bright ("ee": wide) or dark ("oo": round). No AI model.
//   create:  state.mouth = await loadMouth()
//   update:  kid.speak(kidIsTalking ? mouthAt(state.mouth, globalT) : null)
let loading = null
export const loadMouth = () => (loading ??= fetch('voice/mouth.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null))
/** The mouth at second t of the whole video: { open, wide, round, beat } (0..1), or null when there is no voice data.
 * The mouth is exaggerated on purpose (Roblox decal faces flap wide): open is boosted, small sounds still snap open. */
export function mouthAt(mouth, t) {
  if (!mouth?.frames?.length) return null
  const [open, wide, round, beat] = mouth.frames[Math.min(mouth.frames.length - 1, Math.max(0, Math.round((t + 0.04) * mouth.fps)))]
  return { open: open > 0 ? Math.min(1, open * 1.25 + 0.12) : 0, wide, round, beat: beat ?? 0 }
}
/** 1 right on a syllable onset, falling to 0 over ~0.2 s: drives the head nod on every spoken syllable. */
export function syllable(mouth, t) {
  if (!mouth?.frames?.length) return 0
  const i = Math.round((t + 0.04) * mouth.fps), n = Math.ceil(0.2 * mouth.fps)
  for (let k = 0; k <= n; k++) { const f = mouth.frames[Math.min(mouth.frames.length - 1, Math.max(0, i - k))]; if (f && f[3]) return 1 - k / (n + 1) }
  return 0
}
