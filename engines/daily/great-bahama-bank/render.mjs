/** Frame-accurate vertical export of the offline explorer. Run from the repository root. */
import { chromium } from 'playwright';
import ffmpeg from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const file = (name) => fileURLToPath(new URL(name, import.meta.url));
const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  await page.goto(new URL('index.html', import.meta.url).href);
  await page.waitForSelector('body[data-ready]');
  await page.addStyleTag({
    content: `
    :root{--header:76px;--pad:26px}
    .brand b{font-size:23px}.brand span{font-size:21px}.logo{width:42px;height:42px;margin-right:13px}
    #navbutton,#controls,#expandbutton,#hideprofile,.picker svg,.steps button,.cap button,.scale,#reopen{display:none!important}
    .title{left:26px;top:23px}.eyebrow{font-size:13px}.eyebrow svg{width:17px;height:17px}
    h1{font-size:42px;margin:9px 0}.subtitle{font-size:18px}
    #map:after{background:linear-gradient(#04121efa,#04121ebf 128px,transparent 208px,transparent 79%,#041321d9)}
    .mapkey{left:32px;bottom:87px;font-size:17px;gap:26px}
    .mapkey span{gap:12px}.mapkey i{height:22px}
    #locator b{font-size:16px;padding:9px 12px}
    #locator i{box-shadow:0 0 0 var(--pulse) #ffbb4455,0 0 23px #fba424c0;width:20px;height:20px}
    #panel{height:425px;position:absolute;bottom:0;background:#091823}
    .bar{display:flex;height:88px;padding:15px 25px;gap:14px;align-content:center;flex-wrap:wrap}
    .bar h2{font-size:23px}.picker{font-size:15px;padding:0;border:0;background:none;color:var(--gold)}
    .date{font-size:14px;margin-left:auto}.profilekey{margin:auto;gap:36px;font-size:16px;height:19px}
    .profilekey span{gap:8px}.profilekey i{width:10px;height:10px}
    .readout{padding:10px 28px 8px;grid-template-columns:40% 60%}
    .depth b{font-size:46px}.depth span{font-size:24px}.cap{font-size:13px}
    dl{font-size:16px;gap:5px}#quality{font-size:14px}
    .steps{justify-content:center;padding-top:12px;margin:10px 0 14px;font-size:14px}
    .creditline{position:absolute;z-index:2;bottom:21px;left:0;width:100%;font-size:13px;color:#c2d7e5;text-align:center}
  `,
  });
  await page.evaluate(() => {
    const credit = document.createElement('div');
    credit.textContent = 'NASA ICESat-2 ATL24 V003   ·   Imagery from NASA MODIS';
    credit.className = 'creditline';
    $('map').append(credit);
    video = { overview: true, reveal: 0 };
    window.frame = (t) => {
      const ease = (a, b) => {
        const v = clamp((t - a) / (b - a), 0, 1);
        return v * v * (3 - 2 * v);
      };
      const lift = ease(2.7, 4.15);
      video.overview = t < 1.8;
      video.reveal = ease(3.45, 5.7);
      const focus = ease(5.95, 7.35);
      $('map').style.bottom = 410 * lift + 'px';
      $('panel').style.transform = 'translateY(' + (1 - lift) * 430 + 'px)';

      $('locator').style.setProperty(
        '--pulse',
        5 + 13 * Math.exp(-Math.max(0, t - 1.8)) * Math.sin(6 * t) ** 2 + 'px',
      );
      document.querySelector('.mapkey').style.opacity = 1 - ease(1.9, 2.9);
      document.querySelector('.mapkey span:last-child').style.opacity = ease(1.65, 2);
      document.querySelector('.readout').style.opacity = ease(5.2, 5.85);
      document.querySelector('.profilekey').style.opacity = ease(3.15, 3.7);
      credit.style.opacity = 1 - ease(2.25, 3);
      camera.zoom = 0.83 + 0.17 * ease(0, 2.8) + 0.52 * focus;
      camera.lat = 24 + 0.18 * (1 - lift) - 0.22 * lift - 0.29 * focus;
      camera.lon = -77.94 + 0.36 * focus;
      const km = 5 + 50.5 * ease(7.2, 11.4);
      point = nearest(active, km);
      bounds = focus > 0 ? [0, distance(active.rows.at(-1)) * (1 - focus) + 64 * focus] : null;
      drawMap();
      update(point, false);
      document.querySelectorAll('.profilekey strong').forEach((el) => (el.style.opacity = ease(5.25, 5.8)));
      $('position').textContent = distance(point).toFixed(2) + ' km along track   ·   NASA ATL24 V003';
    };
  });
  if (process.argv.includes('--preview')) {
    for (const t of [1, 2.6, 5.8, 8.8, 11.9]) {
      await page.evaluate((t) => window.frame(t), t);
      await page.screenshot({ path: file('../../output/atl24/frame' + t + '.png'), scale: 'css' });
    }
  } else {
    const fps = 24;
    const encoder = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        String(fps),
        '-i',
        '-',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-preset',
        'fast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        '-an',
        file('reveal.mp4'),
      ],
      { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true },
    );
    const done = once(encoder, 'close');
    for (let i = 0; i < 12 * fps; i++) {
      await page.evaluate((t) => window.frame(t), i / fps);
      const data = await page.screenshot({ type: 'jpeg', quality: 96 });
      if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain');
    }
    encoder.stdin.end();
    const [exit] = await done;
    if (exit !== 0) throw new Error('FFmpeg failed with ' + exit);
  }
} finally {
  await browser.close();
}
