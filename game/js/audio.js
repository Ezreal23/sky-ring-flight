// audio.js — a little WebAudio engine hum and event chimes, synthesised
// on the spot. Silent until the pilot first touches a key or the mouse.

export function makeAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
  }

  function blip(freq, seconds, type = 'sine', volume = 0.16, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  return {
    unlock: ensureStarted,
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      return muted;
    },
    engine(throttle, speed, running) {
      if (!ctx || !engineOsc) return;
      const target = muted || !running ? 0 : 0.018 + throttle * 0.05;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 88 + speed * 0.35, ctx.currentTime, 0.1);
    },
    event(type) {
      if (type === 'ring') { blip(880, 0.16); blip(1318, 0.24, 'sine', 0.14, 0.09); }
      if (type === 'mission' || type === 'complete') {
        [659, 880, 1108, 1318].forEach((f, i) => blip(f, 0.3, 'triangle', 0.16, i * 0.12));
      }
      if (type === 'miss') blip(220, 0.22, 'triangle', 0.12);
      if (type === 'bounce' || type === 'crash') blip(74, 0.5, 'square', 0.2);
      if (type === 'landed' || type === 'takeoff') blip(523, 0.25, 'triangle', 0.13);
      if (type === 'stall') blip(1180, 0.12, 'square', 0.05);
    },
  };
}
