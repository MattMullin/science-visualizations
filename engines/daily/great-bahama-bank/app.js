'use strict';
const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');
const map = $('geography'),
  chart = $('chart'),
  satellite = new Image();
const aqua = '#54efda',
  gold = '#ffc259',
  sky = '#58daff';
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const depth = (r) => (r[3] - r[4]) / 1000;
const fmt = (date) =>
  new Date(date + 'T00:00Z').toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const factor = Math.cos((24 * Math.PI) / 180);
const camera = { lon: -78, lat: 24, zoom: 1 };
let tracks,
  active,
  point,
  projection,
  plot,
  ready = false;
let video = null,
  bounds = null;
const distance = (r) => (r[0] - active.rows[0][0]) / 1e5;
const compact = () => innerWidth <= 700 && innerHeight >= innerWidth;
const openPanel = () => !main.classList.contains('closed');

function canvasSetup(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const ratio = Math.min(2.5, devicePixelRatio);
  if (!w || !h) return null;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  return { w, h, ctx };
}

function project() {
  const w = map.clientWidth,
    h = $('map').clientHeight;
  const small = compact() && !video;
  const top = small ? 80 : 0;
  const sy = Math.min(w / 2.38, (h - top) / 2.3) * camera.zoom;
  const sx = sy * factor;
  const cx = w * (small ? 0.47 : w > h * 1.65 ? 0.54 : 0.5);
  const cy = (h + top) / 2 - (small ? 8 : 0);
  return {
    w,
    h,
    sx,
    sy,
    cx,
    cy,
    x: (lon) => cx + (lon - camera.lon) * sx,
    y: (lat) => cy - (lat - camera.lat) * sy,
  };
}
function drawMap() {
  const setup = canvasSetup(map);
  if (!setup) return;
  const { ctx: c, w, h: height } = setup;
  const { sx, sy, x, y, h } = (projection = project());
  c.fillStyle = '#071c2d';
  c.fillRect(0, 0, w, height);
  if ($('image').checked) {
    c.drawImage(satellite, x(-84), y(27), 12 * sx, 6 * sy);
    c.fillStyle = 'rgba(3,22,39,.19)';
    c.fillRect(0, 0, w, height);
  }
  if ($('grid').checked) {
    const step = sy < 300 ? 1 : sy < 700 ? 0.5 : sy < 1600 ? 0.25 : 0.1;
    c.beginPath();
    for (let i = -84; i <= -72; i += step) {
      c.moveTo(x(i), 0);
      c.lineTo(x(i), height);
    }
    for (let i = 21; i <= 27; i += step) {
      c.moveTo(0, y(i));
      c.lineTo(w, y(i));
    }
    c.strokeStyle = '#b5e6ff26';
    c.lineWidth = 0.8;
    c.setLineDash([3, 5]);
    c.stroke();
    c.setLineDash([]);
  }
  if ($('places').checked) {
    c.save();
    c.textAlign = 'center';
    c.shadowColor = '#00101d';
    c.shadowBlur = 5;
    c.shadowOffsetY = 1;
    function label(name, lon, lat, kind = 'land', angle = 0) {
      const px = x(lon),
        py = y(lat);
      if (px < 20 || px > w - 20 || py < 15 || py > h - 14) return;
      if (!video && ((py < 125 && px < (compact() ? 300 : 395)) || (px > w - 67 && py < 275))) return;
      c.save();
      c.translate(px, py);
      c.rotate(angle);
      c.fillStyle = kind === 'water' ? '#b9d8efb8' : '#e6f3ffc9';
      const size = w < 680 ? 10 : 12;
      c.font = kind === 'water' ? 'italic ' + (size + 2) + 'px Georgia' : '560 ' + size + 'px Inter';
      c.letterSpacing = kind === 'city' ? '0px' : kind === 'land' ? '2px' : '1px';
      if (kind === 'city') {
        c.beginPath();
        c.arc(0, 0, 3.1, 0, Math.PI * 2);
        c.fillStyle = 'white';
        c.fill();
        c.strokeStyle = '#0e2639';
        c.lineWidth = 1.3;
        c.stroke();
        c.translate(10, 4);
        c.textAlign = 'left';
      }
      name.split('|').forEach((line, i) => c.fillText(line, 0, i * 15));
      c.restore();
    }
    label('ANDROS', -77.98, 24.59, 'land', 0.23);
    label('Nassau', -77.345, 25.055, 'city');
    label('EXUMA CAYS', -76.54, 24.12, 'land', 0.79);
    label('George Town', -75.787, 23.516, 'city');
    label('Straits of Florida', -80.14, 23.95, 'water', -0.45);
    if (sx > 120) label('Tongue of|the Ocean', -76.99, 23.81, 'water');
    label('Atlantic Ocean', -75.56, 24.73, 'water');
    label('CUBA', -80.22, 22.72);
    label('ELEUTHERA', -76.25, 25.23, 'land', 0.75);
    label('OLD BAHAMA CHANNEL', -79.35, 22.69, 'water', 0.45);
    c.restore();
  }
  // Each square is a measured return. Reduce redundant overdraw within one pixel.
  for (const selected of [false, true]) {
    if (!selected && !$('others').checked) continue;
    c.fillStyle = selected ? gold : aqua;
    c.beginPath();
    const radius = (selected ? 1.85 : 1.17) * (video ? 1.2 : 1);
    for (const t of tracks) {
      if ((t === active && !video?.overview) !== selected) continue;
      let lastX = -99,
        lastY = -99;
      for (const r of t.rows) {
        const px = x(r[1] / 1e6),
          py = y(r[2] / 1e6);
        if (
          px < 0 ||
          px > w ||
          py < 0 ||
          py > h ||
          (Math.abs(px - lastX) < 0.38 && Math.abs(py - lastY) < 0.38)
        )
          continue;
        c.rect(px - radius, py - radius, radius * 2, radius * 2);
        lastX = px;
        lastY = py;
      }
    }
    c.save();
    c.shadowBlur = 4;
    c.shadowColor = '#001728';
    c.fill();
    c.restore();
    c.save();
    c.shadowBlur = selected ? 9 : 4;
    c.shadowColor = c.fillStyle;
    c.fill();
    c.restore();
  }
  const km =
    [1, 2, 5, 10, 20, 50, 100].filter((v) => v * 111 ** -1 * sy < Math.min(112, w * 0.2)).at(-1) || 1;
  $('scalebar').textContent = km + ' km';
  $('scalebar').style.width = (km / 111) * sy + 'px';
  mark();
}

function mark() {
  const { x, y, w, h } = projection,
    px = x(point[1] / 1e6),
    py = y(point[2] / 1e6);
  const loc = $('locator');
  loc.hidden = px < 0 || px > w || py < 0 || py > h || Boolean(video?.overview);
  loc.style.left = px + 'px';
  loc.style.top = py + 'px';
  loc.classList.toggle('flip', px > w - 155 || (active.id === '0309' && compact()));
  $('maplabel').textContent = 'Track ' + active.id;
}
function drawChart() {
  if (!openPanel()) return;
  const setup = canvasSetup(chart);
  if (!setup) return;
  const { ctx: c, w, h } = setup;
  const small = w < 620;
  const [start, end] = bounds || [0, distance(active.rows.at(-1))];
  const rows = bounds ? active.rows.filter((r) => distance(r) >= start && distance(r) <= end) : active.rows;
  const span = end - start;
  $('range').textContent = start.toFixed(2) + ' � ' + end.toFixed(2) + ' km';
  $('wider').disabled = $('full').disabled = !bounds;
  $('closer').disabled = span <= 0.25 || rows.length < 2;
  const left = video ? 60 : small ? 47 : 76,
    right = w - (small ? 16 : 32),
    top = small ? 8 : 12,
    bottom = h - (small ? 38 : 49);
  const low = video ? -30 : Math.min(...rows.map((r) => r[4])) / 1000;
  const step = low < -15 ? (small ? 10 : 5) : low < -10 ? 5 : small ? 5 : 2;
  const min = Math.min(-step, Math.floor(low / step) * step),
    max = Math.max(2.1, Math.abs(min) * 0.13);
  const x = (d) => left + ((d - start) / span) * (right - left),
    y = (z) => top + ((max - z) / (max - min)) * (bottom - top);
  plot = { left, right, span, start };
  const px = x(distance(point));
  function line(x1, y1, x2, y2, color, width = 1, dash = []) {
    c.beginPath();
    c.lineWidth = width;
    c.strokeStyle = color;
    c.setLineDash(dash);
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  }
  const font = video ? 13 : small ? 10 : 12;
  c.font = font + 'px Inter';
  c.fillStyle = '#9cb2c2';
  c.textBaseline = 'middle';
  c.textAlign = 'right';
  for (let z = 0; z >= min; z -= step) {
    line(left, y(z), right, y(z), '#2b404e', 0.9, [3, 4]);
    c.fillText(String(z).replace('-', '−'), left - (small ? 6 : 12), y(z));
  }
  const dx =
    [0.025, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 40, 50, 100].find(
      (v) => (v / span) * (right - left) > (small ? 52 : 80),
    ) || 100;
  c.textAlign = 'center';
  for (let d = Math.ceil(start / dx) * dx; d <= end; d += dx) {
    line(x(d), top, x(d), bottom, '#273c49', 0.8, [3, 5]);
    if (video || (small && !bounds) || Math.abs(x(d) - clamp(px, left + 30, right - 28)) > 48)
      c.fillText(+d.toFixed(3), x(d), bottom + (small ? 12 : 16));
  }
  c.save();
  c.translate(small ? 10 : 21, (top + bottom) / 2);
  c.rotate(-Math.PI / 2);
  c.fillText('Elevation (m)', 0, 0);
  c.restore();
  c.fillText('Along-track distance (km)', (left + right) / 2, h - (small ? 6 : 9));
  if (video) {
    c.save();
    c.beginPath();
    c.rect(0, 0, left + (right - left) * video.reveal + 2, h);
    c.clip();
  }
  // Draw independent dots only. Never connect across gaps or fill beneath the observations.
  for (const k of [3, 4]) {
    const radius = (small ? 1.05 : 1.35) * (k === 3 ? 0.85 : 1);
    c.beginPath();
    for (const r of rows) {
      const px = x(distance(r)),
        py = y(r[k] / 1000);
      c.moveTo(px + radius, py);
      c.arc(px, py, radius, 0, Math.PI * 2);
    }
    c.fillStyle = k === 3 ? sky : gold;
    c.fill();
  }
  if (video) c.restore();
  if (video && video.reveal < 1) return;
  line(px, top - 3, px, bottom + 2, '#f3faffad', 1.15, [4, 4]);
  for (const k of [3, 4]) {
    const py = y(point[k] / 1000);
    c.beginPath();
    c.arc(px, py, small ? 4.2 : 5.3, 0, Math.PI * 2);
    c.fillStyle = k === 3 ? sky : gold;
    c.fill();
    c.lineWidth = 2;
    c.setLineDash([]);
    c.strokeStyle = '#fff';
    c.stroke();
  }
  if (!video && (!small || bounds)) {
    const text = distance(point).toFixed(span < 10 ? 2 : 1) + ' km';
    const tx = clamp(px, left + 30, right - 28);
    c.fillStyle = '#dfeaf1';
    c.beginPath();
    c.roundRect(tx - 32, bottom + 5, 64, 21, 5);
    c.fill();
    c.fillStyle = '#0a1721';
    c.font = '600 11px Inter';
    c.fillText(text, tx, bottom + 15.5);
  }
}

function update(r, follow = true) {
  point = r;
  if (bounds && (distance(r) < bounds[0] || distance(r) > bounds[1])) setRange(bounds[1] - bounds[0]);
  $('sea').textContent = (r[3] / 1000).toFixed(2) + ' m';
  $('floor').textContent = (r[4] / 1000).toFixed(2) + ' m';
  const index = active.rows.indexOf(r);
  $('depth').textContent = depth(r).toFixed(2);
  $('sigma').textContent = '± ' + (r[5] / 1000).toFixed(2) + ' m';
  $('confidence').textContent = (r[7] / 100).toFixed(1) + '%';
  $('quality').textContent = r[8] + ' · ' + (r[8] ? 'Flagged' : 'Nominal');
  $('quality').classList.toggle('warn', !!r[8]);
  $('position').textContent = (r[2] / 1e6).toFixed(4) + '° N, ' + (-r[1] / 1e6).toFixed(4) + '° W';
  $('back').disabled = index === 0;
  $('next').disabled = index === active.rows.length - 1;
  chart.setAttribute('aria-valuenow', index + 1);
  chart.setAttribute('aria-valuetext', distance(r).toFixed(2) + ' km, depth ' + depth(r).toFixed(2) + ' m');
  if (projection) {
    const { x, y, w, h } = projection;
    if (
      follow &&
      !video &&
      (x(r[1] / 1e6) < 10 || x(r[1] / 1e6) > w - 10 || y(r[2] / 1e6) < 10 || y(r[2] / 1e6) > h - 10)
    ) {
      camera.lon = r[1] / 1e6;
      camera.lat = r[2] / 1e6;
      drawMap();
    } else mark();
  }
  drawChart();
}
function nearest(track, km) {
  const goal = track.rows[0][0] + km * 1e5;
  return track.rows.reduce((a, r) => (Math.abs(r[0] - goal) < Math.abs(a[0] - goal) ? r : a));
}
function selectTrack(t, r) {
  bounds = null;
  active = t;
  point = r || t.rows[Math.floor(t.rows.length * 0.5)];
  $('tracks').value = t.id;
  $('selected').textContent = 'Track ' + t.id + ' · ' + t.beam;
  $('when').textContent = fmt(t.date);
  chart.setAttribute('aria-valuemax', t.rows.length);
  $('reopen').hidden = true;
  $('panel').hidden = false;
  main.classList.remove('closed');
  drawMap();
  update(point);
}
function collapse() {
  main.classList.add('closed');
  $('panel').hidden = true;
  $('reopen').hidden = false;
  toggleExpand(false);
}
function setRange(span) {
  const total = distance(active.rows.at(-1));
  const start = clamp(distance(point) - span / 2, 0, total - span);
  bounds = span >= total ? null : [start, Math.min(total, start + span + 1e-9)];
}
function zoomPlot(mult) {
  setRange(Math.max(0.24, plot.span * mult));
  drawChart();
}
$('wider').onclick = () => zoomPlot(2);
$('closer').onclick = () => zoomPlot(0.5);
$('full').onclick = () => {
  bounds = null;
  drawChart();
};
function toggleExpand(on) {
  bounds = null;
  main.classList.toggle('expanded', on);
  $('expandbutton').title = on ? 'Restore profile' : 'Expand profile';
  $('expandbutton').setAttribute('aria-label', $('expandbutton').title);
  $('expandbutton').firstChild.firstChild.setAttribute('href', on ? '#shrink' : '#expand');
  drawMap();
  drawChart();
}
function reset() {
  Object.assign(camera, { lat: 24, lon: -78, zoom: 1 });
  drawMap();
}
function zoom(mult, px, py) {
  const { sx, sy, cx, cy } = projection;
  const z = clamp(camera.zoom * mult, 1, 25);
  const change = 1 - camera.zoom / z;
  camera.lon += (((px ?? cx) - cx) / sx) * change;
  camera.lat -= (((py ?? cy) - cy) / sy) * change;
  camera.zoom = z;
  if (z === 1) reset();
  else boundCamera();
}
function boundCamera() {
  camera.lon = clamp(camera.lon, -79, -77);
  camera.lat = clamp(camera.lat, 23, 25);
  drawMap();
}
function hitTest(px, py, limit) {
  let found;
  for (const t of tracks) {
    if (t !== active && !$('others').checked) continue;
    for (const r of t.rows) {
      const dx = projection.x(r[1] / 1e6) - px;
      if (Math.abs(dx) > limit) continue;
      const dy = projection.y(r[2] / 1e6) - py,
        d = dx * dx + dy * dy;
      if (d < limit * limit) {
        limit = Math.sqrt(d);
        found = { t, r };
      }
    }
  }
  return found;
}
const pointers = new Map();
let moved = false,
  origin;
function gesture() {
  const [a, b] = pointers.values();
  if (!b) return { x: a.x, y: a.y };
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, pinch: Math.hypot(a.x - b.x, a.y - b.y) };
}
map.onpointerdown = (e) => {
  map.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  origin = gesture();
  moved = pointers.size > 1;
  $('hover').textContent = '';
};
map.onpointermove = (e) => {
  if (!ready) return;
  const px = e.offsetX,
    py = e.offsetY;
  if (!pointers.has(e.pointerId)) {
    const hit = hitTest(px, py, 9);
    map.style.cursor = hit ? 'pointer' : 'grab';
    const hover = $('hover');
    hover.textContent = hit ? 'Track ' + hit.t.id + '  ·  ' + depth(hit.r).toFixed(2) + ' m' : '';
    hover.style.left = clamp(px + 14, 0, map.clientWidth - 155) + 'px';
    hover.style.top = Math.max(py - 40, 0) + 'px';
    return;
  }
  const old = gesture();
  pointers.set(e.pointerId, { x: px, y: py });
  const g = gesture();
  moved ||= Math.hypot(g.x - origin.x, g.y - origin.y) > 4;
  if (!moved) return;
  camera.lon -= (g.x - old.x) / projection.sx;
  camera.lat += (g.y - old.y) / projection.sy;
  if (old.pinch && g.pinch) zoom(g.pinch / old.pinch, g.x, g.y);
  else boundCamera();
};
map.onpointerup = (e) => {
  pointers.delete(e.pointerId);
  if (moved || !ready) return;
  const hit = hitTest(e.offsetX, e.offsetY, e.pointerType === 'touch' ? 20 : 12);
  if (hit) selectTrack(hit.t, hit.r);
};
map.onpointercancel = (e) => {
  pointers.delete(e.pointerId);
  moved = true;
};
map.onpointerleave = () => {
  $('hover').textContent = '';
};
map.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (ready) zoom(Math.exp(-e.deltaY * 0.0016), e.offsetX, e.offsetY);
  },
  { passive: false },
);
function inspect(e) {
  if (!plot) return;
  const { span, left, right, start } = plot;
  const target = start + clamp((e.offsetX - left) / (right - left), 0, 1) * span;
  const r = nearest(active, target);
  if (distance(r) >= start && distance(r) <= start + span) update(r);
}
chart.onpointerdown = (e) => {
  chart.setPointerCapture(e.pointerId);
  inspect(e);
};
chart.onpointermove = (e) => {
  if (e.pointerType === 'mouse' || chart.hasPointerCapture(e.pointerId)) inspect(e);
};
function step(n) {
  update(active.rows[clamp(active.rows.indexOf(point) + n, 0, active.rows.length - 1)]);
}
chart.onkeydown = (e) => {
  const n = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, Home: -Infinity, End: Infinity }[
    e.key
  ];
  if (n) {
    e.preventDefault();
    step(n);
  }
};
$('back').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('tracks').onchange = (e) => {
  reset();
  selectTrack(tracks.find((t) => t.id === e.target.value));
};
$('zoomin').onclick = () => zoom(1.6);
$('zoomout').onclick = () => zoom(1 / 1.6);
$('reset').onclick = reset;
$('hideprofile').onclick = collapse;
$('reopen').onclick = () => selectTrack(active, point);
$('expandbutton').onclick = () => toggleExpand(!main.classList.contains('expanded'));
$('explore').onclick = () => {
  if (!openPanel()) selectTrack(active, point);
  toggleExpand(false);
  reset();
};
function showMenu(el, btn, on) {
  $(el).classList.toggle('show', on);
  if (el === 'layerbox') $(el).hidden = !on;
  $(btn).setAttribute('aria-expanded', on);
}
$('layerbutton').onclick = () => showMenu('layerbox', 'layerbutton', $('layerbox').hidden);
$('navbutton').onclick = () => showMenu('nav', 'navbutton', !$('nav').classList.contains('show'));
document.addEventListener('click', (e) => {
  if (!e.target.closest('#layerbox,#layerbutton')) showMenu('layerbox', 'layerbutton', false);
  if (!e.target.closest('#navbutton')) showMenu('nav', 'navbutton', false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('dialog').open) {
    showMenu('nav', 'navbutton', false);
    showMenu('layerbox', 'layerbutton', false);
    toggleExpand(false);
  }
});
document.querySelectorAll('#layerbox input').forEach((el) => (el.onchange = drawMap));
function showDialog(name) {
  const dialog = $('dialog');
  if (name === 'help') {
    const r = point;
    const details = {
      Distance: distance(r).toFixed(3) + ' km',
      'Sea surface': (r[3] / 1000).toFixed(3) + ' m',
      'Corrected seafloor': (r[4] / 1000).toFixed(3) + ' m',
      'Horizontal uncertainty': (r[6] / 1000).toFixed(3) + ' m',
      'Quality / night flags': r[8] + ' / ' + r[9],
      'ATL03 photon index': r[10],
    };
    $('details').innerHTML =
      '<dl>' +
      Object.entries(details)
        .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>')
        .join('') +
      '</dl>';
  }
  $('oneLabel').textContent = 'Track ' + active.id + ' · ' + active.beam;
  dialog.querySelectorAll('article').forEach((el) => (el.hidden = el.id !== name));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
document.querySelectorAll('[data-open]').forEach((el) => (el.onclick = () => showDialog(el.dataset.open)));
$('dismiss').onclick = () => $('dialog').close();
$('dialog').onclick = (e) => {
  if (e.target === $('dialog') && !e.target.matches(':hover')) $('dialog').close();
};
$('one').onclick = async () => {
  // Local file URLs cannot fetch a sibling CSV. Rebuild from the same packed integers.
  const head =
    'granule,beam,class_ph,x_atc,lon_ph,lat_ph,surface_h,ortho_h,sigma_tvu,sigma_thu,confidence,quality_ph,night_flag,index_ph,depth_m';
  const name = active.file;
  const scales = [100, 1e6, 1e6, 1e3, 1e3, 1e3, 1e3, 1e4, 1, 1, 1];
  const lines = active.rows.map((r) =>
    [name, active.beam.toLowerCase(), 40, ...r.map((v, i) => v / scales[i]), depth(r)].join(','),
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([[head, ...lines].join('\r\n') + '\r\n'], { type: 'text/csv' }));
  link.download = 'ATL24_' + active.id + '_' + active.beam + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
};
async function init() {
  satellite.src = 'bank.jpg';
  const bytes = Uint8Array.from(atob(packedTracks), (s) => s.charCodeAt(0));
  const response = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
  [tracks] = await Promise.all([response.json(), satellite.decode(), document.fonts.ready]);
  for (const t of tracks) {
    $('tracks').add(new Option('Track ' + t.id + ' · ' + t.beam + ' · ' + fmt(t.date), t.id));
  }
  selectTrack(tracks[0], nearest(tracks[0], 49.2));
  ready = true;
  new ResizeObserver(() => {
    if (!video) {
      drawMap();
      drawChart();
    }
  }).observe(main);
  document.body.dataset.ready = 'true';
}
init().catch((err) => {
  $('error').hidden = false;
  $('error').textContent =
    'Could not load the local snapshot. Keep tracks.js and bank.jpg beside index.html and use a current browser.';
  console.error(err);
});
