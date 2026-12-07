const $ = id => document.getElementByById(id);
const tick = () => new Promise(r => setTimeout(r, 0));
let D = null, curUrl = null;

/* ---------- Ilustrasi hero ---------- */
function bars(el, color, seed, gap) {
  for (let i = 0; i < 64; i++) {
    const b = document.createElement('i');
    const v = Math.abs(Math.sin(i * 0.7 + seed) * Math.cos(i * 0.23 + seed * 2));
    const on = !gap || (i % 9 < 6);
    b.style.height = (on ? 12 + v * 88 : 6) + '%';
    b.style.background = color;
    b.style.opacity = on ? 1 : .35;
    el.appendChild(b);
  }
}
bars($('b1'), '#19e68c', 1, false);
bars($('b2'), '#8b7dff', 3, true);

/* ---------- Navigasi langkah ---------- */
function step(n) { ['s1', 's2', 's3'].forEach((id, i) => $(id).hidden = (i + 1 !== n)); }
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
$('cut').oninput = e => $('cv').textContent = e.target.value;
$('str').oninput = e => $('sv').textContent = e.target.value;

/* ---------- Unggah ---------- */
$('pick').onclick = () => $('f').click();
$('f').onchange = e => load(e.target.files[0]);
$('swap').onclick = $('again').onclick = () => { $('f').value = ''; $('err').textContent = ''; step(1); };
const dz = $('drop');
['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e => load(e.dataTransfer.files[0]));

async function load(file) {
  if (!file) return;
  $('err').textContent = '';
  if (!/\.mp3$/i.test(file.name) && file.type !== 'audio/mpeg') { $('err').textContent = 'File harus berformat MP3.'; return; }
  $('pick').disabled = true; $('pick').textContent = 'Membaca file…';
  try {
    const ctx = new AudioContext({ sampleRate: 44100 });
    const a = await ctx.decodeAudioData(await file.arrayBuffer());
    await ctx.close();
    if (a.numberOfChannels < 2) throw new Error('File harus stereo. File mono tidak bisa dipisahkan dengan metode ini.');
    D = { name: file.name.replace(/\.mp3$/i, ''), fs: a.sampleRate, L: a.getChannelData(0), R: a.getChannelData(1), dur: a.duration };
    $('fn').textContent = file.name;
    $('fi').textContent = `${fmt(a.duration)} · ${(file.size / 1048576).toFixed(1)} MB`;
    $('pg').hidden = true; $('st').textContent = ''; $('go').disabled = false;
    step(2);
  } catch (e) {
    $('err').textContent = 'Gagal membaca file: ' + (e.message || e);
  } finally {
    $('pick').disabled = false; $('pick').textContent = 'Pilih file saya';
  }
}

/* ---------- Pemrosesan ---------- */
function highpass(x, fs, fc) {
  const w = 2 * Math.PI * fc / fs, c = Math.cos(w), a = Math.sin(w) / (2 * Math.SQRT1_2);
  const b0 = (1 + c) / 2, b1 = -(1 + c), b2 = b0, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

async function encodeMp3(l, r, fs, kbps, onp) {
  const enc = new lamejs.Mp3Encoder(2, fs, kbps), N = 1152, parts = [];
  const i16 = (f, s, e) => {
    const o = new Int16Array(e - s);
    for (let i = s; i < e; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i - s] = v < 0 ? v * 32768 : v * 32767; }
    return o;
  };
  for (let i = 0, n = 0; i < l.length; i += N, n++) {
    const e = Math.min(i + N, l.length);
    const b = enc.encodeBuffer(i16(l, i, e), i16(r, i, e));
    if (b.length) parts.push(b);
    if (n % 300 === 0) { onp(i / l.length); await tick(); }
  }
  const end = enc.flush();
  if (end.length) parts.push(end);
  return new Blob(parts, { type: 'audio/mpeg' });
}

function wave(canvas, data, color) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.width = canvas.clientWidth * dpr, h = canvas.height = canvas.clientHeight * dpr;
  const g = canvas.getContext('2d'); g.clearRect(0, 0, w, h); g.fillStyle = color;
  const bin = Math.max(1, Math.floor(data.length / (w / 3))), bw = 2 * dpr;
  for (let x = 0, p = 0; p < data.length; x += 3 * dpr, p += bin) {
    let m = 0;
    const stride = Math.max(1, Math.floor(bin / 40));
    for (let j = p; j < Math.min(p + bin, data.length); j += stride) { const v = Math.abs(data[j]); if (v > m) m = v; }
    const bh = Math.max(2 * dpr, Math.min(1, m * 1.4) * h);
    g.fillRect(x, (h - bh) / 2, bw, bh);
  }
}

const mode = () => document.querySelector('input[name=mode]:checked').value;
const NAMA = { music: 'Musik saja', vocal: 'Vokal saja' };

$('go').onclick = () => run(mode());
$('other').onclick = () => {
  const o = mode() === 'music' ? 'vocal' : 'music';
  document.querySelector(`input[value=${o}]`).checked = true;
  step(2); run(o);
};

async function run(m) {
  const st = t => $('st').textContent = t, pg = v => $('pg').value = v;
  $('go').disabled = true; $('pg').hidden = false; pg(5);
  try {
    const { L, R, fs } = D, n = L.length, k = +$('str').value / 100, kb = +$('kb').value;
    st('Memproses kanal tengah…'); await tick();
    const mid = new Float32Array(n);
    for (let i = 0; i < n; i++) mid[i] = (L[i] + R[i]) / 2;
    const c = highpass(mid, fs, +$('cut').value);
    pg(20);

    let l, r;
    if (m === 'music') {
      l = new Float32Array(n); r = new Float32Array(n);
      for (let i = 0; i < n; i++) { l[i] = L[i] - k * c[i]; r[i] = R[i] - k * c[i]; }
    } else { l = r = c; }

    const blob = await encodeMp3(l, r, fs, kb, p => { pg(20 + p * 80); st(`Mengenkode MP3… ${Math.round(p * 100)}%`); });
    pg(100);

    if (curUrl) URL.revokeObjectURL(curUrl);
    curUrl = URL.createObjectURL(blob);
    const suffix = m === 'music' ? 'musik' : 'vokal';
    $('rt').textContent = NAMA[m];
    $('au').src = curUrl;
    $('dl').href = curUrl;
    $('dl').download = `${D.name}_${suffix}.mp3`;
    $('other').textContent = m === 'music' ? 'Ambil vokal saja' : 'Ambil musik saja';
    step(3);
    wave($('cv2'), l, m === 'music' ? '#19e68c' : '#8b7dff');
  } catch (e) {
    st('Gagal: ' + (e.message || e));
  } finally {
    $('go').disabled = false;
  }
}
