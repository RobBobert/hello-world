// Render the Angron short: node render.js [--stills 1.2,5,10] [--from s --to s] [--workers N] [--out file.mp4]
// Frames are drawn in headless Chromium (src/render.html) and piped to ffmpeg as JPEGs.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');

const ROOT = __dirname, BUILD = path.join(ROOT, 'build');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };

async function openPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGE ERROR', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
  await page.goto('file://' + path.join(ROOT, 'src/render.html'));
  const tl = JSON.parse(fs.readFileSync(path.join(BUILD, 'timeline.json'), 'utf8'));
  const avatar = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets/avatar.png')).toString('base64');
  const info = await page.evaluate(([tl, av]) => window.setup(tl, av), [tl, avatar]);
  return { page, info };
}

async function renderRange(browser, f0, f1, fps, outFile, q) {
  const { page } = await openPage(browser);
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(fps), outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg ' + c))));
  for (let f = f0; f < f1; f++) {
    const url = await page.evaluate(([t, q]) => window.frameJpeg(t, q), [f / fps, q]);
    const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if ((f - f0) % 150 === 0) console.log(`  ${path.basename(outFile)} frame ${f}/${f1}`);
  }
  ff.stdin.end(); await done; await page.close();
}

(async () => {
  fs.mkdirSync(BUILD, { recursive: true });
  const browser = await chromium.launch();
  const { page, info } = await openPage(browser);
  fs.writeFileSync(path.join(BUILD, 'cues.json'), JSON.stringify(info, null, 1));
  console.log('duration', info.duration, 'cues', info.cues.length);

  const stills = opt('stills');
  if (stills) {
    const dir = path.join(BUILD, 'stills'); fs.mkdirSync(dir, { recursive: true });
    for (const s of stills.split(',')) {
      const url = await page.evaluate(([t]) => window.frameJpeg(t, .9), [parseFloat(s)]);
      fs.writeFileSync(path.join(dir, `t${parseFloat(s).toFixed(2)}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
    console.log('stills written to', dir);
    await browser.close(); return;
  }
  if (args.includes('--cues-only')) { await browser.close(); return; }
  await page.close();

  const fps = info.fps, total = Math.round(info.duration * fps);
  const f0 = Math.round(parseFloat(opt('from', '0')) * fps), f1 = Math.min(total, Math.round(parseFloat(opt('to', String(info.duration))) * fps));
  const workers = parseInt(opt('workers', '3'));
  const out = opt('out', path.join(BUILD, 'video_silent.mp4'));
  const per = Math.ceil((f1 - f0) / workers);
  const parts = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: workers }, (_, i) => {
    const a = f0 + i * per, b = Math.min(f1, a + per); if (a >= b) return null;
    const file = path.join(BUILD, `part${i}.mp4`); parts[i] = file;
    return renderRange(browser, a, b, fps, file, .93);
  }));
  await browser.close();
  const list = path.join(BUILD, 'parts.txt');
  fs.writeFileSync(list, parts.filter(Boolean).map(p => `file '${p}'`).join('\n'));
  await new Promise((res, rej) => spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out], { stdio: 'inherit' }).on('close', c => c ? rej(c) : res()));
  parts.filter(Boolean).forEach(p => fs.unlinkSync(p)); fs.unlinkSync(list);
  console.log(`rendered ${f1 - f0} frames in ${((Date.now() - t0) / 1000).toFixed(1)}s ->`, out);
})().catch(e => { console.error(e); process.exit(1); });
