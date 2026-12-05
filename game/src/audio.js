// Sound, synthesized live with WebAudio: no audio files, nothing to download. A soft blip
// for a pickup, a two-note chime when a survey lands, a low thud for a bump, and a short
// rising tone when the mission completes. Created lazily on the first user gesture, so the
// browser's autoplay rules never block the game; M mutes it.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  function tone(frequency, duration, type, gainValue, when = 0) {
    const ctx = ensure();
    if (!ctx || muted) return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, ctx.currentTime + when);
      gain.gain.linearRampToValueAtTime(gainValue, ctx.currentTime + when + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + duration);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(ctx.currentTime + when);
      oscillator.stop(ctx.currentTime + when + duration + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call from any user gesture so the context is allowed to start. */
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    pickup() {
      tone(880, 0.12, 'sine', 0.12);
    },
    discovery() {
      tone(523.25, 0.16, 'sine', 0.14);
      tone(783.99, 0.28, 'sine', 0.14, 0.12);
    },
    bump() {
      tone(110, 0.15, 'triangle', 0.16);
    },
    scanTick() {
      tone(1200, 0.05, 'sine', 0.05);
    },
    complete() {
      tone(523.25, 0.2, 'sine', 0.14);
      tone(659.25, 0.2, 'sine', 0.14, 0.15);
      tone(783.99, 0.34, 'sine', 0.14, 0.3);
    },
    stranded() {
      tone(220, 0.5, 'sawtooth', 0.08);
      tone(164.81, 0.7, 'sawtooth', 0.08, 0.3);
    },
  };
}
