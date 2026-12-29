/* DMS book. Home is the cover; every other section is a chapter laid out into pages that fit the screen.
   Pages are ordinary DOM. During a turn, inert copies cut into hinged strips bend in CSS 3D (no WebGL).
   If anything here fails, "book-on" is removed and the page is a normal document again. */
(function () {
  'use strict';
  const root = document.documentElement;
  if (!root.classList.contains('book-on')) return;
  const $ = (s, c) => (c || document).querySelector(s), $$ = (s, c) => Array.from((c || document).querySelectorAll(s));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
  const el = (cls, parent, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; if (parent) parent.append(e); return e; };
  const weak = matchMedia('(pointer: coarse)').matches || innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;

  const main = $('main'), home = $('#home'), status = $('#book-status');
  const btnPrev = $('#book-prev'), btnHome = $('#book-home'), btnNext = $('#book-next');
  let bed, box, spread = false, cur = { c: 0, p: 0 }, busy = false, queued = null, drag = null, filter = 'all';

  /* ---------- chapters ---------- */
  const chapters = [{ id: 'home', title: 'Home', pages: [home], flow: null }].concat($$('.chapter').map((s) => ({
    id: s.id, title: s.dataset.title, src: s.dataset.src, source: s, pages: [], flow: s.dataset.src ? null : readFlow(s),
  })));
  const byId = (id) => chapters.findIndex((c) => c.id === id);

  function readFlow(section) {
    return $$('[data-flow]', section).map((e) => (e.dataset.flow === 'grid'
      ? { grid: e, items: Array.from(e.children), fresh: 'new' in e.dataset, whole: 'whole' in e.dataset }
      : { block: e, fresh: 'new' in e.dataset }));
  }

  /* Posters, Payment and Policies keep a single source: their own files. */
  const importers = {
    posters(doc) {
      const flow = [], head = el('section-header section-header-center');
      head.append(doc.querySelector('.poster-hero .section-kicker'), retag(doc.querySelector('.poster-hero h1'), 'h2'), doc.querySelector('.poster-hero .section-subtitle'));
      head.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
      const vids = Array.from(doc.querySelectorAll('.promo-video-card')).filter((c) => !c.querySelector('.promo-video-card'));
      vids.forEach((v) => { v.removeAttribute('style'); const m = v.querySelector('video'); m.preload = 'none'; /* asked for when its page opens */ });
      const label = el('subsection-label', null, 'h3'); label.textContent = doc.querySelector('.promo-video-wrap .section-kicker').textContent;
      label.dataset.keep = '';
      const chips = doc.querySelector('.poster-filters');
      chips.addEventListener('click', (e) => {
        const b = e.target.closest('[data-filter]'); if (!b || busy) return;
        filter = b.dataset.filter; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        relayout(byId('posters'), chips); b.focus({ preventScroll: true });
      });
      const cards = Array.from(doc.querySelectorAll('.poster-card'));
      cards.forEach((c) => c.querySelector('[data-full]').addEventListener('click', () => openPoster(c)));
      flow.push({ block: head }, { block: chips }, { grid: el('poster-pages'), items: cards, use: (c) => filter === 'all' || c.dataset.kind === filter },
        { block: doc.querySelector('.poster-note') }, { block: label, fresh: true }, { grid: el('video-grid'), items: vids });
      const cta = doc.querySelector('.poster-cta'); cta.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
      flow.push({ block: cta });
      return flow;
    },
    payment(doc) {
      const w = doc.querySelector('.pay-wrap'), head = el('section-header section-header-center');
      head.append(w.querySelector('.section-kicker'), retag(w.querySelector('h1'), 'h2'));
      return [{ block: head }, { block: w.querySelector('.pay-card') }];
    },
    policies(doc) {
      const w = doc.querySelector('.policy-wrap'), head = el('section-header section-header-center');
      head.append(w.querySelector('.section-kicker'), retag(w.querySelector('h1'), 'h2'), w.querySelector('.section-subtitle'));
      head.querySelectorAll('[style]').forEach((e) => e.removeAttribute('style'));
      return [{ block: head }].concat(Array.from(w.querySelectorAll('.policy-card')).map((c) => ({ block: c, split: true })));
    },
  };
  function retag(e, tag) { const n = document.createElement(tag); n.className = e.className; n.append(...e.childNodes); return n; }

  function load(c) {
    const ch = chapters[c];
    if (ch.flow || !ch.src) return Promise.resolve(); // Home has no file of its own
    return ch.loading || (ch.loading = fetch(ch.src).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
      ch.flow = importers[ch.id](document.adoptNode(new DOMParser().parseFromString(t, 'text/html').documentElement));
    }).catch(() => { // offline or missing: offer the plain page
      const p = el('centre load-fail', null, 'p'); p.innerHTML = '<a class="btn btn-primary"></a>'; p.firstChild.href = ch.src + '?plain'; p.firstChild.textContent = 'Open ' + ch.title; p.firstChild.dataset.plain = '1';
      ch.flow = [{ block: p }]; ch.failed = true;
    }).then(() => { pack(c); }));
  }

  /* ---------- pagination: fill each page until it would overflow ---------- */
  function newPage(ch) {
    const page = el('page', bed, 'article'), inner = el('page-in', page), body = el('page-body', inner), folio = el('folio', inner);
    page.setAttribute('role', 'group'); page.dataset.chapter = ch.id; folio.innerHTML = '<span></span><span></span>'; folio.setAttribute('aria-hidden', 'true');
    page.body = body; page.classList.add('is-packing'); ch.pages.push(page); return page;
  }
  const over = (b) => b.scrollHeight > b.clientHeight + 1;

  function pack(c) {
    const ch = chapters[c]; if (!ch.flow || c === 0) return;
    const old = ch.pages; ch.pages = [];
    let page = newPage(ch);
    const fresh = () => { if (page.body.childElementCount) page = newPage(ch); };
    ch.flow.forEach((f) => {
      if (f.fresh) fresh();
      if (f.block) {
        page.body.append(f.block);
        if (!over(page.body)) return;
        f.block.remove(); fresh(); page.body.append(f.block);
        if (over(page.body) && f.split) { f.block.remove(); splitCard(f.block); }
        return;
      }
      let grid = null;
      const open = () => { grid = f.grid.cloneNode(false); grid.removeAttribute('id'); page.body.append(grid); };
      if (f.whole) {
        const before = page, label = page.body.lastElementChild, keep = label && 'keep' in label.dataset && label;
        open(); grid.append(...f.items); if (!over(page.body)) return;
        if (page.body.childElementCount > 1) {
          page = newPage(ch); if (keep) page.body.append(keep); page.body.append(grid); if (!over(page.body)) return;
          grid.remove(); if (keep) before.body.append(keep); page.remove(); ch.pages.pop(); page = before;
        }
        grid.remove(); grid = null;
      }
      f.items.forEach((it) => {
        it.remove(); if (f.use && !f.use(it)) return;
        if (!grid) open();
        grid.append(it);
        if (!over(page.body)) return;
        it.remove(); if (!grid.childElementCount) grid.remove();
        const label = page.body.lastElementChild; // a heading never stays behind on its own
        fresh(); if (label && 'keep' in label.dataset && label.parentNode !== page.body) page.body.append(label);
        open(); grid.append(it);
      });
    });
    // a long policy is continued on the next page, broken between sentences or table rows
    function splitCard(card) {
      const name = card.querySelector('h2'); let part, host, key;
      const start = (more) => { part = card.cloneNode(false); part.append(name.cloneNode(true)); if (more) part.firstChild.append(' (continued)'); page.body.append(part); host = key = null; };
      const put = (src, bit) => {
        if (key !== src) { key = src; host = src.cloneNode(false); part.append(host); }
        host.append(bit); if (!over(page.body)) return true;
        bit.remove(); if (!host.childNodes.length) host.remove(); return false;
      };
      start(false);
      Array.from(card.children).filter((n) => n !== name).forEach((n) => {
        const bits = n.tagName === 'TABLE' ? Array.from(n.rows).map((r) => r.cloneNode(true))
          : n.childElementCount ? Array.from(n.cloneNode(true).childNodes)
            : n.textContent.match(/[^.;]+[.;]*\s*/g).map((t) => document.createTextNode(t));
        bits.forEach((b) => { if (put(n, b)) return; if (part.childElementCount > 1) { page = newPage(ch); start(true); } if (!put(n, b)) { if (key !== n) { host = n.cloneNode(false); key = n; } if (!host.isConnected) part.append(host); host.append(b); } });
      });
    }
    if (spread && ch.pages.length % 2) { const b = newPage(ch); b.classList.add('is-blank'); b.body.innerHTML = '<img src="assets/dms-logo.svg" alt="" width="495" height="100">'; b.setAttribute('aria-hidden', 'true'); }
    ch.pages.forEach((p, i) => {
      p.classList.toggle('is-long', over(p.body)); if (over(p.body)) p.body.tabIndex = 0; // very large text only: that page may scroll inside
      p.classList.remove('is-packing'); p.hidden = true;
      p.classList.toggle('is-left', spread && !(i % 2)); p.classList.toggle('is-right', spread && i % 2 === 1);
      p.setAttribute('aria-label', ch.title + ', page ' + (i + 1) + ' of ' + ch.pages.length);
      const s = p.querySelectorAll('.folio span'); s[0].textContent = ch.title; s[1].textContent = i + 1 + ' / ' + ch.pages.length;
    });
    old.forEach((p) => p.remove());
  }

  function measure() {
    const w = main.clientWidth, h = main.clientHeight; spread = w >= 1000 && w / h > 1.25;
    const pad = w < 600 ? 8 : 18, bw = Math.min(w - pad * 2, spread ? 1360 : 780), bh = Math.min(h - (w < 600 ? 12 : 22), spread ? 900 : 1000);
    box = { x: Math.round((w - bw) / 2), y: Math.round((h - bh) / 2), w: Math.floor(bw / 2) * 2, h: Math.round(bh), mw: w, mh: h };
    Object.assign(bed.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
    bed.classList.toggle('is-spread', spread);
  }
  function relayout(only, keep) {
    const ch = chapters[cur.c], page = ch.pages[cur.p], mark = keep || (cur.c && page && page.body.querySelector('.page-body > :not(div), .page-body > div > *, .page-body > div'));
    const ratio = ch.pages.length > 1 ? cur.p / ch.pages.length : 0;
    if (only === undefined) { measure(); chapters.forEach((_, i) => pack(i)); } else pack(only);
    if (cur.c) {
      let p = mark ? ch.pages.findIndex((x) => x.contains(mark)) : -1; if (p < 0) p = Math.floor(ratio * ch.pages.length);
      cur.p = norm(cur.c, p);
    }
    show();
  }
  const norm = (c, p) => { p = clamp(p, 0, Math.max(0, chapters[c].pages.length - 1)); return spread && c ? p - (p % 2) : p; };
  const stepSize = () => (spread ? 2 : 1);

  /* ---------- the live view ---------- */
  const viewPages = (v) => (v.c === 0 ? [home] : chapters[v.c].pages.slice(v.p, v.p + stepSize()));
  function show() {
    const on = viewPages(cur);
    home.classList.toggle('is-away', cur.c !== 0); home.classList.remove('is-prep');
    bed.classList.toggle('is-off', cur.c === 0); // kept in layout so pages can still be measured
    chapters.forEach((ch, i) => { if (i) ch.pages.forEach((p) => { const v = on.includes(p); if (!v && !p.hidden) $$('video', p).forEach((m) => m.pause()); p.hidden = !v; if (v) $$('video', p).forEach((m) => { m.preload = 'metadata'; }); }); });
    root.classList.toggle('at-home', cur.c === 0);
    const ch = chapters[cur.c], last = Math.min(cur.p + stepSize(), ch.pages.length);
    $$('.nav-link').forEach((a) => { const t = target(a), here = !!t && t.c === cur.c; a.classList.toggle('is-active', here); if (here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    btnPrev.disabled = cur.c === 0; btnNext.disabled = !nextOf(cur, 1);
    if (cur.c === 0) btnHome.setAttribute('aria-current', 'page'); else btnHome.removeAttribute('aria-current');
    status.textContent = cur.c ? ch.title + ', page ' + (cur.p + 1) + (last > cur.p + 1 ? ' and ' + last : '') + ' of ' + ch.pages.length : 'Home';
    document.title = (cur.c ? ch.title + ' | ' : '') + baseTitle;
    warm(cur);
    if (cur.c === 0) dispatchEvent(new Event('dms:home'));
  }
  const baseTitle = document.title;

  function nextOf(v, dir) {
    const p = v.p + dir * (v.c ? stepSize() : 1), ch = chapters[v.c];
    if (p >= 0 && p < ch.pages.length) return { c: v.c, p };
    const c = v.c + dir; if (c < 0 || c >= chapters.length) return null;
    return { c, p: dir > 0 ? 0 : -1 };
  }
  /* load neighbours' chapters and pictures before they are needed */
  function warm(v) {
    [1, -1].forEach((d) => { const n = nextOf(v, d); if (!n || !n.c) return; load(n.c).then(() => eager(fix(n))); });
    eager(v);
  }
  const fix = (v) => ({ c: v.c, p: norm(v.c, v.p < 0 ? 1e9 : v.p) });
  const eager = (v) => viewPages(v).flatMap((p) => $$('img', p).filter((i) => i.getAttribute('src')).map((i) => { i.loading = 'eager'; return i; }));
  const pictures = (v) => Promise.race([Promise.all(eager(v).map((i) => i.decode().catch(() => {}))), wait(250)]);

  /* ---------- inert copies ---------- */
  function ghost(src) {
    const g = src.cloneNode(true), from = $$('canvas,input,textarea', src), to = $$('canvas,input,textarea', g);
    from.forEach((f, i) => { if (f.tagName !== 'CANVAS') { to[i].value = f.value; return; } const shot = src === home && window.DMSHero && window.DMSHero.snapshot && root.classList.contains('gl-on') && window.DMSHero.snapshot(); if (shot) { shot.className = f.className; to[i].replaceWith(shot); } });
    $$('video', g).forEach((v) => { const i = new Image(); i.src = v.poster; i.className = 'video-still'; v.replaceWith(i); });
    [g, ...$$('[id]', g)].forEach((e) => e.removeAttribute('id'));
    $$('script', g).forEach((s) => s.remove());
    $$('img', g).forEach((i) => { i.loading = 'eager'; i.decoding = 'sync'; });
    g.hidden = false; g.classList.remove('is-away', 'is-prep', 'is-left', 'is-right'); g.classList.add('ghost');
    return g;
  }
  /* one side of a view: which element, how wide it is laid out, and which part is visible */
  function side(v, right, r) {
    if (v.c === 0) return { e: home, w: r.w, off: spread && right ? r.w / 2 : 0 };
    if (v.leaf) return { e: v.leaf[spread ? +right : 0], w: spread ? r.w / 2 : r.w, off: 0 };
    return { e: viewPages(v)[spread ? +right : 0], w: spread ? r.w / 2 : r.w, off: 0 };
  }
  function fill(parent, s, h, from) {
    const slice = el('slice', parent); slice.style.width = s.w + 'px'; slice.style.height = h + 'px'; slice.style.left = -(s.off + from) + 'px'; slice.append(ghost(s.e)); return slice;
  }

  /* ---------- page curl: strips hinged edge to edge, each bending a little further ---------- */
  function makeTurn(A, B, r) {
    const T = el('turner', main); T.setAttribute('aria-hidden', 'true'); T.inert = true;
    Object.assign(T.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    const lw = spread ? r.w / 2 : r.w, x0 = r.w - lw, n = weak ? 7 : 11, sw = lw / n;
    const put = (v, right, x) => { const d = el('still', T); d.style.left = x + 'px'; d.style.width = lw + 'px'; fill(d, side(v, right, r), r.h, 0); const s = el('cast', d); s.classList.add(right ? 'cast-r' : 'cast-l'); return s; };
    const castL = spread ? put(A, false, 0) : null, castR = put(B, true, x0);
    const leaf = el('leaf', T); leaf.style.left = x0 + 'px'; leaf.style.width = lw + 'px';
    const strips = [], gilt = []; let up = leaf;
    const front = side(A, true, r), back = spread ? side(B, false, r) : null;
    for (let i = 0; i < n; i++) {
      const s = el('strip', up); s.style.width = sw + 'px'; s.style.left = (i ? sw : 0) + 'px';
      const f = el('sf', s), b = el('sf sf-back', s); f.style.width = b.style.width = sw + (i < n - 1 ? 0.8 : 0) + 'px'; b.style.transformOrigin = sw / 2 + 'px 50%';
      fill(f, front, r.h, i * sw); if (back) fill(b, back, r.h, lw - (i + 1) * sw); else b.classList.add('paper');
      const lay = (p) => ({ a: el('dk dk-a', p), b: el('dk dk-b', p), g: el('gl gl-a', p), h: el('gl gl-b', p) });
      strips.push({ s, f: lay(f), b: lay(b) }); up = s;
      if (i === n - 1) gilt.push(el('gilt', f), el('gilt gilt-back', b));
    }
    const shineF = (d) => (0.42 * Math.exp(-(((d - 36) / 22) ** 2)) * (d > 0 ? 1 : 0)).toFixed(3), shineB = (d) => (0.45 * Math.exp(-(((d - 134) / 26) ** 2))).toFixed(3);
    const rad = Math.PI / 180, dark = (d) => clamp(0.06 + 0.62 * Math.sin(Math.min(d, 90) * rad) ** 1.6, 0, 0.68), darkB = (d) => clamp(0.62 * Math.sin(clamp(180 - d, 0, 90) * rad) ** 1.4, 0, 0.66);
    return {
      render(t) {
        const bend = Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.75 * 104, at = (u) => clamp(180 * t + bend * (u - 0.45), 0, 180);
        let prev = 0;
        strips.forEach((k, i) => {
          const a = at((i + 0.5) / n), l = at(i / n), h = at((i + 1) / n), z = t <= 0 ? 0 : 1;
          k.s.style.transform = 'rotateY(' + -(a - prev).toFixed(3) + 'deg)'; prev = a;
          k.f.a.style.opacity = (dark(l) * z).toFixed(3); k.f.b.style.opacity = (dark(h) * z).toFixed(3); k.f.g.style.opacity = shineF(l); k.f.h.style.opacity = shineF(h);
          const e = t >= 1 ? 0 : 1; // the back is seen mirrored, so its sides swap
          k.b.a.style.opacity = (darkB(h) * e).toFixed(3); k.b.b.style.opacity = (darkB(l) * e).toFixed(3); k.b.g.style.opacity = shineB(h); k.b.h.style.opacity = shineB(l);
        });
        gilt.forEach((g) => { g.style.opacity = Math.min(1, Math.sin(Math.PI * clamp(t, 0, 1)) * 5).toFixed(3); });
        castR.style.opacity = (0.95 * (1 - t) ** 0.8 * (t > 0 ? 1 : 0)).toFixed(3);
        if (castL) castL.style.opacity = (t > 0.45 && t < 1 ? 0.8 * Math.sin(Math.PI * t) : 0).toFixed(3);
      },
      destroy() { T.remove(); },
    };
  }

  /* ---------- four corners fold to the centre, like closing an envelope ---------- */
  function makeFold(v, r) {
    const F = el('turner folder', main); F.setAttribute('aria-hidden', 'true'); F.inert = true;
    Object.assign(F.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    const pack3 = el('envelope', F), w = r.w, h = r.h;
    const whole = (p) => { if (!spread || v.c === 0) return fill(p, side(v, false, r), h, 0); fill(p, side(v, false, r), h, 0); fill(p, side(v, true, r), h, -w / 2); };
    const mid = el('fold-mid', pack3); whole(mid);
    const flaps = [[1, 1, '0 0,100% 0,0 100%'], [-1, 1, '0 0,100% 0,100% 100%'], [-1, -1, '100% 0,100% 100%,0 100%'], [1, -1, '0 0,100% 100%,0 100%']].map(([sx, sy, clip]) => {
      const e = el('flap', pack3), f = el('flap-front', e), b = el('flap-back', e), qx = sx > 0 ? 0 : w / 2, qy = sy > 0 ? 0 : h / 2;
      Object.assign(e.style, { left: qx + 'px', top: qy + 'px', width: w / 2 + 'px', height: h / 2 + 'px' });
      f.style.clipPath = b.style.clipPath = 'polygon(' + clip + ')';
      const sheet = el('sheet', f); Object.assign(sheet.style, { left: -qx + 'px', top: -qy + 'px', width: w + 'px', height: h + 'px' }); whole(sheet);
      const d = el('dk-all', f), g = el('dk-all', b);
      return { sx, sy, e, f, b, d, g, ox: sx > 0 ? 0 : w / 2, oy: sy > 0 ? 0 : h / 2 }; // the page corner, inside this quarter
    });
    const seal = el('seal', pack3, 'img'); seal.src = 'assets/dms-logo.svg'; seal.alt = '';
    return {
      render(p) {
        flaps.forEach((k, i) => {
          const a = Math.PI * clamp(p * 1.18 - i * 0.06, 0, 1), s = (1 - Math.cos(a)) / 2, dx = k.sx * s * w / 2, dy = k.sy * s * h / 2, dz = Math.sin(a) * Math.min(w, h) * 0.3 + i * 0.6 * s;
          // affine map that keeps the fold line still and carries the corner by (dx, dy, dz)
          const ax = -2 * k.sx / w, ay = -2 * k.sy / h, c = 1 - ax * k.ox - ay * k.oy;
          k.e.style.transform = 'matrix3d(' + [1 + dx * ax, dy * ax, dz * ax, 0, dx * ay, 1 + dy * ay, dz * ay, 0, 0, 0, 1, 0, dx * c, dy * c, dz * c, 1].map((n) => n.toFixed(6)).join() + ')';
          const turned = a > Math.PI / 2; k.f.style.visibility = turned ? 'hidden' : 'visible'; k.b.style.visibility = turned ? 'visible' : 'hidden';
          k.d.style.opacity = (0.75 * Math.sin(a)).toFixed(3); k.g.style.opacity = (0.6 * Math.sin(a) + 0.05 * i).toFixed(3);
        });
        mid.style.visibility = p > 0.985 ? 'hidden' : 'visible'; // fully covered now
        const q = clamp((p - 0.8) / 0.2, 0, 1); seal.style.opacity = q.toFixed(3); seal.style.transform = 'translate(-50%,-50%) translateZ(8px) scale(' + (1.5 - 0.5 * q).toFixed(3) + ')';
      },
      leave(t) { pack3.style.transform = 'translateZ(' + (120 * Math.sin(Math.PI * t)).toFixed(1) + 'px) scale(' + (1 - 0.84 * t).toFixed(4) + ') rotate(' + (t * 45).toFixed(1) + 'deg)'; pack3.style.opacity = clamp((1 - t) * 2.2, 0, 1).toFixed(3); },
      destroy() { F.remove(); },
    };
  }

  function chapterLeaves(title, forward) {
    const plain = el('page leaf-page'), name = el('page leaf-page');
    plain.innerHTML = '<div class="page-in"><img src="assets/dms-logo.svg" alt=""></div>';
    name.innerHTML = '<div class="page-in"><img src="assets/dms-logo.svg" alt=""><strong></strong></div>'; $('strong', name).textContent = title;
    return !spread ? [name] : forward ? [plain, name] : [name, plain];
  }

  const run = (ms, fn, ease) => new Promise((done) => {
    let t0 = 0; const cap = setTimeout(end, ms * 4 + 400); let over_ = false; // cap: background tabs never strand a turn
    function end() { if (over_) return; over_ = true; clearTimeout(cap); fn(1); done(); }
    (function f(now) { if (over_) return; if (now) { t0 = t0 || now; const t = Math.min(1, (now - t0) / ms); if (t >= 1) return end(); fn(ease(t)); } requestAnimationFrame(f); })();
  });
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), out = (t) => 1 - (1 - t) ** 3, soft = (t) => t * t * (3 - 2 * t);
  const rectOf = (v) => (v.c === 0 ? { x: 0, y: 0, w: box.mw, h: box.mh } : { x: box.x, y: box.y, w: box.w, h: box.h });
  const after = (a, b) => a.c > b.c || (a.c === b.c && a.p > b.p);
  const hideLive = (on) => root.classList.toggle('is-turning', on);

  /* ---------- navigation ---------- */
  async function go(want, o) {
    o = o || {};
    if (busy || drag) { if (o.menu) queued = [want, o]; return; }
    if (want.c !== cur.c || want.p !== cur.p) {
      busy = true; root.setAttribute('data-busy', '');
      try {
        await load(want.c);
        const to = o.has ? { c: want.c, p: norm(want.c, chapters[want.c].pages.findIndex((p) => p.contains(document.getElementById(o.has)))) } : fix(want);
        if (to.c !== cur.c || to.p !== cur.p) {
          const from = cur, fwd = after(to, from), big = o.menu || !from.c || !to.c;
          if (!calm.matches && !o.instant) { try { await animate(from, to, fwd, big); } catch (e) { $$('.turner').forEach((t) => t.remove()); } }
          cur = to; show(); hideLive(false); $$('.turner').forEach((t) => t.remove());
          if (calm.matches && !o.instant) { main.classList.remove('fade'); void main.offsetWidth; main.classList.add('fade'); }
          if (!o.silent) record(from.c !== to.c);
        }
      } finally { busy = false; root.removeAttribute('data-busy'); hideLive(false); }
    }
    if (o.focus) { const f = o.has ? document.getElementById(o.has) : cur.c ? viewPages(cur)[0].querySelector('h2,h3') : $('h1', home); if (f) { if (!f.matches('a,button,input')) f.tabIndex = -1; f.focus({ preventScroll: true }); } }
    if (o.then) o.then();
    if (queued) { const q = queued; queued = null; go(q[0], q[1]); }
  }

  async function animate(from, to, fwd, big) {
    await pictures(to);
    if (from.c === 0 || to.c === 0) { // the 3D hero must be laid out before its picture can be taken
      if (to.c === 0) { home.classList.add('is-prep'); home.classList.remove('is-away'); await frame(); await frame(); }
    }
    if (!big) {
      const T = makeTurn(fwd ? from : to, fwd ? to : from, rectOf(from)); T.render(fwd ? 0 : 1); hideLive(true);
      await run(weak ? 640 : 760, (t) => T.render(fwd ? t : 1 - t), inOut); return;
    }
    const title = { c: -1, p: 0, leaf: chapterLeaves(chapters[to.c].title, fwd) }, r = rectOf(to);
    const T = makeTurn(fwd ? title : to, fwd ? to : title, r); T.render(fwd ? 0 : 1);
    const F = makeFold(from, rectOf(from)); F.render(0); hideLive(true);
    await frame();
    await run(weak ? 560 : 640, F.render, soft);
    await Promise.all([run(420, F.leave, soft).then(F.destroy), wait(170).then(() => run(weak ? 720 : 860, (t) => T.render(fwd ? t : 1 - t), inOut))]);
  }

  const hashOf = (v) => (v.c ? '#' + chapters[v.c].id + (v.p ? '/' + (v.p + 1) : '') : location.pathname + location.search);
  function record(push) { try { history[push ? 'pushState' : 'replaceState']({ dms: 1 }, '', hashOf(cur)); } catch (e) {} }
  function parse(hash) {
    const m = /^#([\w-]+)(?:\/(\d+))?$/.exec(hash || ''); if (!m) return { c: 0, p: 0 };
    const c = byId(m[1]); return c < 0 ? { c: m[1] === 'materials' ? byId('services') : 0, p: 0 } : { c, p: c ? Math.max(0, (m[2] || 1) - 1) : 0 };
  }
  /* in-site links open chapters; new-tab clicks and outside links behave normally */
  function target(a) {
    if (a.target === '_blank' || a.dataset.plain || a.origin !== location.origin) return null;
    const file = a.pathname.split('/').pop().replace(/\.html$/, ''), dir = (p) => p.slice(0, p.lastIndexOf('/') + 1);
    if (dir(a.pathname) !== dir(location.pathname)) return null;
    if (file === '' || file === 'index') return a.hash ? parse(a.hash) : { c: 0, p: 0 };
    const c = chapters.findIndex((x) => x.src === file + '.html'); return c > 0 && !chapters[c].failed ? { c, p: 0 } : null;
  }
  const forward = () => { const n = nextOf(cur, 1); if (n) go(n); }, backward = () => { const n = nextOf(cur, -1); if (n) go(n); }, toHome = (o) => go({ c: 0, p: 0 }, Object.assign({ menu: true }, o));

  function bind() {
    btnNext.addEventListener('click', forward); btnPrev.addEventListener('click', backward); btnHome.addEventListener('click', () => toHome());
    // bound to each card: Safari does not deliver taps on plain text to a page-wide listener
    $$('.svc').forEach((c) => [$('.svc-front', c), $('.svc-back', c)].forEach((f) => f.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const on = c.classList.toggle('is-open'); $('.svc-front', c).setAttribute('aria-expanded', String(on)); $('.svc-back', c).inert = !on;
    })));
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = target(a); if (!t) return;
      e.preventDefault();
      const s = a.dataset.service, has = a.dataset.to;
      go(t, { menu: true, focus: true, has, then: s && (() => { const m = $('#contact-message'); if (m && !m.value) m.value = 'I am interested in: ' + s; }) });
    });
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || $('dialog[open]') || e.target.closest('input,textarea,select,video,[contenteditable]')) return;
      const k = { ArrowRight: forward, PageDown: forward, ArrowLeft: backward, PageUp: backward, Home: () => toHome({ focus: true }) }[e.key];
      if (k) { e.preventDefault(); k(); }
    });
    addEventListener('popstate', () => { const t = parse(location.hash); if (busy) queued = [t, { silent: true, menu: true }]; else go(t, { silent: true, menu: t.c !== cur.c }); });
    bindSwipe();
    let timer = 0, seen = main.clientWidth + 'x' + main.clientHeight;
    const resized = () => { clearTimeout(timer); timer = setTimeout(() => {
      const now = main.clientWidth + 'x' + main.clientHeight; if (now === seen) return;
      if (busy || drag) return resized();
      const a = document.activeElement; if (a && a.matches('input,textarea') && main.clientWidth === box.mw) return; // on-screen keyboard
      seen = now; relayout();
    }, 160); };
    addEventListener('resize', resized); document.addEventListener('focusout', resized);
  }

  /* ---------- swipe: the page follows the finger; small, vertical, slow, edge or two-finger moves do nothing ---------- */
  function bindSwipe() {
    let s = null;
    const stop = () => { if (!s) return; const d = s; s = null; if (d.turn) release(d, false); };
    main.addEventListener('touchstart', (e) => {
      if (e.touches.length > 1) return stop();
      const t = e.touches[0], x = t.clientX;
      if (busy || drag || x < 22 || x > innerWidth - 22 || e.target.closest('input,textarea,select,video,.poster-lightbox') || (window.visualViewport && visualViewport.scale > 1.15)) return;
      s = { x, y: t.clientY, dx: 0, t0: e.timeStamp, lx: x, lt: e.timeStamp, v: 0, axis: '' };
    }, { passive: true });
    main.addEventListener('touchmove', (e) => {
      if (!s) return; const t = e.touches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (!s.axis) { if (Math.hypot(dx, dy) < 14) return; if (Math.abs(dx) < Math.abs(dy) * 1.7) { s = null; return; } s.axis = 'x'; }
      const dt = Math.max(1, e.timeStamp - s.lt); s.v = s.v * 0.5 + ((t.clientX - s.lx) / dt) * 0.5; s.lx = t.clientX; s.lt = e.timeStamp; s.dx = dx;
      if (!s.turn && !s.dead && Math.abs(dx) > 26) begin(s);
      if (s.turn) { const p = clamp((Math.abs(dx) - 26) / (box.w * 0.85), 0, 1) * (Math.sign(dx) === s.sign ? 1 : 0); s.at = s.sign < 0 ? p : 1 - p; s.turn.render(s.at); }
    }, { passive: true });
    main.addEventListener('touchend', () => {
      if (!s) return; const d = s; s = null; if (!d.axis) return;
      const far = Math.abs(d.dx), quick = Math.abs(d.v) > 0.35 && Math.sign(d.v) === Math.sign(d.dx), yes = far > Math.min(150, box.w * 0.33) || (far > 55 && quick);
      if (d.turn) release(d, yes && Math.sign(d.dx) === d.sign); else if (yes) (d.dx < 0 ? forward : backward)();
    }, { passive: true });
    main.addEventListener('touchcancel', stop, { passive: true });

    function begin(d) {
      const n = nextOf(cur, d.dx < 0 ? 1 : -1); d.dead = true;
      if (!n || calm.matches || cur.c === 0 || n.c === 0 || !chapters[n.c].flow || !chapters[n.c].pages.length) return; // cover turns run on release
      d.to = fix(n); d.sign = d.dx < 0 ? -1 : 1; eager(d.to);
      d.turn = d.sign < 0 ? makeTurn(cur, d.to, rectOf(cur)) : makeTurn(d.to, cur, rectOf(cur)); d.at = d.sign < 0 ? 0 : 1; d.turn.render(d.at); drag = d; hideLive(true);
    }
    async function release(d, yes) {
      const a = d.at, b = (d.sign < 0) === yes ? 1 : 0;
      await run(Math.max(140, 520 * Math.abs(b - a)), (t) => d.turn.render(a + (b - a) * t), out);
      const from = cur; if (yes) cur = d.to; show(); hideLive(false); d.turn.destroy(); drag = null; if (yes) record(from.c !== cur.c);
      if (queued) { const q = queued; queued = null; go(q[0], q[1]); }
    }
  }

  /* ---------- poster full view ---------- */
  let dialog;
  function openPoster(card) {
    if (!dialog) {
      dialog = el('poster-lightbox', document.body, 'dialog'); dialog.id = 'poster-lightbox'; dialog.setAttribute('aria-label', 'Poster full view');
      dialog.innerHTML = '<button type="button" class="poster-close" id="poster-close" aria-label="Close full view">&times;</button><img alt=""><div class="poster-caption"></div>';
      dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('.poster-close')) dialog.close(); });
    }
    const b = card.querySelector('[data-full]'), i = $('img', dialog); i.src = b.dataset.full; i.alt = b.getAttribute('aria-label') || 'Poster full view';
    $('.poster-caption', dialog).replaceChildren(...Array.from(card.querySelector('.poster-body').children).map((n) => n.cloneNode(true)));
    dialog.showModal();
  }

  /* ---------- start ---------- */
  try {
    bed = el('bed', main);
    $$('.svc-back').forEach((b) => { b.inert = true; });
    measure(); chapters.forEach((_, i) => pack(i)); bind();
    const first = parse(location.hash), begin = () => { show(); root.classList.add('book-ready'); };
    begin(); if (first.c) { busy = false; go(first, { instant: true, silent: true }); }
    // page breaks depend on the typeface, which can arrive late: lay out again each time fonts finish loading
    let fontTimer = 0;
    const refit = () => { clearTimeout(fontTimer); fontTimer = setTimeout(() => { const a = document.activeElement; if (busy || drag || (a && a.matches('input,textarea'))) return refit(); relayout(); }, 60); };
    if (document.fonts) { document.fonts.ready.then(refit); if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', refit); }
    // the QR and UPI details arrive from the server, so Payment asks only when it is first opened
    const pay = chapters[byId('payment')], paid = pay && (() => { if (window.DMSPayment && !pay.failed) { requestAnimationFrame(() => window.DMSPayment(() => { const again = () => (busy || drag ? setTimeout(again, 300) : relayout(byId('payment'))); again(); })); } });
    const watch = new MutationObserver(() => { if (cur.c === byId('payment') && $('#pay-card')) { watch.disconnect(); paid(); } }); watch.observe(status, { childList: true });
    addEventListener('load', () => { show(); const idle = window.requestIdleCallback || ((f) => setTimeout(f, 900)); idle(() => ['posters', 'payment', 'policies'].forEach((id) => load(byId(id)))); });
    window.DMSBook = { go: (id, p) => go({ c: byId(id), p: p || 0 }), state: () => ({ chapter: chapters[cur.c].id, page: cur.p, pages: chapters[cur.c].pages.length, spread, busy: busy || !!drag }), chapters: () => chapters.map((c) => [c.id, c.pages.length, c.pages.filter((p) => p.classList && p.classList.contains('is-long')).length]) };
  } catch (e) {
    root.classList.remove('book-on'); console.error(e);
    location.replace('/?plain' + location.hash); // sections may already have been moved into pages: load a clean, normal document
  }
})();
