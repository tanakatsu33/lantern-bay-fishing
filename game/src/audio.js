// audio.js — tiny WebAudio synth blips for cast, plop, nibble, bite, hook, catch, coin, snap, free and buy.
// Silent (and harmless) when WebAudio is missing, not yet unlocked by a gesture, or muted.

export function createAudio() {
  let ctx = null;
  let muted = false;

  /** Creates or resumes the audio context; call from a user gesture. */
  function unlock() {
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC();
      } catch {
        ctx = null;
        return;
      }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  /** One enveloped oscillator note, optionally sliding in pitch. */
  function tone(freq, dur, { type = 'sine', vol = 0.12, slide = null, delay = 0 } = {}) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const cues = {
    cast: () => tone(900, 0.25, { type: 'triangle', vol: 0.06, slide: 260 }),
    plop: () => tone(320, 0.14, { slide: 120, vol: 0.14 }),
    nibble: () => tone(520, 0.05, { type: 'triangle', vol: 0.04 }),
    bite: () => {
      tone(660, 0.09, { type: 'square', vol: 0.06 });
      tone(880, 0.12, { type: 'square', vol: 0.06, delay: 0.09 });
    },
    hook: () => tone(200, 0.18, { type: 'sawtooth', vol: 0.05, slide: 420 }),
    catch: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.08, delay: i * 0.07 })),
    coin: () => {
      tone(988, 0.08, { type: 'square', vol: 0.04 });
      tone(1319, 0.2, { type: 'square', vol: 0.04, delay: 0.07 });
    },
    snap: () => tone(1400, 0.22, { type: 'sawtooth', vol: 0.06, slide: 90 }),
    free: () => tone(440, 0.3, { type: 'triangle', vol: 0.06, slide: 180 }),
    buy: () => [784, 988].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.07, delay: i * 0.06 })),
  };

  return {
    unlock,
    play(name) {
      if (muted || !ctx || ctx.state !== 'running' || !cues[name]) return;
      try {
        cues[name]();
      } catch {
        // a sound that cannot play is simply skipped
      }
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
