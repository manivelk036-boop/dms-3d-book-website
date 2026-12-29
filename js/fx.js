/* DMS motion layer: pointer bursts, trails, magnetic buttons, tilt, scroll scenes, hero loader.
   Listeners are passive and never cancel taps, typing or scrolling. */
(function () {
  'use strict';
  const root = document.documentElement;
  const $ = (s, c) => (c || document).querySelector(s), $$ = (s, c) => Array.from((c || document).querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = coarse || innerWidth < 760;
  const weak = small || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const gsap = window.gsap;
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- aurora + dust (CSS only) ---------- */
  const aurora = document.createElement('div');
  aurora.className = 'aurora'; aurora.setAttribute('aria-hidden', 'true');
  aurora.innerHTML = '<i></i><i></i>' + (weak ? '' : '<i></i>') + '<b></b>' + (weak ? '' : '<b></b>');
  document.body.prepend(aurora);

  /* ---------- 2D cluster bursts and trail ---------- */
  const fx = reduced ? null : (function () {
    const cv = document.createElement('canvas'); cv.className = 'fx-canvas'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    const c = cv.getContext('2d');
    if (!c) return null;
    let W, H, q = weak ? 0.55 : 1, raf = 0, last = 0, slow = 0, dirty = false;
    let sparks = [], rings = [], bombs = [], trail = [];
    function size() { const d = Math.min(devicePixelRatio || 1, weak ? 1.25 : 1.75); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); }
    size(); addEventListener('resize', size);
    // pre-rendered glow, far cheaper than shadowBlur
    const glow = document.createElement('canvas'); glow.width = glow.height = 64;
    const g = glow.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,244,210,1)'); gr.addColorStop(0.18, 'rgba(255,190,80,.85)'); gr.addColorStop(0.5, 'rgba(255,90,15,.25)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);

    function spray(x, y, n, speed, life) {
      for (let i = 0; i < n && sparks.length < 460; i++) {
        const a = Math.random() * 6.283, s = speed * Math.pow(Math.random(), 0.6);
        sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.12, t: 0, d: life * rnd(0.5, 1.2), r: rnd(1, 2.6), h: Math.random() < 0.35 });
      }
    }
    function burst(x, y, p) {
      spray(x, y, Math.round(34 * p * q), 420 * Math.sqrt(p), 0.7);
      rings.push({ x, y, t: 0, d: 0.55, r: 62 * Math.sqrt(p) }, { x, y, t: -0.08, d: 0.75, r: 104 * Math.sqrt(p) }, { x, y, t: 0, d: 0.28, r: 58 * Math.sqrt(p), core: 1 });
      const n = Math.round(5 * Math.sqrt(p) * (q + 0.3));
      for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(-0.4, 0.4), d = rnd(38, 78) * Math.sqrt(p); bombs.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, t: rnd(0.07, 0.26), p }); }
      wake();
    }
    function frame(now) {
      raf = 0; const raw = now - last, dt = Math.min(raw / 1000, 1 / 24); last = now;
      if (raw > 30 && raw < 200) { if (++slow > 25 && q > 0.3) { q *= 0.7; slow = 0; } } else if (slow) slow--;
      if (dirty) c.clearRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      trail = trail.filter((p) => (p.t += dt) < 0.32);
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b = trail[i]; if (b.cut) continue;
        const f = (1 - b.t / 0.32) * (i / trail.length);
        c.strokeStyle = `rgba(255,120,30,${0.2 * f})`; c.lineWidth = 11 * f; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.strokeStyle = `rgba(255,214,130,${0.6 * f})`; c.lineWidth = 2.2 * f; c.stroke();
      }
      bombs = bombs.filter((b) => { if ((b.t -= dt) > 0) return true; spray(b.x, b.y, Math.round(9 * q) + 2, 150 * Math.sqrt(b.p), 0.45); rings.push({ x: b.x, y: b.y, t: 0, d: 0.32, r: rnd(12, 24) * Math.sqrt(b.p), core: 1 }); return false; });
      rings = rings.filter((r) => {
        r.t += dt; if (r.t < 0) return true; const t = r.t / r.d; if (t >= 1) return false;
        const e = 1 - Math.pow(1 - t, 3), a = Math.pow(1 - t, 1.5);
        if (r.core) { c.globalAlpha = a; const s = r.r * (0.5 + e); c.drawImage(glow, r.x - s, r.y - s, s * 2, s * 2); c.globalAlpha = 1; }
        else { c.strokeStyle = `rgba(255,${Math.round(200 - 110 * t)},${Math.round(100 - 80 * t)},${a * 0.85})`; c.lineWidth = 0.6 + 3 * (1 - t); c.beginPath(); c.arc(r.x, r.y, r.r * e, 0, 6.283); c.stroke(); }
        return true;
      });
      const drag = Math.exp(-4.2 * dt);
      sparks = sparks.filter((s) => {
        s.t += dt; const t = s.t / s.d; if (t >= 1) return false;
        s.vx *= drag; s.vy = s.vy * drag + 300 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
        const a = 1 - t * t;
        if (s.h) { const z = s.r * 5 * (1 - t * 0.6); c.globalAlpha = a; c.drawImage(glow, s.x - z, s.y - z, z * 2, z * 2); c.globalAlpha = 1; }
        else { c.strokeStyle = `rgba(255,${Math.round(225 - 150 * t)},${Math.round(130 - 120 * t)},${a})`; c.lineWidth = s.r * (1 - t * 0.6); c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * 0.035, s.y - s.vy * 0.035); c.stroke(); }
        return true;
      });
      c.globalCompositeOperation = 'source-over';
      dirty = sparks.length + rings.length + bombs.length + trail.length > 0;
      if (dirty) raf = requestAnimationFrame(frame); else c.clearRect(0, 0, W, H);
    }
    function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    let stroke = false;
    return {
      burst,
      trail(x, y) { const p = trail[trail.length - 1]; if (p && Math.hypot(p.x - x, p.y - y) < 4) return; trail.push({ x, y, t: 0, cut: !stroke || !p }); stroke = true; if (trail.length > 22) trail.shift(); wake(); },
      lift() { stroke = false; },
    };
  })();

  /* A burst belongs to a completed tap/click, so a scroll gesture never triggers one. */
  let down = null;
  addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
  addEventListener('pointercancel', () => { down = null; if (fx) fx.lift(); }, { passive: true });
  addEventListener('pointerup', (e) => {
    const d = down; down = null; if (!fx) return; if (e.pointerType !== 'mouse') fx.lift();
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
    const t = e.target; if (t.closest && t.closest('.letter')) return;
    fx.burst(e.clientX, e.clientY, t.closest && t.closest('input,textarea,select,video') ? 0.25 : t.closest && t.closest('a,button,.flip-card,.tilt') ? 1 : 0.7);
  }, { passive: true, capture: true });
  if (fx) {
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') fx.trail(e.clientX, e.clientY); }, { passive: true });
    addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) fx.trail(t.clientX, t.clientY); }, { passive: true });
    addEventListener('touchend', () => fx.lift(), { passive: true });
  }

  /* ---------- magnetic buttons + ripples ---------- */
  if (!reduced) {
    if (!coarse) $$('.btn, .footer-icon-link').forEach((b) => {
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        b.style.setProperty('--mx', clamp((e.clientX - r.left - r.width / 2) * 0.22, -14, 14) + 'px'); b.style.setProperty('--my', clamp((e.clientY - r.top - r.height / 2) * 0.32, -9, 9) + 'px');
      }, { passive: true });
      b.addEventListener('pointerleave', () => { b.style.removeProperty('--mx'); b.style.removeProperty('--my'); });
    });
    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest && e.target.closest('.btn'); if (!b) return;
      const r = b.getBoundingClientRect(), s = document.createElement('span'); s.className = 'ripple';
      s.style.left = e.clientX - r.left + 'px'; s.style.top = e.clientY - r.top + 'px'; b.appendChild(s);
      s.addEventListener('animationend', () => s.remove());
    }, { passive: true });
  }

  /* ---------- tilt + shine ---------- */
  function tilt(el, max) {
    el.classList.add('tilt');
    let off = 0;
    const move = (e) => {
      clearTimeout(off);
      const r = el.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1), y = clamp((e.clientY - r.top) / r.height, 0, 1), st = el.style;
      if (!reduced) { st.setProperty('--ty', (x - 0.5) * 2 * max + 'deg'); st.setProperty('--tx', (0.5 - y) * 2 * max + 'deg'); }
      st.setProperty('--sx', x * 100 + '%'); st.setProperty('--sy', y * 100 + '%'); st.setProperty('--sp', x * 140 - 20 + '%'); st.setProperty('--shine', '1');
    };
    const rest = () => ['--tx', '--ty', '--shine'].forEach((p) => el.style.removeProperty(p));
    el.addEventListener('pointerdown', move, { passive: true });
    el.addEventListener('pointermove', move, { passive: true });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') rest(); else off = setTimeout(rest, 480); });
    el.addEventListener('pointercancel', () => { off = setTimeout(rest, 480); });
  }
  $$('.svc, .pillar-card').forEach((el) => tilt(el, small ? 13 : 10));
  $$('.mission-card, .hero-logo-card, .soc').forEach((el) => tilt(el, 6));

  /* ---------- headline words ---------- */
  function split(el) {
    const words = [];
    (function walk(n) {
      Array.from(n.childNodes).forEach((k) => {
        if (k.nodeType === 1) { if (k.classList.contains('text-gradient')) k.classList.add('is-split'); walk(k); return; }
        if (k.nodeType !== 3 || !k.data.trim()) return;
        const f = document.createDocumentFragment();
        k.data.split(/(\s+)/).forEach((p) => {
          if (!p.trim()) { if (p) f.append(' '); return; }
          const w = document.createElement('span'), i = document.createElement('span'); w.className = 'w'; i.className = 'wi'; i.textContent = p; w.append(i); f.append(w); words.push(i);
        });
        k.replaceWith(f);
      });
    })(el);
    return words;
  }

  const motion = gsap && !reduced, book = root.classList.contains('book-on');
  if (motion && !book) {
    const seen = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; seen.unobserve(e.target);
      gsap.to(e.target._w, { yPercent: 0, rotateX: 0, opacity: 1, duration: 1.05, ease: 'expo.out', stagger: 0.075 });
    }), { rootMargin: '0px 0px -12% 0px' });
    $$('.section-title').forEach((t) => { t._w = split(t); gsap.set(t._w, { yPercent: 115, rotateX: -75, opacity: 0 }); seen.observe(t); });

    // posters / videos / policies: observer-based, so lazy images shifting the layout cannot strand a card
    const cards = $$('.poster-card, .promo-video-card, .policy-card, .pay-card').filter((c) => !c.querySelector('.promo-video-card'));
    if (cards.length) {
      const io = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e, i) => {
        io.unobserve(e.target); gsap.to(e.target, { opacity: 1, y: 0, rotateX: 0, z: 0, duration: 0.95, delay: Math.min(i, 5) * 0.07, ease: 'expo.out', clearProps: 'transform,opacity' });
      }), { rootMargin: '0px 0px -4% 0px' });
      cards.forEach((c) => { if (c.getBoundingClientRect().top > innerHeight * 0.9) { gsap.set(c, { opacity: 0, y: 70, rotateX: -16, z: -120, transformPerspective: 1000 }); io.observe(c); } });
    }
  }

  let hero = null;

  /* ---------- hero entrance copy ---------- */
  const heroTitle = $('.hero-title');
  if (motion && heroTitle) {
    const w = split(heroTitle), rest = $$('.hero-pill, .hero-tagline, .hero-desc, .hero-cta-row');
    gsap.set(w, { yPercent: 115, rotateX: -75 }); gsap.set(rest, { opacity: 0, y: 26 });
    const go = () => { gsap.to(w, { yPercent: 0, rotateX: 0, duration: 1.1, ease: 'expo.out', stagger: 0.07, delay: 0.1 }); gsap.to(rest, { opacity: 1, y: 0, duration: 0.9, ease: 'expo.out', stagger: 0.08, delay: 0.25 }); };
    if (root.classList.contains('intro-on')) addEventListener('dms:intro-done', go, { once: true }); else go();
  }

  const field = $('#float-field'), stage = $('#hero-stage');

  /* ---------- hero letters ---------- */
  const letters = $$('.letter');
  if (letters.length) {
    const home = $('#home');
    letters.forEach((b, i) => {
      b.addEventListener('click', (e) => {
        const r = b.getBoundingClientRect(), kb = e.detail === 0, x = kb ? r.left + r.width / 2 : e.clientX, y = kb ? r.top + r.height / 2 : e.clientY;
        if (hero) hero.explode(i, x, y);
        else if (!reduced) { b.classList.remove('is-hit'); void b.offsetWidth; b.classList.add('is-hit'); }
        if (fx) fx.burst(x, y, hero ? 0.5 : 3);
      });
      b.addEventListener('pointermove', (e) => { if (hero && e.pointerType === 'mouse') { const r = b.getBoundingClientRect(); hero.aim(i, (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); } }, { passive: true });
      b.addEventListener('pointerleave', () => { if (hero) hero.aim(-1); });
    });
    if (!reduced) {
      const par = (x, y) => { if (scrollY > innerHeight) return; const nx = (x / innerWidth) * 2 - 1, ny = 1 - (y / innerHeight) * 2; if (hero) hero.pointer(nx, ny); field.style.setProperty('--px', (-nx).toFixed(3)); field.style.setProperty('--py', ny.toFixed(3)); };
      addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') par(e.clientX, e.clientY); }, { passive: true });
      home.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) par(t.clientX, t.clientY); }, { passive: true });
      home.addEventListener('pointerdown', (e) => par(e.clientX, e.clientY), { passive: true });
    }
    const force = /[?&]webgl=force/.test(location.search), off = /[?&]webgl=off/.test(location.search);
    const saver = navigator.connection && navigator.connection.saveData;
    const fallback = () => { hero = null; root.classList.remove('gl-on'); letters.forEach((b) => b.removeAttribute('style')); };
    const start = () => {
      if (off || (saver && !force) || !window.WebGL2RenderingContext) return;
      import('./hero3d.js').then((m) => {
        const boot = () => { try { hero = m.createHero({ canvas: $('#hero-canvas'), hero: home, stage, buttons: letters, mobile: weak, reduced, force, onReady: () => root.classList.add('gl-on'), onFail: fallback }); window.DMSHero = hero; } catch (err) { fallback(); } };
        if (root.classList.contains('intro-on')) addEventListener('dms:intro-done', boot, { once: true }); else boot();
      }).catch(fallback);
    };
    // opened on another chapter: build the 3D letters the first time Home is shown
    const begin = () => { if (home.clientWidth) start(); else addEventListener('dms:home', start, { once: true }); };
    if (document.readyState === 'complete') begin(); else addEventListener('load', begin);
  }
})();
