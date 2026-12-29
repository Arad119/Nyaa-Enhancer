// Nyaa Enhancer landing page. Animations use Motion (motion.dev), loaded from motion.js.
(() => {
const M = window.Motion;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || !M;
// Entrances play on a first visit only. On a refresh the browser keeps the old page up until the
// new one is ready, so hiding and replaying everything would look like a flash.
const enter = !calm && !['reload', 'back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type);
const spring = { type: 'spring', stiffness: 420, damping: 34 }, soft = { type: 'spring', stiffness: 170, damping: 24 };
const wait = ms => new Promise(r => setTimeout(r, ms));
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const press = (b, on) => b.setAttribute('aria-pressed', on);

// Animate, or jump straight to the end for people who prefer less motion
const go = (target, frames, opts = {}) => {
  if (!calm) return M.animate(target, frames, opts);
  const list = typeof target === 'string' ? $$(target) : target.length !== undefined ? [...target] : [target];
  const end = {}; for (const k in frames) end[k] = Array.isArray(frames[k]) ? frames[k].at(-1) : frames[k];
  list.forEach(n => { if ('opacity' in end) n.style.opacity = end.opacity; if ('height' in end) n.style.height = end.height; if ('width' in end) n.style.width = typeof end.width === 'number' ? end.width + 'px' : end.width;
    const t = ['x', 'y'].filter(k => k in end).map(k => `translate${k.toUpperCase()}(${end[k]}px)`).concat('scaleX' in end ? `scaleX(${end.scaleX})` : []).join(' '); if (t) n.style.transform = t; });
  return Promise.resolve();
};
const num = (node, to) => {
  const from = +node.textContent || 0; node._n?.stop?.();
  if (calm || from === to) { node.textContent = to; return; }
  node._n = M.animate(from, to, { duration: .35, ease: 'easeOut', onUpdate: v => { node.textContent = Math.round(v); } });
};
// Slide children to their new places after a change; fade in the new ones and fade out the old
const flip = (box, change) => {
  const seen = () => [...box.children].filter(c => !c.hidden && !c._out);
  if (calm) return change();
  const base = box.getBoundingClientRect(), old = new Map(seen().map(c => { const r = c.getBoundingClientRect(); return [c, { x: r.left - base.left, y: r.top - base.top, w: r.width }]; }));
  change();
  const now = new Set(seen()), b2 = box.getBoundingClientRect();
  old.forEach((p, c) => { if (now.has(c)) return; const g = c.cloneNode(true); g._out = true; g.hidden = false; g.inert = true; g.setAttribute('aria-hidden', 'true'); g.removeAttribute('id');
    Object.assign(g.style, { position: 'absolute', left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', transform: 'none', margin: 0, pointerEvents: 'none' }); box.append(g);
    M.animate(g, { opacity: [1, 0], x: [0, 24] }, { duration: .2 }).then(() => g.remove()); });
  now.forEach(c => { const p = old.get(c); c._f?.stop();
    if (!p) { c.style.transform = ''; c._f = M.animate(c, { opacity: [0, 1], x: [-14, 0], y: [0, 0] }, spring); return; }
    c.style.transform = ''; const r = c.getBoundingClientRect(), dx = p.x - (r.left - b2.left), dy = p.y - (r.top - b2.top);
    // An interrupted row must also be animated home, or it stays wherever it was stopped
    if (dx || dy || c._f) c._f = M.animate(c, { x: [dx, 0], y: [dy, 0], opacity: 1 }, spring); });
};
const toaster = t => { let id; return m => { t.textContent = m; go(t, { opacity: [0, 1], y: [14, 0] }, spring); clearTimeout(id); id = setTimeout(() => go(t, { opacity: 0 }, { duration: .2 }), 2200); }; };
const glide = (box, cls = 'glide') => { const g = document.createElement('i'); g.className = cls; box.append(g); return (b, jump) => { const to = { x: b.offsetLeft, width: b.offsetWidth }; if (jump || calm) { g.style.width = to.width + 'px'; g.style.transform = `translateX(${to.x}px)`; if (!calm) M.animate(g, to, { duration: 0 }); } else M.animate(g, to, spring); }; };
const seg = (box, pick) => { const move = glide(box), bs = $$('button', box); const set = (b, jump) => { bs.forEach(x => { x.classList.toggle('on', x === b); press(x, x === b); }); move(b, jump); }; bs.forEach(b => b.onclick = () => { set(b); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); pick(b); }); const first = () => set($('.on', box) || bs[0], true); first(); document.fonts?.ready.then(first); addEventListener('resize', first); };
const s = n => n === 1 ? '' : 's';

/* Theme, menu, store */
const root = document.documentElement, themeBtn = $('#theme');
const label = () => { const light = root.dataset.theme === 'light'; themeBtn.setAttribute('aria-label', light ? 'Use dark theme' : 'Use light theme'); $('meta[name=theme-color]').content = light ? '#f5f6f8' : '#121316'; };
label();
themeBtn.onclick = () => {
  const swap = () => { root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light'; label(); try { localStorage.setItem('theme', root.dataset.theme); } catch {} };
  if (calm || !document.startViewTransition) return swap();
  const r = themeBtn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(swap).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 480, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  M.animate(themeBtn.firstElementChild, { rotate: [-90, 0], scale: [.5, 1] }, soft);
};
const nav = $('#nav'), menu = $('.menu'), setMenu = o => { nav.classList.toggle('open', o); menu.setAttribute('aria-expanded', o); };
menu.onclick = () => { const o = !nav.classList.contains('open'); setMenu(o); if (o) go($$('a', nav), { opacity: [0, 1], y: [-8, 0] }, { delay: calm ? 0 : M.stagger(.03), duration: .2 }); };
nav.onclick = e => { if (e.target.closest('a')) setMenu(false); };
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); } });
const stuck = () => $('.bar-wrap').classList.toggle('stuck', scrollY > 8); addEventListener('scroll', stuck, { passive: true }); stuck();
const ua = navigator.userAgent, mine = /Firefox/.test(ua) ? 'firefox' : /Edg\//.test(ua) ? 'edge' : 'chrome', store = $(`[data-b=${mine}]`);
if (/Mobi|Android/.test(ua)) $$('[data-install]').forEach(a => { a.textContent = 'Get the extension'; });
else store.classList.add('mine'), $$('[data-install]').forEach(a => { a.href = store.href; a.textContent = 'Add to ' + mine[0].toUpperCase() + mine.slice(1); });

/* Sample data: real anime titles, invented release groups */
const D = [
  ['OpenReel', 'Your Name v2', '2160p', 'HEVC', 6200, 212, 18], ['OpenReel', 'Your Name', '2160p', 'HEVC', 6100, 41, 3, 1], ['Kino', 'Frieren S01E28', '1080p', 'AV1', 1400, 133, 14], ['Halcyon', 'Spy x Family S01E01', '1080p', 'AVC', 692, 96, 22],
  ['Kino', 'Cowboy Bebop S01E05', '480p', 'AVC', 211, 0, 0], ['OpenReel', 'Dandadan S01E07', '1080p', 'HEVC', 845, 154, 37], ['Halcyon', 'Naruto S01E19', '720p', 'AVC', 148, 18, 2], ['Kino', 'Akira', '2160p', 'AV1', 2300, 0, 0],
  ['OpenReel', 'Weathering with You', '2160p', 'HEVC', 7400, 88, 9], ['Halcyon', 'Death Note S01E25', '720p', 'AVC', 530, 24, 1], ['Kino', 'Bocchi the Rock! S01E08', '1080p', 'AV1', 390, 61, 6], ['OpenReel', 'Jujutsu Kaisen S02E17', '1080p', 'HEVC', 980, 176, 25],
  ['Halcyon', 'Mob Psycho 100 S02E05', '1080p', 'AVC', 420, 12, 0], ['Kino', 'Suzume', '2160p', 'AV1', 3100, 109, 11], ['OpenReel', 'Vinland Saga S02E24 v2', '1080p', 'HEVC', 760, 143, 16], ['OpenReel', 'Vinland Saga S02E24', '1080p', 'HEVC', 755, 7, 0, 1]
].map((r, id) => ({ id, name: `[${r[0]}] ${r[1]} ${r[2]} ${r[3]}`, res: r[2], codec: r[3], mb: r[4], se: r[5], le: r[6], old: !!r[7] }));
const size = mb => mb >= 1000 ? (mb / 1000).toFixed(1) + ' GiB' : mb + ' MiB';

/* Hero list */
(() => {
  const app = $('#hero'), box = $('#heroRows'), ghost = $('#ghost'), say = toaster($('#heroToast'));
  const rows = D.slice(0, 8).map(d => { const n = el(`<div class="tr"><input type="checkbox" aria-label="Select ${d.name}"><span class="n"><span>${d.name}</span></span><span class="r">${size(d.mb)}</span><span class="r up" title="Seeders">${d.se}</span><span class="r dn" title="Leechers">${d.le}</span></div>`); box.append(n); return { n, cb: $('input', n), sel: false, pct: null }; });
  let cur = -1, last = null, timer, run = 0;
  const paint = () => { rows.forEach((r, i) => { r.n.classList.toggle('sel', r.sel); r.n.classList.toggle('cur', i === cur); r.cb.checked = r.sel; }); $('#heroCount').textContent = rows.filter(r => r.sel).length + ' selected'; };
  const badge = r => { let p = $('.pill', r.n); if (r.pct === null) { p?.remove(); return; } if (!p) { p = el('<em class="pill pr"></em>'); $('.n', r.n).append(p); go(p, { opacity: [0, 1], scale: [.7, 1] }, spring); } if (r.pct >= 100) { if (!p.classList.contains('ok')) { p.className = 'pill ok'; p.textContent = 'Seeding'; go(p, { scale: [1.15, 1] }, spring); } } else { p.textContent = `Downloading ${r.pct}%`; p.style.setProperty('--p', r.pct + '%'); } };
  const tick = () => { clearInterval(timer); timer = setInterval(() => { const live = rows.filter(r => r.pct !== null && r.pct < 100); if (!live.length) return clearInterval(timer); live.forEach(r => { r.pct = Math.min(100, r.pct + 3 + Math.floor(Math.random() * 8)); badge(r); }); }, 260); };
  const act = (a, key) => {
    if (a === 'invert') { rows.forEach(r => r.sel = !r.sel); return paint(); }
    if (a === 'clear') { rows.forEach(r => r.sel = false); return paint(); }
    const t = key && cur >= 0 ? [rows[cur]] : rows.filter(r => r.sel), n = t.length; if (!n) return say('No torrents selected');
    if (a === 'copy') say(`${n} magnet link${s(n)} copied (demo)`); if (a === 'download') say(`${n} .torrent file${s(n)} downloaded (demo)`);
    if (a === 'send') { say(`${n} torrent${s(n)} sent (demo)`); t.forEach(r => { r.pct ??= 0; badge(r); }); tick(); }
    if (!calm) M.animate(t.map(r => r.n), { x: [0, 7, 0] }, { duration: .35, delay: M.stagger(.03) });
  };
  const click = (i, shift) => { const on = !rows[i].sel; if (shift && last !== null) for (let j = Math.min(i, last); j <= Math.max(i, last); j++) rows[j].sel = on; rows[i].sel = on; last = cur = i; paint(); };
  $$('[data-a]', app).forEach(b => b.onclick = () => act(b.dataset.a));
  box.addEventListener('mousedown', e => { if (e.shiftKey) e.preventDefault(); });
  box.addEventListener('click', e => { const i = rows.findIndex(r => r.n.contains(e.target)); if (i < 0) return; click(i, e.shiftKey); if (e.target !== rows[i].cb) app.focus({ preventScroll: true }); });
  app.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
    if (k === 'j') cur = Math.min(7, cur + 1); else if (k === 'k') cur = Math.max(0, cur - 1); else if (k === 'x' && cur >= 0) rows[cur].sel = !rows[cur].sel; else if (k === 'a') { const all = rows.every(r => r.sel); rows.forEach(r => r.sel = !all); } else if (k === 'i') act('invert'); else if ('csd'.includes(k) && k.length === 1) act({ c: 'copy', s: 'send', d: 'download' }[k], 1); else return;
    e.preventDefault(); paint(); });
  paint();

  // A cursor plays through the basics once, and gets out of the way as soon as the visitor joins in
  const stop = () => { if (!run) return; run = 0; go(ghost, { opacity: 0 }, { duration: .15 }); };
  const play = async () => {
    const me = run = Date.now(), ok = () => run === me; clearInterval(timer); rows.forEach(r => { r.sel = false; r.pct = null; badge(r); }); cur = -1; last = null; paint();
    const to = async (n) => { const a = app.getBoundingClientRect(), b = n.getBoundingClientRect(); await M.animate(ghost, { x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, opacity: 1 }, { duration: .7, ease: [.4, 0, .2, 1] }); if (ok()) M.animate(ghost, { scale: [1, .8, 1] }, { duration: .2 }); await wait(130); };
    await M.animate(ghost, { x: app.offsetWidth * .6, y: app.offsetHeight * .8, opacity: 0 }, { duration: 0 });
    for (const [n, f] of [[rows[0].cb, () => click(0)], [rows[3].cb, () => click(3, true)], [$('[data-a=send]', app), () => act('send')]]) { if (!ok()) return; await to(n); if (!ok()) return; f(); await wait(450); }
    if (ok()) stop();
  };
  ['pointerdown', 'keydown', 'pointerenter'].forEach(t => app.addEventListener(t, stop));
  $('#replay').onclick = () => { if (calm) { act('clear'); click(0); click(3, true); act('send'); } else { app.scrollIntoView({ block: 'nearest' }); play(); } };
  if (calm) { click(0); click(2); return; }

  const h1 = $('h1'); h1.setAttribute('aria-label', h1.textContent); h1.innerHTML = h1.textContent.split(' ').map(w => `<span aria-hidden="true">${w}</span>`).join(' ');
  if (enter) {
  [...$$('span', h1), ...$$('.hero .lead, .hero .cta, .hint'), app, ...rows.map(r => r.n)].forEach(n => { n.style.opacity = 0; });
  M.animate($$('span', h1), { opacity: [0, 1], y: [34, 0] }, { ...soft, delay: M.stagger(.06) });
  M.animate('.hero .lead, .hero .cta', { opacity: [0, 1], y: [16, 0] }, { ...soft, delay: M.stagger(.09, { startDelay: .28 }) });
  M.animate(app, { opacity: [0, 1], y: [70, 0], rotateX: [18, 0] }, { type: 'spring', stiffness: 75, damping: 18, delay: .35 });
  M.animate(rows.map(r => r.n), { opacity: [0, 1], x: [-18, 0] }, { ...soft, delay: M.stagger(.045, { startDelay: .6 }) });
  M.animate('.hint', { opacity: [0, 1] }, { duration: .4, delay: 1.1 });
  }
  let begun = false; M.inView(app, () => { if (!begun) { begun = true; setTimeout(() => { if (!app.matches(':hover,:focus-within')) play(); }, 1700); } }, { amount: .4 });
})();

/* Clicks */
(() => {
  const w = $('#want'), set = () => { const n = +w.value; $('#wantOut').textContent = n; $('#aloneN').textContent = n; go($('#aloneBar'), { scaleX: n / 75 }, spring); go($('#withBar'), { scaleX: 3 / 75 }, spring); };
  w.oninput = set; set();
  if (enter) { $('#aloneN').textContent = 3; M.animate('#aloneBar', { scaleX: 3 / 75 }, { duration: 0 }); }
  if (enter) M.inView('#clicks', () => { const n = +w.value; M.animate(3, n, { duration: 1.1, ease: 'easeOut', onUpdate: v => { if (document.activeElement !== w) $('#aloneN').textContent = Math.round(v); } }); M.animate('#aloneBar', { scaleX: [3 / 75, n / 75] }, { duration: 1.1, ease: 'easeOut' }); }, { amount: .5 });
})();

/* Filters */
(() => {
  const steps = [0, 100, 250, 500, 1000, 2000, 4000, 6500, 8000], out = $('#results');
  const start = () => ({ dead: false, old: false, res: [], codec: [], lo: 0, hi: 8, seed: 0, kws: [] });
  let st = start(), mode = 'block', saved = 0;
  const presets = [['4K only', { res: ['2160p'], dead: true }], ['Small and healthy', { hi: 4, seed: 50 }], ['Newest versions', { old: true, dead: true }]];
  const rows = D.map(d => { const n = el(`<div class="res"><span>${d.name}</span><span class="r mute">${size(d.mb)}</span><span class="r up" title="Seeders">${d.se}</span></div>`); out.append(n); return n; });
  const none = el('<p class="none" hidden>Every torrent is hidden. Loosen a filter to see some again.</p>'); out.append(none);
  const cells = D.map(() => { const i = document.createElement('i'); $('#fCells').append(i); return i; });
  const test = k => { const m = k.match(/^\/(.+)\/$/); if (m) { const re = new RegExp(m[1], 'i'); return n => re.test(n); } return n => n.toLowerCase().includes(k.toLowerCase()); };
  const pass = d => { const need = st.kws.filter(k => k.need); return !(st.dead && !d.se && !d.le) && !(st.old && d.old) && (!st.res.length || st.res.includes(d.res)) && (!st.codec.length || st.codec.includes(d.codec)) && d.mb >= steps[st.lo] && (st.hi === 8 || d.mb <= steps[st.hi]) && d.se >= st.seed && !st.kws.some(k => !k.need && k.t(d.name)) && (!need.length || need.some(k => k.t(d.name))); };
  const eq = p => JSON.stringify({ ...st, kws: st.kws.map(k => k.w + !!k.need) }) === JSON.stringify({ ...start(), ...p, kws: (p.kws || []).map(k => k.w + !!k.need) });
  const drawPresets = () => { const b = $('#presets'); b.innerHTML = ''; presets.forEach(([n, p]) => { const c = el(`<button type="button" class="chip" aria-pressed="${eq(p)}">${n}</button>`); c.onclick = () => { st = eq(p) ? start() : { ...start(), ...structuredClone({ ...p, kws: [] }), kws: [...(p.kws || [])] }; sync(); }; b.append(c); }); const add = el('<button type="button" class="chip">Save current</button>'); add.onclick = () => { if (presets.some(([, p]) => eq(p)) || eq({})) return note('Change a filter first, then save it as a preset.'); presets.push([`My preset ${++saved}`, { ...st, res: [...st.res], codec: [...st.codec], kws: [...st.kws] }]); draw(); go($$('.chip', b).at(-2), { scale: [.6, 1] }, spring); }; b.append(add); };
  const note = (m, bad) => { $('#kwNote').textContent = m; $('#kwNote').classList.toggle('bad', !!bad); $('#kw').classList.toggle('bad', !!bad); };
  const draw = () => {
    const vis = D.map(pass), n = vis.filter(Boolean).length;
    if (rows.some((r, i) => r.hidden === vis[i])) flip(out, () => { rows.forEach((r, i) => r.hidden = !vis[i]); none.hidden = n > 0; });
    num($('#fCount'), n); cells.forEach((c, i) => go(c, { opacity: vis[i] ? 1 : .18, scaleY: vis[i] ? 1 : .5 }, spring));
    $('#sizeOut').textContent = (st.lo ? size(steps[st.lo]) : 'any') + ' to ' + (st.hi === 8 ? 'any' : size(steps[st.hi])); $('#seedOut').textContent = st.seed;
    const bar = $('#size i'); bar.style.left = st.lo / 8 * 100 + '%'; bar.style.right = 100 - st.hi / 8 * 100 + '%';
    const kb = $('#kws'); kb.innerHTML = ''; st.kws.forEach(k => { const c = el(`<button type="button" class="chip" aria-label="Remove ${esc(k.w)}">${k.need ? 'Require' : 'Block'} ${esc(k.w)} <small>${D.filter(d => k.t(d.name)).length} match</small><span aria-hidden="true">&times;</span></button>`); c.onclick = () => { st.kws = st.kws.filter(x => x !== k); draw(); $('#kw').focus({ preventScroll: true }); }; kb.append(c); });
    drawPresets();
  };
  const [lo, hi] = $$('#size input');
  const sync = () => { $('#fDead').checked = st.dead; $('#fOld').checked = st.old; $('#fSeed').value = st.seed; lo.value = st.lo; hi.value = st.hi; $$('[data-set]').forEach(g => $$('button', g).forEach(b => press(b, st[g.dataset.set].includes(b.textContent)))); draw(); };
  $('#fDead').onchange = e => { st.dead = e.target.checked; draw(); }; $('#fOld').onchange = e => { st.old = e.target.checked; draw(); }; $('#fSeed').oninput = e => { st.seed = +e.target.value; draw(); };
  lo.oninput = () => { st.lo = Math.min(+lo.value, st.hi - 1); lo.value = st.lo; draw(); }; hi.oninput = () => { st.hi = Math.max(+hi.value, st.lo + 1); hi.value = st.hi; draw(); };
  $$('[data-set]').forEach(g => $$('button', g).forEach(b => b.onclick = () => { const a = st[g.dataset.set], v = b.textContent; st[g.dataset.set] = a.includes(v) ? a.filter(x => x !== v) : [...a, v]; sync(); go(b, { scale: [.9, 1] }, spring); }));
  seg($('#kwForm .seg'), b => mode = b.dataset.kw);
  const hint = $('#kwNote').textContent;
  $('#kw').oninput = e => { const v = e.target.value.trim(); if (!v) return note(hint); try { note(`Matches ${D.filter(d => test(v)(d.name)).length} of 16`); } catch { note('That regular expression isn’t finished.', 1); } };
  $('#kwForm').onsubmit = e => { e.preventDefault(); const w = $('#kw').value.trim(); if (!w) return $('#kw').focus(); let t; try { t = test(w); } catch { return note('That regular expression isn’t valid, so it wasn’t added.', 1); } st.kws = [...st.kws.filter(k => k.w !== w), { w, need: mode === 'need', t }]; $('#kw').value = ''; note(hint); draw(); go($('#kws').lastElementChild, { scale: [.7, 1] }, spring); };
  $('#fReset').onclick = () => { st = start(); note(hint); sync(); };
  sync();
})();

/* Send */
(() => {
  const box = $('#send'), wires = $('#wires'), hosts = [['Home NAS', 'qBittorrent', ['/media/films', '/media/new', '/downloads'], 1], ['Seedbox', 'Transmission', ['/data/films', '/data/seed'], 1], ['Laptop', 'Deluge', ['Downloads', 'Films'], 0]]
    .map(([n, t, p, on]) => { const h = el(`<div class="host"><label><span><b>${n}</b><small>${t}</small></span><input type="checkbox" class="sw"${on ? ' checked' : ''} aria-label="Send to ${n}"></label><div class="ft"><select aria-label="Save path on ${n}">${p.map(x => `<option>${x}</option>`).join('')}</select><span class="mute"><b class="cnt" style="display:inline;color:var(--ink)">0</b> torrents</span></div><div class="track"><i></i></div></div>`); $('#hosts').append(h); return { n: h, name: n, cb: $('input', h), have: new Set() }; });
  const picks = [0, 2, 5, 13].map(i => { const l = el(`<label><input type="checkbox" checked>${D[i].name.replace(/^\[.+?\] /, '')}</label>`); $('#stack').append(l); return { n: l, cb: $('input', l), i }; });
  const paths = hosts.map(() => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); wires.append(p); return p; });
  const route = () => { const b = box.getBoundingClientRect(), a = $('.stack', box).getBoundingClientRect(), tall = innerWidth <= 760; hosts.forEach((h, i) => { const r = h.n.getBoundingClientRect();
    if (tall) { const x0 = a.left - b.left + a.width * (.3 + i * .2), y0 = a.bottom - b.top + 4, y1 = r.top - b.top, x1 = i ? 8 : x0; paths[i].setAttribute('d', i ? `M${x0} ${y0} C${x0} ${y0 + 34} ${x1} ${y0 + 14} ${x1} ${y0 + 54} L${x1} ${y1 + 20} L${r.left - b.left} ${y1 + 20}` : `M${x0} ${y0} L${x0} ${y1}`); }
    else { const x0 = a.right - b.left + 6, y0 = a.top - b.top + a.height / 2, x1 = r.left - b.left, y1 = r.top - b.top + r.height / 2, m = (x0 + x1) / 2; paths[i].setAttribute('d', `M${x0} ${y0} C${m} ${y0} ${m} ${y1} ${x1} ${y1}`); } }); };
  const goBtn = $('#sendGo'), noteEl = $('#sendNote');
  const paint = () => { const t = picks.filter(p => p.cb.checked).length, c = hosts.filter(h => h.cb.checked); hosts.forEach((h, i) => { h.n.classList.toggle('on', h.cb.checked); paths[i].classList.toggle('on', h.cb.checked); }); goBtn.disabled = !t || !c.length; goBtn.textContent = !t ? 'Pick a torrent' : !c.length ? 'Pick a client' : `Send ${t} torrent${s(t)} to ${c.length} client${s(c.length)}`; };
  [...picks, ...hosts].forEach(x => x.cb.onchange = () => { paint(); noteEl.textContent = ''; });
  goBtn.onclick = async () => {
    const t = picks.filter(p => p.cb.checked), c = hosts.filter(h => h.cb.checked); goBtn.disabled = true; noteEl.textContent = 'Sending'; let dup = 0, sent = 0;
    await Promise.all(c.flatMap(h => t.map(async (p, k) => {
      if (!calm) { const path = paths[hosts.indexOf(h)], len = path.getTotalLength(), dot = el('<i class="packet"></i>'); dot.style.opacity = 0; box.append(dot); await wait(k * 130);
        await M.animate(0, len, { duration: .85, ease: [.5, 0, .3, 1], onUpdate: v => { const q = path.getPointAtLength(v); dot.style.opacity = 1; dot.style.transform = `translate(${q.x}px,${q.y}px)`; } }); dot.remove(); M.animate(h.n, { scale: [1.015, 1] }, spring); }
      if (h.have.has(p.i)) dup++; else { h.have.add(p.i); sent++; } $('.cnt', h.n).textContent = h.have.size;
    })));
    c.forEach(h => go($('.track i', h.n), { scaleX: [0, 1] }, { duration: 1.6, ease: 'easeInOut' }));
    noteEl.textContent = sent ? `Sent to ${c.map(h => `${h.name}, ${$('select', h.n).value}`).join(' and ')}.` : 'Those clients already have these torrents.'; paint();
  };
  paint(); route(); new ResizeObserver(route).observe(box);
})();

/* Monitoring */
(() => {
  const list = $('#monList'), n = $('#monN'), btn = $('#monGo'), pool = [['One Piece S21E1071 1080p HEVC', 'Uploader: OpenReel'], ['Dandadan S02E01 1080p HEVC', 'Keyword: Dandadan'], ['Suzume v2 2160p AV1', 'Search: 2160p AV1'], ['Chainsaw Man S01E12 1080p HEVC', 'Uploader: OpenReel'], ['Frieren S01E28 v2 1080p AV1', 'Keyword: Frieren']]; let i = 0;
  const empty = el('<p class="none">You’re all caught up. Press Check now to look again.</p>'); list.append(empty);
  const count = () => { const c = $$('.it', list).filter(x => !x._out).length; n.textContent = c; empty.hidden = c > 0; go(n, { scale: [1.4, 1] }, spring); };
  const add = () => { const [t, w] = pool[i++ % pool.length]; const it = el(`<div class="it"><div><p>${t}</p><small>${w}, just now</small></div><button class="b">Send</button><button class="b" aria-label="Dismiss ${t}">Dismiss</button></div>`), [a, b] = $$('button', it);
    a.onclick = () => { a.textContent = 'Sent'; a.disabled = true; }; b.onclick = () => { flip(list, () => { it.remove(); empty.hidden = !!$$('.it', list).filter(x => !x._out).length; }); count(); };
    flip(list, () => { empty.hidden = true; list.prepend(it); $$('.it', list).filter(x => !x._out).slice(4).forEach(x => x.remove()); }); count(); };
  btn.onclick = async () => { btn.disabled = true; btn.textContent = 'Checking'; await wait(calm ? 0 : 600); add(); btn.disabled = false; btn.textContent = 'Check now'; };
  add(); add(); if (!calm) M.inView('#mon', () => { setTimeout(add, 700); }, { amount: .6 });
})();

/* Client status */
(() => {
  const list = $('#statList'); let seen = calm;
  const it = [['Your Name v2 2160p HEVC', 'Home NAS', 34, 2.1], ['Dandadan S01E07 1080p', 'Home NAS', 100, 0], ['Frieren S01E28 1080p AV1', 'Seedbox', 61, 1.3], ['Jujutsu Kaisen S02E17 1080p', 'Seedbox', 8, 3.2]].map(([t, h, p, v]) => { const n = el(`<div class="it"><div><p>${t}</p><small>${h}</small></div><button class="badge"></button></div>`); list.append(n); const o = { b: $('button', n), t, p, v, off: false }; o.b.onclick = () => { o.off = !o.off; draw(o); go(o.b, { scale: [.92, 1] }, spring); }; return o; });
  const draw = o => { const done = o.p >= 100; o.b.textContent = o.off ? 'Paused' : done ? 'Seeding' : `Downloading ${Math.floor(o.p)}%`; o.b.setAttribute('aria-label', `${o.t}: ${o.b.textContent}. ${o.off ? 'Resume' : 'Pause'}`); o.b.style.setProperty('--p', o.p + '%'); o.b.style.setProperty('--c', o.off ? 'var(--mute)' : done ? 'var(--ok)' : 'var(--ac)'); };
  it.forEach(draw); if (M) M.inView('#stat', () => { seen = true; return () => { seen = false; }; });
  setInterval(() => { if (seen && !document.hidden) it.forEach(o => { if (!o.off && o.p < 100) { o.p = Math.min(100, o.p + o.v); draw(o); } }); }, 700);
})();

/* Highlights */
(() => {
  const rows = [2, 5, 7, 10, 11, 13].map(i => { const n = el(`<div class="hrow"><span>${D[i].name}</span></div>`); $('#hlList').append(n); return { n, t: D[i].name }; }), kw = $('#hlKw');
  const draw = () => { const v = kw.value.trim(), m = v.match(/^\/(.+)\/$/); let f = () => false; kw.classList.remove('bad'); if (v) try { const re = m && new RegExp(m[1], 'i'); f = t => re ? re.test(t) : t.toLowerCase().includes(v.toLowerCase()); } catch { kw.classList.add('bad'); } rows.forEach(r => r.n.classList.toggle('hit', f(r.t))); };
  ['#e0a030', '#3f83f0', '#2fa564', '#d9569a', '#8a63e6'].forEach((c, i) => { const b = el(`<button style="--c:${c}" aria-label="${['Amber', 'Blue', 'Green', 'Pink', 'Violet'][i]}" aria-pressed="${!i}"></button>`); b.onclick = () => { $$('#hlCol button').forEach(x => press(x, x === b)); $('#hlList').style.setProperty('--hc', c); go(b, { scale: [.8, 1] }, spring); }; $('#hlCol').append(b); if (!i) $('#hlList').style.setProperty('--hc', c); });
  kw.oninput = draw; draw();
})();

/* Keyboard */
(() => {
  const box = $('#keyList'), rows = [3, 6, 11, 14].map(i => { const n = el(`<div class="hrow"><span>${D[i].name.replace(/^\[.+?\] /, '')}</span></div>`); box.append(n); return n; }); let c = 0;
  const show = (n, t) => { $('.pill', n)?.remove(); const p = el(`<em class="pill ok">${t}</em>`); n.append(p); go(p, { opacity: [0, 1], x: [10, 0] }, spring); setTimeout(() => p.remove(), 1500); };
  const keys = { j: ['Next', () => c = Math.min(3, c + 1)], k: ['Previous', () => c = Math.max(0, c - 1)], x: ['Select', () => rows[c].classList.toggle('sel')], c: ['Copy', () => show(rows[c], 'Copied')], s: ['Send', () => show(rows[c], 'Sent')], d: ['Save', () => show(rows[c], 'Saved')] };
  const hit = k => { keys[k][1](); rows.forEach((r, i) => r.classList.toggle('cur', i === c)); const b = $(`#keyPad [data-k=${k}] kbd`); b.classList.add('hit'); go(b, { y: [0, 3, 0] }, { duration: .18 }); setTimeout(() => b.classList.remove('hit'), 160); };
  for (const k in keys) { const b = el(`<button data-k="${k}"><kbd>${k.toUpperCase()}</kbd>${keys[k][0]}</button>`); b.onclick = () => hit(k); $('#keyPad').append(b); }
  box.onkeydown = e => { const k = e.key.toLowerCase(); if (keys[k] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); hit(k); } }; rows.forEach((r, i) => r.onclick = () => { c = i; rows.forEach((x, j) => x.classList.toggle('cur', j === c)); }); rows[0].classList.add('cur');
})();

/* Quick Search */
(() => {
  const T = { 'Frieren': 'Sousou no Frieren', 'Attack on Titan': 'Shingeki no Kyojin', 'Demon Slayer': 'Kimetsu no Yaiba', 'Your Name': 'Kimi no Na wa' }, opt = ['Alternate titles', '1080p', 'HEVC', 'Dual Audio']; let t = 'Frieren', on = new Set(['Alternate titles', '1080p']);
  const draw = () => { const o = $('#qsOut'), p = on.has(opt[0]) ? [['op', '('], ['', `"${t}"`], ['op', '|'], ['alt', `"${T[t]}"`], ['op', ')']] : [['', `"${t}"`]]; opt.slice(1).forEach(x => { if (on.has(x)) p.push(['', x === 'Dual Audio' ? '"Dual Audio"' : x]); }); o.innerHTML = p.map(([c, x]) => `<span class="${c}">${x}</span>`).join(' '); if (!calm) M.animate($$('span', o), { opacity: [0, 1], y: [8, 0] }, { duration: .22, delay: M.stagger(.035) }); };
  Object.keys(T).forEach(x => { const b = el(`<button class="chip" aria-pressed="${x === t}">${x}</button>`); b.onclick = () => { t = x; $$('#qsT button').forEach(y => press(y, y === b)); draw(); }; $('#qsT').append(b); });
  opt.forEach(x => { const b = el(`<button class="chip" aria-pressed="${on.has(x)}">${x}</button>`); b.onclick = () => { on.has(x) ? on.delete(x) : on.add(x); press(b, on.has(x)); draw(); }; $('#qsO').append(b); });
  draw();
})();

/* Same vibe */
(() => {
  const list = $('#vibeList'), items = [['To Your Eternity', 'Same genres', .95, .5, 0], ['Mushishi', 'Similar tags', .3, .96, 0], ['Hunter x Hunter', 'Same studio', .45, .3, 1], ['Overlord', 'A bit of each', .6, .55, 1]].map(([t, w, ...v]) => { const n = el(`<div class="it"><div><p>${t}</p><small>${w}</small></div><b class="sc">0</b></div>`); list.append(n); return { n, v }; });
  const [a, b] = $$('#mix input'), bars = $$('#mixBar i');
  const draw = () => { const x = +a.value, y = +b.value, w = [x, y - x, 100 - y]; bars.forEach((n, i) => n.style.flex = `${w[i]} 0 0px`); $('#mixLab').innerHTML = ['Genres', 'Tags', 'Studio'].map((l, i) => `<span style="--c:var(--${['ac', 'vio', 'warn'][i]})">${l} ${w[i]}%</span>`).join('');
    items.forEach(o => { o.s = Math.round(o.v.reduce((q, v, i) => q + v * w[i], 0)); $('.sc', o.n).textContent = o.s + '%'; }); const ord = [...items].sort((p, q) => q.s - p.s).map(o => o.n); if (ord.some((n, i) => list.children[i] !== n)) flip(list, () => list.prepend(...ord)); };
  a.oninput = () => { if (+a.value > +b.value) a.value = b.value; draw(); }; b.oninput = () => { if (+b.value < +a.value) b.value = a.value; draw(); }; draw();
})();

/* Torrent page tabs */
(() => {
  const kv = o => `<dl class="kv">${Object.entries(o).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const sky = ['#26334f,#7b6f9c 60%,#e2a67e', '#143a3a,#3d8074 55%,#cfe0a8', '#3a2030,#a04c4c 55%,#f0b36b', '#1c2b45,#4a78a8 60%,#dfe9ee'];
  const T = [
    ['AnimeTosho', `<p>Screenshots, file info, attachments and comments, without leaving Nyaa.</p><div class="shots">${sky.map(c => `<i style="background:linear-gradient(${c})"></i>`).join('')}</div>${kv({ Subtitles: 'English, German, Spanish', Attachments: '4 fonts, 1 chapter file' })}`],
    ['nekoBT', kv({ Audio: 'Japanese, English', Subtitles: 'English, German, Spanish, French, Japanese', Source: 'Blu-ray', Group: 'OpenReel' })],
    ['Tsukihime', kv({ Video: 'HEVC, 10-bit, 3840 by 2160', 'Frame rate': '24 fps', Audio: 'AC-3, 5.1 channels', Duration: '1 h 46 min' })],
    ['ameNZB', `<p>If the release is also on Usenet, its NZB details show here. This tab needs a free API key.</p>${kv({ Name: 'Your Name v2 2160p HEVC', Size: '6.2 GiB' })}`],
    ['Similar', `<p>Related titles, recommendations and shows with the same vibe. Nothing is fetched until you open this tab.</p>${kv({ Related: 'Sequels, prequels, spin-offs and films', Recommended: 'From MyAnimeList and AniList, or TMDB', 'Same vibe': 'Shared genres, tags and studio' })}`],
    ['Files', `<p>The file list, with counts for each folder. 9 files in total.</p><div class="tree"><button aria-expanded="false"><span>Film</span><span>2 files</span></button><div hidden><p><span>Your Name v2.mkv</span><span>6.0 GiB</span></p><p><span>Trailer.mkv</span><span>84 MiB</span></p></div><button aria-expanded="false"><span>Extras</span><span>3 files</span></button><div hidden><p><span>Making of.mkv</span><span>96 MiB</span></p><p><span>Concept art.zip</span><span>18 MiB</span></p><p><span>Score.flac</span><span>22 MiB</span></p></div><button aria-expanded="false"><span>Subtitles</span><span>4 files</span></button><div hidden><p><span>English.srt</span><span>9 KiB</span></p><p><span>German.srt</span><span>9 KiB</span></p><p><span>Spanish.srt</span><span>9 KiB</span></p><p><span>French.srt</span><span>9 KiB</span></p></div></div>`]
  ];
  const bar = $('#tpTabs'), body = $('#tpBody'), tabs = T.map(([n], i) => { const b = el(`<button role="tab" id="tt${i}" aria-controls="tpBody">${n}</button>`); bar.append(b); return b; }), move = glide(bar); body.setAttribute('role', 'tabpanel'); let at = 0;
  const pick = (i, jump) => { const dir = Math.sign(i - at) || 1; at = i; tabs.forEach((b, j) => { b.setAttribute('aria-selected', i === j); b.tabIndex = i === j ? 0 : -1; }); body.setAttribute('aria-labelledby', 'tt' + i); move(tabs[i], jump); body.innerHTML = T[i][1]; if (!jump) { const b = tabs[i]; bar.scrollTo?.({ left: b.offsetLeft - 40, behavior: calm ? 'auto' : 'smooth' }); go([...body.children], { opacity: [0, 1], x: [dir * 26, 0] }, calm ? {} : { ...spring, delay: M.stagger(.05) }); }
    $$('.tree button', body).forEach(b => b.onclick = () => fold(b, b.nextElementSibling)); };
  const fold = async (b, d) => { const open = d.hidden; b.setAttribute('aria-expanded', open); if (open) { d.hidden = false; await go(d, { height: [0, d.scrollHeight + 'px'] }, { duration: .22 }); d.style.height = ''; } else { await go(d, { height: [d.offsetHeight + 'px', '0px'] }, { duration: .18 }); d.hidden = true; d.style.height = ''; } };
  tabs.forEach((b, i) => { b.onclick = () => pick(i); b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); const j = (i + d + T.length) % T.length; pick(j); tabs[j].focus(); } }; });
  pick(0, true); document.fonts?.ready.then(() => move(tabs[at], true)); addEventListener('resize', () => move(tabs[at], true));
  const say = toaster($('#tpToast')); $$('.cp').forEach(b => b.onclick = () => say(b.dataset.copy + ' copied (demo)'));
})();

/* Comparison */
(() => {
  const R = [
    ['List', 'Get several magnets', 'One at a time', 'Any selection, or everything on the page'], ['List', 'Save .torrent files', 'One at a time', 'Any selection, as one ZIP if you like'], ['List', 'See more results', 'Page by page', 'Show more and Auto-load, in place'], ['List', 'Sort what’s loaded', 'Starts again from page one', 'Sorts every page you’ve loaded so far'], ['List', 'Spot good releases', 'Colors for trusted and remake', 'Your own keyword colors, plus SeaDex picks'], ['List', 'Use the keyboard', 'Browser basics', '16 shortcuts, all changeable'],
    ['Search', 'Narrow the results', 'Search terms, one category, trusted or no remakes', 'Keywords, regex, resolution, codec, group, size, seeders, date and more'], ['Search', 'Skip old versions', 'Everything is listed', 'v1s, REPACKs and re-uploads hidden or marked'], ['Search', 'Search other titles', 'Look them up and type them in', 'Quick Search fills them in'], ['Search', 'Repeat a search', 'Bookmark the page', 'Named presets for searches and filters'], ['Search', 'Follow new uploads', 'An RSS feed in another app', 'Monitors in a sidebar on the site'],
    ['Clients', 'Add to a client', 'Open the magnet link on this device', 'Send to clients on any machine, several at once'], ['Clients', 'Choose where it’s saved', 'In the client, afterwards', 'Path, category and tags before you send'], ['Clients', 'Check progress', 'Open the client', 'Live status on each row, with pause and resume'],
    ['Pages', 'Preview a release', 'Whatever the uploader wrote', 'Screenshots, file info, languages and MediaInfo'], ['Pages', 'Find what’s next', 'Search for it yourself', 'Related, recommended and same-vibe titles'], ['Pages', 'Remember what you grabbed', 'Not recorded', 'An optional History, searchable and private']
  ];
  const body = $('#cmpBody'), rows = R.map(([g, t, a, b]) => { const n = el(`<table><tbody><tr><th scope="row">${t}</th><td>${a}</td><td>${b}</td></tr></tbody></table>`).querySelector('tr'); n.dataset.g = g; body.append(n); return n; });
  const box = $('#cmpSeg'); ['Everything', 'List', 'Search', 'Clients', 'Pages'].forEach((g, i) => box.append(el(`<button data-g="${g}"${i ? '' : ' class="on"'}>${g === 'Pages' ? 'Torrent pages' : g}</button>`)));
  seg(box, b => { rows.forEach(r => r.hidden = b.dataset.g !== 'Everything' && r.dataset.g !== b.dataset.g); const v = rows.filter(r => !r.hidden); if (!calm) M.animate(v, { opacity: [0, 1], y: [14, 0] }, { duration: .25, delay: M.stagger(.03) }); });
})();

/* Privacy */
(() => {
  const F = [['Torrent page tabs and SeaDex', 1, ['AnimeTosho', 'SeaDex', 'nekoBT', 'Tsukihime', 'ameNZB']], ['Quick Search and Similar', 0, ['Tenrai', 'AniList', 'TheXEM', 'animeapi.my.id', 'TMDB, if you add a key']], ['Torrent client', 1, ['The client addresses you add']], ['Cloud Sync', 0, ['Your own WebDAV server']]], list = $('#prvList');
  const mk = (t, w) => el(`<div class="it"><span>${t}</span><small>${w}</small></div>`); list.append(mk('The Nyaa site you’re on', 'Always'));
  F.forEach(([n, on, sites]) => { const its = sites.map(x => { const i = mk(x, n); i.hidden = !on; list.append(i); return i; }), l = el(`<label class="line">${n}<input type="checkbox" class="sw"${on ? ' checked' : ''}></label>`); $('input', l).onchange = e => flip(list, () => its.forEach(i => i.hidden = !e.target.checked)); $('#prvOpts').append(l); });
})();

/* All features */
(() => {
  const F = [['Batch actions', 'Copy, download or send the selection, or everything visible.'], ['ZIP downloads', 'Bundle a batch of .torrent files into one archive.'], ['Keyword Select', 'Tick every torrent on the page that matches a word.'], ['Show more', 'Load the next page under the current one.'], ['Auto-load', 'Keep loading until enough torrents are visible, up to 1,000.'], ['In-place sorting', 'Sort loaded torrents by size, date, seeders or downloads.'], ['Live match counts', 'See how many torrents each filter keyword matches.'], ['Category filter', 'Tick several categories at once.'], ['Upload date filter', 'From the last 24 hours to a custom range.'], ['Filter presets', 'Save, rename and reorder your filter combinations.'], ['Hide what you’ve seen', 'Filter out torrents already in your History.'], ['History', 'An optional log of visits, copies, downloads and sends.'], ['Search presets', 'Keep the Quick Search forms you use most.'], ['Mute monitors', 'From an hour to forever.'], ['Automatic sending', 'New matches go straight to a client you choose.'], ['Save path history', 'Pick from paths you’ve used on each client.'], ['Categories and tags', 'Manage and sync them with qBittorrent.'], ['Labels', 'For Transmission 4.0 and newer, and Deluge’s Label plugin.'], ['Sequential download', 'Set it per send or as a default in qBittorrent.'], ['Rename on send', 'Use the Nyaa title as the name in qBittorrent.'], ['Hover previews', 'See screenshots by hovering over a torrent.'], ['Hide comments', 'Keep torrent pages to the point.'], ['Click to copy', 'Click a title or info hash to copy it.'], ['File counts', 'Totals for the torrent and for each folder.'], ['Back to top', 'A button for long, auto-loaded lists.'], ['Export and import', 'Move your settings with one file.'], ['Cloud Sync', 'Keep browsers in step through your own WebDAV storage.'], ['Settings search', 'Find any option by name or description.']];
  const list = $('#allList'), it = F.map(([a, b]) => { const n = el(`<div><dt></dt><dd></dd></div>`); list.append(n); return { n, a, b }; });
  const mark = (t, q) => { const i = q ? t.toLowerCase().indexOf(q) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
  const draw = () => { const q = $('#allQ').value.trim().toLowerCase(); let c = 0; const f = () => { it.forEach(o => { const ok = (o.a + ' ' + o.b).toLowerCase().includes(q); o.n.hidden = !ok; c += ok; $('dt', o.n).innerHTML = mark(o.a, q); $('dd', o.n).innerHTML = mark(o.b, q); }); $('#allNone').hidden = c > 0; }; $('dt', it[0].n).innerHTML ? flip(list, f) : f(); num($('#allN'), c); };
  $('#allQ').oninput = draw; draw();
})();

/* Install from source */
(() => {
  const repo = '<a href="https://github.com/Arad119/Nyaa-Enhancer">repository</a>', S = { c: [`Download or clone the ${repo}`, ['chrome://extensions/'], 'Turn on Developer mode', 'Choose Load unpacked and select <code>src/chrome</code>'], f: [`Download or clone the ${repo}`, ['about:debugging#/runtime/this-firefox'], 'Choose Load Temporary Add-on', 'Select any file in <code>src/firefox</code>. Firefox removes it when it restarts'] }, ol = $('#srcSteps');
  const draw = k => { ol.innerHTML = S[k].map(x => Array.isArray(x) ? `<li><span>Open <code>${x[0]}</code></span><button class="b" data-c="${x[0]}">Copy address</button></li>` : `<li><span>${x}</span></li>`).join(''); const b = $('.b', ol); b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.c); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy it'; } setTimeout(() => b.textContent = 'Copy address', 1800); }; };
  if (mine === 'firefox') { $$('#srcSeg button').forEach(b => b.classList.toggle('on', b.dataset.src === 'f')); }
  seg($('#srcSeg'), b => { draw(b.dataset.src); go([...ol.children], { opacity: [0, 1], x: [18, 0] }, calm ? {} : { ...spring, delay: M.stagger(.05) }); }); draw(mine === 'firefox' ? 'f' : 'c');
})();

/* Questions open and close smoothly */
$$('details').forEach(d => { const body = $('div', d); $('summary', d).onclick = e => { if (calm) return; e.preventDefault(); d._a?.stop(); if (!d.open || d.classList.contains('closing')) { d.classList.remove('closing'); const h = d.open ? body.offsetHeight : 0; d.open = true; body.style.height = ''; const to = body.scrollHeight; d._a = M.animate(body, { height: [h + 'px', to + 'px'] }, { duration: .25, ease: 'easeOut' }); d._a.then(() => { if (!d.classList.contains('closing')) body.style.height = ''; }); } else { d.classList.add('closing'); d._a = M.animate(body, { height: [body.offsetHeight + 'px', '0px'] }, { duration: .2, ease: 'easeOut' }); d._a.then(() => { if (d.classList.contains('closing')) { d.open = false; d.classList.remove('closing'); body.style.height = ''; } }); } }; });

/* Demo windows and cards settle into place the first time they're seen */
if (enter) {
  $$('#filters .win, #clients .win, #pages .win, .bento .card, .stores a, .final').forEach(n => { n.style.opacity = 0; M.inView(n, () => { const col = n.matches('.card, .stores a') ? [...n.parentElement.children].filter(c => c.offsetTop === n.offsetTop).indexOf(n) : 0; M.animate(n, { opacity: [0, 1], y: [44, 0], scale: [.975, 1] }, { ...soft, delay: col * .08 }).then(() => { n.style.transform = ''; }); }, { margin: '0px 0px -8% 0px' }); });
  $$('#cmpBody tr').forEach(r => { r.style.opacity = 0; });
  M.inView('.cmp', () => { M.animate('#cmpBody tr:not([hidden])', { opacity: [0, 1], y: [12, 0] }, { duration: .3, delay: M.stagger(.035) }); }, { margin: '0px 0px -15% 0px' });
}

/* Everything is built: go to the linked section, then show the page */
if (enter && location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
root.classList.remove('intro');
})();
