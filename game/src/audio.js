// SENJA GP — audio: synth WebAudio (mesin, drift, bunyi event). Tanpa file suara.
export function createSound() {
  let ctx = null;
  let osc = null;
  let gain = null;
  let noise = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      gain = ctx.createGain();
      gain.gain.value = 0.0;
      gain.connect(ctx.destination);
      osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 60;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      osc.connect(filt);
      filt.connect(gain);
      osc.start();
      // Noise drift (buffer putih, loop).
      const len = ctx.sampleRate * 0.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noise.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start();
    } catch {
      ctx = null;
    }
  }

  function blip(freq, dur, vol, type = 'sine') {
    if (!ctx || muted) return;
    try {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch { /* suara mati: game tetap jalan */ }
  }

  return {
    ensure,
    engine(speedPct, drifting) {
      if (!ctx || muted) return;
      try {
        gain.gain.value = 0.045 + speedPct * 0.05;
        osc.frequency.value = 55 + speedPct * 165 + (drifting ? 22 : 0);
        noiseGain.gain.value = drifting ? 0.05 : 0;
      } catch { /* abaikan */ }
    },
    cut() { blip(880, 0.18, 0.12, 'triangle'); blip(1320, 0.12, 0.08); },
    tipis() { blip(1568, 0.14, 0.12, 'triangle'); },
    click() { blip(660, 0.08, 0.10); },
    round() { blip(523, 0.12, 0.12); setTimeout(() => blip(784, 0.16, 0.12), 110); },
    toggleMute() {
      muted = !muted;
      if (gain) gain.gain.value = 0;
      return muted;
    },
  };
}
