// Sound, synthesized live with WebAudio — no audio files, no network. A quiet thruster
// hum while burning, a rising blip while scanning, a chime on dock, a thud on impact and
// a two-tone alarm for the flare. Everything is created on first user gesture, so the
// AudioContext is never started before the browser allows it.
export function createAudio() {
  let ctx = null;
  let master = null;
  let thrustNodes = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noiseBurst(dur, vol, lowFreq) {
    if (!ensure()) return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
  }

  function setThrust(on) {
    if (!ensure()) return;
    if (on && !thrustNodes) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 52;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      gain.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.12);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
      thrustNodes = { osc, gain };
    } else if (!on && thrustNodes) {
      const { osc, gain } = thrustNodes;
      thrustNodes = null;
      gain.gain.linearRampToValueAtTime(0.0, ctx.currentTime + 0.15);
      osc.stop(ctx.currentTime + 0.2);
    }
  }

  return {
    /** Call from any user gesture; safe to call repeatedly. */
    unlock: ensure,
    setThrust,
    scanTick: () => blip(880, 0.07, 'sine', 0.35, 1180),
    scanned: () => { blip(660, 0.12, 'sine', 0.4); setTimeout(() => blip(990, 0.22, 'sine', 0.4), 110); },
    docked: () => { blip(523, 0.14, 'triangle', 0.45); setTimeout(() => blip(784, 0.2, 'triangle', 0.45), 130); },
    hit: () => { noiseBurst(0.25, 0.7, 500); blip(120, 0.2, 'square', 0.3, 60); },
    flareAlarm: () => { blip(440, 0.18, 'square', 0.25, 440); setTimeout(() => blip(330, 0.22, 'square', 0.25), 220); },
    rescue: () => { blip(392, 0.15, 'sine', 0.4); setTimeout(() => blip(523, 0.25, 'sine', 0.4), 150); },
    click: () => blip(1200, 0.05, 'sine', 0.25),
  };
}
