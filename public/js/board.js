/* 棋盤繪製與動畫（單機與線上共用）。只負責畫面，不含規則。 */
window.AmazeBoard = (function () {
  const R = window.AmazeRules;
  const C = 28, NS = 'http://www.w3.org/2000/svg';
  const COLORS = ['#d62839', '#2a6fdb', '#16294f', '#ef8a2e', '#1f9d8a', '#7a4fd6', '#e0568a'];
  const DARK = ['#d9577f', '#3fae96', '#e0993a', '#4f9be6', '#9a78e0', '#e0724d', '#6cb85a'];
  const T = (k, p) => window.I18N.t(k, p);
  const arrowLabel = (id, dir) => T('board.arrow', { n: id + 1, d: T('board.dir.' + dir) });
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  // 轉折處改成圓滑彎角（像路標彎箭頭），r 為彎角半徑
  function rounded(pts, r) {
    if (pts.length < 3) return 'M' + pts.map((p) => p.join(' ')).join(' L');
    let d = 'M' + pts[0].join(' ');
    for (let i = 1; i < pts.length - 1; i++) {
      const [px0, py0] = pts[i - 1], [x, y] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(x - px0, y - py0), l2 = Math.hypot(nx - x, ny - y), rr = Math.min(r, l1 / 2, l2 / 2);
      const ax = x + (px0 - x) / l1 * rr, ay = y + (py0 - y) / l1 * rr, bx = x + (nx - x) / l2 * rr, by = y + (ny - y) / l2 * rr;
      d += ` L${ax} ${ay} Q${x} ${y} ${bx} ${by}`;
    }
    return d + ' L' + pts[pts.length - 1].join(' ');
  }
  function shape(a) {
    const pts = a.cells.map(([x, y]) => [x * C + C / 2, y * C + C / 2]);
    const [dx, dy] = R.DIRS[a.dir], head = pts[0], px = -dy, py = dx;
    // 線身一路延伸過頭部格的中心再往箭頭方向伸出一小段 → 轉折處一定看得到「轉彎後指向哪裡」
    const stem = [head[0] + dx * 9, head[1] + dy * 9];
    // 尾端也往外多延伸半格（沿最後一段方向），讓前後相接的箭頭之間沒有斷開的縫
    const L = pts.length, tailDir = L > 1 ? [pts[L - 1][0] - pts[L - 2][0], pts[L - 1][1] - pts[L - 2][1]] : [-dx * C, -dy * C];
    const tl = Math.hypot(tailDir[0], tailDir[1]) || 1;
    const tail = [pts[L - 1][0] + tailDir[0] / tl * 4, pts[L - 1][1] + tailDir[1] / tl * 4];
    const poly = rounded([stem].concat(pts, [tail]), 9);
    const at = (f, w) => [head[0] + dx * f + px * w, head[1] + dy * f + py * w].join(',');
    const tri = [at(19, 0), at(8, 9.5), at(8, -9.5)].join(' ');
    return { poly, line: [stem].concat(pts, [tail]), tri, head, dx, dy, px, py, fc: [head[0] + dx * 11, head[1] + dy * 11] };
  }
  // 可愛臉：白眼睛＋黑瞳孔＋微笑＋粉紅腮紅（臉保持正向，方向由三角形尖端表示）
  function face(g, cx, cy, rot) {
    const f = el('g', { class: 'face', transform: `translate(${cx} ${cy}) scale(.3)${rot ? ` rotate(${-rot})` : ''} translate(${-cx} ${-cy})` }, g);
    [-1, 1].forEach((k) => { el('circle', { cx: cx + k * 6, cy: cy - 3, r: 4.6, fill: '#fff' }, f); el('circle', { cx: cx + k * 6, cy: cy - 2.6, r: 2.4, fill: '#3b2a33' }, f); });
    el('path', { d: `M${cx - 3.2} ${cy + 3.6} q3.2 3.2 6.4 0`, fill: 'none', stroke: '#3b2a33', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, f);
    [-1, 1].forEach((k) => el('circle', { cx: cx + k * 10.5, cy: cy + 3.2, r: 3.2, fill: '#ff9db8', opacity: 0.9 }, f));
  }
  function create(svg, opts) {
    let state = null, enabled = true, zoom = 1, manualZoom = false;
    // 盤面旋轉：只轉「畫面」（SVG 變換），規則座標與箭頭方向資料不變；玩家上次的選擇存起來，沒有選擇時橫向才自動挑較大的方向。
    let rot = 0, rootG = svg, dragged = false, pinchAt = 0;
    const ROT_KEY = 'amaze.boardRot';
    const savedRot = () => { try { const v = localStorage.getItem(ROT_KEY); return v === '90' ? 90 : v === '0' ? 0 : null; } catch (e) { return null; } };
    const wrap = svg.parentElement, host = wrap.parentElement;
    function applyZoom(z, manual = true) {
      const cx = (wrap.scrollLeft + wrap.clientWidth / 2) / (wrap.scrollWidth || 1), cy = (wrap.scrollTop + wrap.clientHeight / 2) / (wrap.scrollHeight || 1);
      zoom = Math.max(1, Math.min(3.5, z));
      manualZoom = manual;
      svg.style.width = zoom * 100 + '%'; svg.style.height = zoom * 100 + '%';
      wrap.classList.toggle('zoomed', zoom > 1);
      zfit.disabled = zoom <= 1;
      zin.disabled = zoom >= 3.5; zout.disabled = zoom <= 1;
      // 以目前畫面中心為準縮放（不會跳到角落）
      wrap.scrollLeft = cx * wrap.scrollWidth - wrap.clientWidth / 2; wrap.scrollTop = cy * wrap.scrollHeight - wrap.clientHeight / 2;
    }
    function fitInitialView() {
      if (!state || manualZoom || !wrap.clientWidth || !wrap.clientHeight) return;
      const vb = svg.viewBox.baseVal;
      const cellPx = C * Math.min(wrap.clientWidth / vb.width, wrap.clientHeight / vb.height);
      // 可辨識時優先完整顯示；只有過密盤面才適度放大，不強制所有裝置達到同一格寬。
      applyZoom(cellPx >= 10 ? 1 : 14 / cellPx, false);
      wrap.scrollLeft = (wrap.scrollWidth - wrap.clientWidth) / 2;
      wrap.scrollTop = (wrap.scrollHeight - wrap.clientHeight) / 2;
    }
    if (window.ResizeObserver) new ResizeObserver(() => { fitInitialView(); if (typeof maybeShowTip === 'function') maybeShowTip(); }).observe(wrap);
    const zbtn = (txt, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'zbtn'; b.textContent = txt; b.setAttribute('aria-label', label); b.onclick = fn; return b; };
    const zin = zbtn('＋', T('board.zoomIn'), () => applyZoom(zoom + 0.75));
    const zout = zbtn('－', T('board.zoomOut'), () => applyZoom(zoom - 0.75));
    const zrot = zbtn('↻', T('board.rotate'), () => { hideTip(); rot = rot ? 0 : 90; try { localStorage.setItem(ROT_KEY, String(rot)); } catch (e) { /* 無法儲存時仍可旋轉 */ } if (state) { draw(state); if (!enabled) svg.querySelectorAll('.arrow').forEach((n) => n.removeAttribute('tabindex')); } });
    zrot.classList.add('zrot'); zrot.setAttribute('aria-pressed', 'false');
    const zfit = zbtn('⤢', T('board.fit'), () => { manualZoom = false; applyZoom(1, false); fitInitialView(); });
    zfit.classList.add('zfit');
    const zbar = document.createElement('div'); zbar.className = 'zbar'; zbar.append(zin, zout, zfit, zrot);
    window.I18N.onChange(() => {   // 切換語言：只換 aria-label，不重畫棋盤
      zin.setAttribute('aria-label', T('board.zoomIn')); zout.setAttribute('aria-label', T('board.zoomOut')); zrot.setAttribute('aria-label', T('board.rotate')); zfit.setAttribute('aria-label', T('board.fit'));
      svg.querySelectorAll('.arrow[data-dir]').forEach((g) => g.setAttribute('aria-label', arrowLabel(+g.dataset.id, g.dataset.dir)));
    });
    // 單機：放在底部列「重來」右邊；線上沒有底部列，維持浮在棋盤右下角
    const bar = host.querySelector('.bottombar'); if (bar) { zbar.classList.add('inbar'); bar.appendChild(zbar); } else host.appendChild(zbar);
    applyZoom(1, false);
    // 首次橫向遊玩：提示可以旋轉盤面。只出現一次（出現當下就記錄），不擋操作，可關閉，玩家按過旋轉也會消失。
    const TIP_KEY = 'amaze.rotTip';
    let tipEl = null;
    // 矮橫向的側欄很窄，改用短句；同時讓 ↻ 鍵發亮，指出要按哪一顆
    const shortLand = () => window.matchMedia('(max-height:520px) and (orientation:landscape)').matches;
    const tipText = () => T(shortLand() ? 'board.rotTipShort' : 'board.rotTip');
    function hideTip() { zrot.classList.remove('nudge'); if (tipEl) { tipEl.remove(); tipEl = null; if (bar) bar.classList.remove('hasRotTip'); } }
    function maybeShowTip() {
      if (tipEl || !bar || !state || savedRot() !== null || wrap.clientWidth <= wrap.clientHeight) return;
      // 只在「轉 90 度會明顯變大」的盤面提示；本來就橫的盤面不用打擾
      const W = state.w * C, H = state.h * C, cw = wrap.clientWidth, ch = wrap.clientHeight;
      const fitNow = rot ? Math.min(cw / (H + 24), ch / (W + 24)) : Math.min(cw / (W + 24), ch / (H + 24));
      const fitTurn = rot ? Math.min(cw / (W + 24), ch / (H + 24)) : Math.min(cw / (H + 24), ch / (W + 24));
      if (fitTurn < fitNow * 1.25) return;
      try { if (localStorage.getItem(TIP_KEY)) return; localStorage.setItem(TIP_KEY, '1'); } catch (e) { return; }
      tipEl = document.createElement('div'); tipEl.className = 'rotTip'; tipEl.setAttribute('role', 'note');
      const tx = document.createElement('span'); tx.textContent = tipText(); zrot.classList.add('nudge');
      const x = document.createElement('button'); x.type = 'button'; x.className = 'rotTipX'; x.textContent = '✕'; x.setAttribute('aria-label', T('board.rotTipClose')); x.onclick = hideTip;
      tipEl.append(tx, x); bar.classList.add('hasRotTip'); bar.insertBefore(tipEl, bar.firstChild);
      setTimeout(hideTip, 15000);
    }
    window.I18N.onChange(() => { if (tipEl) { tipEl.firstChild.textContent = tipText(); tipEl.lastChild.setAttribute('aria-label', T('board.rotTipClose')); } });
    // 滑鼠 Ctrl＋滾輪、雙指捏合、鍵盤 + / - / 0 也能縮放
    wrap.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); applyZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); }, { passive: false });
    const pts = new Map(); let d0 = 0, z0 = 1;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    // 拖曳平移、雙指縮放結束時不算點擊：避免手指放開在箭頭上而誤扣愛心
    let down = null;
    wrap.addEventListener('pointerdown', (e) => { if (!down || pts.size === 0) { dragged = false; down = { x: e.clientX, y: e.clientY }; } });
    wrap.addEventListener('pointermove', (e) => { if (down && !dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) dragged = true; });
    wrap.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { d0 = dist(); z0 = zoom; pinchAt = Date.now(); } });
    wrap.addEventListener('pointermove', (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2 && d0) { pinchAt = Date.now(); applyZoom(z0 * dist() / d0); } });
    const up = (e) => { if (pts.size >= 2) pinchAt = Date.now(); pts.delete(e.pointerId); d0 = 0; if (!pts.size) down = null; };
    wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
    document.addEventListener('keydown', (e) => {
      if (!svg.isConnected || !wrap.offsetParent || e.target.closest('input,textarea') || document.querySelector('.modal:not([hidden]),.result:not([hidden])')) return;
      if (e.key === '+' || e.key === '=') applyZoom(zoom + 0.75); else if (e.key === '-') applyZoom(zoom - 0.75); else if (e.key === '0') applyZoom(1);
    });
    const node = (id) => svg.querySelector('.arrow[data-id="' + id + '"]');
    const headOf = (id) => svg.querySelector('.head[data-id="' + id + '"]');   // 箭頭尖端畫在最上層：永遠不會被任何線條蓋住
    function draw(st) {
      const fresh = state !== st;
      state = st; clearHint(); svg.innerHTML = ''; applyZoom(1, false); wrap.scrollLeft = 0; wrap.scrollTop = 0;
      const W = st.w * C, H = st.h * C;
      if (fresh) {
        const pref = savedRot();
        requestAnimationFrame(maybeShowTip);
        if (pref !== null) rot = pref;
        else if (wrap.clientWidth > wrap.clientHeight && wrap.clientHeight) rot = Math.min(wrap.clientWidth / (H + 24), wrap.clientHeight / (W + 24)) > Math.min(wrap.clientWidth / (W + 24), wrap.clientHeight / (H + 24)) * 1.25 ? 90 : 0;
        else rot = 0;
      }
      zrot.setAttribute('aria-pressed', String(rot === 90)); zrot.classList.toggle('on', rot === 90);
      // 新局與重玩重新評估；手動縮放後不因視窗或側欄變動而覆寫玩家選擇。
      requestAnimationFrame(() => { if (state === st) fitInitialView(); });
      svg.setAttribute('viewBox', rot ? `${-(H + 12)} -12 ${H + 24} ${W + 24}` : `-12 -12 ${W + 24} ${H + 24}`);
      rootG = el('g', { class: 'rot', transform: rot ? 'rotate(90)' : '' }, svg);
      // 棋盤不畫底色、不畫外框，只剩箭頭本身
      const bodies = rootG, heads = el('g', { class: 'heads', 'pointer-events': 'none' }, rootG);
      const live = st.arrows.filter((a) => !a.removed);
      // 線身外加白色細邊，相鄰線條與轉角清楚分開
      live.forEach((a) => {
        const color = COLORS[a.id % COLORS.length], s = shape(a);
        const g = el('g', { class: 'arrow', tabindex: 0, role: 'button', 'data-id': a.id, 'data-dir': a.dir, 'aria-label': arrowLabel(a.id, a.dir) });
        bodies.insertBefore(g, heads);
        const hd = el('g', { class: 'head', 'data-id': a.id }, heads);
        hd.style.setProperty('--sx', s.dx * 4 + 'px'); hd.style.setProperty('--sy', s.dy * 4 + 'px');
        g.style.setProperty('--sx', s.dx * 4 + 'px'); g.style.setProperty('--sy', s.dy * 4 + 'px');
        el('path', { class: 'outline', d: s.poly }, g);
        el('path', { class: 'halo', d: s.poly }, g);
        el('path', { d: s.poly, fill: 'none', stroke: '#fffafc', 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('path', { d: s.poly, fill: 'none', stroke: color, 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        el('polygon', { points: s.tri, fill: color, stroke: color, 'stroke-width': 1.5, 'stroke-linejoin': 'miter' }, hd);
        face(hd, s.fc[0], s.fc[1], rot);
        el('path', { d: s.poly, fill: 'none', stroke: 'transparent', 'stroke-width': 22, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
        const tap = () => enabled && opts.onTap(a.id);
        const tapClick = () => { if (dragged || Date.now() - pinchAt < 450) return; tap(); };
        const lift = (on) => { g.classList.toggle('lift', on); hd.classList.toggle('lift', on); };
        g.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse' || !enabled) return; if (g.nextSibling !== heads) bodies.insertBefore(g, heads); lift(true); });   // 滑鼠移上去：浮起
        g.addEventListener('pointerleave', () => lift(false));
        g.addEventListener('focus', () => lift(true)); g.addEventListener('blur', () => lift(false));
        g.addEventListener('click', tapClick);
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
      });
    }
    // 沿著自己的路徑滑出去：頭領先、身體隨路徑轉彎、尾巴最後離開（參考錄影）
    function fly(id) {
      const a = state.arrows[id], n = node(id); if (!n) return;
      clearHint();
      if (document.body.classList.contains('reduce')) { n.remove(); const h1 = headOf(id); h1 && h1.remove(); return; }
      const sh = shape(a), [dx, dy] = R.DIRS[a.dir], color = COLORS[a.id % COLORS.length];
      const base = sh.line.slice().reverse();                 // 尾 → 頭（stem）
      const cum = [0]; for (let i = 1; i < base.length; i++) cum.push(cum[i - 1] + Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]));
      const Lb = cum[cum.length - 1], h = a.cells[0];
      const edge = (a.dir === 'U' ? h[1] + 1 : a.dir === 'D' ? state.h - h[1] : a.dir === 'L' ? h[0] + 1 : state.w - h[0]) * C;
      const uEnd = 2 * Lb + edge + 80;
      const end = base[base.length - 1], far = [end[0] + dx * (uEnd - Lb + 20), end[1] + dy * (uEnd - Lb + 20)];
      const P = base.concat([far]); cum.push(Lb + Math.hypot(far[0] - end[0], far[1] - end[1]));
      const at = (u) => { for (let i = 1; i < P.length; i++) if (u <= cum[i] || i === P.length - 1) { const t = (u - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, i]; } };
      const clip = (u0, u1) => { const A = at(Math.max(0, u0)), B = at(u1), pts = [[A[0], A[1]]]; for (let i = A[2]; i < B[2]; i++) pts.push(P[i]); pts.push([B[0], B[1]]); return pts; };
      const g = el('g', { class: 'snake' }, rootG);
      const outP = el('path', { class: 'outline on', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      const edgeP = el('path', { fill: 'none', stroke: '#fffafc', 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      const bodyP = el('path', { fill: 'none', stroke: color, 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      const hg = el('g', {}, g);
      el('polygon', { points: '10,0 -1,9.5 -1,-9.5', fill: color, stroke: color, 'stroke-width': 1.5, 'stroke-linejoin': 'miter' }, hg);
      const fg = el('g', {}, g); face(fg, 0, 0, rot);
      n.style.visibility = 'hidden'; n.style.pointerEvents = 'none'; const hd0 = headOf(id); hd0 && (hd0.style.visibility = 'hidden');
      const dur = Math.max(420, Math.min(950, 320 + (uEnd - Lb) * 0.5)), t0 = performance.now();
      const frame = (now) => {
        const k = Math.max(0, Math.min(1, (now - t0) / dur)), u = Lb + (uEnd - Lb) * Math.pow(k, 1.7);   // 越滑越快
        const pts = clip(u - Lb, u), d = rounded(pts, 9);
        outP.setAttribute('d', d); edgeP.setAttribute('d', d); bodyP.setAttribute('d', d);
        const hp = pts[pts.length - 1];
        hg.setAttribute('transform', `translate(${hp[0]} ${hp[1]}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI})`);
        fg.setAttribute('transform', `translate(${hp[0] + dx * 3} ${hp[1] + dy * 3})`);
        if (k < 1) requestAnimationFrame(frame); else { g.remove(); n.remove(); hd0 && hd0.remove(); }
      };
      requestAnimationFrame(frame);
    }
    let hintTimer = 0;
    function clearHint() {
      clearTimeout(hintTimer); svg.classList.remove('hinting');
      svg.querySelectorAll('.hintRing').forEach((r) => r.remove());
      svg.querySelectorAll('.hint').forEach((e) => e.classList.remove('hint'));
    }
    function flash(id, cls, ms) {
      const n = node(id); if (!n) return; const h = headOf(id), all = h ? [n, h] : [n];
      all.forEach((e) => e.classList.remove(cls)); void n.getBBox(); all.forEach((e) => e.classList.add(cls)); setTimeout(() => all.forEach((e) => e.classList.remove(cls)), ms);
    }
    return {
      draw, fly, get rotation() { return rot; },
      shake: (id, blockers) => { flash(id, 'picked', 900); flash(id, 'shake', 400); (blockers || []).forEach((b) => flash(b, 'blocker', 700)); },
      hint: (id) => {
        const n = node(id), a = state && state.arrows[id]; if (!n || !a) return;
        clearHint();
        // 放大狀態下先把被提示的箭頭捲到畫面中央
        if (wrap.scrollWidth > wrap.clientWidth || wrap.scrollHeight > wrap.clientHeight) {
          const [hx0, hy0] = shape(a).head, vb = svg.viewBox.baseVal;
          const [cx, cy] = rot ? [-hy0, hx0] : [hx0, hy0];
          wrap.scrollLeft = (cx - vb.x) / vb.width * wrap.scrollWidth - wrap.clientWidth / 2;
          wrap.scrollTop = (cy - vb.y) / vb.height * wrap.scrollHeight - wrap.clientHeight / 2;
        }
        const heads = svg.querySelector('.heads'), [hx, hy] = shape(a).head;
        const ring = el('g', { class: 'hintRing', transform: `translate(${hx} ${hy})` }, heads);
        el('circle', { class: 'r1', r: 16 }, ring); el('circle', { class: 'r2', r: 16 }, ring);
        svg.classList.add('hinting'); flash(id, 'hint', 4000);
        hintTimer = setTimeout(clearHint, 4000);
      },
      explain: (id, blocker, ms) => { flash(id, 'picked', 900); flash(id, 'shake', 400); if (blocker != null) flash(blocker, 'blocker', ms || 2600); },
      late: (id) => flash(id, 'late', 500),
      setEnabled: (v) => {
        enabled = v; svg.setAttribute('aria-disabled', String(!v));
        // 倒數／觀戰時不可聚焦箭頭，以免鍵盤焦點把放大的棋盤捲走。
        svg.querySelectorAll('.arrow').forEach((n) => { if (v) n.setAttribute('tabindex', '0'); else n.removeAttribute('tabindex'); });
        if (!v && svg.contains(document.activeElement)) document.activeElement.blur();
      },
      get state() { return state; },
    };
  }
  return { create };
})();
