// SENJA GP — world: simulasi balapan (fisika, AI rival, skor, lap/sektor, finis).
import {
  STEP, SEGMENT_LENGTH, SEGMENTS_PER_LAP, TRACK_LENGTH, LAPS, RACE_LENGTH,
  ROAD_HALF, MAX_SPEED, ACCEL, BRAKE, DECEL, OFFROAD_DECEL, OFFROAD_MAX,
  CENTRIFUGAL, STEER_RATE, NITRO_BOOST, NITRO_DRAIN, NITRO_REGEN,
  CARS, SECTORS, CORNERS, POWERUPS, POWERUP_PADS, buildCurve, buildElevation,
} from './config.js';

export const EVENT_DRIFT = 1;
export const EVENT_TIPIS = 2;
export const EVENT_OVERTAKE = 4;
export const EVENT_POWERUP = 8;
export const EVENT_LAP = 16;
export const EVENT_FINISH = 32;
export const EVENT_BUMP = 64;
export const EVENT_NITRO = 128;

const CURVE = buildCurve();
const ELEV = buildElevation();
const GRID_GAP = 26;

function sectorAt(z) {
  const seg = Math.floor(((z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / SEGMENT_LENGTH);
  for (let i = 0; i < SECTORS.length; i += 1) {
    if (seg >= SECTORS[i].from && seg < SECTORS[i].to) return i;
  }
  return 0;
}

function nextCorner(z) {
  const seg = Math.floor(((z % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / SEGMENT_LENGTH);
  for (const c of CORNERS) {
    if (c.at > seg) return { name: c.name, dist: (c.at - seg) * SEGMENT_LENGTH };
  }
  return { name: CORNERS[0].name, dist: (CORNERS[0].at + SEGMENTS_PER_LAP - seg) * SEGMENT_LENGTH };
}

function rivalBase(pattern) {
  if (pattern === 'late-braker') return 0.86;
  if (pattern === 'drafter') return 0.83;
  return 0.79; // blocker
}

export function createWorld(random) {
  const state = {
    time: 0,
    countdown: 3.6, // 3-2-1-GO
    go: false,
    finished: false,
    player: null,
    rivals: [],
    lap: 1,
    lapStart: 0,
    lapTime: 0,
    bestLap: 0,
    lapTimes: [],
    sector: 0,
    sectorStart: 0,
    sectorTimes: [],
    position: 8,
    gapAhead: 0,
    gapBehind: 0,
    score: 0,
    banner: null,
    log: [],
    results: null,
    stats: null,
    smokes: [],
    flames: 0,
    speedLines: 0,
  };

  function log(text) {
    state.log.push({ text, t: state.time });
    if (state.log.length > 5) state.log.shift();
  }

  function showBanner(text, sub, life = 1.6) {
    state.banner = { text, sub: sub || '', life };
  }

  function reset() {
    state.time = 0;
    state.countdown = 3.6;
    state.go = false;
    state.finished = false;
    // Data trek yang dibaca render: elevasi + kurva per segmen + tikungan berikut.
    state.elev = ELEV;
    state.curve = CURVE;
    state.nextCorner = (z) => nextCorner(z);
    state.lap = 1;
    state.lapStart = 0;
    state.lapTime = 0;
    state.bestLap = 0;
    state.lapTimes = [];
    state.sector = 0;
    state.sectorStart = 0;
    state.sectorTimes = [];
    state.position = 8;
    state.gapAhead = 0;
    state.gapBehind = 0;
    state.score = 0;
    state.banner = null;
    state.log = [];
    state.results = null;
    state.stats = null;
    state.smokes = [];
    state.flames = 0;
    state.speedLines = 0;
    state.player = {
      car: 0, z: -GRID_GAP * 7, x: 0, speed: 0,
      nitro: 0.6, drift: 0, driftTime: 0, driftMult: 1, drifting: false,
      gripUntil: 0, shieldUntil: 0, slipUntil: 0, offroad: false,
      offroadExits: 0, tipis: 0, overtakes: 0, nitroUsed: 0, driftScore: 0,
      maxDriftMult: 1, slipTime: 0, lastPadLap: 0, wasOffroad: false,
    };
    state.rivals = [];
    for (let i = 1; i < CARS.length; i += 1) {
      const car = CARS[i];
      state.rivals.push({
        car: i, z: -GRID_GAP * (7 - i), x: (i % 2 === 0 ? -0.45 : 0.45),
        speed: 0, base: rivalBase(car.pattern) * (0.97 + random() * 0.06),
        wander: random() * Math.PI * 2, lap: 1, finished: false, finishTime: 0,
      });
    }
    log('SENJA GP — 3 LAP · 8 MOBIL · 4 SEKTOR');
  }

  function progressOf(c) {
    return c.z;
  }

  function computePosition() {
    const all = [state.player, ...state.rivals].map((c) => ({ c, p: progressOf(c) }));
    all.sort((a, b) => b.p - a.p);
    const idx = all.findIndex((e) => e.c === state.player);
    state.position = idx + 1;
    const ahead = all[idx - 1];
    const behind = all[idx + 1];
    const sp = Math.max(18, state.player.speed);
    state.gapAhead = ahead ? Math.max(0, (ahead.p - state.player.z) / sp) : 0;
    state.gapBehind = behind ? Math.max(0, (state.player.z - behind.p) / sp) : 0;
    return all;
  }

  function finishRace() {
    state.finished = true;
    const all = computePosition();
    const p = state.player;
    const totalTime = state.time;
    // Estimasi waktu finis rival yang masih di belakang/depan.
    let p1Time = totalTime;
    for (const r of state.rivals) {
      if (r.finished) p1Time = Math.min(p1Time, r.finishTime);
      else {
        const remain = Math.max(0, RACE_LENGTH - r.z);
        const est = state.time + remain / Math.max(30, r.speed);
        if (r.z > p.z) p1Time = Math.min(p1Time, est);
      }
    }
    // Selisih ke P2 bila menang: sisa jarak P2 dibagi kecepatannya.
    let gapToP2 = 0;
    if (state.position === 1) {
      const p2 = state.rivals.reduce((best, r) => (r.z > (best ? best.z : -Infinity) ? r : best), null);
      if (p2) gapToP2 = Math.max(0, (RACE_LENGTH - p2.z) / Math.max(30, p2.speed));
    }
    const gap = state.position === 1 ? gapToP2 : Math.max(0, totalTime - p1Time);
    const posBonus = [2000, 1200, 800, 500, 300, 200, 100, 50][state.position - 1] || 50;
    state.score += posBonus;
    // Sektor paling lambat vs rata-rata sektor.
    let slowest = 0;
    let slowestT = 0;
    for (let i = 0; i < state.sectorTimes.length; i += 1) {
      if (state.sectorTimes[i] > slowestT) { slowestT = state.sectorTimes[i]; slowest = i; }
    }
    const avgSector = state.sectorTimes.length
      ? state.sectorTimes.reduce((a, b) => a + b, 0) / state.sectorTimes.length : slowestT;
    state.stats = {
      totalTime, bestLap: state.bestLap, lapTimes: state.lapTimes.slice(),
      offroadExits: p.offroadExits, tipis: p.tipis, overtakes: p.overtakes,
      maxDriftMult: p.maxDriftMult, driftScore: Math.round(p.driftScore),
      nitroUsed: Math.round(p.nitroUsed * 10) / 10, slowestSector: slowest, slowestT, avgSector,
    };
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t % 1) * 10)}`;
    const why = [];
    if (state.position === 1) {
      why.push(`MENANG +${gap.toFixed(1)} DETIK — finis pertama dari 8 mobil`);
      if (p.maxDriftMult >= 3) why.push(`DRIFT ×3 di tikungan — +${Math.round(p.driftScore)} poin drift`);
      if (p.offroadExits === 0) why.push('0× keluar trek — jalur bersih sepanjang balapan');
      if (p.tipis > 0) why.push(`TIPIS! ${p.tipis}× — salip berani tanpa senggol`);
      if (why.length < 3) why.push(`Best lap ${fmt(state.bestLap)} — konsisten di semua sektor`);
    } else {
      why.push(`KALAH ${gap.toFixed(1)} DETIK dari P1 — posisi akhir P${state.position}/8`);
      if (state.sectorTimes.length > 1) {
        why.push(`Sektor ${slowest + 1} (${SECTORS[slowest].name}) paling lambat: ${slowestT.toFixed(1)} dtk vs rata-rata ${avgSector.toFixed(1)} dtk`);
      }
      if (p.offroadExits > 0) why.push(`${p.offroadExits}× keluar trek — tiap keluar buang ~1,5 detik`);
      else if (p.maxDriftMult < 3) why.push(`Drift maks ×${p.maxDriftMult} — tanpa ×3, poin drift + kecepatan tikungan hilang`);
      else why.push('Kurang agresif di tikungan — rem lebih awal, gas lebih lambat dari P1');
    }
    state.results = {
      position: state.position, totalTime, bestLap: state.bestLap, gap,
      score: Math.round(state.score), posBonus, why: why.slice(0, 3), fmt,
    };
    showBanner(state.position === 1 ? 'MENANG!' : `FINIS P${state.position}`, `skor ${Math.round(state.score)}`, 9999);
    log(`FINIS P${state.position} · ${fmt(totalTime)} · +${posBonus}`);
  }

  function stepPlayer(dt, input, demo) {
    const p = state.player;
    const segIdx = ((Math.floor(p.z / SEGMENT_LENGTH) % SEGMENTS_PER_LAP) + SEGMENTS_PER_LAP) % SEGMENTS_PER_LAP;
    const curve = CURVE[segIdx];
    const speedPct = p.speed / MAX_SPEED;
    const grip = state.time < p.gripUntil ? 1.3 : 1;

    // Gas / rem / lepas.
    if (input.gas()) p.speed += ACCEL * dt;
    else if (input.brake()) p.speed -= BRAKE * dt;
    else p.speed -= DECEL * dt;

    // Nitro.
    const wantNitro = input.nitro() && p.nitro > 0.02 && p.speed > 20;
    if (wantNitro) {
      p.nitro = Math.max(0, p.nitro - NITRO_DRAIN * dt);
      p.nitroUsed += dt;
      state.flames = 1;
    } else {
      p.nitro = Math.min(1, p.nitro + NITRO_REGEN * dt);
      state.flames = 0;
    }
    const top = (wantNitro ? MAX_SPEED * NITRO_BOOST : MAX_SPEED) * (state.time < p.slipUntil ? 1.06 : 1);

    // Off-road: kecepatan dibatasi ke OFFROAD_MAX (bukan digerus ke nol —
    // pemain harus tetap bisa merangkak balik ke aspal).
    const offroad = Math.abs(p.x) > 1;
    if (offroad) {
      if (p.speed > OFFROAD_MAX) p.speed = Math.max(OFFROAD_MAX, p.speed - OFFROAD_DECEL * dt);
      if (!p.wasOffroad) {
        p.offroadExits += 1;
        log('KELUAR TREK! — rem + balik ke aspal');
      }
    }
    p.wasOffroad = offroad;
    p.offroad = offroad;

    // Kemudi + gaya sentrifugal tikungan.
    const steer = input.steer();
    p.x += steer * STEER_RATE * speedPct * dt * grip;
    p.x -= dt * 2 * speedPct * curve * CENTRIFUGAL * 0.14;
    p.x = Math.max(-2.4, Math.min(2.4, p.x));

    // Drift: belok keras di kecepatan tinggi.
    const wantDrift = Math.abs(steer) >= 1 && p.speed > MAX_SPEED * 0.5;
    if (wantDrift && !offroad) {
      if (!p.drifting) { p.drifting = true; p.driftTime = 0; }
      p.driftTime += dt;
      p.driftMult = Math.min(3, 1 + Math.floor(p.driftTime / 1.2));
      p.maxDriftMult = Math.max(p.maxDriftMult, p.driftMult);
      const pts = 120 * p.driftMult * dt;
      p.driftScore += pts;
      state.score += pts;
      if (Math.random() < 0.6) {
        state.smokes.push({ x: p.x + (Math.random() - 0.5) * 0.5, life: 0.7, big: p.driftMult >= 3 });
      }
    } else if (p.drifting) {
      const banked = Math.round(p.driftScore * 0 + 120 * p.driftMult * p.driftTime);
      if (p.driftTime > 0.8) {
        showBanner(`DRIFT ×${p.driftMult}`, `+${banked} poin`, 1.4);
        log(`DRIFT ×${p.driftMult} · +${banked}`);
      }
      p.drifting = false;
      p.driftTime = 0;
      p.driftMult = 1;
    }

    p.speed = Math.max(0, Math.min(top, p.speed));
    const prevZ = p.z;
    p.z += p.speed * dt;
    state.speedLines = Math.min(1, p.speed / MAX_SPEED);

    // Slipstream: rival 20–150 m di depan, sejajar.
    let slip = false;
    for (const r of state.rivals) {
      const dz = r.z - p.z;
      if (dz > 20 && dz < 150 && Math.abs(r.x - p.x) < 0.25) { slip = true; break; }
    }
    if (slip) {
      p.speed = Math.min(top * 1.05, p.speed + 6 * dt);
      p.slipTime += dt;
      state.score += 10 * dt;
      if (p.slipTime > 2 && Math.floor(p.slipTime) !== Math.floor(p.slipTime - dt)) log('SLIPSTREAM · +10/detik');
    } else p.slipTime = 0;

    // Tabrakan dengan rival: sekali per 0,9 detik per rival — samakan
    // kecepatan (bukan ×0,94 tiap step, yang mematikan mobil total).
    for (const r of state.rivals) {
      if (Math.abs(r.z - p.z) < 24 && Math.abs(r.x - p.x) < 0.28) {
        if (state.time >= p.shieldUntil && (!r._bumpAt || state.time - r._bumpAt > 0.9)) {
          r._bumpAt = state.time;
          p.speed = Math.min(p.speed, r.speed * 0.98);
          p.x += (p.x < r.x ? -0.15 : 0.15);
          log(`SENGGOL ${CARS[r.car].name} — kecepatan turun`);
        }
      }
    }

    // Power-up pad (sekali per lap).
    const lapIdx = Math.max(0, Math.floor(p.z / TRACK_LENGTH));
    for (const pad of POWERUP_PADS) {
      const padZ = lapIdx * TRACK_LENGTH + pad.seg * SEGMENT_LENGTH;
      if (prevZ < padZ && p.z >= padZ && Math.abs(p.x - pad.side * 0.55) < 0.4) {
        const def = POWERUPS.find((d) => d.key === pad.kind);
        if (pad.kind === 'nitro') p.nitro = 1;
        if (pad.kind === 'grip') p.gripUntil = state.time + 8;
        if (pad.kind === 'slip') p.slipUntil = state.time + 10;
        if (pad.kind === 'shield') p.shieldUntil = state.time + 8;
        if (pad.kind === 'coin') state.score += 250;
        if (pad.kind === 'turbo') { p.speed = Math.min(MAX_SPEED * 1.3, p.speed + 22); p.nitro = Math.min(1, p.nitro + 0.3); }
        showBanner(def.label, def.desc, 1.3);
        log(`${def.label} · ${def.desc}`);
        state.score += 50;
      }
    }

    // Lap / sektor.
    const newLap = Math.floor(p.z / TRACK_LENGTH) + 1;
    if (newLap > state.lap && p.z >= 0 && p.z < RACE_LENGTH) {
      const lt = state.time - state.lapStart;
      state.lapTimes.push(lt);
      if (!state.bestLap || lt < state.bestLap) state.bestLap = lt;
      state.score += 500;
      state.lap = newLap;
      state.lapStart = state.time;
      showBanner(`LAP ${newLap}/${LAPS}`, '+500 poin', 1.5);
      log(`LAP ${newLap}/${LAPS} · +500`);
    }
    const sec = sectorAt(p.z);
    if (sec !== state.sector && p.z >= 0) {
      state.sectorTimes.push(state.time - state.sectorStart);
      state.sector = sec;
      state.sectorStart = state.time;
      log(`SEKTOR ${sec + 1} — ${SECTORS[sec].name}`);
    }

    // Salip / TIPIS!: rival yang baru saja dilewati.
    for (const r of state.rivals) {
      if (!r._passed && r.z < p.z && r.z > p.z - 400) {
        // hanya hitung bila rival tadi di depan (z rival > z pemain sebelumnya)
      }
      if (r._wasAhead === undefined) r._wasAhead = r.z > prevZ;
      const wasAhead = r.z > prevZ;
      const nowBehind = r.z <= p.z;
      if (wasAhead && nowBehind && !r._counted) {
        r._counted = true;
        p.overtakes += 1;
        state.score += 50;
        const lateral = Math.abs(r.x - p.x);
        if (lateral < 0.32) {
          p.tipis += 1;
          state.score += 150;
          showBanner('TIPIS!', `salip ${CARS[r.car].name} · +150`, 1.4);
          log(`TIPIS! salip ${CARS[r.car].name} · +150`);
        } else {
          log(`SALIP ${CARS[r.car].name} · +50`);
        }
      }
      if (!wasAhead && !nowBehind) r._counted = false;
      r._wasAhead = wasAhead;
    }

    if (p.z >= RACE_LENGTH) finishRace();
  }

  function stepRival(r, dt) {
    const segIdx = ((Math.floor(r.z / SEGMENT_LENGTH) % SEGMENTS_PER_LAP) + SEGMENTS_PER_LAP) % SEGMENTS_PER_LAP;
    const curve = CURVE[segIdx];
    // Target kecepatan: pola + tikungan + rubber-band ke pemain.
    let target = MAX_SPEED * r.base * (1 - Math.min(0.32, Math.abs(curve) * 0.045));
    const dz = state.player.z - r.z;
    if (dz > 500) target *= 1.06; // tertinggal jauh: kejar
    else if (dz < -500) target *= 0.93; // jauh di depan: tunggu field
    if (r.speed < target) r.speed += ACCEL * 0.8 * dt;
    else r.speed -= BRAKE * 0.5 * dt;
    r.speed = Math.max(0, Math.min(MAX_SPEED * 0.98, r.speed));
    r.z += r.speed * dt;
    // Lateral: pola.
    r.wander += dt * 0.7;
    let targetX = Math.sin(r.wander) * 0.45;
    const car = CARS[r.car];
    if (car.pattern === 'blocker') {
      const p = state.player;
      if (p.z < r.z && r.z - p.z < 120) targetX = p.x * 0.8; // halangi pemain di belakang
    } else if (car.pattern === 'drafter') {
      const p = state.player;
      if (p.z > r.z && p.z - r.z < 140) targetX = p.x; // tempel di belakang pemain
    } else if (car.pattern === 'late-braker') {
      targetX = Math.sin(r.wander * 1.4) * 0.6; // garis lebar, potong di tikungan
    }
    r.x += (targetX - r.x) * Math.min(1, dt * 1.2);
    const newLap = Math.floor(r.z / TRACK_LENGTH) + 1;
    if (newLap > r.lap) {
      r.lap = newLap;
      if (r.z >= RACE_LENGTH && !r.finished) { r.finished = true; r.finishTime = state.time; }
    }
  }

  function step(dt, input, demo) {
    if (state.finished) return 0;
    state.time += dt;
    // Countdown 3-2-1-GO.
    if (!state.go) {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.go = true;
        showBanner('GO!', 'gas pol — salip 7 rival', 1.2);
        log('GO! — balapan dimulai');
      }
      return 0;
    }
    let events = 0;
    const wasDrifting = state.player.drifting;
    stepPlayer(dt, input, demo);
    if (state.player.drifting && !wasDrifting) events |= EVENT_DRIFT;
    if (state.player.nitro > 0 && input.nitro && input.nitro()) events |= EVENT_NITRO;
    for (const r of state.rivals) stepRival(r, dt);
    computePosition();
    // Banner + asap menua.
    if (state.banner) {
      state.banner.life -= dt;
      if (state.banner.life <= 0) state.banner = null;
    }
    for (let i = state.smokes.length - 1; i >= 0; i -= 1) {
      state.smokes[i].life -= dt;
      if (state.smokes[i].life <= 0) state.smokes.splice(i, 1);
    }
    if (state.finished) events |= EVENT_FINISH;
    return events;
  }

  function tickSparks() {
    for (let i = state.smokes.length - 1; i >= 0; i -= 1) {
      state.smokes[i].life -= 1 / 60;
      if (state.smokes[i].life <= 0) state.smokes.splice(i, 1);
    }
  }

  function addSmoke(x, life, big) {
    state.smokes.push({ x, life, big: !!big });
  }

  reset();

  return {
    state,
    reset,
    step,
    tickSparks,
    addSmoke,
    recompute() { computePosition(); },
    sectorAt,
    nextCorner,
    curveAt(z) {
      const seg = ((Math.floor(z / SEGMENT_LENGTH) % SEGMENTS_PER_LAP) + SEGMENTS_PER_LAP) % SEGMENTS_PER_LAP;
      return CURVE[seg];
    },
    elevAt(segIdx) {
      return ELEV[((segIdx % SEGMENTS_PER_LAP) + SEGMENTS_PER_LAP) % SEGMENTS_PER_LAP];
    },
    curveArr() { return CURVE; },
    elevArr() { return ELEV; },
  };
}
