// Camera grammar of the reference look (pack v3 look-reference.md): close and low, wide lens feel, push-ins on ~40 %
// of shots, shake on impacts / runs / power moments, a roll on hits, soft background on close-ups (depth of field).
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { T, D } from './core.js'

/** Vertical field of view (camera.fov) per shot size: close-up, medium, wide. Never 70 on a close-up (bends blocky heads). */
export const LENS = { cu: 35, ms: 48, ws: 62 }

/**
 * The close-up: the camera straight in front of a character's face, a little below the eyes, looking up a touch.
 * fill = share of the frame width the head fills (0.5-0.7 for a close-up, 0.3-0.4 medium close).
 * side moves the camera to the character's left (+) or right (-) in units; turn swings it around the face in degrees.
 * Returns the distance from the camera to the face (use it as the focus distance).
 */
export function faceCam(camera, C, { fill = 0.55, fov = LENS.cu, height = -0.35, side = 0, turn = 0, look = [0, -0.1, 0] } = {}) {
  C.root.updateMatrixWorld(true)
  const head = C.head.getWorldPosition(new T.Vector3()), s = C.root.scale.x, yaw = C.root.rotation.y + D(turn)
  const fwd = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const dist = (C.size.HW * s / fill) * (16 / 9) / (2 * Math.tan(D(fov / 2))) + C.size.HD * s / 2
  camera.fov = fov; camera.near = 0.1; camera.far = 600; camera.updateProjectionMatrix()
  camera.position.copy(head).addScaledVector(fwd, dist).addScaledVector(right, side).add(new T.Vector3(0, height * s, 0))
  camera.lookAt(head.x + look[0], head.y + look[1] * s, head.z + look[2])
  return dist
}

const n3 = (t, a, b, c) => (Math.sin(t * a) + 0.6 * Math.sin(t * b + 1.3) + 0.35 * Math.sin(t * c + 2.1)) / 1.95
/** Screen shake: call after the camera is placed and aimed. amt 1 = a run, 2-3 = an impact (let it decay with the shot time). */
export function shake(camera, t, amt = 1) {
  camera.rotateX(D(0.7 * amt * n3(t, 31, 47, 73))); camera.rotateY(D(0.7 * amt * n3(t, 37, 53, 61))); camera.rotateZ(D(0.35 * amt * n3(t, 29, 43, 67)))
}
/**
 * "In this town..." establishing shot: a drone that starts almost straight down over the street (top-down, the town as a map)
 * and swoops down and back into a high angle that looks along the street. p = 0..1 (eased here), side = +1 / -1 swings it
 * to the right / left, center = [x, z] of the story spot. Returns { pos, look, fov, roll } for d.camFree(pos, look, fov, null);
 * roll is a dutch tilt in degrees that settles to 0.
 */
export function aerialPath(p, { side = 1, center = [0, 6] } = {}) {
  const k = Math.min(1, Math.max(0, p)), e = k * k * (3 - 2 * k), [cx, cz] = center
  return { pos: [cx + side * (3 + 7 * e), 50 - 24 * e, cz + 6 + 30 * e], look: [cx, 0.5 + 0.5 * e, cz - 12 * e], fov: 60 - 8 * e, roll: 4 * (1 - e) * side }
}

/**
 * High-angle shot over the crowd: from above and behind the camera side, looking down at the stage and the townspeople around it,
 * with a slow crane-down while the shot lasts. u = seconds since the shot began. Use with d.camFree(pos, look, fov, null).
 */
export function crowdPath(u = 0, { side = 1, center = [0, 3] } = {}) {
  const k = Math.min(1, Math.max(0, u / 1.2))
  return { pos: [center[0] + side * 4, 17 - 3 * k, center[1] + 21 - 3 * k], look: [center[0], 1.5, center[1] - 1], fov: 58 }
}

/** A roll on a hit or a fall: deg of dutch tilt (≤5, never two shots in a row). */
export const roll = (camera, deg) => camera.rotateZ(D(deg))

/** Roblox Studio daylight: a brighter, saturated sky and a stronger environment sheen so SmoothPlastic catches highlights. Scenes may change it. */
export const LOOK = { bg: 1.0, env: 0.55 }
let CMP = null
/**
 * Render the shot. dof = the focus distance in units (faceCam returns it) for a soft background on close-ups, or null
 * for a sharp frame (wides, inserts, signs). Tone mapping and exposure come from the renderer as usual.
 */
export function renderShot(renderer, scene, camera, { dof = null, blur = 0.01, aperture = 0.0014 } = {}) {
  if (!scene.userData.sheen) { scene.userData.sheen = true; const pm = new T.PMREMGenerator(renderer), sky = globalThis.FK_SKY; let photo = false; scene.traverse((o) => { if (o.userData.photoSky) photo = true }); scene.environment = photo && sky ? pm.fromEquirectangular(sky).texture : pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.userData.photoLit = photo; scene.environmentIntensity = photo ? 0.3 : 0; if (photo && sky) { scene.background = sky; scene.backgroundIntensity = 0.85; scene.traverse((o) => { if (o.userData.skyDome) o.visible = false }) } pm.dispose() } /* by day the photo sky's light fills the shadows (matte surfaces: soft fill, no mirror reflections) */ // soft reflections: plastic looks moulded, not painted
  if (scene.userData.photoLit) { scene.environmentIntensity = LOOK.env; if (scene.background === globalThis.FK_SKY) scene.backgroundIntensity = LOOK.bg }   // bright saturated day (day.hdr) + plastic sheen, every frame
  if (dof == null) { renderer.render(scene, camera); return }
  const size = renderer.getDrawingBufferSize(new T.Vector2())
  if (!CMP || CMP.renderer !== renderer) {
    const c = new EffectComposer(renderer), rp = new RenderPass(scene, camera), bp = new BokehPass(scene, camera, { focus: dof, aperture, maxblur: blur })
    c.addPass(rp); c.addPass(bp); c.addPass(new OutputPass()); CMP = { c, rp, bp, renderer, w: 0, h: 0 }
  }
  if (CMP.w !== size.x || CMP.h !== size.y) { CMP.c.setPixelRatio(1); CMP.c.setSize(size.x, size.y); CMP.w = size.x; CMP.h = size.y }
  CMP.rp.scene = CMP.bp.scene = scene; CMP.rp.camera = CMP.bp.camera = camera
  const u = CMP.bp.uniforms; u.focus.value = dof; u.aperture.value = aperture; u.maxblur.value = blur; u.nearClip.value = camera.near; u.farClip.value = camera.far; u.aspect.value = size.x / size.y
  CMP.c.render()
}

/**
 * Camera grammar for a GIANT (giant.js). Pure function of the shot time t (seconds since the shot began), so every frame
 * can be rendered alone; every shot has a slow push-in / drift so nothing sits still.
 * shot: 'lowHero' (near the floor, looking up at the face, fov 35) | 'wideStage' (stage + crowd) | 'crowdPOV' (crowd height, up to the stage)
 *       | 'overShoulder' (behind a small avatar, looking up; pass avatar) | 'insertHands' (close on the gloves)
 * opts: { t, avatar, dist (override), side (+1 / -1 moves the camera to the giant's left / right), drift (1) }
 * Returns { pos, look, fov, cue }: cue = [x, z] of a spot at the edge of the frame, where a small avatar or lamp post gives scale.
 */
export function giantPath(G, { shot = 'lowHero', t = 0, avatar = null, dist = 0, side = 1, drift = 1 } = {}) {
  G.root.updateMatrixWorld(true)
  const s = G.root.scale.x, yaw = G.root.rotation.y, p = G.root.position, e = (k) => k * k * (3 - 2 * k)
  const fwd = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
  const head = G.parts.head.getWorldPosition(new T.Vector3()), at = (d, r = 0, y = 0) => [p.x + fwd.x * d + right.x * r, y, p.z + fwd.z * d + right.z * r]
  const push = Math.min(1, t / 8) * drift, sway = Math.sin(t * 0.35) * drift, clamp = (v, a, b) => Math.min(b, Math.max(a, v))
  if (shot === 'wideStage') {
    const d = (dist || 24 * s) - 5 * s * push, pos = at(d, side * (3 * s * sway + 2 * s), 7 + 1.2 * s * (1 - push)), look = [p.x, 8 * s * 0.55, p.z]
    return { pos, look, fov: 56, cue: at(d * 0.45, -side * 0.3 * d * 0.5) }
  }
  if (shot === 'crowdPOV') {
    const d = dist || 17 * s, pos = at(d, side * (0.5 * d * 0.12 + 0.6 * s * sway), 3.4), up = e(clamp(t / 7, 0, 1)) * drift
    return { pos, look: [head.x, head.y * (0.55 + 0.4 * up), head.z], fov: 46, cue: at(d * 0.4, -side * 0.18 * d) }
  }
  if (shot === 'overShoulder') {
    const a = avatar ? avatar.root.position : new T.Vector3(...at(9 * s, side * 4, 0)), dx = p.x - a.x, dz = p.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L
    const pos = [a.x - ux * (4.2 - 0.9 * push) + uz * -side * 1.4, 5.8 + 0.3 * sway, a.z - uz * (4.2 - 0.9 * push) + ux * side * 1.4]
    return { pos, look: [head.x, head.y - 1.5 * s + 2 * s * e(clamp(t / 6, 0, 1)) * drift, head.z], fov: 44, cue: [a.x, a.z] }
  }
  if (shot === 'insertHands') {
    const l = G.parts.gloveL.getWorldPosition(new T.Vector3()), r = G.parts.gloveR.getWorldPosition(new T.Vector3()), m = l.clone().add(r).multiplyScalar(0.5)
    const d = (dist || 8.5 * s) - 1.2 * s * push, pos = [m.x + fwd.x * d + right.x * side * 1.2 * s * (0.4 + 0.5 * sway), m.y + 0.15 * s, m.z + fwd.z * d + right.z * side * 1.2 * s * (0.4 + 0.5 * sway)]
    return { pos, look: [m.x, m.y, m.z], fov: 40, cue: null }
  }
  // lowHero (default): the camera almost on the floor, the face high above it
  const d = (dist || 12.5 * s) - 2.2 * s * push, pos = [p.x + fwd.x * d + right.x * side * (1.2 * s + 1.8 * s * sway), 1.3, p.z + fwd.z * d + right.z * side * (1.2 * s + 1.8 * s * sway)]
  return { pos, look: [head.x, head.y + 0.25 * s + 0.6 * s * push, head.z], fov: 35, cue: at(d * 0.5, -side * 0.28 * d) }
}
/** giantPath applied straight to a camera (for scenes that do not go through direct()). Returns the path (with `cue`). */
export function giantCam(camera, G, opts = {}) {
  const P = giantPath(G, opts); camera.fov = P.fov; camera.near = 0.3; camera.far = 900; camera.updateProjectionMatrix()
  camera.position.set(...P.pos); camera.lookAt(...P.look); return P
}
