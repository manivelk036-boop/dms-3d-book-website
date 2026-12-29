/* Showcase build only. Answers every payment and admin request inside the browser:
   nothing is sent anywhere, passwords are ignored, and study-material edits last until the tab closes. */
(function () {
  var KEY = 'dmsShowcaseMaterials', realFetch = window.fetch.bind(window);
  function read() { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function write(list) { sessionStorage.setItem(KEY, JSON.stringify(list)); }
  function answer(q) {
    var list = read();
    switch (q.action) {
      case 'getPayment': return { name: 'Showcase only: payments are simulated', upi: '', qr: '' };
      case 'login': return { ok: true, token: 'simulated' };
      case 'verify': case 'logout': case 'deletePayment': return { ok: true };
      case 'setPayment': return { ok: false, error: 'Simulated showcase: nothing was uploaded' };
      case 'list': return { ok: true, materials: list };
      case 'create': write([Object.assign({ id: 'demo-' + Date.now(), createdAt: new Date().toISOString() }, q.material)].concat(list)); return { ok: true };
      case 'update': write(list.map(function (m) { return m.id === q.id ? Object.assign({}, m, q.material) : m; })); return { ok: true };
      case 'delete': write(list.filter(function (m) { return m.id !== q.id; })); return { ok: true };
    }
    return { ok: false, error: 'Not available in the showcase' };
  }
  window.fetch = function (input, init) {
    var url = new URL((input && input.url) || String(input), location.href);
    if (url.hostname !== 'script.google.com') return realFetch(input, init);
    var q = {}; url.searchParams.forEach(function (v, k) { q[k] = v; });
    try { Object.assign(q, JSON.parse((init && init.body) || '{}')); } catch (e) { /* not JSON */ }
    return Promise.resolve(new Response(JSON.stringify(answer(q)), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
})();
