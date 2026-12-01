/* Radd stage: a rigged 3D stickman (Three.js) that walks a complaint into the decision gate,
 * celebrates the auto-approval, gets reversed by the verifier, turns around and walks back.
 * Procedural rig, no assets. Pauses off-screen and when the tab is hidden, caps pixel ratio,
 * and shows one still frame under prefers-reduced-motion. */
import * as THREE from './vendor/three.module.min.js';

const RED = 0xef233c, GREEN = 0x4ade80;
const T = 16.5; // loop length in seconds
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ss = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

function label(text, color = '#fff', w = 512, h = 96, font = '600 34px Manrope, Inter, sans-serif') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.72)'; g.strokeStyle = color; g.lineWidth = 3;
  const r = 28; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.fill(); g.stroke();
  g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
  const s = new THREE.Sprite(m); s.scale.set(w / h * 0.55, 0.55, 1); return s;
}

function build(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const mobile = matchMedia('(max-width: 700px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 3, 0.1, 100);

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-3, 6, 6); scene.add(key);
  const rim = new THREE.PointLight(RED, 60, 22); rim.position.set(4, 3, -3); scene.add(rim);
  const rim2 = new THREE.PointLight(RED, 30, 18); rim2.position.set(-6, 2, -2); scene.add(rim2);

  // floor: grid, path line, soft glow
  const grid = new THREE.GridHelper(40, 40, 0x5a1520, 0x2a0b10); grid.position.y = 0; scene.add(grid);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(24, 0.05), new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.7 }));
  path.rotation.x = -Math.PI / 2; path.position.y = 0.01; scene.add(path);

  // gate (vertical ring the complaint passes through)
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: RED, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
  const gate = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.07, 20, 96), gateMat);
  gate.rotation.y = Math.PI / 2; gate.position.set(4.2, 1.35, 0); scene.add(gate);
  const gate2 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 12, 80), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  gate2.rotation.y = Math.PI / 2; gate2.position.copy(gate.position); scene.add(gate2);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.1, 12), gateMat); pillar.position.set(4.2, 0.05, 0); scene.add(pillar);

  const lblGate = label('D3 · auto_approve · 210 USD', '#4ade80'); lblGate.position.set(4.2, 3.0, 0); scene.add(lblGate);
  const lblRev = label('D4 · TEMPORAL_CONTRADICTION · reversed', '#ff4d63', 640, 96, '600 30px Manrope, Inter, sans-serif'); lblRev.position.set(3.2, 3.0, 0); lblRev.scale.multiplyScalar(1.05); scene.add(lblRev);
  const lblD1 = label('D1 intent · D2 policy 8/8', '#b49bff'); lblD1.position.set(-0.8, 2.75, 0); scene.add(lblD1);

  // the stickman rig
  const mat = new THREE.MeshStandardMaterial({ color: 0xf4f4f5, emissive: 0xef233c, emissiveIntensity: 0.18, roughness: 0.35, metalness: 0.1 });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0xef233c, emissive: 0xef233c, emissiveIntensity: 0.9, roughness: 0.4 });
  const R = 0.045;
  const seg = (len) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(R, len, 6, 14), mat); m.position.y = -len / 2; return m; };
  const joint = (r = 0.06) => new THREE.Mesh(new THREE.SphereGeometry(r, 14, 14), jointMat);
  function limb(l1, l2) {
    const top = new THREE.Group(); top.add(seg(l1), joint());
    const mid = new THREE.Group(); mid.position.y = -l1; mid.add(seg(l2), joint(0.05));
    const end = new THREE.Group(); end.position.y = -l2; mid.add(end); top.add(mid);
    return { top, mid, end };
  }
  const root = new THREE.Group(); scene.add(root);
  const pelvis = new THREE.Group(); pelvis.position.y = 0.97; root.add(pelvis);
  const torso = new THREE.Group(); pelvis.add(torso);
  const spine = new THREE.Mesh(new THREE.CapsuleGeometry(R * 1.1, 0.52, 6, 14), mat); spine.position.y = 0.3; torso.add(spine);
  const chest = joint(0.075); chest.position.y = 0.58; torso.add(chest);
  const head = new THREE.Group(); head.position.y = 0.8; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 24), mat); skull.position.y = 0.02; head.add(skull);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 8, 40), jointMat); ring.rotation.x = Math.PI / 2; ring.position.y = -0.1; head.add(ring);
  const armL = limb(0.38, 0.36), armR = limb(0.38, 0.36), legL = limb(0.48, 0.47), legR = limb(0.48, 0.47);
  armL.top.position.set(0, 0.55, 0.2); armR.top.position.set(0, 0.55, -0.2); torso.add(armL.top, armR.top);
  legL.top.position.set(0, 0, 0.1); legR.top.position.set(0, 0, -0.1); pelvis.add(legL.top, legR.top);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; root.add(shadow);

  // the complaint: a small envelope card
  const cc = document.createElement('canvas'); cc.width = 256; cc.height = 176; const g = cc.getContext('2d');
  g.fillStyle = '#16060a'; g.fillRect(0, 0, 256, 176); g.strokeStyle = '#ef233c'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 170);
  g.fillStyle = '#ef233c'; g.font = '800 30px Manrope, sans-serif'; g.fillText('RD-1047', 18, 48);
  g.fillStyle = '#fff'; g.font = '600 24px Inter, sans-serif'; g.fillText('"45 days...', 18, 92); g.fillText('money back"', 18, 126);
  g.fillStyle = '#9a9aa6'; g.font = '700 22px sans-serif'; g.fillText('ردّ', 200, 150);
  const ctex = new THREE.CanvasTexture(cc); ctex.colorSpace = THREE.SRGBColorSpace;
  const card = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.03), [0, 1, 2, 3].map(() => jointMat).concat([new THREE.MeshBasicMaterial({ map: ctex }), new THREE.MeshBasicMaterial({ map: ctex })]));
  scene.add(card);
  const flash = new THREE.PointLight(GREEN, 0, 8); flash.position.copy(gate.position); scene.add(flash);

  const handPos = new THREE.Vector3(), tmp = new THREE.Vector3();
  const ease = (a, b, t) => lerp(a, b, ss(0, 1, t));

  function pose(t) {
    // ---- timeline: position and facing
    let x, face = 0, speedMode = 0;
    if (t < 2.6) x = ease(-8.2, -5.2, t / 2.6);
    else if (t < 4.6) x = -5.2;
    else if (t < 8.4) x = ease(-5.2, 2.3, (t - 4.6) / 3.8);
    else if (t < 12.0) x = 2.3;
    else if (t < 12.8) x = 2.3;
    else x = lerp(2.3, -8.6, ss(0, 1, (t - 12.8) / 3.7) * 0.0 + Math.pow(clamp((t - 12.8) / 3.7), 1.6));
    if (t >= 12.0 && t < 12.8) face = ss(12.0, 12.8, t); else if (t >= 12.8) face = 1;
    const dx = (() => { const t2 = t + 0.03; return Math.abs(posX(t2) - posX(t)) / 0.03; })();
    function posX(tt) {
      if (tt < 2.6) return ease(-8.2, -5.2, tt / 2.6);
      if (tt < 4.6) return -5.2;
      if (tt < 8.4) return ease(-5.2, 2.3, (tt - 4.6) / 3.8);
      if (tt < 12.8) return 2.3;
      return lerp(2.3, -8.6, Math.pow(clamp((tt - 12.8) / 3.7), 1.6));
    }
    x = posX(t);
    const walk = clamp(dx / 0.9);
    root.position.set(x, 0, 0);
    root.rotation.y = face * Math.PI;

    // ---- gait
    const dist = face > 0.5 ? (2.3 - x) : x;
    const phi = (dist / 1.45) * Math.PI * 2;
    const sw = Math.sin(phi), cw = Math.cos(phi);
    const idle = Math.sin(t * 1.7) * 0.5 + 0.5;
    legL.top.rotation.z = sw * 0.62 * walk; legR.top.rotation.z = -sw * 0.62 * walk;
    legL.mid.rotation.z = -Math.max(0, cw) * 0.95 * walk - 0.04; legR.mid.rotation.z = -Math.max(0, -cw) * 0.95 * walk - 0.04;
    pelvis.position.y = 0.97 - Math.abs(sw) * 0.03 * walk + Math.sin(t * 1.7) * 0.006 * (1 - walk);
    torso.rotation.z = -0.07 * walk + Math.sin(t * 1.7) * 0.025 * (1 - walk);
    torso.rotation.y = Math.sin(phi) * 0.12 * walk;
    head.rotation.z = Math.sin(t * 1.7 + 1) * 0.04 * (1 - walk);

    // arms: walk swing, or carrying the card, or cheering, or slumped
    const carry = (t < 8.4 || t >= 12.0) ? 1 : 0;           // right arm holds card out front
    const cheer = ss(9.2, 9.6, t) * (1 - ss(10.5, 10.9, t)); // both arms up
    const slump = ss(10.6, 11.1, t) * (1 - ss(12.2, 12.8, t));
    armL.top.rotation.z = -sw * 0.5 * walk + Math.sin(t * 1.7 + 2) * 0.05;
    armL.mid.rotation.z = 0.25 + 0.25 * walk;
    // right arm (card hand)
    const hold = carry * (1 - cheer);
    armR.top.rotation.z = lerp(sw * 0.5 * walk, 1.15, hold);
    armR.mid.rotation.z = lerp(0.25, 0.55, hold);
    // cheer: both arms overhead
    armL.top.rotation.z = lerp(armL.top.rotation.z, 2.7, cheer);
    armR.top.rotation.z = lerp(armR.top.rotation.z, 2.7, cheer);
    armL.mid.rotation.z = lerp(armL.mid.rotation.z, 0.2, cheer);
    armR.mid.rotation.z = lerp(armR.mid.rotation.z, 0.2, cheer);
    // slump: shoulders drop, head shake
    torso.rotation.z += -0.12 * slump + 0.0;
    armL.top.rotation.z = lerp(armL.top.rotation.z, 0.05, slump);
    armR.top.rotation.z = lerp(armR.top.rotation.z, 0.05, slump * (1 - hold));
    head.rotation.y = Math.sin((t - 10.9) * 11) * 0.5 * slump + (cheer * 0.0);
    head.rotation.x = 0.18 * slump;
    // reading the card while idle at x=-6
    const read = ss(2.8, 3.2, t) * (1 - ss(4.2, 4.6, t));
    head.rotation.x += 0.35 * read; armR.top.rotation.z = lerp(armR.top.rotation.z, 1.0, read * 0.4);

    // ---- card position: in hand, flies into gate, flies back
    root.updateMatrixWorld(true);
    armR.end.getWorldPosition(handPos);
    const front = new THREE.Vector3(face > 0.5 ? -0.28 : 0.28, 0.05, 0);
    const inHand = handPos.clone().add(front);
    const gatePos = gate.position.clone();
    let p = inHand, cardVis = 1;
    if (t >= 8.4 && t < 9.3) { p = inHand.clone().lerp(gatePos, ss(8.4, 9.3, t)); }
    else if (t >= 9.3 && t < 10.6) { p = gatePos.clone().add(new THREE.Vector3(0.0, Math.sin(t * 5) * 0.03, 0)); }
    else if (t >= 10.6 && t < 12.0) { p = gatePos.clone().lerp(inHand.clone().add(new THREE.Vector3(0, 0.0, 0)), ss(10.6, 12.0, t)); }
    card.position.copy(p);
    card.rotation.set(0, face * Math.PI * 0 + (t > 8.4 && t < 12 ? Math.PI / 2 * (1 - ss(10.6, 12, t) * 1) * (t < 10.6 ? ss(8.4, 9.3, t) : 1) : 0), 0);
    if (t < 8.4 || t >= 12.0) card.rotation.y = 0;
    card.scale.setScalar(clamp(t / 0.6) * (t > 15.8 ? 1 - ss(15.8, 16.4, t) : 1));

    // ---- gate and labels
    const gOn = ss(9.0, 9.3, t) * (1 - ss(10.4, 10.7, t));
    const rOn = ss(10.6, 10.9, t) * (1 - ss(12.4, 12.9, t));
    gateMat.emissive.setHex(rOn > 0.05 ? RED : gOn > 0.05 ? GREEN : RED);
    gateMat.emissiveIntensity = 0.5 + gOn * 2.4 + rOn * 2.8 + Math.sin(t * 3) * 0.08;
    flash.color.setHex(rOn > gOn ? RED : GREEN); flash.intensity = (gOn + rOn) * 40;
    gate2.material.color.setHex(rOn > 0.05 ? RED : gOn > 0.05 ? GREEN : 0xffffff);
    gate.rotation.x = t * 0.25; gate2.rotation.x = -t * 0.4;
    lblGate.material.opacity = gOn; lblGate.position.y = 3.0 + (1 - gOn) * -0.15;
    lblRev.material.opacity = rOn;
    lblD1.material.opacity = ss(5.6, 6.0, t) * (1 - ss(7.4, 7.8, t));
    lblD1.position.x = x + 0.9;
    shadow.scale.setScalar(1 + walk * 0.1);
  }

  let aspect = 3;
  function resize() {
    const w = canvas.clientWidth || 800, h = canvas.clientHeight || 260;
    renderer.setSize(w, h, false); aspect = w / h; camera.aspect = aspect;
    const half = aspect < 2 ? 6.2 : 6.8; // half visible world width
    const dist = half / (Math.tan((camera.fov * Math.PI) / 360) * aspect);
    camera.userData.dist = Math.max(8, dist); camera.updateProjectionMatrix();
  }
  let mx = 0;
  addEventListener('pointermove', (e) => { mx = (e.clientX / innerWidth - 0.5); }, { passive: true });
  function draw(t) {
    pose(t);
    const d = camera.userData.dist;
    camera.position.set(mx * 1.6 + Math.sin(t * 0.25) * 0.5, 2.0, d);
    camera.lookAt(-0.3, 1.35 + (aspect < 2 ? 0.2 : 0), 0);
    renderer.render(scene, camera);
  }
  return { resize, draw, renderer };
}

export function startStage(canvas) {
  let ctx;
  try { ctx = build(canvas); } catch (e) { canvas.parentElement.hidden = true; return null; }
  ctx.resize(); new ResizeObserver(() => { ctx.resize(); }).observe(canvas);
  let visible = true, raf = 0, t0 = performance.now(), manual = null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = (now) => {
    raf = 0;
    if (visible && !document.hidden) { ctx.draw(((now - t0) / 1000) % T); raf = requestAnimationFrame(frame); }
  };
  const kick = () => { if (!raf && !reduce && manual === null) raf = requestAnimationFrame(frame); };
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) { t0 = performance.now() - (manual ?? 0) * 1000; kick(); } }).observe(canvas);
  document.addEventListener('visibilitychange', kick);
  if (reduce) ctx.draw(7.0); else kick();
  const api = { T, setTime(t) { manual = t; cancelAnimationFrame(raf); raf = 0; ctx.draw(t); }, resume() { manual = null; kick(); } };
  window.__stick = api; return api;
}
