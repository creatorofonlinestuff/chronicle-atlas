let ctx: AudioContext | null = null;

export function playChime(kind: 'fork' | 'open' | 'tick' = 'fork'): void {
  try {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    ctx = ctx ?? new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const base = kind === 'fork' ? 392 : kind === 'tick' ? 523.25 : 293.66;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.5, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  } catch {
    // Audio is decorative; never let it break the Atlas.
  }
}
