'use strict';
/* Aurora Fjord Post — a dawn mail run over a northern fjord.
   You fly a little floatplane up the waterway before sunrise: thread the
   aurora hoops for combo, drop mail parcels onto the lit village docks,
   then put her down on the ice strip at the head of the fjord.
   Everything is drawn with plain canvas paths; no assets, no network. */

const cv = document.getElementById('sky');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- the fjord ---------- */
// The waterway snakes north (-z). Its centre line wanders, the walls climb
// steeply either side, and snow takes over above the tree line.
const FJORD_LEN = 9200;              // metres of flyable waterway
function centreX(z) { return Math.sin(z * 0.00042) * 260 + Math.sin(z * 0.00113 + 1.7) * 90; }
function ridgeNoise(x, z) {
  return Math.sin(x * 0.011 + z * 0.004) * 26
       + Math.sin(x * 0.004 - z * 0.009 + 2.1) * 44
       + Math.sin((x + z) * 0.021) * 11;
}
function terrainH(x, z) {
  const d = Math.abs(x - centreX(z));
  const shore = 235;                                  // half-width of open water
  if (d < shore) return -4 + Math.sin(z * 0.05 + x * 0.03) * 0.35;   // the water itself
  const t = (d - shore) / 900;
  let h = Math.pow(t, 1.9) * 385 + ridgeNoise(x, z) * clamp(t, 0, 1);
  h += Math.max(0, Math.sin(z * 0.0009 + 0.6)) * 90 * clamp(t, 0, 1);
  return Math.max(0.5, h);
}
const isWater = (x, z) => Math.abs(x - centreX(z)) < 232 && terrainH(x, z) < 1;

// Ice strip at the head of the fjord (the landing goal) and the home dock.
const STRIP = { z: -FJORD_LEN + 420, len: 640, halfW: 26 };
STRIP.x = centreX(STRIP.z);
const HOME = { z: 60 };
HOME.x = centreX(HOME.z);

// Aurora hoops strung along the route, alternating height and offset.
const HOOPS = [];
for (let i = 0; i < 9; i++) {
  const z = -950 - i * 880;
  HOOPS.push({
    z, x: centreX(z) + Math.sin(i * 2.3) * 95,
    y: 150 + (i % 3) * 85 + Math.sin(i * 1.4) * 25,
    r: 46, taken: false, pulse: i * 0.7,
  });
}
// Villages hugging the shore: a dock ring to drop mail into, lit cabins.
const VILLAGES = [];
const VILLAGE_NAMES = ['Skardvik', 'Myrholt', 'Tindnes', 'Bjorghamn', 'Ravnsund', 'Eldvik'];
for (let i = 0; i < VILLAGE_NAMES.length; i++) {
  const z = -1500 - i * 1250;
  const side = i % 2 === 0 ? 1 : -1;
  const x = centreX(z) + side * 285;
  const cabins = [];
  let seed = 1234 + i * 777;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let c = 0; c < 14; c++) {
    const cx = x + (rnd() - 0.5) * 150, cz = z + (rnd() - 0.5) * 190;
    cabins.push({ x: cx, z: cz, y: Math.max(2, terrainH(cx, cz)), s: 7 + rnd() * 6, lit: rnd() > 0.25 });
  }
  VILLAGES.push({ name: VILLAGE_NAMES[i], x, z, dockX: centreX(z) + side * 165, dockZ: z, cabins, delivered: false });
}

/* ---------- flight state ---------- */
const S = {
  mode: 'title',            // title | fly | done | crashed
  t: 0, runTime: 0,
  pos: { x: HOME.x, y: 3, z: HOME.z },
  heading: 0,               // radians, 0 = north (-z), +east; start facing up-fjord
  pitch: 0, bank: 0,
  speed: 0, throttle: 0, vy: 0,
  airborne: false, onStrip: false,
  parcels: 6, hoops: 0, combo: 0, bestCombo: 0, delivered: 0,
  score: 0, msg: '', msgT: 0, shake: 0,
  cam: 'chase',             // chase | cockpit (key C)
  drops: [],                // falling parcels
  verdict: '', detail: '',
};
function resetRun() {
  S.mode = 'fly'; S.runTime = 0;
  S.pos = { x: HOME.x, y: 3, z: HOME.z };
  S.heading = 0; S.pitch = 0; S.bank = 0;
  S.speed = 0; S.throttle = 0; S.vy = 0;
  S.airborne = false; S.onStrip = false;
  S.parcels = 6; S.hoops = 0; S.combo = 0; S.bestCombo = 0; S.delivered = 0;
  S.score = 0; S.drops = []; S.verdict = ''; S.detail = '';
  HOOPS.forEach(h => h.taken = false);
  VILLAGES.forEach(v => v.delivered = false);
  say('Throttle up (Shift) — lift off the water, follow the hoops north.');
}
function say(text, secs = 4.5) { S.msg = text; S.msgT = secs; }

/* ---------- input ---------- */
const keys = {};
let mouse = { x: 0.5, y: 0.5, seen: false };
addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Enter' && S.mode !== 'fly') { resetRun(); ensureAudio(); }
  if (e.code === 'KeyR' && S.mode !== 'title') resetRun();
  if (e.code === 'KeyC') S.cam = S.cam === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'Space') dropParcel();
  if (e.code === 'KeyP') S.paused = !S.paused;
});
addEventListener('keyup', e => keys[e.code] = false);
cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  mouse = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, seen: true };
});
cv.addEventListener('mousedown', () => {
  ensureAudio();
  if (S.mode !== 'fly') resetRun(); else dropParcel();
});
cv.addEventListener('wheel', e => { S.throttle = clamp(S.throttle - Math.sign(e.deltaY) * 0.08, 0, 1); }, { passive: true });

function dropParcel() {
  if (S.mode !== 'fly' || !S.airborne) return;
  if (S.parcels <= 0) { say('Mail bag empty — hoops and the landing still count.'); return; }
  S.parcels--;
  const fx = Math.sin(S.heading), fz = -Math.cos(S.heading);
  S.drops.push({
    x: S.pos.x, y: S.pos.y - 2, z: S.pos.z,
    vx: fx * S.speed * 0.82, vz: fz * S.speed * 0.82, vy: S.vy - 1, spin: 0,
  });
  blip(520, 0.09, 'triangle', 0.05);
}

/* ---------- sound (synthesised, starts on first gesture) ---------- */
let AC = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(lp).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  } catch (err) { AC = null; }
}
function blip(freq, dur, type = 'sine', vol = 0.08) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
}
const chime = () => { blip(880, 0.18); setTimeout(() => blip(1318, 0.3), 90); };

/* ---------- physics ---------- */
const STALL = 23;             // m/s where the wing gives up (floats are draggy, wing is honest)
function step(dt) {
  if (S.mode !== 'fly' || S.paused) return;
  S.runTime += dt;
  // throttle: Shift/Ctrl, W/S also nudge it on the water
  if (keys.ShiftLeft || keys.ShiftRight) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.ControlLeft || keys.ControlRight) S.throttle = clamp(S.throttle - dt * 0.7, 0, 1);
  // steering: keys, or mouse position relative to centre
  let rollIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let pitchIn = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  if (mouse.seen && !rollIn && !pitchIn) {
    rollIn = clamp((mouse.x - 0.5) * 2.4, -1, 1);
    pitchIn = clamp((0.5 - mouse.y) * 2.2, -1, 1);
    if (Math.abs(rollIn) < 0.08) rollIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  const authority = clamp(S.speed / 45, 0.25, 1);
  S.bank = lerp(S.bank, rollIn * 0.95, 1 - Math.exp(-dt * 3.2));
  S.pitch = lerp(S.pitch, pitchIn * 0.34, 1 - Math.exp(-dt * 2.6));
  if (S.airborne) S.heading = wrapAngle(S.heading + Math.sin(S.bank) * 0.62 * authority * dt * (46 / Math.max(30, S.speed)));
  // energy: thrust vs drag vs gravity along the flight path
  const thrust = S.throttle * 26;
  const drag = 0.0038 * S.speed * S.speed + (S.airborne ? 0 : 2.2);
  S.speed = clamp(S.speed + (thrust - drag - Math.sin(S.pitch) * 9.8 * (S.airborne ? 1 : 0)) * dt, 0, 96);
  const lift = clamp((S.speed - STALL) / 26, 0, 1);
  const targetVy = S.airborne ? Math.sin(S.pitch) * S.speed * lift * 0.72 - (1 - lift) * 7 : 0;
  S.vy = lerp(S.vy, targetVy, 1 - Math.exp(-dt * 2.2));
  const fx = Math.sin(S.heading), fz = -Math.cos(S.heading);
  const prev = { ...S.pos };
  S.pos.x += fx * S.speed * Math.cos(S.pitch) * dt;
  S.pos.z += fz * S.speed * Math.cos(S.pitch) * dt;
  S.pos.y += S.vy * dt;
  S.pos.y = Math.min(S.pos.y, 900);
  // leaving the water / touching down
  const ground = Math.max(terrainH(S.pos.x, S.pos.z), 0);
  const onStripNow = Math.abs(S.pos.x - STRIP.x) < STRIP.halfW && Math.abs(S.pos.z - STRIP.z) < STRIP.len / 2;
  if (!S.airborne) {
    S.pos.y = ground + 3;
    if (onStripNow && S.speed < 32 && S.runTime > 45) return finishLanding(true);
    if (S.speed > 33 && pitchIn > 0.25) { S.airborne = true; S.pos.y += 2; say('Airborne. Hoops ahead — parcels on Space or click.'); }
  } else if (S.pos.y <= ground + 3.2) {
    const gentle = S.vy > -8.5, level = Math.abs(S.bank) < 0.45, slow = S.speed < 58;
    if (onStripNow && gentle && level) return finishLanding(slow);
    if (isWater(S.pos.x, S.pos.z) && gentle && level && S.speed < 52) {
      S.airborne = false; S.vy = 0; S.pos.y = 3;
      say('Splashed down safely. Throttle up and lift off again.');
    } else return crash(ground > 2 ? 'You flew into the fjord wall.' : 'Too hard a arrival on the water.');
  }
  S.onStrip = onStripNow;
  checkHoops(prev);
  stepDrops(dt);
  if (S.msgT > 0) S.msgT -= dt;
  if (engineOsc) {
    engineOsc.frequency.value = 48 + S.throttle * 85 + S.speed * 0.35;
    engineGain.gain.value = S.mode === 'fly' ? 0.012 + S.throttle * 0.035 : 0;
  }
}
function checkHoops(prev) {
  for (const h of HOOPS) {
    if (h.taken) continue;
    const crossed = (prev.z - h.z) * (S.pos.z - h.z) <= 0 && Math.abs(prev.z - h.z) < 400;
    if (!crossed || !S.airborne) continue;
    const dx = S.pos.x - h.x, dy = S.pos.y - h.y;
    if (dx * dx + dy * dy < h.r * h.r) {
      h.taken = true; S.hoops++; S.combo++;
      S.bestCombo = Math.max(S.bestCombo, S.combo);
      const pts = 150 + (S.combo - 1) * 60;
      S.score += pts; chime();
      say(`Aurora hoop ${S.hoops}/9  +${pts}${S.combo > 1 ? `  (combo ×${S.combo})` : ''}`, 2.6);
    } else if (Math.abs(S.pos.z - h.z) < 30 && S.combo > 0) {
      S.combo = 0; say('Hoop missed — combo reset.', 2.2);
    }
  }
}
function stepDrops(dt) {
  for (const d of S.drops) {
    d.vy -= 9.8 * dt * 0.55;                       // parcel under a little canopy
    d.vx *= (1 - dt * 0.35); d.vz *= (1 - dt * 0.35);
    d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.spin += dt * 3;
    const floor = Math.max(terrainH(d.x, d.z), 0);
    if (d.y <= floor + 1 && !d.done) {
      d.done = true;
      let best = null, bestD = 1e9;
      for (const v of VILLAGES) {
        const dist = Math.hypot(d.x - v.dockX, d.z - v.dockZ);
        if (dist < bestD) { bestD = dist; best = v; }
      }
      if (best && bestD < 85 && !best.delivered) {
        best.delivered = true; S.delivered++;
        const pts = bestD < 35 ? 400 : 250;
        S.score += pts; chime();
        say(`Mail delivered to ${best.name}  +${pts}  (${S.delivered}/6 villages)`, 3.4);
      } else if (best && best.delivered && bestD < 85) {
        say(`${best.name} already has its mail.`, 2.4);
      } else {
        say('Parcel lost in the fjord. Lead the dock ring more.', 2.6); blip(220, 0.25, 'sine', 0.06);
      }
    }
  }
  S.drops = S.drops.filter(d => !d.done || S.t - (d.doneAt || (d.doneAt = S.t)) < 2);
}
function finishLanding(slow) {
  S.mode = 'done'; S.airborne = false;
  const timeBonus = Math.max(0, Math.round(900 - S.runTime * 2));
  const landPts = slow ? 600 : 350;
  S.score += landPts + timeBonus;
  S.verdict = slow ? 'Butter-smooth on the ice.' : 'Down in one piece — a bit hot, but down.';
  S.detail = `Hoops ${S.hoops}/9 · Villages ${S.delivered}/6 · Best combo ×${Math.max(1, S.bestCombo)} · Landing +${landPts} · Time bonus +${timeBonus}`;
  chime(); setTimeout(chime, 350);
}
function crash(why) {
  S.mode = 'crashed'; S.shake = 14; S.verdict = why;
  S.detail = `Hoops ${S.hoops}/9 · Villages ${S.delivered}/6 · Score kept: ${S.score}`;
  blip(90, 0.6, 'sawtooth', 0.12);
}

/* ---------- rendering ---------- */
let CAM = null;
function buildCamera() {
  const fx = Math.sin(S.heading), fz = -Math.cos(S.heading);
  const lookPitch = S.pitch * 0.55 - 0.012;
  const f = norm3(fx * Math.cos(lookPitch), Math.sin(lookPitch), fz * Math.cos(lookPitch));
  const back = S.cam === 'cockpit' ? 2 : 46, up = S.cam === 'cockpit' ? 3.4 : 16;
  const eye = { x: S.pos.x - fx * back, y: S.pos.y + up, z: S.pos.z - fz * back };
  const r = norm3(f.z * 0 - f.y * 0 + Math.cos(S.heading), 0, Math.sin(S.heading)); // right = east when facing north
  const u = cross(r, f);
  CAM = { eye, f, r, u, focal: 705 };
}
const norm3 = (x, y, z) => { const m = Math.hypot(x, y, z) || 1; return { x: x / m, y: y / m, z: z / m }; };
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function project(x, y, z) {
  const dx = x - CAM.eye.x, dy = y - CAM.eye.y, dz = z - CAM.eye.z;
  const cz = dx * CAM.f.x + dy * CAM.f.y + dz * CAM.f.z;
  if (cz < 4) return null;
  const cx = dx * CAM.r.x + dy * CAM.r.y + dz * CAM.r.z;
  const cy = dx * CAM.u.x + dy * CAM.u.y + dz * CAM.u.z;
  return { x: W / 2 + (cx / cz) * CAM.focal, y: H / 2 - (cy / cz) * CAM.focal, z: cz, s: CAM.focal / cz };
}
function poly(pts, fill) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, '#071a30'); g.addColorStop(0.45, '#0e3350');
  g.addColorStop(0.78, '#2c5a72'); g.addColorStop(1, '#c97e4e');   // dawn band low in the north
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars, fading toward the dawn
  ctx.fillStyle = 'rgba(230,242,255,0.85)';
  for (let i = 0; i < 150; i++) {
    const sx = (i * 173.3) % W, sy = (i * 97.7) % (H * 0.5);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(S.t * 0.7 + i * 1.7));
    ctx.globalAlpha = tw * (1 - sy / (H * 0.55)) * 0.8;
    ctx.fillRect(sx, sy, i % 9 === 0 ? 2.4 : 1.4, i % 9 === 0 ? 2.4 : 1.4);
  }
  ctx.globalAlpha = 1;
  // moon
  const mx = W * 0.82, my = H * 0.14;
  const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
  mg.addColorStop(0, 'rgba(240,248,255,0.5)'); mg.addColorStop(1, 'rgba(240,248,255,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 90, 0, TAU); ctx.fill();
  ctx.fillStyle = '#eef5fb'; ctx.beginPath(); ctx.arc(mx, my, 21, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(180,198,214,0.55)';
  [[-6, -4, 4], [7, 6, 3], [2, -10, 2.6]].forEach(([ox, oy, r]) => { ctx.beginPath(); ctx.arc(mx + ox, my + oy, r, 0, TAU); ctx.fill(); });
  // aurora ribbons: layered sine curtains in green and violet
  for (let band = 0; band < 3; band++) {
    const baseY = 62 + band * 46, amp = 26 + band * 9;
    ctx.beginPath();
    for (let x = -20; x <= W + 20; x += 16) {
      const y = baseY + Math.sin(x * 0.004 + S.t * 0.22 + band * 1.9) * amp
                      + Math.sin(x * 0.011 - S.t * 0.13 + band) * 10;
      x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    for (let x = W + 20; x >= -20; x -= 16) {
      const y = baseY + 74 + band * 22 + Math.sin(x * 0.004 + S.t * 0.22 + band * 1.9) * amp;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const ag = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 120);
    const cols = [['rgba(64,255,170,', 'rgba(64,255,170,0)'], ['rgba(90,220,255,', 'rgba(90,220,255,0)'], ['rgba(190,120,255,', 'rgba(190,120,255,0)']][band];
    ag.addColorStop(0, cols[0] + '0.42)'); ag.addColorStop(0.55, cols[0] + '0.20)'); ag.addColorStop(1, cols[1]);
    ctx.fillStyle = ag; ctx.fill();
  }
}

function shadeFor(h, slope, dist) {
  const fog = clamp(dist / 5200, 0, 0.82);
  let r, g, b;
  if (h < 1) { r = 16; g = 58; b = 84; }                              // fjord water
  else if (h < 26) { r = 38; g = 74; b = 58; }                       // shore scrub
  else if (h < 295) { r = 24; g = 62; b = 50; }                      // pine forest
  else if (h < 420) { r = 62; g = 76; b = 92; }                      // bare rock
  else { r = 226; g = 236; b = 244; }                                // snow
  const li = clamp(1.08 - slope * 0.55, 0.55, 1.12);
  r = lerp(r * li, 196, fog * 0.55); g = lerp(g * li, 150, fog * 0.5); b = lerp(b * li, 128, fog * 0.42);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function drawTerrain() {
  const fx = Math.sin(S.heading), fz = -Math.cos(S.heading);
  const rx = Math.cos(S.heading), rz = Math.sin(S.heading);
  const rows = [];
  for (let i = 0; i <= 34; i++) {
    const d = 30 * Math.pow(1.185, i);                    // geometric rows to the horizon
    rows.push(d);
  }
  const cols = 25, halfSpan = 1500;
  // precompute projected grid, far row first for painter's order
  const grid = rows.map(d => {
    const cxp = S.pos.x + fx * d, czp = S.pos.z + fz * d;
    const span = halfSpan * clamp(d / 900, 0.32, 1.6);
    const row = [];
    for (let j = 0; j <= cols; j++) {
      const off = (j / cols - 0.5) * 2 * span;
      const wx = cxp + rx * off, wz = czp + rz * off;
      const h = terrainH(wx, wz);
      row.push({ wx, wz, h, p: project(wx, h, wz) });
    }
    return row;
  });
  for (let i = grid.length - 2; i >= 0; i--) {
    for (let j = 0; j < cols; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d2 = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !d2.p) continue;
      const hMid = (a.h + b.h + c.h + d2.h) / 4;
      const slope = clamp(Math.abs(c.h - a.h) / 160, 0, 1);
      poly([a.p, b.p, c.p, d2.p], shadeFor(hMid, slope, rows[i]));
      if (hMid < 1 && (i + j) % 3 === 0) {                 // dawn glitter on the water
        ctx.fillStyle = 'rgba(255,190,120,0.10)';
        const gx = (a.p.x + c.p.x) / 2, gy = (a.p.y + c.p.y) / 2;
        ctx.fillRect(gx - 9 * a.p.s * 0.06, gy, 18 * a.p.s * 0.06 + 2, 1.6);
      }
    }
  }
}

function drawStrip() {
  const z0 = STRIP.z - STRIP.len / 2, z1 = STRIP.z + STRIP.len / 2;
  const corners = [
    project(STRIP.x - STRIP.halfW, 0.6, z0), project(STRIP.x + STRIP.halfW, 0.6, z0),
    project(STRIP.x + STRIP.halfW, 0.6, z1), project(STRIP.x - STRIP.halfW, 0.6, z1),
  ];
  if (corners.some(p => !p)) return;
  poly(corners, 'rgba(214,232,240,0.92)');                       // packed ice
  // centreline dashes + threshold bars
  ctx.fillStyle = 'rgba(40,70,90,0.75)';
  for (let i = 0; i < 9; i++) {
    const z = z0 + 40 + i * 68;
    const a = project(STRIP.x - 1.6, 0.8, z), b = project(STRIP.x + 1.6, 0.8, z + 30);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(2, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
  }
  // amber edge lights, blinking in sequence toward the far end
  for (let i = 0; i <= 12; i++) {
    const z = z0 + (i / 12) * STRIP.len;
    for (const side of [-1, 1]) {
      const p = project(STRIP.x + side * (STRIP.halfW + 3), 1.4, z);
      if (!p) continue;
      const on = (Math.floor(S.t * 2.2) - i) % 4 === 0;
      ctx.fillStyle = on ? '#ffd27a' : 'rgba(255,170,80,0.55)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.s * 0.12, 1.4, 5), 0, TAU); ctx.fill();
    }
  }
  const label = project(STRIP.x, 26, STRIP.z);
  if (label && label.z < 3200) {
    ctx.font = `600 ${clamp(15 * label.s * 0.12, 11, 19)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,244,214,0.95)';
    ctx.fillText('ICE STRIP — LAND HERE', label.x, label.y);
  }
}

function drawHoops() {
  const sorted = [...HOOPS].sort((a, b) => Math.hypot(b.x - S.pos.x, b.z - S.pos.z) - Math.hypot(a.x - S.pos.x, a.z - S.pos.z));
  for (const h of sorted) {
    if (h.taken) continue;
    const c = project(h.x, h.y, h.z);
    if (!c || c.z > 4200) continue;
    const rPx = h.r * c.s;
    const pulse = 0.75 + 0.25 * Math.sin(S.t * 2.4 + h.pulse);
    ctx.save();
    ctx.shadowColor = 'rgba(80,255,190,0.9)'; ctx.shadowBlur = 22 * pulse;
    ctx.strokeStyle = `rgba(110,255,205,${0.92 * pulse})`;
    ctx.lineWidth = clamp(rPx * 0.075, 2, 13);
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rPx, rPx * 0.94, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,150,255,0.55)';
    ctx.lineWidth = clamp(rPx * 0.03, 1, 5);
    ctx.beginPath(); ctx.ellipse(c.x, c.y, rPx * 1.13, rPx * 1.06, 0, 0, TAU); ctx.stroke();
    ctx.restore();
    // guide beacon so the next hoop reads from far off
    const next = HOOPS.find(o => !o.taken);
    if (h === next) {
      const top = project(h.x, h.y + 260, h.z);
      if (top) {
        const bg = ctx.createLinearGradient(0, top.y, 0, c.y);
        bg.addColorStop(0, 'rgba(110,255,205,0)'); bg.addColorStop(1, 'rgba(110,255,205,0.35)');
        ctx.fillStyle = bg;
        ctx.fillRect(c.x - Math.max(2, rPx * 0.05), top.y, Math.max(4, rPx * 0.1), c.y - top.y);
      }
    }
  }
}

function drawVillages() {
  for (const v of VILLAGES) {
    const dist = Math.hypot(v.x - S.pos.x, v.z - S.pos.z);
    if (dist > 3600) continue;
    // dock target ring on the water
    const c = project(v.dockX, 1, v.dockZ);
    if (c) {
      const rPx = 62 * c.s;
      ctx.strokeStyle = v.delivered ? 'rgba(140,255,170,0.85)' : `rgba(255,205,110,${0.65 + 0.3 * Math.sin(S.t * 3)})`;
      ctx.lineWidth = clamp(rPx * 0.06, 1.6, 7);
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rPx, rPx * 0.30, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rPx * 0.45, rPx * 0.14, 0, 0, TAU); ctx.stroke();
    }
    // cabins with warm windows
    for (const cab of v.cabins) {
      const p = project(cab.x, cab.y, cab.z);
      if (!p || p.z > 2600) continue;
      const s = cab.s * p.s;
      if (s < 1.2) { ctx.fillStyle = 'rgba(255,196,110,0.8)'; ctx.fillRect(p.x, p.y, 2, 2); continue; }
      ctx.fillStyle = '#3a2c22';
      ctx.fillRect(p.x - s / 2, p.y - s * 0.62, s, s * 0.62);
      ctx.fillStyle = '#e8eef2';                                   // snowy roof
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.62, p.y - s * 0.62); ctx.lineTo(p.x, p.y - s * 1.05); ctx.lineTo(p.x + s * 0.62, p.y - s * 0.62);
      ctx.closePath(); ctx.fill();
      if (cab.lit) {
        ctx.fillStyle = 'rgba(255,205,120,0.95)';
        ctx.fillRect(p.x - s * 0.28, p.y - s * 0.45, s * 0.2, s * 0.24);
        ctx.fillRect(p.x + s * 0.1, p.y - s * 0.45, s * 0.2, s * 0.24);
      }
    }
    const label = project(v.x, terrainH(v.x, v.z) + 46, v.z);
    if (label && dist < 2400) {
      ctx.font = `600 ${clamp(14 * label.s * 0.12, 10, 17)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = v.delivered ? 'rgba(160,255,190,0.95)' : 'rgba(255,232,190,0.95)';
      ctx.fillText(v.delivered ? `${v.name} ✓` : v.name, label.x, label.y);
    }
  }
}

function drawDrops() {
  for (const d of S.drops) {
    const p = project(d.x, d.y, d.z);
    if (!p) continue;
    const s = clamp(3.2 * p.s, 3, 26);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(d.spin) * 0.4);
    ctx.fillStyle = '#c98d4b'; ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);      // parcel
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-s / 2, -2, s, 3);
    ctx.strokeStyle = 'rgba(255,240,210,0.8)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-s / 2, -s / 3); ctx.lineTo(0, -s * 1.15); ctx.lineTo(s / 2, -s / 3); ctx.stroke();
    ctx.fillStyle = '#e4572e';                                                  // canopy
    ctx.beginPath(); ctx.arc(0, -s * 1.15, s * 0.85, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/* The floatplane, drawn from behind-below in chase view: high wing, twin
   floats, spinning prop disc, lit cabin windows and nav lights. */
function drawPlane() {
  if (S.cam === 'cockpit') return drawCockpitFrame();
  const bob = S.airborne ? Math.sin(S.t * 2.1) * 3 : Math.sin(S.t * 1.6) * 1.6;
  const cx = W / 2, cy = H * 0.66 + bob + S.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-S.bank * 0.82);
  const u = 1.55;                                   // drawing unit
  // soft shadow blob far below is skipped; wing first (behind fuselage)
  const wingGrad = ctx.createLinearGradient(-150 * u, 0, 150 * u, 0);
  wingGrad.addColorStop(0, '#b8432f'); wingGrad.addColorStop(0.5, '#e4572e'); wingGrad.addColorStop(1, '#b8432f');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();                                  // main wing with slight dihedral
  ctx.moveTo(-158 * u, -34 * u); ctx.lineTo(-18 * u, -16 * u); ctx.lineTo(18 * u, -16 * u);
  ctx.lineTo(158 * u, -34 * u); ctx.lineTo(150 * u, -20 * u); ctx.lineTo(16 * u, -4 * u);
  ctx.lineTo(-16 * u, -4 * u); ctx.lineTo(-150 * u, -20 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4ead8';                        // wing stripes
  ctx.fillRect(-128 * u, -30.5 * u, 26 * u, 5 * u); ctx.fillRect(102 * u, -30.5 * u, 26 * u, 5 * u);
  // struts down to the floats
  ctx.strokeStyle = '#5d4a38'; ctx.lineWidth = 3.4 * u;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 14 * u, 6 * u); ctx.lineTo(side * 44 * u, 52 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 70 * u, -18 * u); ctx.lineTo(side * 44 * u, 52 * u); ctx.stroke();
  }
  // floats
  for (const side of [-1, 1]) {
    const fg = ctx.createLinearGradient(0, 44 * u, 0, 66 * u);
    fg.addColorStop(0, '#f0e6d2'); fg.addColorStop(1, '#b9a888');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(side * 44 * u - 11 * u, 52 * u);
    ctx.quadraticCurveTo(side * 44 * u, 42 * u, side * 44 * u + 11 * u, 52 * u);
    ctx.lineTo(side * 44 * u + 8 * u, 64 * u);
    ctx.quadraticCurveTo(side * 44 * u, 69 * u, side * 44 * u - 8 * u, 64 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8452c'; ctx.fillRect(side * 44 * u - 10 * u, 50 * u, 20 * u, 3.4 * u);
  }
  // tailplane + fin
  ctx.fillStyle = '#d24e30';
  ctx.beginPath();
  ctx.moveTo(-52 * u, 26 * u); ctx.lineTo(52 * u, 26 * u); ctx.lineTo(44 * u, 36 * u); ctx.lineTo(-44 * u, 36 * u);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3 * u, 30 * u); ctx.lineTo(0, -2 * u); ctx.lineTo(7 * u, 30 * u); ctx.closePath();
  ctx.fillStyle = '#e4572e'; ctx.fill();
  // fuselage, tapering toward the viewer (tail) with the cabin ahead
  const body = ctx.createLinearGradient(0, -34 * u, 0, 44 * u);
  body.addColorStop(0, '#f6eeda'); body.addColorStop(0.55, '#e8dcc2'); body.addColorStop(1, '#c9b995');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -40 * u);
  ctx.quadraticCurveTo(21 * u, -34 * u, 20 * u, -6 * u);
  ctx.quadraticCurveTo(19 * u, 22 * u, 9 * u, 40 * u);
  ctx.quadraticCurveTo(0, 46 * u, -9 * u, 40 * u);
  ctx.quadraticCurveTo(-19 * u, 22 * u, -20 * u, -6 * u);
  ctx.quadraticCurveTo(-21 * u, -34 * u, 0, -40 * u);
  ctx.fill();
  ctx.fillStyle = '#c8452c';                        // cheatline
  ctx.beginPath();
  ctx.moveTo(-20 * u, 8 * u); ctx.quadraticCurveTo(0, 14 * u, 20 * u, 8 * u);
  ctx.lineTo(18 * u, 16 * u); ctx.quadraticCurveTo(0, 22 * u, -18 * u, 16 * u);
  ctx.closePath(); ctx.fill();
  // lit cabin windows
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(255,214,140,0.95)';
    ctx.beginPath(); ctx.ellipse(side * 13.5 * u, -16 * u, 5.6 * u, 7.5 * u, side * 0.25, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(120,200,235,0.85)';
    ctx.beginPath(); ctx.ellipse(side * 14.5 * u, -1 * u, 4.6 * u, 6 * u, side * 0.25, 0, TAU); ctx.fill();
  }
  // windshield glow + prop disc ahead of the nose
  ctx.fillStyle = 'rgba(170,225,250,0.9)';
  ctx.beginPath(); ctx.ellipse(0, -33 * u, 13 * u, 6.5 * u, 0, 0, TAU); ctx.fill();
  const propA = S.t * (6 + S.throttle * 46);
  ctx.save(); ctx.translate(0, -44 * u);
  ctx.fillStyle = `rgba(30,34,40,${0.10 + S.throttle * 0.16})`;
  ctx.beginPath(); ctx.ellipse(0, 0, 47 * u, 47 * u, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(40,36,32,0.75)'; ctx.lineWidth = 4.6 * u; ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a = propA + i * Math.PI;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * -44 * u, Math.sin(a) * -44 * u);
    ctx.lineTo(Math.cos(a) * 44 * u, Math.sin(a) * 44 * u); ctx.stroke();
  }
  ctx.fillStyle = '#33302c'; ctx.beginPath(); ctx.arc(0, 0, 5.5 * u, 0, TAU); ctx.fill();
  ctx.restore();
  // nav lights: red port, green starboard, white tail strobe
  const strobe = (S.t % 1.1) < 0.07;
  const light = (x, y, col, r) => {
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 16;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
  };
  light(-156 * u, -28 * u, '#ff4b4b', 4.2 * u);
  light(156 * u, -28 * u, '#3dff8e', 4.2 * u);
  if (strobe) light(0, 42 * u, '#ffffff', 4.6 * u);
  ctx.restore();
}
function drawCockpitFrame() {
  ctx.fillStyle = 'rgba(24,20,18,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.86); ctx.quadraticCurveTo(W / 2, H * 0.74, W, H * 0.86);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(24,20,18,0.9)'; ctx.lineWidth = 26;
  ctx.beginPath(); ctx.moveTo(W * 0.16, H); ctx.lineTo(W * 0.30, H * 0.30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W * 0.84, H); ctx.lineTo(W * 0.70, H * 0.30); ctx.stroke();
}

/* ---------- HUD: lit instruments, compass tape, objective ---------- */
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(8,22,34,0.66)';
  ctx.strokeStyle = 'rgba(140,220,255,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
}
function dial(cx, cy, r, frac, label, value, col) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,26,40,0.88)';
  ctx.strokeStyle = 'rgba(160,225,255,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? '#cfeaff' : 'rgba(160,210,240,0.55)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.shadowColor = col; ctx.shadowBlur = 8;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(na) * r * 0.78, cy + Math.sin(na) * r * 0.78); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = '700 17px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(value, cx, cy + r * 0.52);
  ctx.font = '600 10.5px system-ui, sans-serif'; ctx.fillStyle = 'rgba(180,225,255,0.9)';
  ctx.fillText(label, cx, cy + r * 0.52 + 15);
  ctx.restore();
}
function drawHUD() {
  const altFt = Math.max(0, Math.round((S.pos.y - Math.max(terrainH(S.pos.x, S.pos.z), 0)) * 3.281));
  const altMsl = Math.round(S.pos.y * 3.281);
  const knots = Math.round(S.speed * 1.944);
  const hdg = ((Math.round(S.heading * 180 / Math.PI) % 360) + 360) % 360;
  // compass tape across the top
  panel(W / 2 - 260, 14, 520, 46);
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - 252, 16, 504, 42); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    const x = W / 2 + d * 3.6;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    ctx.strokeStyle = 'rgba(190,230,255,0.8)'; ctx.lineWidth = cardinal ? 2.2 : 1.1;
    ctx.beginPath(); ctx.moveTo(x, 48); ctx.lineTo(x, cardinal ? 36 : 42); ctx.stroke();
    if (cardinal) {
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillStyle = cardinal === 'N' ? '#ffd27a' : '#eaf6ff';
      ctx.fillText(cardinal, x, 33);
    } else if (deg % 30 === 0) {
      ctx.font = '600 12px system-ui, sans-serif'; ctx.fillStyle = 'rgba(200,232,255,0.85)';
      ctx.fillText(String(deg / 10).padStart(2, '0'), x, 33);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, 62); ctx.lineTo(W / 2 + 8, 62); ctx.lineTo(W / 2, 72); ctx.closePath(); ctx.fill();
  ctx.font = '800 19px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, W / 2, 96);
  // instrument cluster, bottom-left: speed + altitude dials, horizon ball
  panel(18, H - 158, 330, 140);
  dial(92, H - 92, 56, knots / 190, 'KNOTS', String(knots), '#7ee2ff');
  dial(218, H - 92, 56, altMsl / 3000, 'ALT FT', String(altMsl), '#ffd27a');
  // artificial horizon
  const hx = 312, hy = H - 92, hr = 30;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(S.bank); ctx.translate(0, S.pitch * 44);
  ctx.fillStyle = '#2e6ea8'; ctx.fillRect(-hr * 1.6, -hr * 1.8, hr * 3.2, hr * 1.8);
  ctx.fillStyle = '#6b4a2f'; ctx.fillRect(-hr * 1.6, 0, hr * 3.2, hr * 1.8);
  ctx.fillStyle = '#fff'; ctx.fillRect(-hr * 1.6, -1, hr * 3.2, 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(160,225,255,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(hx - 20, hy); ctx.lineTo(hx - 7, hy); ctx.lineTo(hx, hy + 6); ctx.lineTo(hx + 7, hy); ctx.lineTo(hx + 20, hy); ctx.stroke();
  ctx.font = '600 10.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(180,225,255,0.9)';
  ctx.fillText(`AGL ${altFt} FT`, hx, hy + hr + 16);
  // throttle + run status, bottom-right
  panel(W - 348, H - 158, 330, 140);
  ctx.textAlign = 'left';
  ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(180,225,255,0.95)';
  ctx.fillText('THROTTLE', W - 324, H - 128);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.roundRect(W - 324, H - 120, 282, 13, 6); ctx.fill();
  const tg = ctx.createLinearGradient(W - 324, 0, W - 42, 0);
  tg.addColorStop(0, '#57d9a3'); tg.addColorStop(0.7, '#ffd27a'); tg.addColorStop(1, '#ff7a59');
  ctx.fillStyle = tg; ctx.beginPath(); ctx.roundRect(W - 324, H - 120, 282 * S.throttle, 13, 6); ctx.fill();
  ctx.font = '700 16.5px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`Score ${S.score}`, W - 324, H - 84);
  ctx.font = '600 14.5px system-ui, sans-serif'; ctx.fillStyle = '#d8efff';
  ctx.fillText(`Hoops ${S.hoops}/9   Villages ${S.delivered}/6   Parcels ${S.parcels}`, W - 324, H - 60);
  const mm = Math.floor(S.runTime / 60), ss = Math.floor(S.runTime % 60);
  ctx.fillText(`Time ${mm}:${String(ss).padStart(2, '0')}   Combo ×${Math.max(1, S.combo)}`, W - 324, H - 36);
  // objective marker: next hoop, else the strip
  const target = HOOPS.find(h => !h.taken) || { x: STRIP.x, y: 30, z: STRIP.z, strip: true };
  const tp = project(target.x, target.y, target.z);
  const dist = Math.hypot(target.x - S.pos.x, target.z - S.pos.z);
  if (tp) {
    const mx = clamp(tp.x, 70, W - 70), my = clamp(tp.y, 110, H - 190);
    ctx.save(); ctx.translate(mx, my); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = target.strip ? '#ffd27a' : '#6dffcd';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12;
    ctx.fillRect(-8, -8, 16, 16); ctx.restore();
    ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
    ctx.fillText(`${target.strip ? 'ICE STRIP' : 'HOOP'} ${(dist / 1000).toFixed(1)} km`, mx, my - 20);
  }
  if (S.msgT > 0 && S.msg) {
    ctx.font = '700 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    const wdt = ctx.measureText(S.msg).width + 44;
    panel(W / 2 - wdt / 2, H - 212, wdt, 42);
    ctx.fillStyle = '#fff7e6'; ctx.fillText(S.msg, W / 2, H - 184);
  }
  if (!S.airborne && S.mode === 'fly') {
    ctx.font = '700 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,244,214,0.95)';
    ctx.fillText(S.speed > 33 ? 'Pull up — W or mouse up!' : 'On the water: Shift / wheel for throttle, build speed, then pull up', W / 2, 132);
  }
  if (S.airborne && S.speed < STALL + 4) {
    ctx.font = '800 24px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = (S.t % 0.8) < 0.45 ? '#ff6b5e' : '#ffd27a';
    ctx.fillText('STALL — nose down, add throttle', W / 2, 138);
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(4,16,28,0.34)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '800 76px Georgia, serif';
  ctx.shadowColor = 'rgba(80,255,190,0.55)'; ctx.shadowBlur = 26;
  ctx.fillStyle = '#f2fbff';
  ctx.fillText('AURORA FJORD POST', W / 2, 168);
  ctx.shadowBlur = 0;
  ctx.font = 'italic 600 23px Georgia, serif'; ctx.fillStyle = '#ffe3b3';
  ctx.fillText('the dawn mail run — nine hoops, six villages, one ice strip', W / 2, 208);
  panel(W / 2 - 390, 448, 780, 196);
  ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#eaf6ff';
  const lines = [
    'Shift / mouse wheel — throttle        W A S D or mouse — fly',
    'Space or click — drop a mail parcel on a lit dock ring',
    'Thread the aurora hoops for combo, then land on the ice strip',
    'C — cockpit view        P — pause        R — restart',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 496 + i * 34));
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillStyle = (S.t % 1.4) < 0.95 ? '#ffd27a' : 'rgba(255,210,122,0.45)';
  ctx.fillText('Press ENTER or click to fly', W / 2, 690);
}
function drawEnd() {
  ctx.fillStyle = 'rgba(4,16,28,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 420, 196, 840, 320);
  ctx.textAlign = 'center';
  ctx.font = '800 44px Georgia, serif'; ctx.fillStyle = S.mode === 'done' ? '#a8ffc9' : '#ffb3a3';
  ctx.fillText(S.mode === 'done' ? 'MAIL RUN COMPLETE' : 'DOWN IN THE FJORD', W / 2, 268);
  ctx.font = '600 23px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(S.verdict, W / 2, 318);
  ctx.font = '600 19px system-ui, sans-serif'; ctx.fillStyle = '#d8efff';
  ctx.fillText(S.detail, W / 2, 362);
  ctx.font = '800 58px system-ui, sans-serif'; ctx.fillStyle = '#ffd27a';
  ctx.fillText(`SCORE  ${S.score}`, W / 2, 440);
  ctx.font = '700 21px system-ui, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText('ENTER / click — fly it again', W / 2, 486);
}

/* ---------- main loop + screenshot poses ---------- */
function render() {
  buildCamera();
  ctx.save();
  if (S.shake > 0) { ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake); S.shake *= 0.88; }
  drawSky();
  drawTerrain();
  drawStrip();
  drawVillages();
  drawHoops();
  drawDrops();
  drawPlane();
  ctx.restore();
  if (S.mode === 'fly' || S.mode === 'done' || S.mode === 'crashed') drawHUD();
  if (S.mode === 'title') drawTitle();
  if (S.mode === 'done' || S.mode === 'crashed') drawEnd();
  if (S.paused && S.mode === 'fly') {
    ctx.font = '800 40px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.fillText('PAUSED — P to resume', W / 2, H / 2);
  }
}
// Deterministic poses for the maker's screenshots (?shot=...): the same
// renderer and physics state a player would reach, parked mid-action.
function poseShot(name) {
  const q = new URLSearchParams(location.search);
  if (!q.has('shot')) return false;
  resetRun();
  const place = (z, y, speed, throttle) => {
    S.pos = { x: centreX(z), y, z }; S.heading = 0; S.speed = speed;
    S.throttle = throttle; S.airborne = true; S.runTime = 96;
  };
  if (name === 'title') { S.mode = 'title'; place(-3050, 265, 58, 0.72); S.bank = 0.3; }
  else if (name === 'hoops') {
    place(HOOPS[2].z + 330, HOOPS[2].y + 6, 62, 0.78);
    S.pos.x = HOOPS[2].x - 26; S.bank = -0.22; S.hoops = 2; S.combo = 2; S.score = 390;
    HOOPS[0].taken = HOOPS[1].taken = true;
    say('Aurora hoop 2/9  +210  (combo ×2)', 99);
  } else if (name === 'village') {
    const v = VILLAGES[1];
    place(v.z + 520, 215, 55, 0.66);
    S.pos.x = v.dockX - 60; S.bank = 0.28; S.hoops = 3; S.delivered = 1; S.parcels = 4; S.score = 940;
    HOOPS[0].taken = HOOPS[1].taken = HOOPS[2].taken = true;
    VILLAGES[0].delivered = true;
    S.drops.push({ x: v.dockX - 30, y: 96, z: v.dockZ + 120, vx: 0, vz: -30, vy: -8, spin: 1.2 });
    say(`Mail away for ${v.name} — lead the dock ring`, 99);
  } else if (name === 'landing') {
    place(STRIP.z + 780, 88, 41, 0.3);
    S.pos.x = STRIP.x + 14; S.pitch = -0.1; S.hoops = 7; S.delivered = 4; S.parcels = 1; S.score = 2680;
    HOOPS.forEach((h, i) => h.taken = i < 7);
    VILLAGES.forEach((v, i) => v.delivered = i < 4);
    say('Final approach — slow, level, on the centreline', 99);
  }
  S.t = 12.4;
  render();
  return true;
}
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  S.t += dt;
  step(dt);
  render();
  requestAnimationFrame(frame);
}
if (!poseShot(new URLSearchParams(location.search).get('shot'))) {
  // title backdrop: drift over the fjord behind the menu
  S.pos = { x: centreX(-2400), y: 250, z: -2400 };
  S.speed = 52; S.throttle = 0.7; S.airborne = true; S.bank = 0.3;
  requestAnimationFrame(frame);
}
