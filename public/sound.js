/**
 * Lightweight Web Audio API Sound Effects (No external assets required)
 */
const SoundFX = (() => {
  let enabled = true;
  let ctx = null;

  function getCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    isEnabled() {
      return enabled;
    },
    click() {
      playTone(520, 0.06, 'triangle', 0.06);
    },
    card() {
      playTone(340, 0.07, 'sine', 0.06);
      playTone(460, 0.05, 'triangle', 0.05, 0.03);
    },
    coin() {
      playTone(1180, 0.12, 'sine', 0.08);
      playTone(1560, 0.18, 'sine', 0.07, 0.07);
    },
    caught() {
      playTone(260, 0.16, 'sawtooth', 0.08);
      playTone(210, 0.18, 'sawtooth', 0.08, 0.14);
      playTone(165, 0.3, 'sawtooth', 0.09, 0.28);
    },
    truth() {
      playTone(523, 0.12, 'triangle', 0.08);
      playTone(659, 0.12, 'triangle', 0.08, 0.1);
      playTone(784, 0.22, 'triangle', 0.09, 0.2);
    },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => {
        playTone(f, 0.24, 'triangle', 0.09, i * 0.11);
      });
    },
  };
})();
