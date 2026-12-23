import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
import ffmpegPath from 'ffmpeg-static';

const ROOT_DIR = 'E:\\testVedio';
const CACHE_DIR = 'E:\\testVedio\\.cache\\daa8a28a';
const CHROME_PROFILE = path.join(CACHE_DIR, 'chrome-profile');
const CHROME_CACHE = path.join(CACHE_DIR, 'chrome-cache');
const TMP_DIR = path.join(CACHE_DIR, 'tmp');
const PREVIEW_DIR = path.join(ROOT_DIR, 'image', '_preview');
const AUDIO_WAV = path.join(CACHE_DIR, 'bgm_12s.wav');
const OUTPUT_MP4 = path.join(ROOT_DIR, 'error_butterfly_1080x1920.mp4');

const WIDTH = 1080;
const HEIGHT = 1920;
const DURATION = 12.0;

const args = process.argv.slice(2);
const isPreviewOnly = args.includes('--preview');

function getNumArg(name, fallback) {
  const prefix = `--${name}=`;
  const found = args.find((a) => a.startsWith(prefix));
  if (!found) return fallback;
  const v = parseFloat(found.slice(prefix.length));
  return Number.isFinite(v) ? v : fallback;
}

function getStrArg(name, fallback) {
  const prefix = `--${name}=`;
  const found = args.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const FPS = Math.round(getNumArg('fps', 30));
const TOTAL_FRAMES = Math.round(DURATION * FPS);

const VALID_TEMPLATES = new Set(['radar', 'receipt', 'idcard', 'moyin', 'bloom', 'none']);
const TEMPLATE_AUDIO_MAP = {
  radar: 'minimal',
  idcard: 'minimal',
  receipt: 'receipt',
  moyin: 'moyin',
  bloom: 'bloom',
  none: 'original',
};
const VALID_AUDIOS = new Set(['original', 'moyin', 'bloom', 'minimal', 'receipt']);
const rawTemplate = getStrArg('template', 'radar');
const resolvedTemplate = VALID_TEMPLATES.has(rawTemplate) ? rawTemplate : 'radar';
const hasExplicitTheme = args.some((a) => a.startsWith('--theme='));
const rawTheme = hasExplicitTheme
  ? getStrArg('theme', 'light')
  : ((resolvedTemplate === 'moyin' || resolvedTemplate === 'bloom') ? 'dark' : 'light');

const rawAudio = getStrArg('audio', '');
const audioTrack = VALID_AUDIOS.has(rawAudio) ? rawAudio : (TEMPLATE_AUDIO_MAP[resolvedTemplate] || 'original');
const SELECTED_AUDIO_WAV = path.join(CACHE_DIR, `bgm_${audioTrack}_12s.wav`);
const customTimesArg = getStrArg('times', '');

const DEFAULT_ORBIT_X = 0.0;
const DEFAULT_ORBIT_Y = 1.02;
const DEFAULT_FLUTTER = 1.0;

// 可自定义渲染参数（与 index.html 模板、滑块与视角一一对应）
const renderOpts = {
  template: resolvedTemplate,
  theme: rawTheme === 'dark' ? 'dark' : 'light',
  title: getStrArg('title', ''),
  subtitle: getStrArg('subtitle', ''),
  count: Math.max(1, Math.min(12, Math.round(getNumArg('count', 7)))),
  spread: getNumArg('spread', 1.0),
  liquidAmp: getNumArg('liquid', 1.0),
  contrast: getNumArg('contrast', 1.0),
  materialColor: getNumArg('color', 1.0),
  flutter: Math.max(0.0, Math.min(2.0, getNumArg('flutter', DEFAULT_FLUTTER))),
  orbitX: getNumArg('orbitX', DEFAULT_ORBIT_X),
  orbitY: getNumArg('orbitY', DEFAULT_ORBIT_Y),
};

const isCustomParams =
  renderOpts.count !== 7 ||
  renderOpts.spread !== 1.0 ||
  renderOpts.liquidAmp !== 1.0 ||
  renderOpts.contrast !== 1.0 ||
  renderOpts.materialColor !== 1.0 ||
  renderOpts.flutter !== DEFAULT_FLUTTER ||
  Math.abs(renderOpts.orbitX - DEFAULT_ORBIT_X) > 0.005 ||
  Math.abs(renderOpts.orbitY - DEFAULT_ORBIT_Y) > 0.005;

const customSuffix = `_N${renderOpts.count}_S${renderOpts.spread.toFixed(2)}_L${renderOpts.liquidAmp.toFixed(2)}_C${renderOpts.contrast.toFixed(2)}_M${renderOpts.materialColor.toFixed(2)}_F${renderOpts.flutter.toFixed(2)}`;
const defaultOutName = renderOpts.template !== 'none'
  ? `douyin_${renderOpts.template}_${renderOpts.theme}_butterfly${isCustomParams ? customSuffix : ''}_1080x1920.mp4`
  : (isCustomParams ? `swarm_butterfly${customSuffix}_1080x1920.mp4` : 'swarm_butterfly_1080x1920.mp4');

const outArg = getStrArg('out', defaultOutName);
const FINAL_OUTPUT_MP4 = path.isAbsolute(outArg) ? outArg : path.join(ROOT_DIR, outArg);

fs.mkdirSync(CHROME_PROFILE, { recursive: true });
fs.mkdirSync(CHROME_CACHE, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

// 本地极简静态服务器，确保浏览器正常加载 index.html 及同源资源
function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.join(ROOT_DIR, rel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      const mime =
        ext === '.html' ? 'text/html; charset=utf-8' :
        ext === '.mp3' ? 'audio/mpeg' :
        ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' :
        ext === '.png' ? 'image/png' :
        ext === '.webp' ? 'image/webp' :
        ext === '.js' ? 'application/javascript; charset=utf-8' :
        'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/?render=1` });
    });
  });
}

function findChrome() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到本地 Chrome 或 Edge 浏览器');
}

async function main() {
  const { server, url } = await startServer();
  const executablePath = findChrome();

  const browser = await puppeteer.launch({
    executablePath,
    headless: 'new',
    userDataDir: CHROME_PROFILE,
    env: {
      ...process.env,
      TEMP: TMP_DIR,
      TMP: TMP_DIR,
    },
    args: [
      `--disk-cache-dir=${CHROME_CACHE}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--proxy-server=direct://',
      '--proxy-bypass-list=*',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=d3d11',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
      '--mute-audio',
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
    page.on('pageerror', (err) => console.error('[PageError]', err));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[ConsoleError]', msg.text());
    });

    console.log(`Navigating to ${url} ...`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__ready === true, { timeout: 15000 });
    console.log('Page ready!');

    const glInfo = await page.evaluate(() => {
      const c = document.getElementById('glCanvas');
      const gl = c.getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    console.log(`WebGL2 Renderer: ${glInfo}`);

    console.log(`Render Params: ${JSON.stringify(renderOpts)}`);
    console.log(`Audio Track: ${audioTrack} (${SELECTED_AUDIO_WAV})`);

    if (isPreviewOnly) {
      const parsedTimes = customTimesArg
        ? customTimesArg.split(',').map((s) => parseFloat(s.trim())).filter((n) => Number.isFinite(n) && n >= 0)
        : [];
      const sampleTimes = parsedTimes.length > 0 ? parsedTimes : [0.0, 4.2, 8.6];
      const t0 = Date.now();
      for (const sec of sampleTimes) {
        await page.evaluate((t, opts) => window.__renderFrame(t, opts), sec, renderOpts);
        const label = customTimesArg ? sec.toFixed(2) : sec.toFixed(1);
        const outImg = path.join(PREVIEW_DIR, `frame_${renderOpts.template}_${renderOpts.theme}_${label}s.png`);
        await page.screenshot({ path: outImg, type: 'png' });
        console.log(`Saved preview frame: ${outImg}`);
      }
      console.log(`Preview ${sampleTimes.length} frames done in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
      return;
    }

    if (!fs.existsSync(SELECTED_AUDIO_WAV)) {
      throw new Error(`未找到音轨文件 ${SELECTED_AUDIO_WAV}，请先运行 npm run audio`);
    }

    console.log(`Starting full render: ${WIDTH}x${HEIGHT} @ ${FPS}fps, ${DURATION}s (${TOTAL_FRAMES} frames) -> ${FINAL_OUTPUT_MP4}`);

    const ffmpegArgs = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-r', String(FPS),
      '-i', 'pipe:0',
      '-i', SELECTED_AUDIO_WAV,
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-c:v', 'libx264',
      '-preset', 'slow',
      '-crf', '15',
      '-pix_fmt', 'yuv420p',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      FINAL_OUTPUT_MP4,
    ];

    const ffmpeg = spawn(ffmpegPath, ffmpegArgs, {
      env: { ...process.env, TEMP: TMP_DIR, TMP: TMP_DIR },
      stdio: ['pipe', 'ignore', 'pipe'],
    });

    let ffmpegStderr = '';
    ffmpeg.stderr.on('data', (chunk) => {
      ffmpegStderr += chunk.toString();
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpeg.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}\n${ffmpegStderr.slice(-1000)}`));
      });
    });

    const startMs = Date.now();
    for (let i = 0; i < TOTAL_FRAMES; i++) {
      const timeSec = i / FPS;
      await page.evaluate((t, opts) => window.__renderFrame(t, opts), timeSec, renderOpts);
      const pngBuf = await page.screenshot({ type: 'png' });

      if (!ffmpeg.stdin.write(pngBuf)) {
        await new Promise((r) => ffmpeg.stdin.once('drain', r));
      }

      if ((i + 1) % 30 === 0 || i === TOTAL_FRAMES - 1) {
        const elapsed = (Date.now() - startMs) / 1000;
        const speed = (i + 1) / Math.max(elapsed, 0.01);
        console.log(`Rendered ${i + 1}/${TOTAL_FRAMES} frames (${((i + 1) / TOTAL_FRAMES * 100).toFixed(1)}%) - ${speed.toFixed(1)} fps`);
      }
    }

    ffmpeg.stdin.end();
    await ffmpegDone;

    const stat = fs.statSync(FINAL_OUTPUT_MP4);
    console.log(`Video exported successfully: ${FINAL_OUTPUT_MP4} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
