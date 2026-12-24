export const RATE = 48000, MAX_SECONDS = 300;
const N = 2048, HOP = 512;

function fft(re: Float64Array, im: Float64Array, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) for (let j = 0, cr = 1, ci = 0; j < len / 2; j++) {
      const p = i + j, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
      re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
      [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
    }
  }
}

/** إزالة الضوضاء (طرح طيفي) وتخفيف ذيل صدى الغرفة */
export async function denoise(x: Float32Array) {
  const win = Float64Array.from({ length: N }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
  const frames = Math.ceil((x.length + N) / HOP), bins = N / 2 + 1;
  const re = new Float64Array(N), im = new Float64Array(N);
  const load = (f: number) => {
    for (let i = 0; i < N; i++) { re[i] = (x[f * HOP - N + HOP + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
  };
  const energy: [number, number][] = [];
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = 0; i < N; i++) e += (x[f * HOP - N + HOP + i] || 0) ** 2;
    if (e > 1e-7) energy.push([e, f]); // نتجاهل الصمت الرقمي
  }
  energy.sort((a, b) => a[0] - b[0]);
  const quiet = energy.slice(0, Math.max(1, Math.floor(energy.length * 0.1)));
  const noise = new Float64Array(bins);
  for (const [, f] of quiet) { load(f); for (let k = 0; k < bins; k++) noise[k] += (re[k] ** 2 + im[k] ** 2) / quiet.length; }
  // إذا لم توجد لحظات هادئة فالتقدير غير موثوق: نخفف المعالجة
  const contrast = energy.length ? energy[Math.floor(energy.length * 0.9)][0] / (quiet[quiet.length - 1][0] + 1e-12) : 1;
  const strength = contrast > 16 ? 1.8 : 0.5;
  const out = new Float32Array(x.length), last = new Float64Array(bins).fill(1), late = new Float64Array(bins);
  const history: Float64Array[] = [], gain = new Float64Array(bins);
  for (let f = 0; f < frames; f++) {
    if (f % 200 === 0) await new Promise(r => setTimeout(r)); // لا نجمّد الواجهة
    load(f);
    const power = new Float64Array(bins);
    for (let k = 0; k < bins; k++) power[k] = re[k] ** 2 + im[k] ** 2;
    history.push(power);
    const past = history.length > 5 ? history.shift()! : null;
    for (let k = 0; k < bins; k++) {
      if (past) late[k] = 0.75 * late[k] + 0.25 * past[k];
      const clean = power[k] - strength * noise[k] - 0.4 * late[k];
      const g = Math.max(0.16, Math.sqrt(Math.max(0, clean) / (power[k] + 1e-12)));
      last[k] = g > last[k] ? g : 0.6 * last[k] + 0.4 * g; // فتح سريع وإغلاق ناعم
    }
    for (let k = 0; k < bins; k++) gain[k] = (last[Math.max(0, k - 1)] + 2 * last[k] + last[Math.min(bins - 1, k + 1)]) / 4;
    for (let k = 0; k < N; k++) { const g = gain[k < bins ? k : N - k]; re[k] *= g; im[k] *= g; }
    fft(re, im, true);
    for (let i = 0; i < N; i++) {
      const at = f * HOP - N + HOP + i;
      if (at >= 0 && at < x.length) out[at] += re[i] / N * win[i] / 2;
    }
  }
  return out;
}

/** ضبط المستوى تلقائياً ثم Limiter يمنع تجاوز -1.5 dB */
export function master(x: Float32Array) {
  let sum = 0, count = 0;
  for (let i = 0; i < x.length; i += 2400) {
    let e = 0, n = 0;
    for (let j = i; j < Math.min(i + 2400, x.length); j++, n++) e += x[j] ** 2;
    if (e / n > 1e-5) { sum += e; count += n; }
  }
  const level = count ? Math.min(10, 10 ** (-18 / 20) / Math.sqrt(sum / count)) : 1;
  const ceiling = 10 ** (-1.5 / 20), g = new Float32Array(x.length);
  for (let i = x.length - 1; i >= 0; i--) {
    const need = Math.min(1, ceiling / (Math.abs(x[i] * level) + 1e-9));
    g[i] = Math.min(need, i + 1 < x.length ? g[i + 1] + 1 / 240 : 1);
  }
  for (let i = 1; i < x.length; i++) g[i] = Math.min(g[i], g[i - 1] + 1 / 4800);
  return x.map((v, i) => v * level * g[i]);
}

/** طنين الكهرباء، الهواء، ثم Equalizer وCompressor */
export async function tone(x: Float32Array) {
  const ctx = new OfflineAudioContext(1, x.length, RATE);
  const buffer = ctx.createBuffer(1, x.length, RATE);
  buffer.getChannelData(0).set(x);
  const source = ctx.createBufferSource(); source.buffer = buffer;
  const filter = (type: BiquadFilterType, frequency: number, gain = 0, Q = 0.8) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = frequency; f.gain.value = gain; f.Q.value = Q;
    return f;
  };
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 2.5;
  comp.attack.value = 0.008; comp.release.value = 0.2;
  const chain: AudioNode[] = [source, filter('highpass', 75), filter('highpass', 75),
    ...[50, 100, 150].map(f => filter('notch', f, 0, 30)),
    filter('peaking', 180, 2), filter('peaking', 350, -2.5, 1), filter('peaking', 3500, 3),
    filter('highshelf', 10000, 1.5), comp, ctx.destination];
  chain.reduce((a, b) => a.connect(b));
  source.start();
  return (await ctx.startRendering()).getChannelData(0);
}

export function wav(x: Float32Array) {
  const v = new DataView(new ArrayBuffer(44 + x.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, x.length * 2, true);
  x.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([v.buffer], { type: 'audio/wav' });
}

export async function enhanceRecording(input: Blob) {
  const ctx = new AudioContext();
  let audio: AudioBuffer;
  try { audio = await ctx.decodeAudioData(await input.arrayBuffer()); }
  catch { throw new Error('تعذر قراءة هذا الملف الصوتي'); }
  finally { void ctx.close(); }
  if (audio.duration > MAX_SECONDS) throw new Error('التحسين متاح للتسجيلات حتى 5 دقائق');
  // تحويل إلى قناة واحدة بمعدل 48kHz
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * RATE), RATE);
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
  const mono = (await off.startRendering()).getChannelData(0);
  return wav(master(await tone(await denoise(mono))));
}
