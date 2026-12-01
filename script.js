/* ═══════════════════════════════════════
   SIRINE AMRANE — desktop-style personal site
═══════════════════════════════════════ */
(function () {
  'use strict';

  const desktop  = document.getElementById('desktop');
  const winLayer = document.getElementById('windows');
  const isMobile = () => window.matchMedia('(max-width: 720px), (pointer: coarse) and (max-width: 900px)').matches;

  let zTop = 100;
  let cascade = 0;
  const openWins = new Map();

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  /* ─── Clock ─── */
  const clock = document.getElementById('clock');
  function tick() {
    const d = new Date();
    clock.textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) +
      '  ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  tick(); setInterval(tick, 15000);

  /* ─── Windows ─── */
  function focusWin(win) {
    win.style.zIndex = ++zTop;
    winLayer.querySelectorAll('.window').forEach((w) => w.classList.toggle('active', w === win));
  }

  function openWindow(id) {
    if (openWins.has(id)) { focusWin(openWins.get(id)); return; }
    const tpl = document.getElementById('tpl-' + id);
    if (!tpl) return;

    const win = document.createElement('section');
    win.className = 'window';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-label', tpl.dataset.title);
    win.innerHTML =
      '<div class="titlebar"><button class="close-btn" aria-label="Close"></button>' +
      '<span class="title"></span><span class="title-spacer"></span></div>' +
      '<div class="win-body"></div>';
    win.querySelector('.title').textContent = tpl.dataset.title;
    win.querySelector('.win-body').appendChild(tpl.content.cloneNode(true));

    const w = Math.min(+tpl.dataset.w || 480, window.innerWidth - 20);
    win.style.width = w + 'px';
    const baseX = Math.max(10, window.innerWidth / 2 - w / 2 - 60);
    const baseY = Math.max(44, window.innerHeight * 0.12);
    win.style.left = Math.min(baseX + cascade * 28, window.innerWidth - w - 10) + 'px';
    win.style.top  = baseY + cascade * 28 + 'px';
    cascade = (cascade + 1) % 6;

    winLayer.appendChild(win);
    if (id === 'music') { spotifyCtl = null; loadSpotifyApi(); mountSpotify(); }
    // keep the whole window on screen
    const fit = () => {
      const maxTop = window.innerHeight - win.offsetHeight - 12;
      if (win.offsetTop > maxTop) win.style.top = Math.max(40, maxTop) + 'px';
    };
    fit(); setTimeout(fit, 300); setTimeout(fit, 1200);
    openWins.set(id, win);
    focusWin(win);

    win.addEventListener('pointerdown', () => focusWin(win));
    win.querySelector('.close-btn').addEventListener('click', (e) => { e.stopPropagation(); closeWindow(id); });
    makeDraggable(win, win.querySelector('.titlebar'));

    if (id === 'trash') setupTrash(win);
  }

  function closeWindow(id) {
    const win = openWins.get(id);
    if (!win) return;
    openWins.delete(id);
    win.classList.add('closing');
    setTimeout(() => win.remove(), 120);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    let topId = null, topZ = -1;
    openWins.forEach((w, id) => { if (+w.style.zIndex > topZ) { topZ = +w.style.zIndex; topId = id; } });
    if (topId) closeWindow(topId);
  });

  function makeDraggable(win, handle) {
    handle.addEventListener('pointerdown', (e) => {
      if (isMobile() || e.target.closest('.close-btn')) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY;
      const ox = win.offsetLeft, oy = win.offsetTop;
      handle.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const x = Math.min(Math.max(ox + ev.clientX - sx, -win.offsetWidth + 80), window.innerWidth - 80);
        const y = Math.min(Math.max(oy + ev.clientY - sy, 30), window.innerHeight - 30);
        win.style.left = x + 'px'; win.style.top = y + 'px';
      };
      const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
  }

  /* ─── Tabs inside windows ─── */
  winLayer.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    const win = tab.closest('.window');
    win.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t === tab));
    win.querySelectorAll('.tab-pane').forEach((p) => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
  });

  /* ─── Gallery slideshow ─── */
  function showSlide(win, dir) {
    const slides = Array.from(win.querySelectorAll('.slide'));
    if (!slides.length) return;
    let i = slides.findIndex((s) => !s.hidden);
    slides[i].hidden = true;
    i = (i + dir + slides.length) % slides.length;
    slides[i].hidden = false;
    win.querySelector('.slide-count').textContent = (i + 1) + ' / ' + slides.length;
  }
  winLayer.addEventListener('click', (e) => {
    const btn = e.target.closest('.slide-btn');
    if (btn) showSlide(btn.closest('.window'), +btn.dataset.dir);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const win = document.querySelector('.window.active');
    const pane = win && win.querySelector('.slideshow');
    if (pane && !pane.closest('[hidden]')) showSlide(win, e.key === 'ArrowRight' ? 1 : -1);
  });

  /* ─── Record player (Spotify iFrame API) ─── */
  let spotifyApi = null, spotifyCtl = null, pendingUri = null;
  window.onSpotifyIframeApiReady = (api) => { spotifyApi = api; mountSpotify(); };
  function loadSpotifyApi() {
    if (document.getElementById('spotify-api')) return;
    const sc = document.createElement('script');
    sc.id = 'spotify-api'; sc.async = true;
    sc.src = 'https://open.spotify.com/embed/iframe-api/v1';
    document.body.appendChild(sc);
  }
  function mountSpotify() {
    const el = document.getElementById('spotifyEmbed');
    if (!spotifyApi || !el || spotifyCtl) return;
    const first = pendingUri || (document.querySelector('.window .sleeve') || {}).dataset?.uri;
    spotifyApi.createController(el, { uri: first, width: '100%', height: 80 }, (ctl) => {
      spotifyCtl = ctl;
      ctl.addListener('playback_update', (e) => {
        const deck = document.getElementById('deck');
        if (deck) deck.classList.toggle('playing', !e.data.isPaused);
      });
      if (pendingUri) { ctl.loadUri(pendingUri); ctl.play(); pendingUri = null; }
    });
  }
  function putRecord(sleeve) {
    const win = sleeve.closest('.window');
    win.querySelectorAll('.sleeve').forEach((s) => s.classList.toggle('on', s === sleeve));
    const deck = win.querySelector('#deck');
    const rec = win.querySelector('#record');
    deck.classList.remove('playing', 'loaded');
    rec.style.setProperty('--label', getComputedStyle(sleeve).getPropertyValue('--c2') || '#e9c46a');
    win.querySelector('#recordLabel').textContent = sleeve.dataset.title;
    win.querySelector('#nowPlaying').innerHTML = 'now playing: <b></b> — ';
    win.querySelector('#nowPlaying b').textContent = sleeve.dataset.title;
    win.querySelector('#nowPlaying').append(sleeve.dataset.artist);
    requestAnimationFrame(() => deck.classList.add('loaded'));
    if (spotifyCtl) { spotifyCtl.loadUri(sleeve.dataset.uri); spotifyCtl.play(); }
    else { pendingUri = sleeve.dataset.uri; mountSpotify(); }
  }
  winLayer.addEventListener('click', (e) => {
    const sleeve = e.target.closest('.sleeve');
    if (sleeve) { putRecord(sleeve); return; }
    if (e.target.closest('#deckPlay') && spotifyCtl) spotifyCtl.togglePlay();
  });

  /* ─── Desktop icons: click to open, drag to move ─── */
  const icons = Array.from(desktop.querySelectorAll('.icon'));
  const saved = store.get('sa-icons') || {};

  icons.forEach((icon, i) => {
    icon.dataset.key = i;
    if (saved[i]) { icon.style.left = saved[i][0]; icon.style.top = saved[i][1]; }

    let start = null, moved = false;

    icon.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      icons.forEach((o) => o.classList.toggle('selected', o === icon));
      moved = false;
      if (isMobile()) return;
      start = { x: e.clientX, y: e.clientY, l: icon.offsetLeft, t: icon.offsetTop };
      icon.setPointerCapture(e.pointerId);
    });

    icon.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      icon.classList.add('dragging');
      const maxX = desktop.clientWidth - icon.offsetWidth;
      const maxY = desktop.clientHeight - icon.offsetHeight;
      icon.style.left = Math.min(Math.max(start.l + dx, 0), maxX) / desktop.clientWidth * 100 + '%';
      icon.style.top  = Math.min(Math.max(start.t + dy, 0), maxY) / desktop.clientHeight * 100 + '%';
    });

    const end = () => {
      if (!start) return;
      start = null;
      icon.classList.remove('dragging');
      if (moved) {
        const s = store.get('sa-icons') || {};
        s[icon.dataset.key] = [icon.style.left, icon.style.top];
        store.set('sa-icons', s);
      }
    };
    icon.addEventListener('pointerup', end);
    icon.addEventListener('pointercancel', end);

    icon.addEventListener('click', (e) => {
      if (moved) { e.preventDefault(); moved = false; return; }
      if (icon.dataset.open) openWindow(icon.dataset.open);
    });
  });

  // deselect when clicking empty desktop
  desktop.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.icon')) icons.forEach((o) => o.classList.remove('selected'));
  });

  // menu bar shortcuts
  document.querySelectorAll('.menubar [data-open]').forEach((b) =>
    b.addEventListener('click', () => openWindow(b.dataset.open)));

  document.getElementById('tidyBtn').addEventListener('click', () => {
    store.del('sa-icons');
    icons.forEach((icon) => { icon.style.left = ''; icon.style.top = ''; });
  });

  /* ─── Music player ─── */

  /* ─── Trash ─── */
  function setupTrash(win) {
    const btn = win.querySelector('#emptyTrash');
    const list = win.querySelector('.trash-list');
    const trashIcon = desktop.querySelector('[data-open="trash"]');
    if (trashIcon.classList.contains('trash-empty')) { list.innerHTML = ''; btn.remove(); return; }
    btn.addEventListener('click', () => {
      list.innerHTML = '';
      btn.remove();
      trashIcon.classList.add('trash-empty');
    });
  }

  /* ─── SGD convergence cursor (desktop only) ─── */
  const ods = [0, 1, 2, 3].map((i) => document.getElementById('od' + i));
  const lerps = [0.28, 0.16, 0.09, 0.05];
  const pos = ods.map(() => ({ x: -100, y: -100 }));
  let mx = -100, my = -100;
  document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX; my = e.clientY; } });
  (function animate() {
    pos.forEach((p, i) => {
      p.x += (mx - p.x) * lerps[i];
      p.y += (my - p.y) * lerps[i];
      ods[i].style.transform = `translate(${p.x}px, ${p.y}px)`;
    });
    requestAnimationFrame(animate);
  })();

  // open the intro window on first load (desktop only)
  if (!isMobile()) setTimeout(() => openWindow('about'), 350);
})();
