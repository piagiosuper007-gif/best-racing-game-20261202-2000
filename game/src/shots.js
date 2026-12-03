// SENJA GP — shots: adegan beku untuk screenshot (cover/title/duel/finish).
// Tiap adegan menjalankan aturan balapan sungguhan maju dari world baru
// dengan autopilot, lalu membekukan frame-nya. Seed sama = frame sama.
import { STEP, SEGMENT_LENGTH, TRACK_LENGTH, LAPS, RACE_LENGTH, MAX_SPEED } from './config.js';
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER } from './render.js';

// Autopilot: kejar garis tengah, rem sebelum tikungan tajam, drift di hairpin,
// nitro di lurusan. Mengemudi lewat interface input yang sama dengan pemain.
function makePilot(world) {
  const s = world.state;
  return {
    steer() {
      const p = s.player;
      const seg = Math.floor(((p.z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / SEGMENT_LENGTH);
      const curve = world.curveAt(p.z);
      const target = clamp(-curve * 0.12, -0.6, 0.6);
      const diff = target - p.x;
      if (Math.abs(curve) >= 4 && p.speed > MAX_SPEED * 0.45) return diff > 0 ? 1 : -1; // drift
      if (diff > 0.12) return 1;
      if (diff < -0.12) return -1;
      return 0;
    },
    gas() {
      const p = s.player;
      const curve = Math.abs(world.curveAt(p.z));
      const corner = world.nextCorner(p.z);
      if (corner.dist < 200 && curve >= 4 && p.speed > 52) return false;
      return true;
    },
    brake() {
      const p = s.player;
      const corner = world.nextCorner(p.z);
      return corner.dist < 170 && p.speed > 55 && Math.abs(world.curveAt(p.z)) >= 3;
    },
    nitro() {
      const p = s.player;
      return Math.abs(world.curveAt(p.z)) < 1 && p.speed > 45 && p.nitro > 0.5;
    },
  };
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function runFor(world, seconds) {
  const pilot = makePilot(world);
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.finished) break;
    world.step(STEP, pilot, true);
  }
}

function runUntil(world, cond, maxSeconds) {
  const pilot = makePilot(world);
  const steps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.finished || cond(world.state)) break;
    world.step(STEP, pilot, true);
  }
}

export function stageShot(name, world) {
  world.reset();
  const s = world.state;
  if (name === 'title') {
    // Backdrop title: dunia di garis start, kamera diam.
    return { screen: SCREEN_TITLE, frozen: true, carScale: 1 };
  }
  if (name === 'cover') {
    // Ke hairpin Sektor 2 (segmen ~28, z ~1.400 m), lalu drift.
    runUntil(world, (st) => st.player.z >= 1350 && Math.abs(world.curveAt(st.player.z)) >= 4, 60);
    const p = s.player;
    p.drifting = true;
    p.driftTime = 2.6;
    p.driftMult = 3;
    p.maxDriftMult = 3;
    p.driftScore = 450;
    s.score += 450;
    s.banner = { text: 'DRIFT ×3', sub: '+450 poin', life: 9999 };
    // Asap drift di kedua roda.
    for (let i = 0; i < 6; i += 1) world.addSmoke(p.x + (i % 2 === 0 ? -0.4 : 0.4), 0.7, true);
    // 3 rival di depan dalam jarak pandang (staging frame — posisi wajar balapan).
    const ahead = s.rivals.filter((r) => r.z > p.z).sort((a, b) => a.z - b.z).slice(0, 3);
    const spots = [55, 120, 210];
    ahead.forEach((r, i) => {
      r.z = p.z + spots[i];
      r.x = [-0.4, 0.3, -0.1][i];
    });
    if (ahead.length < 3) {
      const rest = s.rivals.filter((r) => r.z <= p.z).slice(0, 3 - ahead.length);
      rest.forEach((r, i) => {
        r.z = p.z + spots[ahead.length + i];
        r.x = [0.4, -0.3, 0.1][i];
      });
    }
    // Posisi + gap dihitung ulang setelah staging (bukan angka basi sim).
    // v2: carScale 1.14 -> 1.22 — mobil cover 47,9% -> ~51% tinggi frame
    // (arah yang sama dengan arcade v2 yang menaikkan rank 720 -> 54).
    world.recompute();
    return { screen: SCREEN_PLAY, frozen: true, carScale: 1.22 };
  }
  if (name === 'duel') {
    // Lap terakhir, duel P1: kejar sampai TENGAH lap 3 (bukan tepat di garis
    // finis — gantry di sana menelan frame), lalu staging duel yang jujur:
    // pemimpin 20 m di depan, kami P2, gap 0,25 dtk, terlihat di frame.
    runUntil(world, (st) => st.lap >= 3 && st.player.z >= TRACK_LENGTH * 2 + 300 && st.position <= 2, 200);
    const p = s.player;
    const leader = s.rivals.filter((r) => r.z > p.z).sort((a, b) => a.z - b.z)[0]
      || s.rivals.sort((a, b) => b.z - a.z)[0];
    leader.z = p.z + Math.max(12, p.speed * 0.25);
    leader.x = 0.15;
    world.recompute();
    // v2: speed streaks (render.js) juga muncul di shot ini — duel lap
    // terakhir di kecepatan tinggi, garis-garis tepi mempertegas lajunya.
    p.nitro = 0.85;
    s.banner = { text: 'LAP TERAKHIR', sub: 'duel P1 — gap 0,25 dtk', life: 9999 };
    return { screen: SCREEN_PLAY, frozen: true, carScale: 1 };
  }
  if (name === 'finish') {
    // Balapan penuh dengan autopilot; apa pun hasilnya, papan hasil tampil.
    runFor(world, 260);
    if (!s.finished) {
      // Autopilot belum finis dalam batas: lompat ke 50 m sebelum finis.
      s.player.z = RACE_LENGTH - 50;
      s.player.speed = MAX_SPEED * 0.8;
      runFor(world, 5);
    }
    return { screen: SCREEN_OVER, frozen: true, carScale: 1 };
  }
  return { screen: SCREEN_TITLE, frozen: true, carScale: 1 };
}
