// SENJA GP — main loop (satu tugas: layar, loop 60fps, wiring).
// Layar: title → play → (paused) → over. Mesinnya balapan; file ini hanya
// memberi input, memainkan suara event, dan menggambar.
// ?shot=cover|duel|finish membekukan momen nyata untuk screenshot;
// ?shot=title menampilkan layar judul; ?seed=N mengatur seed mesin.
// Shot yang di-stage mengatur window.__shotReady begitu selesai digambar.
import { createRandom } from './random.js';
import { createWorld, EVENT_TIPIS, EVENT_OVERTAKE, EVENT_POWERUP, EVENT_LAP, EVENT_FINISH, EVENT_NITRO } from './world.js';
import { createRenderer, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_PAUSED } from './render.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE } from './input.js';
import { createSound } from './audio.js';
import { stageShot } from './shots.js';
import { STEP, BEST_KEY, MAX_SPEED } from './config.js';

const params = new URLSearchParams(window.location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shot = params.get('shot') || '';

const canvas = document.getElementById('game');
// Buffer canvas mengikuti ukuran jendela (tanpa ini buffer default 300x150
// dan semua gambar jadi kecil/blur saat ditarik CSS ke layar penuh).
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const sound = createSound();
const world = createWorld(createRandom(seed));

let screen = SCREEN_TITLE;
let best = readBest();
let frozen = false;
let carScale = 1;
let shotFrames = 0;
let lastTime = 0;
let acc = 0;
let demoT = 0;

function readBest() {
  try {
    return parseInt(window.localStorage.getItem(BEST_KEY) || '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage bisa mati (private window): best hanya bertahan kunjungan ini.
  }
}

// Demo input untuk backdrop title: gas pol, belok lembut mengikuti jalan.
const demoInput = {
  steer() { return Math.sin(demoT * 0.5) > 0.3 ? 1 : Math.sin(demoT * 0.5) < -0.3 ? -1 : 0; },
  gas() { return true; },
  brake() { return false; },
  nitro() { return false; },
};

if (shot) {
  const staged = stageShot(shot, world);
  frozen = !!staged.frozen;
  carScale = staged.carScale || 1;
  screen = staged.screen || SCREEN_PLAY;
  if (screen === SCREEN_OVER) {
    const r = world.state.results;
    if (r && r.score > best) { best = r.score; saveBest(best); }
  }
} else {
  // Backdrop title bergerak: lewati countdown, dunia jalan sendiri.
  world.state.go = true;
  world.state.countdown = 0;
}

function startGame() {
  world.reset();
  screen = SCREEN_PLAY;
  frozen = false;
  carScale = 1;
  sound.ensure();
  sound.round();
}

function endGame() {
  screen = SCREEN_OVER;
  const r = world.state.results;
  if (r && r.score > best) {
    best = r.score;
    saveBest(best);
  }
}

function playEventSounds(events) {
  if (events & EVENT_TIPIS) sound.tipis();
  else if (events & EVENT_OVERTAKE) sound.click();
  else if (events & EVENT_POWERUP) sound.click();
  else if (events & EVENT_LAP) sound.round();
  else if (events & EVENT_FINISH) sound.round();
  else if (events & EVENT_NITRO) sound.click();
}

function stepOnce() {
  if (frozen) return;
  const polled = input.poll();
  if (input.consumePressed('KeyM')) sound.toggleMute();
  if (screen === SCREEN_TITLE) {
    if (input.consumePressed('Enter') || polled.click) startGame();
    demoT += STEP;
    world.step(STEP, demoInput, true);
    if (world.state.finished) world.reset();
    input.endFrame();
    return;
  }
  if (screen === SCREEN_OVER) {
    if (input.consumePressed('Enter') || polled.click) startGame();
    if (input.consumePressed('Escape')) screen = SCREEN_TITLE;
    input.endFrame();
    return;
  }
  if (screen === SCREEN_PAUSED) {
    if (input.consumePressed('KeyP') || input.consumePressed('Enter')) screen = SCREEN_PLAY;
    input.endFrame();
    return;
  }
  // SCREEN_PLAY
  if (input.consumePressed('KeyP') || input.consumePressed('Escape')) {
    screen = SCREEN_PAUSED;
    return;
  }
  const events = world.step(STEP, input, false);
  if (events) playEventSounds(events);
  if (events & EVENT_FINISH) endGame();
  sound.engine(world.state.player.speed / MAX_SPEED, world.state.player.drifting);
  input.endFrame();
}

function frame(t) {
  requestAnimationFrame(frame);
  if (!lastTime) lastTime = t;
  let dt = t - lastTime;
  lastTime = t;
  if (dt > 250) dt = 250;
  acc += dt;
  const STEP_MS = 1000 / 60;
  let stepped = false;
  while (acc >= STEP_MS) {
    acc -= STEP_MS;
    stepOnce();
    stepped = true;
  }
  if (!stepped && frozen) {
    // Shot beku: banner dipertahankan, asap TIDAK diurai (harus tetap
    // kelihatan di screenshot).
    if (world.state.banner) world.state.banner.life = 9999;
  }
  const steerVis = frozen ? 0 : input.steer();
  renderer.draw(world.state, screen, best, { carScale, steerVis });
  if (shot) {
    shotFrames += 1;
    if (shotFrames >= 4 && !window.__shotReady) window.__shotReady = true;
  }
}

// State ringkas untuk playtest otomatis.
window.__gameState = () => {
  const s = world.state;
  return {
    screen, time: s.time, lap: s.lap, position: s.position,
    speed: s.player.speed, z: s.player.z, score: Math.round(s.score),
    finished: s.finished, go: s.go, sector: s.sector,
    results: s.results ? { position: s.results.position, score: s.results.score } : null,
  };
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === SCREEN_PLAY) screen = SCREEN_PAUSED;
});

requestAnimationFrame(frame);
