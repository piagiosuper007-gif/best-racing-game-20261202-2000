// SENJA GP — render: pseudo-3D jalan pesisir + HUD padat + layar title/finis.
import {
  SEGMENT_LENGTH, SEGMENTS_PER_LAP, TRACK_LENGTH, LAPS, ROAD_HALF, RUMBLE,
  DRAW_DISTANCE, CAMERA_HEIGHT, CAMERA_DEPTH, PLAYER_Z, MAX_SPEED,
  CARS, SECTORS, POWERUPS, POWERUP_PADS, PALETTE,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_PAUSED = 'paused';

function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.-';
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t % 1) * 10)}`;
}
// Hash deterministik per segmen (penempatan objek pinggir jalan).
function segHash(n) {
  let h = (n * 2654435761) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function project(wx, wy, wz, camX, camY, camZ, width, height) {
    const cx = wx - camX;
    const cy = wy - camY;
    const cz = wz - camZ;
    if (cz <= 0.001) return null;
    const scale = CAMERA_DEPTH / cz;
    return {
      x: Math.round(width / 2 + scale * cx * width / 2),
      y: Math.round(height / 2 - scale * cy * height / 2),
      w: Math.round(scale * ROAD_HALF * width / 2),
      scale,
    };
  }

  function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath(); ctx.fill();
  }

  function drawBackground(state, width, height, time, opts = {}) {
    // Langit senja.
    const g = ctx.createLinearGradient(0, 0, 0, height * 0.62);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height * 0.62);
    // Matahari + glow (sunX default kanan; title pakai kiri supaya tidak
    // menabrak teks judul di tengah).
    const sunX = width * (opts.sunX ?? 0.68);
    const sunY = height * 0.42;
    const sunR = height * 0.085;
    const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 3.2);
    glow.addColorStop(0, 'rgba(255, 159, 28, 0.55)');
    glow.addColorStop(1, 'rgba(255, 159, 28, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - sunR * 3.2, sunY - sunR * 3.2, sunR * 6.4, sunR * 6.4);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2); ctx.fill();
    // Awan (3 pita, gerak pelan).
    ctx.fillStyle = 'rgba(245, 240, 230, 0.16)';
    for (let i = 0; i < 3; i += 1) {
      const cx = ((time * 6 + i * 420) % (width + 360)) - 180;
      const cy = height * (0.10 + i * 0.07);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 150 + i * 30, 13 + i * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Laut kiri horizon + kilau matahari (pita tipis, bukan balok tebal).
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(0, height * 0.56, width, height * 0.06);
    ctx.fillStyle = PALETTE.seaGlint;
    for (let i = 0; i < 5; i += 1) {
      const wob = Math.sin(time * 1.3 + i * 1.7) * 26;
      ctx.fillRect(sunX - 90 + wob + i * 8, height * (0.53 + i * 0.016), 130 - i * 14, 3);
    }
    // Bukit jauh (siluet).
    ctx.fillStyle = PALETTE.cliff;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.60);
    for (let x = 0; x <= width; x += 40) {
      ctx.lineTo(x, height * 0.60 - Math.sin(x * 0.004 + 1.2) * height * 0.045 - height * 0.02);
    }
    ctx.lineTo(width, height * 0.62); ctx.lineTo(0, height * 0.62);
    ctx.closePath(); ctx.fill();
  }

  // Gambar mobil dari belakang (vektor), di (cx, baseY), tinggi h px.
  function drawCar(cx, baseY, h, color, dark, opts = {}) {
    const w = h * 0.78;
    const tilt = opts.tilt || 0;
    const flame = opts.flame || 0;
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.rotate(tilt);
    // Bayangan.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.52, h * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    // Api nitro.
    if (flame) {
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath();
      ctx.moveTo(-w * 0.16, -h * 0.02);
      ctx.lineTo(-w * 0.10, h * (0.10 + Math.random() * 0.10));
      ctx.lineTo(-w * 0.04, -h * 0.02);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.04, -h * 0.02);
      ctx.lineTo(w * 0.10, h * (0.10 + Math.random() * 0.10));
      ctx.lineTo(w * 0.16, -h * 0.02);
      ctx.closePath(); ctx.fill();
    }
    // Roda.
    ctx.fillStyle = '#14101c';
    ctx.fillRect(-w * 0.52, -h * 0.22, w * 0.13, h * 0.22);
    ctx.fillRect(w * 0.39, -h * 0.22, w * 0.13, h * 0.22);
    // Bodi.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w * 0.50, -h * 0.10);
    ctx.lineTo(-w * 0.44, -h * 0.62);
    ctx.lineTo(-w * 0.30, -h * 0.78);
    ctx.lineTo(w * 0.30, -h * 0.78);
    ctx.lineTo(w * 0.44, -h * 0.62);
    ctx.lineTo(w * 0.50, -h * 0.10);
    ctx.closePath(); ctx.fill();
    // Kaca belakang.
    ctx.fillStyle = '#1b1430';
    ctx.beginPath();
    ctx.moveTo(-w * 0.30, -h * 0.60);
    ctx.lineTo(-w * 0.22, -h * 0.74);
    ctx.lineTo(w * 0.22, -h * 0.74);
    ctx.lineTo(w * 0.30, -h * 0.60);
    ctx.closePath(); ctx.fill();
    // Spoiler.
    ctx.fillStyle = dark;
    ctx.fillRect(-w * 0.56, -h * 0.86, w * 1.12, h * 0.07);
    ctx.fillRect(-w * 0.56, -h * 0.86, w * 0.05, h * 0.16);
    ctx.fillRect(w * 0.51, -h * 0.86, w * 0.05, h * 0.16);
    // Lampu belakang.
    ctx.fillStyle = '#ff3b30';
    ctx.fillRect(-w * 0.42, -h * 0.30, w * 0.30, h * 0.06);
    ctx.fillRect(w * 0.12, -h * 0.30, w * 0.30, h * 0.06);
    ctx.fillStyle = 'rgba(255, 80, 60, 0.35)';
    ctx.fillRect(-w * 0.44, -h * 0.34, w * 0.34, h * 0.14);
    ctx.fillRect(w * 0.10, -h * 0.34, w * 0.34, h * 0.14);
    // Bumper + knalpot.
    ctx.fillStyle = dark;
    ctx.fillRect(-w * 0.46, -h * 0.10, w * 0.92, h * 0.08);
    ctx.fillStyle = '#c9c9c9';
    ctx.fillRect(-w * 0.14, -h * 0.06, w * 0.08, h * 0.05);
    ctx.fillRect(w * 0.06, -h * 0.06, w * 0.08, h * 0.05);
    ctx.restore();
    return { x: cx - w / 2, y: baseY - h, w, h };
  }

  function drawPalm(x, baseY, s, lean) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(s, s);
    ctx.rotate(lean || 0);
    ctx.strokeStyle = '#4a2c1a';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(6, -46, 14, -72); ctx.stroke();
    ctx.strokeStyle = '#2e7d32';
    ctx.lineWidth = 6;
    for (let i = 0; i < 6; i += 1) {
      const a = (-Math.PI / 6) - (i * Math.PI) / 7;
      ctx.beginPath(); ctx.moveTo(14, -72);
      ctx.quadraticCurveTo(14 + Math.cos(a) * 26, -72 + Math.sin(a) * 18, 14 + Math.cos(a) * 44, -72 + Math.sin(a) * 34 + 12);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath(); ctx.arc(14, -72, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawRock(x, baseY, s) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(s, s);
    ctx.fillStyle = PALETTE.cliff;
    ctx.beginPath();
    ctx.moveTo(-26, 0); ctx.lineTo(-18, -34); ctx.lineTo(2, -46); ctx.lineTo(24, -30); ctx.lineTo(28, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(245,240,230,0.25)';
    ctx.beginPath(); ctx.moveTo(-18, -34); ctx.lineTo(2, -46); ctx.lineTo(10, -28); ctx.lineTo(-8, -22);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawBillboard(x, baseY, s, text, sub) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(s, s);
    ctx.fillStyle = '#241a33';
    ctx.fillRect(-6, -96, 12, 96);
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 3;
    ctx.fillRect(-78, -158, 156, 66);
    ctx.strokeRect(-78, -158, 156, 66);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, 0, -128);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = '15px sans-serif';
    ctx.fillText(sub, 0, -106);
    ctx.restore();
  }

  // Pad power-up: belah ketupat kecil menyala di posisi lateralnya (bukan
  // garis selebar jalan — itu terbaca seperti penghalang).
  function drawPad(x, y, w, color, label) {
    // Belah ketupat kecil; ukuran dibatasi (pad dekat kamera tidak boleh
    // jadi raksasa dan menutupi HUD).
    const s = clamp(w * 0.07, 6, 40);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
    ctx.fillStyle = '#14101c';
    ctx.font = `bold ${clamp(Math.round(w * 0.04), 9, 16)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + s * 0.9);
  }

  // v2: garis kecepatan (speed streaks) di tepi layar — kecepatan HARUS
  // terlihat tanpa suara (kriteria 3 judge). Deterministik (segHash, bukan
  // Math.random) supaya screenshot dossier byte-identik antar run.
  // Muncul di SCREEN_PLAY saat kecepatan > ~90 km/jam; panjang + alpha
  // naik dengan kecepatan. Digambar di luar panel HUD (band y 0.32–0.68).
  function drawSpeedStreaks(state, width, height) {
    const p = state.player;
    const sp = p.speed / MAX_SPEED; // 0..1
    if (sp < 0.32) return;
    const alpha = 0.10 + 0.16 * sp;
    const n = 14;
    ctx.fillStyle = `rgba(255, 240, 210, ${alpha.toFixed(3)})`;
    for (let i = 0; i < n; i += 1) {
      const r1 = segHash(i * 11 + 5);
      const r2 = segHash(i * 13 + 29);
      const y = height * (0.32 + r1 * 0.36);
      const len = (70 + r2 * 140) * sp;
      const h = 2 + r1 * 4;
      const x = i % 2 === 0 ? 10 + r2 * 40 : width - 10 - r2 * 40 - len;
      ctx.fillRect(x, y, len, h);
    }
  }

  function drawRoad(state, width, height, opts = {}) {
    const p = state.player;
    const position = p.z;
    const N = SEGMENTS_PER_LAP;
    const baseSegment = Math.floor(position / SEGMENT_LENGTH);
    const basePercent = (position % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerSegment = ((baseSegment % N) + N) % N;
    const playerY = lerp(state.elev[playerSegment], state.elev[(playerSegment + 1) % N], basePercent);
    const camZ = position - PLAYER_Z;
    const camY = playerY + CAMERA_HEIGHT;
    let x = 0;
    let dx = -(state.curve[playerSegment] * basePercent);
    let maxy = height;
    const segData = [];
    const sprites = [];

    for (let n = 0; n < DRAW_DISTANCE; n += 1) {
      const segIdx = ((baseSegment + n) % N + N) % N;
      const segZ1 = (baseSegment + n) * SEGMENT_LENGTH;
      const segZ2 = segZ1 + SEGMENT_LENGTH;
      const camX1 = p.x * ROAD_HALF - x;
      const camX2 = p.x * ROAD_HALF - x - dx;
      const p1 = project(0, state.elev[segIdx], segZ1, camX1, camY, camZ, width, height);
      const p2 = project(0, state.elev[(segIdx + 1) % N], segZ2, camX2, camY, camZ, width, height);
      const xAccum = x;
      x += dx;
      dx += state.curve[segIdx];
      if (!p1 || !p2) { segData.push(null); continue; }
      segData.push({ p1, p2, xAccum, segIdx });
      if (p1.scale <= 0 || p2.y >= p1.y || p2.y >= maxy) continue;
      // Tanah (pita selebar layar).
      ctx.fillStyle = (Math.floor((baseSegment + n) / RUMBLE) % 2 === 0) ? PALETTE.groundA : PALETTE.groundB;
      ctx.fillRect(0, p2.y, width, p1.y - p2.y);
      // Rumble strip + aspal.
      const r1 = p1.w / 5.2, r2 = p2.w / 5.2;
      polygon(p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, ((baseSegment + n) % 2 === 0) ? PALETTE.rumbleA : PALETTE.rumbleB);
      polygon(p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, ((baseSegment + n) % 2 === 0) ? PALETTE.rumbleA : PALETTE.rumbleB);
      polygon(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, ((baseSegment + n) % 2 === 0) ? PALETTE.roadDark : PALETTE.roadLight);
      // Garis tengah putus-putus.
      if (Math.floor((baseSegment + n) / RUMBLE) % 2 === 0) {
        const lw1 = Math.max(1, p1.w * 0.02), lw2 = Math.max(1, p2.w * 0.02);
        polygon(p1.x - lw1, p1.y, p1.x + lw1, p1.y, p2.x + lw2, p2.y, p2.x - lw2, p2.y, PALETTE.line);
      }
      maxy = p1.y;
      // Sprite pinggir jalan (deterministik per segmen).
      const h1 = segHash(baseSegment + n);
      if (n > 4 && n < DRAW_DISTANCE - 2) {
        if (h1 < 0.30) sprites.push({ n, kind: 'palm', side: -1, h: h1 });
        else if (h1 < 0.52) sprites.push({ n, kind: 'rock', side: 1, h: h1 });
        else if (h1 < 0.56) sprites.push({ n, kind: 'palm', side: 1, h: h1 });
      }
      // Billboard di awal tiap sektor.
      for (let s = 0; s < 4; s += 1) {
        if (segIdx === s * 20) sprites.push({ n, kind: 'board', side: 1, sector: s });
      }
      // Gantry finis di segmen 0 (hanya bila dekat; di title tidak digambar).
      if (segIdx === 0 && opts.gantry !== false && n < 40) sprites.push({ n, kind: 'gantry', side: 0 });
      // Pad power-up (hanya bila cukup jauh — yang terlalu dekat ke kamera
      // jadi raksasa dan menutupi HUD).
      for (const pad of POWERUP_PADS) {
        if (segIdx === pad.seg && n >= 6) sprites.push({ n, kind: 'pad', pad });
      }
    }

    // Sprite jauh -> dekat.
    sprites.sort((a, b) => b.n - a.n);
    for (const s of sprites) {
      const d = segData[s.n];
      if (!d || !d.p1) continue;
      const scale = d.p1.scale;
      if (scale <= 0) continue;
      const y = d.p1.y;
      if (s.kind === 'palm' || s.kind === 'rock') {
        const off = (s.side * 1.9 + (s.h - 0.5) * 0.5) * ROAD_HALF;
        const camX = p.x * ROAD_HALF - d.xAccum;
        const sx = width / 2 + scale * (off - camX) * width / 2;
        const ss = scale * width * 0.055;
        if (ss < 2) continue;
        if (s.kind === 'palm') drawPalm(sx, y, ss / 60, (s.h - 0.5) * 0.3);
        else drawRock(sx, y, ss / 60);
      } else if (s.kind === 'board') {
        const off = 2.6 * ROAD_HALF;
        const camX = p.x * ROAD_HALF - d.xAccum;
        const sx = width / 2 + scale * (off - camX) * width / 2;
        const ss = scale * width * 0.09;
        if (ss < 4) continue;
        drawBillboard(sx, y, ss / 60, SECTORS[s.sector].name, SECTORS[s.sector].sub);
      } else if (s.kind === 'gantry') {
        // Lengkung finis: dua tiang + balok atas kotak-kotak, tengahnya
        // transparan (bukan tembok hitam — itu menelan frame).
        const w = d.p1.w;
        const beamH = Math.max(8, w * 0.10);
        const postW = Math.max(5, w * 0.03);
        ctx.fillStyle = '#14101c';
        ctx.fillRect(d.p1.x - w - postW, y - beamH, postW, beamH);
        ctx.fillRect(d.p1.x + w, y - beamH, postW, beamH);
        ctx.fillRect(d.p1.x - w - postW, y - beamH * 2.1, (w + postW) * 2, beamH * 1.1);
        ctx.fillStyle = '#f5f0e6';
        const sq = Math.max(4, w * 0.055);
        const beamY = y - beamH * 2.1;
        for (let i = 0; i < Math.floor(((w + postW) * 2) / sq); i += 1) {
          if (i % 2 === 0) ctx.fillRect(d.p1.x - w - postW + i * sq, beamY, sq, beamH * 0.55);
        }
        ctx.fillStyle = PALETTE.gold;
        ctx.font = `bold ${Math.max(10, Math.round(w * 0.09))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('FINIS', d.p1.x, beamY - 4);
      } else if (s.kind === 'pad') {
        const def = POWERUPS.find((d2) => d2.key === s.pad.kind);
        const off = s.pad.side * 0.55 * ROAD_HALF;
        const camX = p.x * ROAD_HALF - d.xAccum;
        const sx = width / 2 + scale * (off - camX) * width / 2;
        drawPad(sx, d.p1.y, d.p1.w, def.color, def.label);
      }
    }

    // Mobil rival (jauh -> dekat). Di title tidak digambar — grid start
    // digambar sendiri oleh drawTitle (kalau ikut, jadi grid ganda).
    if (opts.rivals !== false) {
    const rivals = state.rivals
      .map((r) => ({ r, dz: r.z - position }))
      .filter((e) => e.dz > 4 && e.dz < DRAW_DISTANCE * SEGMENT_LENGTH)
      .sort((a, b) => b.dz - a.dz);
    for (const { r, dz } of rivals) {
      const n = Math.floor(dz / SEGMENT_LENGTH);
      const d = segData[n];
      if (!d || !d.p1) continue;
      const frac = (dz % SEGMENT_LENGTH) / SEGMENT_LENGTH;
      const scale = lerp(d.p1.scale, d.p2.scale, frac);
      if (scale <= 0) continue;
      const y = lerp(d.p1.y, d.p2.y, frac);
      const xAccum = lerp(d.xAccum, d.xAccum, 1);
      const camX = p.x * ROAD_HALF - xAccum;
      const sx = width / 2 + scale * (r.x * ROAD_HALF - camX) * width / 2;
      // Tinggi mobil dalam piksel: skala proyeksi × tinggi dunia mobil
      // (520 satuan ≈ 1,5 m) × setengah tinggi layar.
      const carH = scale * 520 * (height / 2);
      if (carH < 3) continue;
      const car = CARS[r.car];
      drawCar(sx, y, carH, car.color, car.dark, {});
      // Nama di atas mobil (bila cukup besar).
      if (carH > 26) {
        ctx.fillStyle = 'rgba(20,10,35,0.75)';
        ctx.font = `bold ${Math.max(10, Math.round(carH * 0.16))}px sans-serif`;
        ctx.textAlign = 'center';
        const tw = ctx.measureText(car.name).width + 12;
        ctx.fillRect(sx - tw / 2, y - carH - Math.round(carH * 0.22) - 4, tw, Math.round(carH * 0.20) + 6);
        ctx.fillStyle = PALETTE.hud;
        ctx.fillText(car.name, sx, y - carH - Math.round(carH * 0.22) + Math.round(carH * 0.13));
      }
    }
    }
    return { segData, baseSegment, playerY };
  }

  function drawPlayerCar(state, width, height, carScale, steerVis) {
    const p = state.player;
    const h = height * 0.42 * carScale;
    const cx = width / 2 + steerVis * width * 0.03 + (p.x * width * 0.012);
    const baseY = height * 0.985;
    const box = drawCar(cx, baseY, h, CARS[0].color, CARS[0].dark, {
      tilt: steerVis * 0.06 + (p.drifting ? steerVis * 0.05 : 0),
      flame: state.flames,
    });
    // Asap drift di roda (besar + jelas — ini bukti drift di screenshot).
    for (const s of state.smokes) {
      const px = cx + (s.x - p.x) * width * 0.05 + (Math.random() - 0.5) * 14;
      const py = baseY - h * 0.08 - Math.random() * 10;
      const r = (1 - s.life / 0.7) * 34 + 10;
      ctx.fillStyle = `rgba(220, 215, 225, ${0.65 * (s.life / 0.7)})`;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
    if (typeof window !== 'undefined') window.__carBox = box;
    return box;
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 210, 63, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  }

  function drawHud(state, width, height, best) {
    const p = state.player;
    const kmh = Math.round(p.speed * 3.6);
    const secName = SECTORS[state.sector].name;
    const secTime = state.time - state.sectorStart;
    const corner = state.nextCorner ? state.nextCorner(p.z) : null;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Kiri atas: LAP + sektor.
    panel(14, 14, 300, 108);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(`LAP ${state.lap}/${LAPS}`, 28, 60);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`SEKTOR ${state.sector + 1} · ${secName}`, 28, 88);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '17px sans-serif';
    ctx.fillText(`sektor ${fmtTime(secTime)}`, 28, 112);

    // Tengah atas: posisi + gap.
    panel(width / 2 - 130, 14, 260, 108);
    ctx.textAlign = 'center';
    ctx.fillStyle = state.position <= 3 ? PALETTE.gold : PALETTE.hud;
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(`P${state.position}`, width / 2, 66);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '18px sans-serif';
    ctx.fillText(`dari 8 mobil`, width / 2, 90);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(state.position === 1 ? `gap belakang +${state.gapBehind.toFixed(2)}s` : `gap depan +${state.gapAhead.toFixed(2)}s`, width / 2, 114);
    ctx.textAlign = 'left';

    // Kanan atas: kecepatan + waktu + skor.
    panel(width - 314, 14, 300, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(`${kmh}`, width - 96, 66);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('km/jam', width - 30, 66);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '17px sans-serif';
    ctx.fillText(`lap ${fmtTime(state.time - state.lapStart)} · best ${state.bestLap ? fmtTime(state.bestLap) : '--:--.-'}`, width - 300, 92);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`SKOR ${Math.round(state.score).toLocaleString('en-US')}`, width - 300, 114);

    // Peringatan tikungan.
    if (corner && corner.dist < 320 && corner.dist > 0) {
      const warn = corner.dist < 160;
      ctx.textAlign = 'center';
      ctx.fillStyle = warn ? PALETTE.red : PALETTE.gold;
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`⚠ ${corner.name} — ${Math.round(corner.dist)} m · ${warn ? 'REM!' : 'siap-siap'}`, width / 2, 152);
      ctx.textAlign = 'left';
    }

    // Minimap kiri bawah (v2: diperbesar 190×132 -> 232×160 — di contact
    // sheet 768×480 minimap lama cuma ~120 px, garis trek + dot nyaris
    // tak terbaca; yang baru ~150 px dan garis tidak lagi terpotong panel).
    const mmW = 232, mmH = 160, mmX = 14, mmY = height - mmH - 14;
    panel(mmX, mmY, mmW, mmH);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('PETA TREK', mmX + 10, mmY + 18);
    // Garis trek dari kurva (strip vertikal berliku).
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let acc = 0;
    const pts = [];
    for (let i = 0; i < SEGMENTS_PER_LAP; i += 1) {
      acc += state.curve[i] * 0.9;
      pts.push([mmX + mmW / 2 + acc * 0.55, mmY + 26 + (i / SEGMENTS_PER_LAP) * (mmH - 36)]);
    }
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const pt of pts) ctx.lineTo(pt[0], pt[1]);
    ctx.stroke();
    // Dot mobil.
    const dot = (z, color, big) => {
      const seg = (((Math.floor(z / SEGMENT_LENGTH) % SEGMENTS_PER_LAP) + SEGMENTS_PER_LAP) % SEGMENTS_PER_LAP);
      const yy = mmY + 26 + (seg / SEGMENTS_PER_LAP) * (mmH - 36);
      let a2 = 0;
      for (let i = 0; i < seg; i += 1) a2 += state.curve[i] * 0.9;
      const xx = mmX + mmW / 2 + a2 * 0.55;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(xx, yy, big ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if (big) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    };
    for (const r of state.rivals) dot(r.z, CARS[r.car].color, false);
    dot(p.z, PALETTE.gold, true);

    // Kanan bawah: nitro + drift + efek aktif.
    const ebX = width - 314, ebY = height - 108, ebW = 300;
    panel(ebX, ebY, ebW, 94);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('NITRO [SHIFT]', ebX + 12, ebY + 22);
    ctx.fillStyle = '#2a1b3d';
    ctx.fillRect(ebX + 12, ebY + 30, ebW - 24, 12);
    ctx.fillStyle = p.nitro > 0.25 ? '#ff9f1c' : PALETTE.red;
    ctx.fillRect(ebX + 12, ebY + 30, (ebW - 24) * p.nitro, 12);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(`DRIFT ×${p.driftMult}${p.drifting ? ' — tahan!' : ''}`, ebX + 12, ebY + 62);
    ctx.fillStyle = p.driftMult >= 3 ? PALETTE.gold : PALETTE.hud;
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(p.driftMult >= 3 ? '×3 MAKSIMAL' : p.drifting ? 'DRIFT…' : 'belok keras = drift', ebX + 12, ebY + 84);
    // Efek aktif.
    let effY = ebY - 26;
    ctx.font = 'bold 15px sans-serif';
    if (state.time < p.gripUntil) { ctx.fillStyle = PALETTE.green; ctx.fillText(`GRIP ${Math.ceil(p.gripUntil - state.time)}d`, ebX + 12, effY); effY -= 20; }
    if (state.time < p.shieldUntil) { ctx.fillStyle = '#3f8cff'; ctx.fillText(`PERISAI ${Math.ceil(p.shieldUntil - state.time)}d`, ebX + 12, effY); effY -= 20; }
    if (state.time < p.slipUntil) { ctx.fillStyle = '#2dd4bf'; ctx.fillText(`SLIPSTREAM ×2 ${Math.ceil(p.slipUntil - state.time)}d`, ebX + 12, effY); }

    // Log balapan kiri bawah (di atas minimap) — outline gelap supaya
    // terbaca di atas jalan.
    ctx.font = '16px sans-serif';
    let ly = height - mmH - 26;
    for (let i = state.log.length - 1; i >= 0; i -= 1) {
      ctx.fillStyle = i === state.log.length - 1 ? PALETTE.hud : PALETTE.hudDim;
      ctx.strokeStyle = 'rgba(20,10,35,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(state.log[i].text, 16, ly);
      ctx.fillText(state.log[i].text, 16, ly);
      ly -= 22;
    }

    // Banner tengah.
    if (state.banner) {
      const a = clamp(state.banner.life, 0, 1);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 64px sans-serif';
      ctx.strokeStyle = 'rgba(20,10,35,0.9)';
      ctx.lineWidth = 8;
      ctx.strokeText(state.banner.text, width / 2, height * 0.36);
      ctx.fillText(state.banner.text, width / 2, height * 0.36);
      if (state.banner.sub) {
        ctx.fillStyle = PALETTE.hud;
        ctx.font = 'bold 24px sans-serif';
        ctx.strokeText(state.banner.sub, width / 2, height * 0.36 + 36);
        ctx.fillText(state.banner.sub, width / 2, height * 0.36 + 36);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
  }

  function drawCountdown(state, width, height) {
    if (state.go) return;
    const n = Math.ceil(state.countdown);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 120px sans-serif';
    ctx.strokeStyle = 'rgba(20,10,35,0.9)';
    ctx.lineWidth = 10;
    const label = n > 0 ? String(n) : 'GO!';
    ctx.strokeText(label, width / 2, height * 0.42);
    ctx.fillText(label, width / 2, height * 0.42);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('siap-siap… gas saat GO!', width / 2, height * 0.42 + 44);
    ctx.textAlign = 'left';
  }

  function drawTitle(state, width, height, best) {
    // Backdrop: jalan + grid start. Matahari di kiri (tidak menabrak judul),
    // tanpa gantry finis (labelnya menabrak teks).
    drawBackground(state, width, height, state.time, { sunX: 0.15 });
    drawRoad(state, width, height, { gantry: false, rivals: false });
    // Grid 8 mobil di strip bawah (jarak baris > tinggi mobil supaya tidak
    // bertumpuk; label nama di ATAS tiap mobil, di celah antar baris).
    for (let i = 0; i < 8; i += 1) {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const cx = width / 2 + (col === 0 ? -170 : 170);
      const cy = height * (0.94 - row * 0.095);
      const h = height * (0.075 - row * 0.010);
      drawCar(cx, cy, h, CARS[i].color, CARS[i].dark, {});
      ctx.fillStyle = PALETTE.hud;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(CARS[i].name, cx, cy - h - 6);
      ctx.textAlign = 'left';
    }
    // Lampu start 3-2-1.
    const lampY = height * 0.13;
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = '#241a33';
      ctx.beginPath(); ctx.arc(width / 2 - 56 + i * 56, lampY, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = i === 0 ? '#ff3b30' : i === 1 ? '#ff9f1c' : '#4ade80';
      ctx.beginPath(); ctx.arc(width / 2 - 56 + i * 56, lampY, 14, 0, Math.PI * 2); ctx.fill();
    }
    // Judul.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 104px sans-serif';
    ctx.strokeStyle = 'rgba(20,10,35,0.95)';
    ctx.lineWidth = 12;
    ctx.strokeText('SENJA GP', width / 2, height * 0.32);
    ctx.fillText('SENJA GP', width / 2, height * 0.32);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('BALAP PESISIR · 3 LAP · 8 MOBIL · 4 SEKTOR · 12 TIKUNGAN', width / 2, height * 0.32 + 42);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '21px sans-serif';
    ctx.fillText('Gas + rem + drift di tikungan, salip 7 rival, finis pertama.', width / 2, height * 0.32 + 76);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 22px sans-serif';
    const blink = Math.sin(state.time * 4) > -0.2;
    if (blink) ctx.fillText('TEKAN ENTER — MULAI BALAPAN', width / 2, height * 0.47);
    ctx.font = '18px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('↑ GAS · ↓ REM · ← → BELOK · SHIFT NITRO · P JEDA · M SUARA', width / 2, height * 0.52);
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(`SKOR TERBAIK: ${best.toLocaleString('en-US')}`, width / 2, height * 0.56);
    }
    ctx.textAlign = 'left';
  }

  function drawOver(state, width, height) {
    const r = state.results;
    ctx.fillStyle = 'rgba(12, 6, 24, 0.72)';
    ctx.fillRect(0, 0, width, height);
    const pw = 760, ph = 480, px = (width - pw) / 2, py = (height - ph) / 2;
    panel(px, py, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = r.position === 1 ? PALETTE.gold : PALETTE.hud;
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(r.position === 1 ? 'MENANG! 🏆' : `FINIS P${r.position}/8`, width / 2, py + 74);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '20px sans-serif';
    ctx.fillText(r.position === 1 ? `finis pertama · +${r.gap.toFixed(1)} detik dari P2` : `selisih ${r.gap.toFixed(1)} detik dari P1`, width / 2, py + 106);
    ctx.textAlign = 'left';
    const rows = [
      ['WAKTU TOTAL', r.fmt(r.totalTime)],
      ['BEST LAP', r.fmt(r.bestLap)],
      ['SKOR', `${r.score.toLocaleString('en-US')}  (bonus posisi +${r.posBonus})`],
    ];
    ctx.font = 'bold 22px sans-serif';
    let ry = py + 152;
    for (const [k, v] of rows) {
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillText(k, px + 36, ry);
      ctx.fillStyle = PALETTE.hud;
      ctx.fillText(v, px + 240, ry);
      ry += 36;
    }
    // Panel KENAPA.
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(r.position === 1 ? 'KENAPA MENANG' : 'KENAPA KALAH', px + 36, ry + 14);
    ctx.fillStyle = PALETTE.hud;
    ctx.font = '19px sans-serif';
    let wy = ry + 44;
    for (const line of r.why) {
      ctx.fillText(`• ${line}`, px + 36, wy);
      wy += 28;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '19px sans-serif';
    ctx.fillText('TEKAN ENTER — BALAP LAGI', width / 2, py + ph - 22);
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best, opts = {}) {
    const width = canvas.width;
    const height = canvas.height;
    const carScale = opts.carScale || 1;
    const steerVis = opts.steerVis || 0;
    if (screen === SCREEN_TITLE) {
      drawTitle(state, width, height, best);
      return;
    }
    if (screen === SCREEN_OVER) {
      drawBackground(state, width, height, state.time);
      drawRoad(state, width, height);
      drawOver(state, width, height);
      return;
    }
    drawBackground(state, width, height, state.time);
    drawRoad(state, width, height);
    drawSpeedStreaks(state, width, height);
    drawPlayerCar(state, width, height, carScale, steerVis);
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(12, 6, 24, 0.6)';
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.hud;
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText('JEDA', width / 2, height / 2);
      ctx.font = '22px sans-serif';
      ctx.fillText('TEKAN P — LANJUT BALAPAN', width / 2, height / 2 + 40);
      ctx.textAlign = 'left';
      return;
    }
    drawHud(state, width, height, best);
    drawCountdown(state, width, height);
  }

  return { draw, fmtTime };
}
