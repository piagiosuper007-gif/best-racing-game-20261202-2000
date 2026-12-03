// SENJA GP — config: trek, sektor, tikungan, mobil, palet.
// Satu lap = 80 segmen x 50 m = 4.000 m. Balapan 3 lap = 12.000 m.
export const STEP = 1 / 60;
export const SEGMENT_LENGTH = 50;
export const SEGMENTS_PER_LAP = 80;
export const TRACK_LENGTH = SEGMENT_LENGTH * SEGMENTS_PER_LAP;
export const LAPS = 3;
export const RACE_LENGTH = TRACK_LENGTH * LAPS;
export const ROAD_HALF = 2000; // setengah lebar jalan, satuan dunia
export const RUMBLE = 3;
export const DRAW_DISTANCE = 90;
export const CAMERA_HEIGHT = 1100;
export const CAMERA_DEPTH = 0.84;
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
export const FOV_HALF = 100; // derajat, dipakai render untuk skala horizon

// Fisika pemain (m/s, m/s^2).
export const MAX_SPEED = 78; // ~281 km/jam
export const ACCEL = 42;
export const BRAKE = 95;
export const DECEL = 22;
export const OFFROAD_DECEL = 65;
export const OFFROAD_MAX = 26;
export const CENTRIFUGAL = 0.36;
export const STEER_RATE = 2.6;
export const NITRO_BOOST = 1.38;
export const NITRO_DRAIN = 0.45; // per detik
export const NITRO_REGEN = 0.05;

export const BEST_KEY = 'senja-gp-best';

// ---- Sektor: 4 sektor bernama, masing-masing 20 segmen ----
export const SECTORS = [
  { name: 'PANTAI SENJA', sub: 'garis start · laut di kiri', from: 0, to: 20 },
  { name: 'TEBING KARANG', sub: 'S-karang + hairpin', from: 20, to: 40 },
  { name: 'HUTAN KELAPA', sub: 'palem rapat · tikungan ganda', from: 40, to: 60 },
  { name: 'KOTA LAMA', sub: 'lurus cepat · hairpin terakhir', from: 60, to: 80 },
];

// ---- 12 tikungan bernama (segmen awal, panjang, nama) ----
export const CORNERS = [
  { at: 6, len: 4, name: 'TIKUNGAN SENJA', curve: 2 },
  { at: 14, len: 4, name: 'LEKUK OMBAK', curve: -2 },
  { at: 22, len: 5, name: 'S KARANG', curve: 4 },
  { at: 28, len: 4, name: 'HAIRPIN KARANG', curve: 6 },
  { at: 34, len: 4, name: 'TURUN KARANG', curve: -3 },
  { at: 42, len: 4, name: 'KELAPA SATU', curve: 3 },
  { at: 48, len: 4, name: 'KELAPA DUA', curve: -4 },
  { at: 54, len: 4, name: 'S KELAPA', curve: 3 },
  { at: 62, len: 5, name: 'LURUS KOTA', curve: 0 },
  { at: 68, len: 4, name: 'TIKUNGAN KOTA', curve: -3 },
  { at: 73, len: 4, name: 'HAIRPIN TERAKHIR', curve: 5 },
  { at: 78, len: 2, name: 'FINIS', curve: 0 },
];

// Kurva per segmen (dibangun dari CORNERS + transisi halus).
export function buildCurve() {
  const curve = new Array(SEGMENTS_PER_LAP).fill(0);
  for (const c of CORNERS) {
    for (let i = 0; i < c.len; i += 1) {
      const idx = (c.at + i) % SEGMENTS_PER_LAP;
      // ease in/out: ujung tikungan lebih lembut
      const t = i / Math.max(1, c.len - 1);
      const ease = 0.5 + 0.5 * Math.sin((t - 0.5) * Math.PI);
      curve[idx] = c.curve * (0.4 + 0.6 * ease);
    }
  }
  return curve;
}

// Ketinggian (y) per segmen: bukit lembut + tanjakan Tebing Karang.
export function buildElevation() {
  const y = new Array(SEGMENTS_PER_LAP).fill(0);
  let h = 0;
  for (let i = 0; i < SEGMENTS_PER_LAP; i += 1) {
    const s = i / SEGMENTS_PER_LAP;
    // dua bukit sinus + tanjakan sektor 2 (segmen 24-34 naik ~600)
    const hill = 260 * Math.sin(s * Math.PI * 2) + 120 * Math.sin(s * Math.PI * 6 + 1.2);
    const climb = i >= 24 && i <= 34 ? ((i - 24) / 10) * 600 : i > 34 && i <= 40 ? 600 - ((i - 34) / 6) * 600 : 0;
    y[i] = hill + climb;
    h = y[i];
  }
  // ratakan sambungan lap (segmen 79 -> 0) supaya tidak ada lompatan
  const gap = y[0] - y[SEGMENTS_PER_LAP - 1];
  for (let i = 0; i < SEGMENTS_PER_LAP; i += 1) y[i] -= (gap * i) / SEGMENTS_PER_LAP;
  return y;
}

// ---- Mobil: 8 mobil, siluet + warna beda ----
export const CARS = [
  { name: 'SENJA-07', color: '#ff6b35', dark: '#c73e12', driver: 'KAMU', pattern: 'player' },
  { name: 'VOLT-11', color: '#ffd23f', dark: '#b8930a', driver: 'VOLT', pattern: 'drafter' },
  { name: 'BLOK-03', color: '#3f8cff', dark: '#1d56b8', driver: 'BLOK', pattern: 'blocker' },
  { name: 'REM-88', color: '#ff3b30', dark: '#a3130c', driver: 'REM', pattern: 'late-braker' },
  { name: 'ANGIN-21', color: '#2dd4bf', dark: '#0e7a6e', driver: 'ANGIN', pattern: 'drafter' },
  { name: 'BATU-05', color: '#a78bfa', dark: '#6b4fd8', driver: 'BATU', pattern: 'blocker' },
  { name: 'KILAT-77', color: '#4ade80', dark: '#1e8e46', driver: 'KILAT', pattern: 'late-braker' },
  { name: 'OMBAK-13', color: '#f472b6', dark: '#b8327c', driver: 'OMBAK', pattern: 'drafter' },
];

// ---- Power-up: 6 jenis di pad pinggir jalan ----
export const POWERUPS = [
  { key: 'nitro', label: 'NITRO', color: '#ff9f1c', desc: '+nitro penuh' },
  { key: 'grip', label: 'GRIP', color: '#4ade80', desc: 'grip +30% 8 dtk' },
  { key: 'slip', label: 'SLIP', color: '#2dd4bf', desc: 'slipstream x2 10 dtk' },
  { key: 'shield', label: 'PERISAI', color: '#3f8cff', desc: 'tabrakan tanpa oleng' },
  { key: 'coin', label: 'KOIN', color: '#ffd23f', desc: '+250 poin' },
  { key: 'turbo', label: 'TURBO', color: '#f472b6', desc: 'boost 3 dtk' },
];
// Pad power-up: segmen (dalam satu lap) + jenis + sisi (-1 kiri / 1 kanan).
export const POWERUP_PADS = [
  { seg: 10, kind: 'nitro', side: -1 },
  { seg: 26, kind: 'grip', side: 1 },
  { seg: 38, kind: 'coin', side: -1 },
  { seg: 46, kind: 'slip', side: 1 },
  { seg: 58, kind: 'turbo', side: -1 },
  { seg: 70, kind: 'shield', side: 1 },
];

// ---- Palet senja ----
export const PALETTE = {
  skyTop: '#2b1055',
  skyMid: '#7597de',
  skyLow: '#ff7e5f',
  sun: '#ffd23f',
  sunGlow: '#ff9f1c',
  sea: '#1d4e89',
  seaGlint: '#ff9f1c',
  groundA: '#3d2b4f',
  groundB: '#463258',
  cliff: '#5b3a5e',
  roadDark: '#3a3348',
  roadLight: '#453e58',
  rumbleA: '#f5f0e6',
  rumbleB: '#ff3b30',
  line: '#f5f0e6',
  hud: '#f5f0e6',
  hudDim: '#c9b8d6',
  gold: '#ffd23f',
  red: '#ff3b30',
  green: '#4ade80',
  panel: 'rgba(20, 10, 35, 0.82)',
  panelEdge: '#ffd23f',
};
