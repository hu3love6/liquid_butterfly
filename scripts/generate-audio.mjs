import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

/**
 * 多版本 12.000 秒严格无缝循环立体声配乐合成引擎（48kHz, 16-bit Stereo WAV + 192k MP3）
 * 生成以下 5 套专属音轨：
 *   1. original (120 BPM · F# Phrygian)  — 纯净原版迷幻电子（Acid + FM 琶音 + ERROR 蜂鸣 + Glitch）
 *   2. moyin    (80 BPM  · D Pentatonic) — 摩音寺东方禅电（颂钵铜磬 + 冷雾洞箫 + 木鱼清竹 + 古筝泛音）
 *   3. bloom    (100 BPM · Eb Lydian)    — 晕染液态迷幻（宽体梦幻 Pad + 水滴马林巴 + 暖 Sub + 软刷微拍）
 *   4. minimal  (120 BPM · A Min9)       — 雷达档案/透明工牌（极简脉冲点击 + 冷调玻璃电钢 + 雷达定位音）
 *   5. receipt  (120 BPM · Thermal Lab)  — 热敏小票实验室（步进马达咔哒 + 弹性底鼓 + 干净酸贝斯 + 终端双音）
 */

const SAMPLE_RATE = 48000;
const DURATION = 12.0;
const NUM_SAMPLES = Math.floor(SAMPLE_RATE * DURATION);
const TWO_PI = Math.PI * 2;

const CACHE_DIR = 'E:\\testVedio\\.cache\\daa8a28a';
const MP3_DIR = 'E:\\testVedio\\assets';
fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(MP3_DIR, { recursive: true });

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 周期量化频率，确保长音首尾 100% 无缝
function loopQuantizeFreq(freq, duration = DURATION) {
  const cycles = Math.max(1, Math.round(freq * duration));
  return cycles / duration;
}

// 确定性伪随机
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 环绕叠加立体声采样
function addStereo(arrL, arrR, idx, valL, valR) {
  const k = ((idx % NUM_SAMPLES) + NUM_SAMPLES) % NUM_SAMPLES;
  arrL[k] += valL;
  arrR[k] += valR;
}

function panGains(pan) {
  const p = Math.max(-0.95, Math.min(0.95, pan));
  return [
    Math.cos(((p + 1) * Math.PI) / 4),
    Math.sin(((p + 1) * Math.PI) / 4),
  ];
}

// 环绕多抽头立体声延迟/混响
function applyWrapTaps(dryL, dryR, fxL, fxR, taps) {
  const outL = new Float64Array(NUM_SAMPLES);
  const outR = new Float64Array(NUM_SAMPLES);
  for (let i = 0; i < NUM_SAMPLES; i++) {
    let l = dryL[i];
    let r = dryR[i];
    for (let t = 0; t < taps.length; t++) {
      const tap = taps[t];
      const d = Math.round(tap.delaySec * SAMPLE_RATE);
      const src = (i - d + NUM_SAMPLES) % NUM_SAMPLES;
      if (tap.cross) {
        l += fxR[src] * tap.gain;
        r += fxL[src] * tap.gain;
      } else {
        l += fxL[src] * tap.gain;
        r += fxR[src] * tap.gain;
      }
    }
    outL[i] = l;
    outR[i] = r;
  }
  return { outL, outR };
}

// 统一母带限幅归一化 -> 写出 16-bit PCM WAV + 转码 192k MP3
function renderTrackToFiles(trackName, rawL, rawR, alsoWriteLegacy = false) {
  const outL = new Float64Array(NUM_SAMPLES);
  const outR = new Float64Array(NUM_SAMPLES);
  let peak = 0;
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const l = Math.tanh(rawL[i] * 1.15);
    const r = Math.tanh(rawR[i] * 1.15);
    outL[i] = l;
    outR[i] = r;
    const m = Math.max(Math.abs(l), Math.abs(r));
    if (m > peak) peak = m;
  }
  const norm = peak > 1e-6 ? 0.87 / peak : 1.0;

  const dataSize = NUM_SAMPLES * 4;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const sL = Math.max(-1, Math.min(1, outL[i] * norm));
    const sR = Math.max(-1, Math.min(1, outR[i] * norm));
    buffer.writeInt16LE(Math.round(sL * 32767), offset);
    buffer.writeInt16LE(Math.round(sR * 32767), offset + 2);
    offset += 4;
  }

  const wavPath = path.join(CACHE_DIR, `bgm_${trackName}_12s.wav`);
  fs.writeFileSync(wavPath, buffer);
  const mp3Path = path.join(MP3_DIR, `bgm_${trackName}.mp3`);
  execFileSync(ffmpegPath, [
    '-y',
    '-i', wavPath,
    '-c:a', 'libmp3lame',
    '-b:a', '192k',
    mp3Path,
  ], { stdio: 'ignore' });

  if (alsoWriteLegacy) {
    const legacyWav = path.join(CACHE_DIR, 'bgm_12s.wav');
    const legacyMp3 = path.join(MP3_DIR, 'bgm.mp3');
    fs.writeFileSync(legacyWav, buffer);
    fs.copyFileSync(mp3Path, legacyMp3);
  }

  console.log(`[${trackName}] WAV=${buffer.length}B  MP3=${fs.statSync(mp3Path).size}B  peak=${peak.toFixed(3)}`);
}

// =========================================================================
// 1. original — 120 BPM · F# Phrygian 迷幻电子原版
// =========================================================================
function buildOriginalTrack() {
  const BPM = 120;
  const BEAT_SEC = 60 / BPM; // 0.5s
  const STEP_SEC = BEAT_SEC / 4; // 0.125s
  const TOTAL_STEPS = Math.round(DURATION / STEP_SEC); // 96
  const rand = mulberry32(20261217);

  const dryL = new Float64Array(NUM_SAMPLES);
  const dryR = new Float64Array(NUM_SAMPLES);
  const fxL = new Float64Array(NUM_SAMPLES);
  const fxR = new Float64Array(NUM_SAMPLES);

  const padVoices = [
    { midi: 42, amp: 0.10, pan: -0.25, detune: -0.45 },
    { midi: 42, amp: 0.10, pan:  0.25, detune:  0.45 },
    { midi: 49, amp: 0.085, pan: -0.42, detune: 0.30 },
    { midi: 55, amp: 0.068, pan:  0.48, detune: -0.35 },
    { midi: 57, amp: 0.072, pan: -0.30, detune: 0.25 },
    { midi: 64, amp: 0.058, pan:  0.36, detune: -0.20 },
  ];
  const padRawL = new Float64Array(NUM_SAMPLES);
  const padRawR = new Float64Array(NUM_SAMPLES);

  for (let i = 0; i < NUM_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const loopPhase = (t / DURATION) * TWO_PI;
    const beatFrac = (t % BEAT_SEC) / BEAT_SEC;
    const sidechain = 0.42 + 0.58 * (1.0 - Math.exp(-beatFrac * 7.5));
    const macroSwell = 0.78 + 0.22 * (-Math.cos(loopPhase * 2.0));
    let lSum = 0, rSum = 0;
    for (let v = 0; v < padVoices.length; v++) {
      const voice = padVoices[v];
      const f = loopQuantizeFreq(midiToFreq(voice.midi) + voice.detune);
      const ph = TWO_PI * f * t + v * 1.31;
      const harmMod = 0.5 + 0.5 * Math.sin(loopPhase * 2.0 + v * 0.85);
      const sig =
        Math.sin(ph) * 0.65 +
        Math.sin(ph * 2.0 + 0.3) * (0.20 + 0.12 * harmMod) +
        Math.sin(ph * 3.0 - 0.5) * (0.11 + 0.09 * harmMod) +
        Math.sin(ph * 5.0 + 0.9) * (0.045 * harmMod);
      const [gL, gR] = panGains(voice.pan + 0.22 * Math.sin(loopPhase + v));
      lSum += sig * voice.amp * gL;
      rSum += sig * voice.amp * gR;
    }
    padRawL[i] = lSum * sidechain * macroSwell;
    padRawR[i] = rSum * sidechain * macroSwell;
  }

  for (let i = 0; i < NUM_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const loopPhase = (t / DURATION) * TWO_PI;
    const dL = Math.floor((0.0065 + 0.0045 * Math.sin(loopPhase * 2.0)) * SAMPLE_RATE);
    const dR = Math.floor((0.0065 + 0.0045 * Math.cos(loopPhase * 2.0)) * SAMPLE_RATE);
    const pL = padRawL[i] * 0.72 - padRawL[(i - dL + NUM_SAMPLES) % NUM_SAMPLES] * 0.52;
    const pR = padRawR[i] * 0.72 - padRawR[(i - dR + NUM_SAMPLES) % NUM_SAMPLES] * 0.52;
    dryL[i] += pL; dryR[i] += pR;
    fxL[i] += pL * 0.35; fxR[i] += pR * 0.35;
  }

  const bassPattern = [
    { midi: 30, acc: 1.0, gate: 0.72 }, { midi: 30, acc: 0.65, gate: 0.68 },
    { midi: 42, acc: 0.95, gate: 0.80 }, { midi: 30, acc: 0.75, gate: 0.65 },
    { midi: 31, acc: 1.0, gate: 0.78 }, { midi: 30, acc: 0.60, gate: 0.60 },
    { midi: 37, acc: 0.88, gate: 0.75 }, { midi: 42, acc: 0.82, gate: 0.72 },
    { midi: 30, acc: 0.90, gate: 0.70 }, { midi: 33, acc: 0.72, gate: 0.68 },
    { midi: 38, acc: 1.0, gate: 0.85 }, { midi: 37, acc: 0.75, gate: 0.65 },
    { midi: 30, acc: 0.85, gate: 0.68 }, { midi: 42, acc: 0.92, gate: 0.78 },
    { midi: 43, acc: 1.0, gate: 0.85 }, { midi: 37, acc: 0.70, gate: 0.62 },
  ];

  let bassPhase = 0, svfLow = 0, svfBand = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < NUM_SAMPLES; i++) {
      const t = i / SAMPLE_RATE;
      const loopPhase = (t / DURATION) * TWO_PI;
      const stepFloat = t / STEP_SEC;
      const stepIdx = Math.floor(stepFloat) % TOTAL_STEPS;
      const stepFrac = stepFloat - Math.floor(stepFloat);
      const pat = bassPattern[stepIdx % 16];
      const midi = pat.midi + (stepIdx >= 64 && (stepIdx % 16 === 10 || stepIdx % 16 === 14) ? 2 : 0);
      bassPhase = (bassPhase + midiToFreq(midi) / SAMPLE_RATE) % 1.0;
      const osc = (2.0 * bassPhase - 1.0) * 0.72 + (bassPhase < 0.35 ? 1.0 : -1.0) * 0.28;
      const noteOn = stepFrac < pat.gate ? 1.0 : Math.exp(-(stepFrac - pat.gate) * 28.0);
      const ampEnv = (1.0 - Math.exp(-stepFrac * 55.0)) * Math.exp(-stepFrac * 3.8) * noteOn;
      const filtEnv = Math.exp(-stepFrac * 7.5);
      const macroOpen = 0.5 - 0.5 * Math.cos(loopPhase * 2.0);
      const cutoff = Math.min(6200, 210 + 1350 * macroOpen + (1250 + 1450 * pat.acc) * filtEnv);
      const f = 2.0 * Math.sin((Math.PI * cutoff) / SAMPLE_RATE);
      const q = 0.24 - 0.08 * macroOpen;
      for (let os = 0; os < 2; os++) {
        const high = osc - svfLow - q * svfBand;
        svfBand += f * 0.5 * high;
        svfLow += f * 0.5 * svfBand;
      }
      const beatFrac = (t % BEAT_SEC) / BEAT_SEC;
      const kickDuck = 0.32 + 0.68 * Math.min(1.0, beatFrac * 4.5);
      const acidOut = Math.tanh((svfLow + svfBand * 0.28) * 1.45) * ampEnv * kickDuck * 0.30;
      if (pass === 1) {
        const pan = 0.16 * Math.sin(loopPhase * 4.0 + stepIdx * 0.4);
        dryL[i] += acidOut * (1.0 - pan);
        dryR[i] += acidOut * (1.0 + pan);
        fxL[i] += acidOut * 0.20;
        fxR[i] += acidOut * 0.20;
      }
    }
  }

  const arpNotes = [66, 73, 78, 79, 73, 81, 79, 78, 67, 74, 79, 81, 76, 85, 81, 79, 66, 73, 81, 85, 78, 86, 85, 81];
  for (let s = 0; s < TOTAL_STEPS; s++) {
    if (s % 4 === 0 && s % 8 !== 0) continue;
    const f0 = midiToFreq(arpNotes[s % arpNotes.length] + (s >= 48 && s % 12 === 7 ? 12 : 0));
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.42 * SAMPLE_RATE);
    const stepPhase = (s / TOTAL_STEPS) * TWO_PI;
    const [gL, gR] = panGains(0.68 * Math.sin(stepPhase * 3.0 + s * 0.65));
    const fmBase = 1.6 + 2.2 * (0.5 - 0.5 * Math.cos(stepPhase * 2.0));
    const amp = 0.105 * (0.72 + 0.28 * Math.sin(s * 1.1));
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.005)) * Math.exp(-dt / 0.11);
      const mod = Math.sin(TWO_PI * f0 * 2.0 * dt) * fmBase * Math.exp(-dt * 14.0)
                + Math.sin(TWO_PI * f0 * 3.0 * dt) * 0.55 * Math.exp(-dt * 22.0);
      const sig = Math.sin(TWO_PI * f0 * dt + mod) * env * amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.65, sig * gR * 0.65);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.95, sig * gR * 0.95);
    }
  }

  const zapEvents = [
    { time: 2.55, fStart: 1950, fEnd: 260, dur: 0.55, pan: -0.62, amp: 0.12 },
    { time: 5.55, fStart: 420,  fEnd: 2400, dur: 0.48, pan:  0.58, amp: 0.11 },
    { time: 8.55, fStart: 2250, fEnd: 310, dur: 0.60, pan:  0.65, amp: 0.12 },
    { time: 11.30, fStart: 360, fEnd: 1850, dur: 0.45, pan: -0.55, amp: 0.11 },
  ];
  for (const z of zapEvents) {
    const startIdx = Math.floor(z.time * SAMPLE_RATE);
    const len = Math.floor(z.dur * SAMPLE_RATE);
    const [gL, gR] = panGains(z.pan);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const u = dt / z.dur;
      ph += (TWO_PI * z.fStart * Math.pow(z.fEnd / z.fStart, Math.pow(u, 0.72))) / SAMPLE_RATE;
      const env = Math.sin(Math.PI * Math.min(1, u)) * Math.exp(-u * 1.4);
      const s = Math.sin(ph + Math.sin(ph * 1.5) * (3.2 * (1.0 - u))) * env * z.amp;
      addStereo(dryL, dryR, startIdx + k, s * gL * 0.55, s * gR * 0.55);
      addStereo(fxL, fxR, startIdx + k, s * gL * 1.15, s * gR * 1.15);
    }
  }

  const errorBeeps = [
    { time: 2.52, f1: 1108.73, f2: 739.99, dur: 0.24, pan: -0.35, amp: 0.11 },
    { time: 5.52, f1: 1479.98, f2: 783.99, dur: 0.28, pan:  0.35, amp: 0.115 },
    { time: 8.52, f1: 1108.73, f2: 554.37, dur: 0.26, pan: -0.40, amp: 0.115 },
    { time: 11.28, f1: 1567.98, f2: 1108.73, dur: 0.22, pan: 0.30, amp: 0.12 },
  ];
  for (const eb of errorBeeps) {
    const startIdx = Math.floor(eb.time * SAMPLE_RATE);
    const len = Math.floor(eb.dur * SAMPLE_RATE);
    const [gL, gR] = panGains(eb.pan);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const f = dt < eb.dur * 0.45 ? eb.f1 : eb.f2;
      const env = (1.0 - Math.exp(-dt / 0.002)) * Math.exp(-dt / (eb.dur * 0.42));
      const sq = Math.tanh(Math.sin(TWO_PI * f * dt) * 2.6) * 0.72 + Math.sin(TWO_PI * f * 1.5 * dt) * 0.28;
      const s = sq * env * eb.amp;
      addStereo(dryL, dryR, startIdx + k, s * gL * 0.75, s * gR * 0.75);
      addStereo(fxL, fxR, startIdx + k, s * gL * 0.85, s * gR * 0.85);
    }
  }

  const TOTAL_BEATS = Math.round(DURATION / BEAT_SEC);
  for (let b = 0; b < TOTAL_BEATS; b++) {
    const startIdx = Math.floor(b * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.28 * SAMPLE_RATE);
    let kPhase = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      kPhase += (TWO_PI * (46.25 + 148.0 * Math.exp(-dt * 42.0))) / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.0018)) * Math.exp(-dt / 0.095);
      const click = Math.sin(TWO_PI * 1650 * dt) * Math.exp(-dt * 260.0) * 0.22;
      const sig = Math.tanh((Math.sin(kPhase) * 1.25 + click) * env) * 0.42;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  let hpPrevL = 0, hpPrevR = 0;
  for (let s = 0; s < TOTAL_STEPS; s++) {
    const isOffbeat = s % 4 === 2;
    const isGhost = s % 2 === 1;
    if (!isOffbeat && !isGhost) continue;
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor((isOffbeat ? 0.14 : 0.045) * SAMPLE_RATE);
    const amp = isOffbeat ? 0.095 : 0.042;
    const [gL, gR] = panGains(isOffbeat ? (s % 8 === 2 ? -0.28 : 0.28) : (s % 4 === 1 ? 0.45 : -0.45));
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = Math.exp(-dt / (isOffbeat ? 0.036 : 0.011));
      const nL = rand() * 2 - 1, nR = rand() * 2 - 1;
      const metal = Math.sin(TWO_PI * 5230 * dt) * Math.sin(TWO_PI * 7810 * dt) * 0.35;
      const hiL = (nL - hpPrevL * 0.88 + metal) * env * amp;
      const hiR = (nR - hpPrevR * 0.88 + metal) * env * amp;
      hpPrevL = nL; hpPrevR = nR;
      addStereo(dryL, dryR, startIdx + k, hiL * gL, hiR * gR);
      if (isOffbeat) addStereo(fxL, fxR, startIdx + k, hiL * gL * 0.25, hiR * gR * 0.25);
    }
  }

  const { outL, outR } = applyWrapTaps(dryL, dryR, fxL, fxR, [
    { delaySec: STEP_SEC * 3, gain: 0.44, cross: true },
    { delaySec: STEP_SEC * 6, gain: 0.30, cross: false },
    { delaySec: STEP_SEC * 9, gain: 0.20, cross: true },
    { delaySec: STEP_SEC * 12, gain: 0.13, cross: false },
    { delaySec: 0.053, gain: 0.16, cross: false },
    { delaySec: 0.113, gain: 0.14, cross: true },
    { delaySec: 0.197, gain: 0.11, cross: false },
    { delaySec: 0.293, gain: 0.09, cross: true },
    { delaySec: 0.431, gain: 0.07, cross: false },
  ]);

  const glitchWindows = [
    { start: 2.75, dur: 0.3125, sliceMs: 31.25, mix: 0.68, crushStep: 4 },
    { start: 5.75, dur: 0.3750, sliceMs: 26.00, mix: 0.74, crushStep: 5 },
    { start: 8.75, dur: 0.3125, sliceMs: 22.50, mix: 0.72, crushStep: 4 },
    { start: 11.45, dur: 0.3125, sliceMs: 19.50, mix: 0.76, crushStep: 6 },
  ];
  const copyL = Float64Array.from(outL);
  const copyR = Float64Array.from(outR);
  for (const gw of glitchWindows) {
    const s0 = Math.floor(gw.start * SAMPLE_RATE);
    const len = Math.floor(gw.dur * SAMPLE_RATE);
    const sliceLen = Math.max(64, Math.floor((gw.sliceMs / 1000) * SAMPLE_RATE));
    const fadeLen = Math.floor(0.008 * SAMPLE_RATE);
    let holdL = 0, holdR = 0;
    for (let k = 0; k < len; k++) {
      const idx = (s0 + k) % NUM_SAMPLES;
      const src = (s0 + (k % sliceLen)) % NUM_SAMPLES;
      if (k % gw.crushStep === 0) {
        holdL = Math.round(copyL[src] * 28) / 28;
        holdR = Math.round(copyR[src] * 28) / 28;
      }
      let env = 1.0;
      if (k < fadeLen) env = k / fadeLen;
      else if (k > len - fadeLen) env = (len - k) / fadeLen;
      const m = gw.mix * env;
      outL[idx] = outL[idx] * (1.0 - m) + holdL * m;
      outR[idx] = outR[idx] * (1.0 - m) + holdR * m;
    }
  }

  renderTrackToFiles('original', outL, outR, true);
}

// =========================================================================
// 2. moyin — 80 BPM · D 五声羽调式（摩音寺 · 东方禅电）
// =========================================================================
function buildMoyinTrack() {
  const BPM = 80;
  const BEAT_SEC = 60 / BPM; // 0.75s, 16 拍 = 12.0s
  const rand = mulberry32(20260468);
  const dryL = new Float64Array(NUM_SAMPLES);
  const dryR = new Float64Array(NUM_SAMPLES);
  const fxL = new Float64Array(NUM_SAMPLES);
  const fxR = new Float64Array(NUM_SAMPLES);

  // 2.1 冷雾洞箫 / 深谷氛围 Pad（D2/A2/F3/C4/G4 五声空灵和弦）
  const padNotes = [
    { midi: 38, amp: 0.14, pan:  0.00, detune:  0.00 }, // D2
    { midi: 45, amp: 0.095, pan: -0.35, detune: -0.25 }, // A2
    { midi: 53, amp: 0.075, pan:  0.38, detune:  0.20 }, // F3
    { midi: 60, amp: 0.068, pan: -0.45, detune:  0.18 }, // C4
    { midi: 67, amp: 0.052, pan:  0.42, detune: -0.15 }, // G4
  ];
  let breathLp = 0;
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const loopPhase = (t / DURATION) * TWO_PI;
    const swell = 0.68 + 0.32 * (0.5 - 0.5 * Math.cos(loopPhase * 2.0));
    let lSum = 0, rSum = 0;
    for (let v = 0; v < padNotes.length; v++) {
      const n = padNotes[v];
      const f = loopQuantizeFreq(midiToFreq(n.midi) + n.detune);
      const ph = TWO_PI * f * t + v * 1.17;
      // 柔和泛音 + 极轻慢颤音（洞箫气韵）
      const vib = 0.04 * Math.sin(loopPhase * 6.0 + v);
      const sig = Math.sin(ph + vib) * 0.78 + Math.sin(ph * 2.0 + 0.4) * 0.16 + Math.sin(ph * 3.0) * 0.06;
      const [gL, gR] = panGains(n.pan + 0.15 * Math.sin(loopPhase + v * 0.9));
      lSum += sig * n.amp * gL;
      rSum += sig * n.amp * gR;
    }
    // 细微冷雾洞箫气声底噪
    breathLp += ((rand() * 2 - 1) - breathLp) * 0.045;
    const mist = breathLp * (0.018 + 0.012 * Math.sin(loopPhase * 2.0));
    dryL[i] += lSum * swell + mist * 0.9;
    dryR[i] += rSum * swell - mist * 0.9;
    fxL[i] += lSum * swell * 0.32;
    fxR[i] += rSum * swell * 0.32;
  }

  // 2.2 东方铜磬 / 颂钵（在拍点 0, 6, 12 敲击，非谐波金属泛音 + 长尾泛响）
  const bowls = [
    { beat: 0,  midi: 50, amp: 0.24, pan: -0.18, decay: 3.4 }, // D3
    { beat: 6,  midi: 57, amp: 0.19, pan:  0.24, decay: 3.0 }, // A3
    { beat: 12, midi: 62, amp: 0.18, pan: -0.10, decay: 2.8 }, // D4
  ];
  for (const bowl of bowls) {
    const startIdx = Math.floor(bowl.beat * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(7.5 * SAMPLE_RATE);
    const f0 = midiToFreq(bowl.midi);
    const [gL, gR] = panGains(bowl.pan);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env1 = (1.0 - Math.exp(-dt / 0.018)) * Math.exp(-dt / bowl.decay);
      const env2 = (1.0 - Math.exp(-dt / 0.012)) * Math.exp(-dt / (bowl.decay * 0.56));
      const env3 = (1.0 - Math.exp(-dt / 0.008)) * Math.exp(-dt / (bowl.decay * 0.28));
      const wobble = 1.0 + 0.12 * Math.sin(TWO_PI * 1.25 * dt);
      const sig = (
        Math.sin(TWO_PI * f0 * dt) * env1 * 0.72 +
        Math.sin(TWO_PI * f0 * 1.003 * dt) * env1 * 0.25 +
        Math.sin(TWO_PI * f0 * 2.756 * dt) * env2 * 0.22 +
        Math.sin(TWO_PI * f0 * 5.404 * dt) * env3 * 0.08
      ) * wobble * bowl.amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.62, sig * gR * 0.62);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.95, sig * gR * 0.95);
    }
  }

  // 2.3 木鱼 / 清竹极简敲击（80 BPM 禅意稀疏木质共振拍点）
  const woodHits = [
    { beat: 0.0, f: 620, amp: 0.20, pan: -0.22 },
    { beat: 2.0, f: 740, amp: 0.14, pan:  0.22 },
    { beat: 3.5, f: 620, amp: 0.11, pan: -0.15 },
    { beat: 4.0, f: 840, amp: 0.16, pan:  0.18 },
    { beat: 6.0, f: 620, amp: 0.18, pan: -0.25 },
    { beat: 8.0, f: 740, amp: 0.15, pan:  0.20 },
    { beat: 10.0, f: 620, amp: 0.19, pan: -0.20 },
    { beat: 11.5, f: 840, amp: 0.13, pan:  0.25 },
    { beat: 12.0, f: 620, amp: 0.17, pan: -0.18 },
    { beat: 14.0, f: 740, amp: 0.15, pan:  0.22 },
    { beat: 15.0, f: 840, amp: 0.10, pan: -0.12 },
  ];
  for (const h of woodHits) {
    const startIdx = Math.floor(h.beat * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.16 * SAMPLE_RATE);
    const [gL, gR] = panGains(h.pan);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.0012)) * Math.exp(-dt / 0.022);
      // 模拟空心硬木共鸣（双共振峰）
      const sig = (Math.sin(TWO_PI * h.f * dt) * 0.78 + Math.sin(TWO_PI * h.f * 1.54 * dt) * 0.28) * env * h.amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.75, sig * gR * 0.75);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.65, sig * gR * 0.65);
    }
  }

  // 2.4 古筝 / 琉璃泛音点缀（D 五声音阶散落弹拨）
  const zitherEvents = [
    { beat: 1.0, midi: 69, pan: -0.48, amp: 0.16 }, // A4
    { beat: 2.5, midi: 74, pan:  0.42, amp: 0.14 }, // D5
    { beat: 4.5, midi: 72, pan: -0.35, amp: 0.15 }, // C5
    { beat: 5.5, midi: 79, pan:  0.52, amp: 0.13 }, // G5
    { beat: 7.5, midi: 74, pan: -0.42, amp: 0.15 }, // D5
    { beat: 9.0, midi: 77, pan:  0.36, amp: 0.16 }, // F5
    { beat: 10.5, midi: 69, pan: -0.50, amp: 0.14 }, // A4
    { beat: 12.5, midi: 81, pan:  0.48, amp: 0.14 }, // A5
    { beat: 13.5, midi: 79, pan: -0.38, amp: 0.13 }, // G5
    { beat: 14.5, midi: 74, pan:  0.32, amp: 0.14 }, // D5
  ];
  for (const z of zitherEvents) {
    const startIdx = Math.floor(z.beat * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(2.1 * SAMPLE_RATE);
    const f0 = midiToFreq(z.midi);
    const [gL, gR] = panGains(z.pan);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.004)) * Math.exp(-dt / 0.58);
      const bright = Math.exp(-dt * 6.5);
      const sig = (
        Math.sin(TWO_PI * f0 * dt) * 0.72 +
        Math.sin(TWO_PI * f0 * 2.0 * dt) * 0.22 * bright +
        Math.sin(TWO_PI * f0 * 3.0 * dt) * 0.10 * bright * bright
      ) * env * z.amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.65, sig * gR * 0.65);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 1.05, sig * gR * 1.05);
    }
  }

  // 2.5 极轻山涧水珠微响（偶发高音水滴感）
  const drops = [0.9, 3.2, 5.1, 7.3, 9.6, 11.1];
  drops.forEach((sec, idx) => {
    const startIdx = Math.floor(sec * SAMPLE_RATE);
    const len = Math.floor(0.11 * SAMPLE_RATE);
    const baseF = 1150 + idx * 140;
    const [gL, gR] = panGains(idx % 2 === 0 ? -0.62 : 0.62);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const f = baseF * (1.0 + 0.55 * (dt / 0.11));
      ph += (TWO_PI * f) / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.003)) * Math.exp(-dt / 0.028);
      const sig = Math.sin(ph) * env * 0.075;
      addStereo(fxL, fxR, startIdx + k, sig * gL, sig * gR);
    }
  });

  // 2.6 空谷极简轻柔低频脉动（不抢禅意，仅托底律动）
  for (let b = 0; b < 16; b += 4) {
    const startIdx = Math.floor(b * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.55 * SAMPLE_RATE);
    let kPhase = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      kPhase += (TWO_PI * (36.71 + 78.0 * Math.exp(-dt * 24.0))) / SAMPLE_RATE; // D1
      const env = (1.0 - Math.exp(-dt / 0.01)) * Math.exp(-dt / 0.18);
      const sig = Math.sin(kPhase) * env * 0.24;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  // 空谷深邃混响 + 长回声抽头
  const { outL, outR } = applyWrapTaps(dryL, dryR, fxL, fxR, [
    { delaySec: 0.18, gain: 0.24, cross: true },
    { delaySec: 0.37, gain: 0.22, cross: false },
    { delaySec: 0.62, gain: 0.20, cross: true },
    { delaySec: 0.94, gain: 0.17, cross: false },
    { delaySec: 1.38, gain: 0.14, cross: true },
    { delaySec: 1.92, gain: 0.11, cross: false },
    { delaySec: 2.65, gain: 0.08, cross: true },
  ]);

  renderTrackToFiles('moyin', outL, outR);
}

// =========================================================================
// 3. bloom — 100 BPM · Eb Lydian（晕染 · 液态梦幻扩散）
// =========================================================================
function buildBloomTrack() {
  const BPM = 100;
  const BEAT_SEC = 60 / BPM; // 0.6s, 20 拍 = 12.0s
  const STEP_SEC = BEAT_SEC / 4; // 0.15s, 80 步 = 12.0s
  const TOTAL_STEPS = Math.round(DURATION / STEP_SEC);
  const rand = mulberry32(20261001);

  const dryL = new Float64Array(NUM_SAMPLES);
  const dryR = new Float64Array(NUM_SAMPLES);
  const fxL = new Float64Array(NUM_SAMPLES);
  const fxR = new Float64Array(NUM_SAMPLES);

  // 3.1 液态梦幻宽体 Pad（EbMaj7#11: Eb2, Bb2, D3, G3, A3, F4）
  const padVoices = [
    { midi: 39, amp: 0.10, pan: -0.22, det: -0.35 },
    { midi: 39, amp: 0.10, pan:  0.22, det:  0.35 },
    { midi: 46, amp: 0.08, pan: -0.45, det:  0.22 },
    { midi: 50, amp: 0.075, pan: 0.40, det: -0.22 },
    { midi: 55, amp: 0.070, pan: -0.32, det: 0.25 },
    { midi: 57, amp: 0.062, pan:  0.50, det: -0.20 }, // #11 (A3) 梦幻浮空感
    { midi: 65, amp: 0.055, pan: -0.38, det: 0.18 },
  ];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const loopPhase = (t / DURATION) * TWO_PI;
    const beatFrac = (t % BEAT_SEC) / BEAT_SEC;
    const sidechain = 0.65 + 0.35 * (1.0 - Math.exp(-beatFrac * 6.0));
    const colorBloom = 0.5 + 0.5 * Math.sin(loopPhase * 2.0 - 0.6);
    let lSum = 0, rSum = 0;
    for (let v = 0; v < padVoices.length; v++) {
      const pv = padVoices[v];
      const f = loopQuantizeFreq(midiToFreq(pv.midi) + pv.det);
      const ph = TWO_PI * f * t + v * 1.4;
      const sig = Math.sin(ph) * 0.68 + Math.sin(ph * 2.0) * (0.14 + 0.12 * colorBloom) + Math.sin(ph * 3.0) * (0.06 * colorBloom);
      const [gL, gR] = panGains(pv.pan + 0.24 * Math.sin(loopPhase + v * 0.8));
      lSum += sig * pv.amp * gL;
      rSum += sig * pv.amp * gR;
    }
    dryL[i] += lSum * sidechain;
    dryR[i] += rSum * sidechain;
    fxL[i] += lSum * sidechain * 0.36;
    fxR[i] += rSum * sidechain * 0.36;
  }

  // 3.2 玻璃水滴 / 液态马林巴 16 分切分琶音（Eb Lydian 柔美流动）
  const arp = [63, 70, 74, 79, 81, 79, 74, 70, 65, 72, 74, 82, 81, 79, 75, 70];
  for (let s = 0; s < TOTAL_STEPS; s++) {
    if (s % 5 === 3 || (s % 8 === 0 && s % 16 !== 0)) continue;
    const midi = arp[s % arp.length] + (s >= 40 && s % 10 === 4 ? 12 : 0);
    const f0 = midiToFreq(midi);
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.55 * SAMPLE_RATE);
    const [gL, gR] = panGains(0.65 * Math.sin((s / TOTAL_STEPS) * TWO_PI * 3.0 + s * 0.55));
    const amp = 0.12 * (0.72 + 0.28 * Math.sin(s * 0.9));
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.006)) * Math.exp(-dt / 0.16);
      const fm = Math.sin(TWO_PI * f0 * 2.0 * dt) * 0.85 * Math.exp(-dt * 12.0);
      const sig = (Math.sin(TWO_PI * f0 * dt + fm) * 0.78 + Math.sin(TWO_PI * f0 * 3.0 * dt) * 0.14 * Math.exp(-dt * 18.0)) * env * amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.65, sig * gR * 0.65);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.92, sig * gR * 0.92);
    }
  }

  // 3.3 柔和温暖 Sub Bass + 软鼓脉动（100 BPM 轻柔呼吸）
  for (let b = 0; b < 20; b++) {
    const startIdx = Math.floor(b * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.38 * SAMPLE_RATE);
    const bassMidi = b < 8 ? 39 : (b < 14 ? 41 : 34); // Eb2 -> F2 -> Bb1
    const baseF = midiToFreq(bassMidi);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      ph += (TWO_PI * (baseF + (b % 2 === 0 ? 78 : 42) * Math.exp(-dt * 28.0))) / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.008)) * Math.exp(-dt / 0.15);
      const sig = Math.sin(ph) * env * (b % 2 === 0 ? 0.30 : 0.18);
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  // 3.4 细腻纸刷沙声微节拍（Soft Brush）
  let prevL = 0, prevR = 0;
  for (let s = 0; s < TOTAL_STEPS; s++) {
    if (s % 4 !== 2 && s % 8 !== 7) continue;
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.11 * SAMPLE_RATE);
    const [gL, gR] = panGains(s % 4 === 2 ? (s % 8 === 2 ? -0.3 : 0.3) : 0.45);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = Math.sin(Math.PI * Math.min(1, dt / 0.11)) * Math.exp(-dt * 18.0);
      const nL = rand() * 2 - 1, nR = rand() * 2 - 1;
      prevL = prevL * 0.68 + nL * 0.32;
      prevR = prevR * 0.68 + nR * 0.32;
      const sigL = prevL * env * 0.07;
      const sigR = prevR * env * 0.07;
      addStereo(dryL, dryR, startIdx + k, sigL * gL, sigR * gR);
      addStereo(fxL, fxR, startIdx + k, sigL * gL * 0.35, sigR * gR * 0.35);
    }
  }

  const { outL, outR } = applyWrapTaps(dryL, dryR, fxL, fxR, [
    { delaySec: STEP_SEC * 3, gain: 0.46, cross: true },
    { delaySec: STEP_SEC * 6, gain: 0.32, cross: false },
    { delaySec: STEP_SEC * 9, gain: 0.22, cross: true },
    { delaySec: 0.089, gain: 0.16, cross: false },
    { delaySec: 0.193, gain: 0.14, cross: true },
    { delaySec: 0.337, gain: 0.11, cross: false },
    { delaySec: 0.512, gain: 0.09, cross: true },
  ]);

  renderTrackToFiles('bloom', outL, outR);
}

// =========================================================================
// 4. minimal — 120 BPM · A Minor 9（雷达档案 & 透明工牌 · 冷淡秀场电子）
// =========================================================================
function buildMinimalTrack() {
  const BPM = 120;
  const BEAT_SEC = 60 / BPM; // 0.5s, 24 拍 = 12.0s
  const STEP_SEC = BEAT_SEC / 4; // 0.125s, 96 步 = 12.0s
  const TOTAL_STEPS = Math.round(DURATION / STEP_SEC);
  const rand = mulberry32(20260909);

  const dryL = new Float64Array(NUM_SAMPLES);
  const dryR = new Float64Array(NUM_SAMPLES);
  const fxL = new Float64Array(NUM_SAMPLES);
  const fxR = new Float64Array(NUM_SAMPLES);

  // 4.1 极简秀场紧凑底鼓（4/4 四拍利落推进）
  for (let b = 0; b < 24; b++) {
    const startIdx = Math.floor(b * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.24 * SAMPLE_RATE);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      ph += (TWO_PI * (52.0 + 135.0 * Math.exp(-dt * 48.0))) / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.0015)) * Math.exp(-dt / 0.082);
      const click = Math.sin(TWO_PI * 2200 * dt) * Math.exp(-dt * 320.0) * 0.16;
      const sig = Math.tanh((Math.sin(ph) * 1.15 + click) * env) * 0.36;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  // 4.2 高频机械微点击 / Clicks & Cuts + 电子微摇沙
  for (let s = 0; s < TOTAL_STEPS; s++) {
    const isClick = (s % 4 === 2) || (s % 16 === 7) || (s % 16 === 13) || (s % 16 === 15);
    const isTick = s % 2 === 1;
    if (!isClick && !isTick) continue;
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const [gL, gR] = panGains(s % 2 === 0 ? -0.32 : 0.32);
    if (isClick) {
      const len = Math.floor(0.032 * SAMPLE_RATE);
      const f = s % 8 === 2 ? 3200 : 4850;
      for (let k = 0; k < len; k++) {
        const dt = k / SAMPLE_RATE;
        const env = (1.0 - Math.exp(-dt / 0.0005)) * Math.exp(-dt / 0.0055);
        const sig = (Math.sin(TWO_PI * f * dt) * 0.65 + (rand() * 2 - 1) * 0.35) * env * 0.15;
        addStereo(dryL, dryR, startIdx + k, sig * gL, sig * gR);
        addStereo(fxL, fxR, startIdx + k, sig * gL * 0.35, sig * gR * 0.35);
      }
    }
    if (isTick) {
      const len = Math.floor(0.025 * SAMPLE_RATE);
      for (let k = 0; k < len; k++) {
        const dt = k / SAMPLE_RATE;
        const env = Math.exp(-dt / 0.006);
        const sig = (rand() * 2 - 1) * env * 0.035;
        addStereo(dryL, dryR, startIdx + k, sig * gL, sig * gR);
      }
    }
  }

  // 4.3 冷淡系玻璃电钢和弦点奏（Am9 / Fmaj9 / Dm9 留白切分）
  const stabs = [
    { step: 0,  notes: [57, 64, 67, 71, 74], amp: 0.095 }, // Am9
    { step: 6,  notes: [57, 64, 67, 71],     amp: 0.072 },
    { step: 16, notes: [53, 60, 64, 67, 69], amp: 0.090 }, // Fmaj9
    { step: 26, notes: [53, 60, 64, 69],     amp: 0.068 },
    { step: 32, notes: [50, 57, 60, 64, 69], amp: 0.090 }, // Dm9
    { step: 42, notes: [50, 57, 60, 64],     amp: 0.068 },
    { step: 48, notes: [57, 64, 67, 71, 74], amp: 0.095 }, // Am9
    { step: 58, notes: [60, 64, 67, 71],     amp: 0.072 },
    { step: 64, notes: [53, 60, 64, 67, 72], amp: 0.092 }, // Fmaj9
    { step: 74, notes: [52, 59, 62, 67],     amp: 0.070 }, // Em7
    { step: 80, notes: [50, 57, 60, 64, 69], amp: 0.088 }, // Dm9
    { step: 90, notes: [55, 59, 62, 69],     amp: 0.065 }, // G9sus
  ];
  for (const st of stabs) {
    const startIdx = Math.floor(st.step * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.95 * SAMPLE_RATE);
    for (let j = 0; j < st.notes.length; j++) {
      const f0 = midiToFreq(st.notes[j]);
      const [gL, gR] = panGains(-0.5 + (j / Math.max(1, st.notes.length - 1)) * 1.0);
      for (let k = 0; k < len; k++) {
        const dt = k / SAMPLE_RATE;
        const env = (1.0 - Math.exp(-dt / 0.008)) * Math.exp(-dt / 0.34);
        const sig = (Math.sin(TWO_PI * f0 * dt) * 0.80 + Math.sin(TWO_PI * f0 * 2.0 * dt) * 0.14 * Math.exp(-dt * 8.0) + Math.sin(TWO_PI * f0 * 4.0 * dt) * 0.06 * Math.exp(-dt * 18.0)) * env * st.amp;
        addStereo(dryL, dryR, startIdx + k, sig * gL * 0.72, sig * gR * 0.72);
        addStereo(fxL, fxR, startIdx + k, sig * gL * 0.68, sig * gR * 0.68);
      }
    }
  }

  // 4.4 干净弹性极简 Sub Bass
  const bassSteps = [
    { s: 0, m: 33 }, { s: 12, m: 33 }, { s: 16, m: 29 }, { s: 28, m: 29 },
    { s: 32, m: 38 }, { s: 44, m: 38 }, { s: 48, m: 33 }, { s: 60, m: 36 },
    { s: 64, m: 29 }, { s: 76, m: 28 }, { s: 80, m: 38 }, { s: 92, m: 31 },
  ];
  for (const bs of bassSteps) {
    const startIdx = Math.floor(bs.s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.42 * SAMPLE_RATE);
    const f0 = midiToFreq(bs.m);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.006)) * Math.exp(-dt / 0.18);
      const sig = Math.tanh(Math.sin(TWO_PI * f0 * dt) * 1.25) * env * 0.25;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  // 4.5 每 3 秒轻响一声清澈雷达定位微脉冲（呼应雷达扫描指针）
  [0.0, 3.0, 6.0, 9.0].forEach((sec, idx) => {
    const startIdx = Math.floor(sec * SAMPLE_RATE);
    const len = Math.floor(0.32 * SAMPLE_RATE);
    const f0 = idx % 2 === 0 ? 1760 : 2093; // A6 / C7
    const [gL, gR] = panGains(idx % 2 === 0 ? -0.35 : 0.35);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.003)) * Math.exp(-dt / 0.095);
      const sig = Math.sin(TWO_PI * f0 * dt) * env * 0.055;
      addStereo(dryL, dryR, startIdx + k, sig * gL, sig * gR);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.9, sig * gR * 0.9);
    }
  });

  const { outL, outR } = applyWrapTaps(dryL, dryR, fxL, fxR, [
    { delaySec: STEP_SEC * 3, gain: 0.36, cross: true },
    { delaySec: STEP_SEC * 6, gain: 0.22, cross: false },
    { delaySec: 0.072, gain: 0.13, cross: false },
    { delaySec: 0.165, gain: 0.11, cross: true },
    { delaySec: 0.285, gain: 0.08, cross: false },
  ]);

  renderTrackToFiles('minimal', outL, outR);
}

// =========================================================================
// 5. receipt — 120 BPM · Thermal Lab（热敏小票 · 打印机步进机械电子）
// =========================================================================
function buildReceiptTrack() {
  const BPM = 120;
  const BEAT_SEC = 60 / BPM; // 0.5s
  const STEP_SEC = BEAT_SEC / 4; // 0.125s, 96 步
  const TOTAL_STEPS = Math.round(DURATION / STEP_SEC);
  const rand = mulberry32(20260777);

  const dryL = new Float64Array(NUM_SAMPLES);
  const dryR = new Float64Array(NUM_SAMPLES);
  const fxL = new Float64Array(NUM_SAMPLES);
  const fxR = new Float64Array(NUM_SAMPLES);

  // 5.1 紧凑利落弹性底鼓
  for (let b = 0; b < 24; b++) {
    const startIdx = Math.floor(b * BEAT_SEC * SAMPLE_RATE);
    const len = Math.floor(0.22 * SAMPLE_RATE);
    let ph = 0;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      ph += (TWO_PI * (46.25 + 165.0 * Math.exp(-dt * 52.0))) / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.0014)) * Math.exp(-dt / 0.075);
      const click = Math.sin(TWO_PI * 1900 * dt) * Math.exp(-dt * 300.0) * 0.20;
      const sig = Math.tanh((Math.sin(ph) * 1.2 + click) * env) * 0.36;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
    }
  }

  // 5.2 热敏打印机步进马达咔哒推进律动（16 分微打击脉冲组）
  for (let s = 0; s < TOTAL_STEPS; s++) {
    const burstOn = (s % 16 < 10) || (s % 16 === 12) || (s % 16 === 14);
    if (!burstOn) continue;
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.024 * SAMPLE_RATE);
    const isAccent = s % 4 === 2;
    const f = isAccent ? 3850 : 2750 + (s % 3) * 380;
    const [gL, gR] = panGains(isAccent ? 0.38 : -0.35);
    const amp = isAccent ? 0.14 : 0.075;
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.0004)) * Math.exp(-dt / 0.0042);
      const sig = (Math.sin(TWO_PI * f * dt) * 0.55 + (rand() * 2 - 1) * 0.45) * env * amp;
      addStereo(dryL, dryR, startIdx + k, sig * gL, sig * gR);
      if (isAccent) addStereo(fxL, fxR, startIdx + k, sig * gL * 0.25, sig * gR * 0.25);
    }
  }

  // 5.3 干净滚动酸贝斯线（无死机断层）
  const bassPat = [30, 30, 42, 30, 31, 30, 37, 42, 30, 33, 38, 37, 30, 42, 43, 37];
  let bPhase = 0, low = 0, band = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < NUM_SAMPLES; i++) {
      const t = i / SAMPLE_RATE;
      const loopPhase = (t / DURATION) * TWO_PI;
      const sf = t / STEP_SEC;
      const si = Math.floor(sf) % TOTAL_STEPS;
      const frac = sf - Math.floor(sf);
      bPhase = (bPhase + midiToFreq(bassPat[si % 16]) / SAMPLE_RATE) % 1.0;
      const osc = (2.0 * bPhase - 1.0) * 0.78 + (bPhase < 0.4 ? 1.0 : -1.0) * 0.22;
      const env = (1.0 - Math.exp(-frac * 60.0)) * Math.exp(-frac * 4.4);
      const cutoff = 260 + 950 * (0.5 - 0.5 * Math.cos(loopPhase * 2.0)) + 1100 * Math.exp(-frac * 8.0);
      const f = 2.0 * Math.sin((Math.PI * cutoff) / SAMPLE_RATE);
      const high = osc - low - 0.34 * band;
      band += f * high;
      low += f * band;
      const kickDuck = 0.36 + 0.64 * Math.min(1.0, ((t % BEAT_SEC) / BEAT_SEC) * 5.0);
      const sig = Math.tanh(low * 1.35) * env * kickDuck * 0.26;
      if (pass === 1) {
        dryL[i] += sig;
        dryR[i] += sig;
      }
    }
  }

  // 5.4 复古实验室终端晶莹 FM 琶音
  const arp = [66, 73, 78, 81, 78, 73, 67, 74, 79, 85, 79, 74];
  for (let s = 0; s < TOTAL_STEPS; s++) {
    if (s % 2 === 1 && s % 8 !== 3) continue;
    const f0 = midiToFreq(arp[s % arp.length]);
    const startIdx = Math.floor(s * STEP_SEC * SAMPLE_RATE);
    const len = Math.floor(0.28 * SAMPLE_RATE);
    const [gL, gR] = panGains(0.55 * Math.sin(s * 0.75));
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const env = (1.0 - Math.exp(-dt / 0.003)) * Math.exp(-dt / 0.085);
      const sig = Math.sin(TWO_PI * f0 * dt + Math.sin(TWO_PI * f0 * 2.0 * dt) * 1.2 * Math.exp(-dt * 16.0)) * env * 0.09;
      addStereo(dryL, dryR, startIdx + k, sig * gL * 0.7, sig * gR * 0.7);
      addStereo(fxL, fxR, startIdx + k, sig * gL * 0.85, sig * gR * 0.85);
    }
  }

  // 5.5 复古热敏终端出纸双音确认脉冲（每 4 秒）
  [1.5, 5.5, 9.5].forEach((sec) => {
    const startIdx = Math.floor(sec * SAMPLE_RATE);
    const len = Math.floor(0.18 * SAMPLE_RATE);
    for (let k = 0; k < len; k++) {
      const dt = k / SAMPLE_RATE;
      const f = dt < 0.08 ? 1108.73 : 1479.98;
      const env = (1.0 - Math.exp(-dt / 0.002)) * Math.exp(-dt / 0.065);
      const sig = Math.sin(TWO_PI * f * dt) * env * 0.09;
      addStereo(dryL, dryR, startIdx + k, sig, sig);
      addStereo(fxL, fxR, startIdx + k, sig * 0.7, sig * 0.7);
    }
  });

  const { outL, outR } = applyWrapTaps(dryL, dryR, fxL, fxR, [
    { delaySec: STEP_SEC * 3, gain: 0.34, cross: true },
    { delaySec: STEP_SEC * 6, gain: 0.20, cross: false },
    { delaySec: 0.061, gain: 0.12, cross: false },
    { delaySec: 0.143, gain: 0.10, cross: true },
  ]);

  renderTrackToFiles('receipt', outL, outR);
}

console.log('Generating 5 seamless 12.000s stereo tracks...');
buildOriginalTrack();
buildMoyinTrack();
buildBloomTrack();
buildMinimalTrack();
buildReceiptTrack();
console.log('All audio tracks generated successfully!');
