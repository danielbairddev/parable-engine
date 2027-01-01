/** All sound is made on the spot with the browser's synthesiser, so there are no audio files. */
interface Tone { pitch: number; wave: OscillatorType; /** How far the voice jumps up and down. */ sway: number; /** Seconds per syllable. */ length: number; /** The colour of the vowels. */ mouth: number }
/** Wordless voices for conversations. */
export const VOICES = {
  gruff: { pitch: 98, wave: 'sawtooth', sway: 3, length: 0.085, mouth: 620 }, old: { pitch: 124, wave: 'sawtooth', sway: 5, length: 0.1, mouth: 800 }, warm: { pitch: 196, wave: 'triangle', sway: 4, length: 0.08, mouth: 1100 },
  hushed: { pitch: 175, wave: 'sine', sway: 3, length: 0.065, mouth: 900 }, bright: { pitch: 262, wave: 'triangle', sway: 6, length: 0.06, mouth: 1500 }, chirpy: { pitch: 330, wave: 'square', sway: 8, length: 0.05, mouth: 1900 },
} satisfies Record<string, Tone>;
export type VoiceName = keyof typeof VOICES;
type Wave = OscillatorType;
export class Sound {
  effects = 0.6; music = 0.35; voices = 0.6;
  private ctx: AudioContext | null = null; private fx!: GainNode; private mouth!: GainNode; private bed!: GainNode; private hiss!: AudioBuffer; private next = 0; private beat = 0; private last = new Map<string, number>();
  /** Browsers allow sound only after the first click or key. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, out = c.createDynamicsCompressor(); out.connect(c.destination); this.fx = c.createGain(); this.bed = c.createGain(); this.fx.connect(out); this.mouth = c.createGain(); this.mouth.connect(out); this.bed.connect(out);
    this.hiss = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.levels();
  }
  levels() { if (this.ctx) { this.fx.gain.value = this.effects; this.mouth.gain.value = this.voices; this.bed.gain.value = this.music * 0.5; } }
  private tone(f: number, to: number, time: number, vol: number, wave: Wave = 'triangle', wait = 0, out = this.fx) {
    const c = this.ctx!, t = c.currentTime + wait, o = c.createOscillator(), g = c.createGain(); o.type = wave; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, time / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + time); o.connect(g).connect(out); o.start(t); o.stop(t + time + 0.02);
  }
  private noise(f: number, to: number, time: number, vol: number, kind: BiquadFilterType = 'bandpass', q = 1, wait = 0, out = this.fx) {
    const c = this.ctx!, t = c.currentTime + wait, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.hiss; n.loop = true; b.type = kind; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.01, time / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + time); n.connect(b).connect(g).connect(out); n.start(t, Math.random() * 0.8); n.stop(t + time + 0.02);
  }
  /** One syllable. The letter picks the note, so the same words always sound the same. */
  murmur(who: VoiceName, letter: string, wait = 0, /** 1 is close by. Less is further off: quieter and duller. */ clear = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.voices) return; const v: Tone = VOICES[who], n = letter.toLowerCase().charCodeAt(0) || 97, t = c.currentTime + wait;
    const f = v.pitch * 2 ** (((n * 7) % 12 / 12 - 0.5) * v.sway / 6), o = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(), vowel = 'aeiou'.indexOf(letter.toLowerCase());
    o.type = v.wave; o.frequency.setValueAtTime(f * 1.06, t); o.frequency.exponentialRampToValueAtTime(f * 0.94, t + v.length); b.type = 'lowpass'; b.Q.value = 3; b.frequency.value = v.mouth * (vowel < 0 ? 1 : [1.25, 1.1, 1.5, 0.9, 0.7][vowel]) * (0.3 + 0.7 * clear);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((v.wave === 'sine' || v.wave === 'triangle' ? 0.3 : 0.13) * (0.12 + 0.88 * clear), t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + v.length); o.connect(b).connect(g).connect(this.mouth); o.start(t); o.stop(t + v.length + 0.02);
  }
  /** A few syllables in a row, for people talking in the background. */
  phrase(who: VoiceName, syllables: number, clear = 1) { for (let i = 0; i < syllables; i++) this.murmur(who, 'aeioutnrsl'[Math.floor(Math.random() * 10)], i * VOICES[who].length * 1.25, clear); }
  play(name: string) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.effects) return;
    if (c.currentTime - (this.last.get(name) ?? -1) < 0.05) return; this.last.set(name, c.currentTime);
    const T = this.tone.bind(this), N = this.noise.bind(this);
    switch (name) {
      case 'step': N(300 + Math.random() * 150, 120, 0.06, 0.12, 'lowpass'); break;
      case 'click': T(520, 440, 0.04, 0.08, 'square'); break;
      case 'page': N(3200, 1800, 0.12, 0.12); N(2400, 3600, 0.1, 0.08, 'bandpass', 1, 0.08); break;
      case 'note': T(660, 660, 0.18, 0.12); T(990, 990, 0.3, 0.1, 'triangle', 0.1); break;
      case 'door': T(130, 85, 0.35, 0.14, 'sawtooth'); N(500, 160, 0.3, 0.16, 'lowpass'); N(180, 60, 0.12, 0.5, 'lowpass', 1, 0.32); break;
      case 'stairs': for (let i = 0; i < 4; i++) N(260, 90, 0.09, 0.3, 'lowpass', 1, i * 0.14); break;
      case 'good': T(523, 523, 0.14, 0.12); T(784, 784, 0.25, 0.12, 'triangle', 0.1); break;
      case 'fail': T(330, 311, 0.16, 0.12); T(247, 220, 0.3, 0.12, 'triangle', 0.13); break;
      case 'hurt': N(900, 200, 0.12, 0.45, 'lowpass'); T(180, 90, 0.18, 0.3, 'square'); break;
      case 'hit': N(1600, 300, 0.1, 0.45, 'lowpass'); T(150, 60, 0.14, 0.4); break;
      case 'crack': N(1100, 260, 0.09, 0.5, 'bandpass', 2); T(190, 90, 0.1, 0.35, 'square'); break;
      case 'rip': N(2600, 900, 0.18, 0.3, 'bandpass', 2); break;
      case 'clang': T(1250, 1180, 0.35, 0.12, 'square'); T(1870, 1800, 0.25, 0.07); N(3500, 1500, 0.06, 0.3); break;
      case 'smash': N(900, 90, 0.35, 0.6, 'lowpass'); for (let i = 0; i < 5; i++) N(1500 + Math.random() * 900, 400, 0.06, 0.28, 'bandpass', 3, 0.05 + i * 0.06 + Math.random() * 0.03); break;
      case 'miss': N(1200, 2600, 0.14, 0.12); break;
      case 'swing': N(700, 2600, 0.13, 0.2, 'bandpass', 2); break;
      case 'bite': N(1400, 500, 0.07, 0.25); N(1700, 600, 0.06, 0.2, 'bandpass', 1, 0.07); break;
      case 'bow': T(420, 130, 0.09, 0.2, 'sawtooth'); N(2200, 4200, 0.16, 0.12, 'bandpass', 3, 0.03); break;
      case 'web': N(3000, 700, 0.3, 0.25, 'bandpass', 2); break;
      case 'cast': T(300, 1200, 0.3, 0.12, 'sine'); T(450, 1800, 0.3, 0.07, 'sine', 0.05); N(4000, 7000, 0.3, 0.05); break;
      case 'heal': [523, 659, 784, 1047].forEach((f, i) => T(f, f, 0.35, 0.09, 'sine', i * 0.07)); break;
      case 'fall': N(200, 60, 0.3, 0.7, 'lowpass'); T(110, 45, 0.4, 0.3); break;
      case 'die': T(700, 140, 0.25, 0.14, 'sawtooth'); N(500, 120, 0.2, 0.3, 'lowpass', 1, 0.1); break;
      case 'turn': T(587, 587, 0.12, 0.1); T(880, 880, 0.2, 0.08, 'triangle', 0.08); break;
      case 'shield': T(900, 1500, 0.25, 0.12, 'sine'); T(1350, 2200, 0.3, 0.08, 'sine', 0.02); break;
      case 'drink': for (let i = 0; i < 3; i++) T(260 + i * 50, 420 + i * 50, 0.09, 0.16, 'sine', i * 0.12); break;
      case 'blade': N(5000, 1500, 0.35, 0.3, 'bandpass', 6); T(2400, 900, 0.3, 0.07, 'sawtooth'); N(200, 60, 0.15, 0.6, 'lowpass', 1, 0.28); break;
      case 'glass': for (let i = 0; i < 6; i++) T(1800 + Math.random() * 2600, 1500, 0.12, 0.06, 'sine', i * 0.03); N(6000, 4000, 0.15, 0.12); break;
      case 'coins': for (let i = 0; i < 7; i++) T(2100 + Math.random() * 900, 2000, 0.12, 0.06, 'square', i * 0.055); break;
      case 'flare': N(300, 1400, 0.5, 0.5, 'lowpass'); N(2200, 700, 0.5, 0.16, 'bandpass', 1, 0.1); for (let i = 0; i < 5; i++) N(2600 + Math.random() * 1500, 900, 0.03, 0.3, 'bandpass', 3, 0.25 + i * 0.11 + Math.random() * 0.05); break;
      case 'hiss': N(7000, 2600, 0.7, 0.28, 'highpass'); N(1800, 500, 0.5, 0.12, 'bandpass', 1, 0.05); break;
      case 'splash': N(1500, 300, 0.3, 0.4, 'lowpass'); for (let i = 0; i < 6; i++) T(500 + Math.random() * 500, 900 + Math.random() * 500, 0.06, 0.06, 'sine', 0.1 + i * 0.06 + Math.random() * 0.03); break;
      case 'lid': N(420, 190, 0.16, 0.32, 'lowpass'); T(150, 105, 0.14, 0.12, 'sawtooth', 0.04); break;
      case 'bag': N(1700, 700, 0.14, 0.18, 'bandpass', 1); N(900, 400, 0.08, 0.14, 'lowpass', 1, 0.08); break;
      case 'drag': N(350, 220, 0.55, 0.3, 'lowpass'); break;
      case 'fight': T(98, 96, 0.9, 0.3, 'sawtooth'); T(147, 145, 0.9, 0.2, 'sawtooth'); N(140, 50, 0.4, 0.9, 'lowpass'); break;
      case 'win': [392, 523, 659, 784].forEach((f, i) => T(f, f, 0.45, 0.12, 'triangle', i * 0.12)); break;
      case 'lose': [330, 311, 262, 196].forEach((f, i) => T(f, f, 0.6, 0.13, 'triangle', i * 0.25)); break;
      case 'rest': [392, 330, 294, 262].forEach((f, i) => T(f, f, 0.8, 0.08, 'sine', i * 0.3)); break;
    }
  }
  /** Quiet music, one bar ahead of the clock. Plucked and slow when exploring, drums and bass in a fight. */
  tick(mood: 'day' | 'dark' | 'fight' | 'off') {
    const c = this.ctx; if (!c || c.state !== 'running' || mood === 'off' || !this.music) { this.next = 0; return; }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.3) {
      const w = this.next - c.currentTime, k = this.beat++, scale = [0, 2, 3, 5, 7, 9, 10, 12], hz = (n: number, base = 146.8) => base * 2 ** (n / 12), pick = () => scale[Math.floor(Math.random() * scale.length)];
      if (mood === 'fight') {
        const step = k % 16, root = [0, 0, -2, 3][Math.floor(k / 16) % 4];
        if ([0, 3, 6, 8, 11, 14].includes(step)) this.noise(130, 45, 0.16, 0.8, 'lowpass', 1, w, this.bed); if (step % 8 === 4) this.noise(1500, 500, 0.1, 0.25, 'bandpass', 1, w, this.bed);
        if (step % 2 === 0) this.tone(hz(root, 73.4), hz(root, 73.4), 0.2, 0.32, 'sawtooth', w, this.bed); if (step % 4 === 2 && Math.random() < 0.7) this.tone(hz(pick()), hz(0), 0.25, 0.08, 'square', w, this.bed); this.next += 0.17;
      } else if (mood === 'day') {
        const root = [0, 5, 3, 7][Math.floor(k / 8) % 4]; if (k % 8 === 0) this.tone(hz(root, 73.4), hz(root, 73.4), 2.2, 0.2, 'triangle', w, this.bed);
        if (k % 2 === 0 || Math.random() < 0.35) this.tone(hz(root + [0, 3, 7, 12, 10, 7, 3, 7][k % 8], 293.7), hz(root + [0, 3, 7, 12, 10, 7, 3, 7][k % 8], 293.7), 0.7, 0.13, 'triangle', w, this.bed); this.next += 0.33;
      } else {
        if (k % 8 === 0) { const f = hz([0, -2, -4, -2][Math.floor(k / 8) % 4], 55); this.tone(f, f, 5, 0.22, 'sine', w, this.bed); this.tone(f * 1.5, f * 1.5, 5, 0.07, 'sine', w, this.bed); }
        if (Math.random() < 0.16) { const f = hz(pick(), 220); this.tone(f, f, 1.8, 0.07, 'sine', w, this.bed); } if (Math.random() < 0.08) this.tone(1500 + Math.random() * 700, 700, 0.1, 0.09, 'sine', w, this.bed); this.next += 0.6;
      }
    }
  }
}
