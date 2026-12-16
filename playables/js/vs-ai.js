/* 對電腦對戰（Playables 版）：在本機跑同一個 Hub 規則（計分、電腦、多盤），
 * 不連線、無房間列表／觀戰／聊天／邀請。 */
window.AmazeVsAi = (function () {
  const App = window.AmazeApp, $ = App.$, R = window.AmazeRules, A = App.A;
  const board = window.AmazeBoard.create($('#oboard'), { onTap: (id) => { if (canTap()) send({ t: 'tap', id }); } });
  const T = App.T, DNAME = App.dname;
  const aiName = (n) => T(n >= 1 && n <= 3 ? 'ai.' + n : 'ai.n', { n });
  const aiShort = (n) => aiName(n).split(/[·\s]+/).pop();
  const pname = (p) => (p.isAI ? aiName(p.aiN) : p.name);
  const cut = (s, n) => Array.from(String(s)).slice(0, n).join('');
  let autoIdx = null;
  const myNick = () => {
    if (App.nick) return App.nick;
    if (!autoIdx) autoIdx = [Math.floor(Math.random() * 8), Math.floor(Math.random() * 8)];
    return T('nick.join', { a: T('adj.' + autoIdx[0]), b: T('ani.' + autoIdx[1]) });
  };
  const PCOLORS = ['#ff8fb1', '#7fd6c2', '#ffc26b', '#8fc7ff'];
  const wide = matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');

  let myId = null, room = null, gameState = null, startLocal = 0;
  let hub = null, lc = null, resultShown = false, lastEnd = null;
  let countT = null, otT = 0, pausedAt = 0;

  function send(o) {
    if (hub && lc) hub.handle(lc, JSON.parse(JSON.stringify(o)));
  }
  function enter() {
    stop();
    room = null; gameState = null; resultShown = false; lastEnd = null;
    const mine = hub = new window.AmazeHub.Hub();
    lc = hub.connect((o) => { const m = JSON.parse(JSON.stringify(o)); queueMicrotask(() => { if (hub === mine) onMsg(m); }); });
    hub.handle(lc, { t: 'hello', name: myNick() });
    hub.handle(lc, { t: 'create', name: T('room.local'), diff: 'easy', rounds: 3 });
    hub.handle(lc, { t: 'config', addAI: 'easy' });
  }
  function stop() {
    if (hub) { const h = hub; hub = null; lc = null; h.stop(); }
    clearInterval(countT); clearInterval(otT);
    $('#oresult').hidden = true; room = null; gameState = null; lastEnd = null;
  }
  function toast(t) {
    let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.className = 'toast'; e.setAttribute('role', 'status'); document.body.appendChild(e); }
    e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 3500);
  }

  function onMsg(m) {
    switch (m.t) {
      case 'welcome': myId = m.id; break;
      case 'room': onRoom(m); break;
      case 'game': onGame(m); break;
      case 'move': onMove(m); break;
      case 'late': board.late(m.id); break;
      case 'end': onEnd(m); break;
      case 'closed': case 'left': stop(); App.show('home'); break;
      case 'error': toast(T('err.' + m.code)); break;
    }
  }

  function setBoardVisible(visible) {
    $('#boardView').hidden = !visible; $('#roomScroll').hidden = visible;
    $('#otimer').hidden = !visible;
    $('#vsai').classList.toggle('showing-board', visible);
  }
  function onRoom(m) {
    const first = !room || room.id !== m.id;
    room = m;
    if (first) { resultShown = false; App.show('vsai'); setPanel(wide.matches ? 'open' : 'closed'); }
    renderTitle();
    renderSummary();
    const playing = m.phase === 'playing';
    const showBoard = playing || (m.phase === 'ended' && resultShown);
    setBoardVisible(showBoard);
    if (!showBoard) renderRoomView();
    board.setEnabled(canTap());
  }
  function renderTitle() { if (room) $('#roomTitle').textContent = T('room.local'); }
  const me = () => room && room.players.find((p) => p.id === myId);
  const isHost = () => room && room.hostId === myId;
  const canTap = () => room && room.phase === 'playing' && Date.now() >= startLocal && !window.Playables.isPaused();

  const multi = () => room && room.totalRounds > 1;
  const cumOf = (p) => (room.phase === 'playing' ? p.total + p.score : p.total);
  function roundText() { return room.round > 0 ? T('round.cur', { r: room.round, t: room.totalRounds }) : T('round.total', { t: room.totalRounds }); }
  function renderSummary() {
    const sum = $('#sum'); sum.innerHTML = '';
    const head = document.createElement('div'); head.className = 'shead';
    const sep = T('common.sep');
    head.textContent = roundText() + sep + DNAME(room.diff) + (room.phase === 'playing' ? sep + T('sum.left', { n: room.remaining }) : room.phase === 'ended' ? sep + T(room.matchDone ? 'sum.matchDone' : 'sum.roundDone') : '');
    sum.appendChild(head);
    const key = (p) => (multi() ? cumOf(p) * 1000 + p.score : p.score);
    const sorted = room.players.map((p, i) => ({ ...p, i })).sort((a, b) => key(b) - key(a));
    sorted.forEach((p) => {
      const row = document.createElement('div'); row.className = 'srow' + (p.id === myId ? ' me' : '');
      const dot = document.createElement('i'); dot.style.background = PCOLORS[p.i % 4];
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = pname(p) + (p.isAI ? T('paren', { x: DNAME(p.diff) }) : '');
      const sc = document.createElement('b'); sc.textContent = multi() ? T('sum.total', { n: cumOf(p) }) : p.score;
      row.append(dot, nm);
      if (multi() && room.round > 0) { const rs = document.createElement('small'); rs.textContent = T('sum.round', { n: p.score }); row.appendChild(rs); }
      row.appendChild(sc); sum.appendChild(row);
    });
    const ms = $('#miniScores'); ms.innerHTML = '';
    sorted.forEach((p) => { const c = document.createElement('span'); c.className = 'mchip' + (p.id === myId ? ' me' : ''); c.style.borderColor = PCOLORS[p.i % 4]; c.textContent = cut(p.isAI ? aiShort(p.aiN) : p.name, window.I18N.lang === 'en' ? 7 : 4) + ' ' + (multi() ? cumOf(p) : p.score); ms.appendChild(c); });
  }

  function btn(text, cls, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = fn; return b; }
  const roundItems = () => [1, 2, 3, 4, 5].map((n) => [n, T('rounds.chip', { n })]);

  function renderRoomView() {
    const v = $('#roomView'); v.innerHTML = '';
    const host = isHost();
    const seats = document.createElement('div'); seats.className = 'seats';
    const locked = !room.matchDone;
    const seg = (current, label, onPick) => {
      const d = document.createElement('div'); d.className = 'seg'; d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', label);
      Object.keys(R.DIFFICULTIES).forEach((k) => {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.v = k; b.textContent = T('diffShort.' + k);
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(k === current)); b.setAttribute('aria-label', DNAME(k));
        b.onclick = () => { A.sfx.tick(); onPick(k); }; d.appendChild(b);
      });
      return d;
    };
    room.players.forEach((p, i) => {
      const s = document.createElement('div'); s.className = 'seat' + (p.isAI ? ' ai' : ''); s.style.borderColor = PCOLORS[i % 4];
      const av = document.createElement('i'); av.className = 'av'; av.style.background = PCOLORS[i % 4]; av.textContent = p.isAI ? T('seat.aiAv') : cut(p.name || '?', 1); s.appendChild(av);
      const nm = document.createElement('b'); nm.textContent = pname(p); s.appendChild(nm);
      const tag = document.createElement('span'); tag.className = 'tag';
      tag.textContent = (p.isAI ? T('seat.ai', { d: DNAME(p.diff) }) : T('seat.you')) + (multi() && !room.matchDone ? T('common.sep') + T('sum.total', { n: p.total }) : ''); s.appendChild(tag);
      if (host && p.isAI && !locked) {
        s.appendChild(seg(p.diff, T('seat.aiDiff'), (d) => send({ t: 'config', aiDiff: { id: p.id, diff: d } })));
        const x = btn('✕', 'seatX', () => send({ t: 'config', removeAI: p.id })); x.setAttribute('aria-label', T('seat.remove')); x.title = T('seat.remove'); s.classList.add('hasX'); s.appendChild(x);
      }
      seats.appendChild(s);
    });
    for (let i = room.players.length; i < room.max; i++) {
      const s = document.createElement('div'); s.className = 'seat empty';
      if (host && !locked) {
        const t = document.createElement('b'); t.textContent = T('seat.addBot'); s.appendChild(t);
        const sub = document.createElement('span'); sub.className = 'tag'; sub.textContent = T('seat.addHint'); s.appendChild(sub);
        s.appendChild(seg(null, T('seat.addAria'), (d) => send({ t: 'config', addAI: d })));
      } else s.textContent = T('seat.empty');
      seats.appendChild(s);
    }
    v.appendChild(seats);

    if (host && locked) { const n = document.createElement('p'); n.className = 'note'; n.textContent = T('room.locked', { r: roundText(), t: room.totalRounds }); v.appendChild(n); }
    if (host && !locked) {
      const cfg = document.createElement('div'); cfg.className = 'cfg';
      const l1 = document.createElement('h3'); l1.textContent = T('room.cfgDiff');
      const g1 = document.createElement('div'); g1.className = 'chips'; g1.setAttribute('role', 'radiogroup');
      App.chipGroup(g1, App.DIFF_ITEMS, room.diff, (d) => send({ t: 'config', diff: d }));
      const l5 = document.createElement('h3'); l5.textContent = T('room.cfgRounds');
      const g5 = document.createElement('div'); g5.className = 'chips'; g5.setAttribute('role', 'radiogroup');
      App.chipGroup(g5, roundItems(), room.totalRounds, (n) => send({ t: 'config', rounds: n }));
      cfg.append(l1, g1, l5, g5); v.appendChild(cfg);
    }
    const act = document.createElement('div'); act.className = 'row';
    if (host) {
      const st = btn(locked ? T('room.startN', { n: room.round + 1 }) : room.phase === 'ended' ? T('room.again') : T('room.start'), 'btn primary big', () => { send({ t: 'start' }); A.unlock(); });
      st.disabled = room.players.length < 2; act.appendChild(st);
      if (room.players.length < 2) { const n = document.createElement('p'); n.className = 'note'; n.textContent = T('room.needTwo'); v.appendChild(n); }
    }
    v.appendChild(act);
  }

  function onGame(m) {
    const st = m.state; st.arrows.forEach((a) => { a.removed = !!a.removed; });
    gameState = st; resultShown = false;
    $('#oresult').hidden = true;
    startLocal = m.startAt + (Date.now() - m.serverNow);
    board.draw(st); board.setEnabled(false); $('#oprogFill').style.width = '0%';
    setBoardVisible(true);
    otStop(); $('#otimerText').textContent = App.fmtTime(0);
    runCountdown();
  }
  function otStart() { clearInterval(otT); const tk = () => { $('#otimerText').textContent = App.fmtTime(Math.max(0, Date.now() - startLocal)); }; tk(); otT = setInterval(tk, 10); }
  function otStop(final) { clearInterval(otT); if (final) $('#otimerText').textContent = App.fmtTime(Math.max(0, Date.now() - startLocal)); }
  function runCountdown() {
    clearInterval(countT);
    const el = $('#count'), text = $('#countText');
    const tick = () => {
      const left = startLocal - Date.now();
      if (left <= 0) { clearInterval(countT); otStart(); text.textContent = T('count.go'); el.hidden = false; board.setEnabled(canTap()); A.sfx.tick(); setTimeout(() => { el.hidden = true; }, 600); return; }
      const n = Math.ceil(left / 1000); if (text.textContent !== String(n)) A.sfx.tick();
      text.textContent = n; el.hidden = false;
    };
    tick(); if (startLocal > Date.now()) countT = setInterval(tick, 100);
  }
  function onMove(m) {
    if (!gameState) return;
    room && room.players.forEach((p) => { if (m.scores[p.id] != null) p.score = m.scores[p.id]; });
    if (room) room.remaining = m.remaining;
    $('#oprogFill').style.width = (100 * (1 - m.remaining / gameState.arrows.length)) + '%';
    if (m.ok) {
      gameState.arrows[m.id].removed = true; board.fly(m.id);
      m.by === myId ? A.sfx.pop() : A.sfx.tick();
      const who = room && room.players.find((p) => p.id === m.by);
      $('#olive').textContent = T('live.score', { who: who ? pname(who) : '', p: m.pts, n: m.remaining });
    } else { board.shake(m.id, m.blockers); if (m.by === myId) A.sfx.bonk(); }
    if (room) renderSummary();
  }
  function onEnd(m) {
    resultShown = true; clearInterval(countT); otStop(true); $('#count').hidden = true;
    setBoardVisible(true);
    if (room) { room.phase = 'ended'; room.remaining = 0; room.matchDone = m.final; room.round = m.round; }
    lastEnd = m;
    const good = paintEnd(m);
    good ? (A.sfx.win(), App.confetti($('#oresult'))) : A.sfx.lose();
    $('#oresult').hidden = false; $('#orAgain').focus();
    board.setEnabled(false);
    if (room) renderSummary();
    if (window.AmazeScroll) AmazeScroll.refresh();
  }
  function paintEnd(m) {
    const st = m.standings, mine = st.findIndex((r) => r.id === myId);
    const isPlayer = mine >= 0;
    const myPlace = isPlayer ? st[mine].place : 0;
    const topTotal = st[0] ? st[0].total : 0;
    const tied = isPlayer && st.filter((r) => r.place === myPlace).length > 1;
    const won = m.final && isPlayer && myPlace === 1 && topTotal > 0;
    const roundRank = m.rank.findIndex((r) => r.id === myId) + 1;
    $('#orIcon').innerHTML = (m.final ? won : roundRank === 1)
      ? '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="32" fill="#ffc26b" stroke="#f0a93f" stroke-width="5"/><path d="M26 42l10 10 18-22" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="32" fill="#c9d6ff" stroke="#8fa6f0" stroke-width="5"/><path d="M28 54q12-12 24 0M29 32h.1M51 32h.1" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg>';
    const multiR = m.totalRounds > 1;
    if (m.aborted) { $('#orTitle').textContent = T('or.abortT'); $('#orSub').textContent = T('or.abortS'); }
    else if (m.final) {
      $('#orTitle').textContent = !isPlayer ? T('or.over') : won ? (tied ? T('or.tied') : T('or.won')) : T('or.place', { n: myPlace }) + (tied ? T('paren', { x: T('or.tiedTag') }) : '');
      $('#orSub').textContent = multiR ? T('or.multi', { t: m.totalRounds }) : T('or.single');
    } else {
      $('#orTitle').textContent = T('or.roundEnd', { r: m.round, t: m.totalRounds });
      $('#orSub').textContent = (roundRank ? T('or.myRound', { n: roundRank }) : '') + T('or.cum');
    }
    const ol = $('#orRank'); ol.innerHTML = '';
    st.forEach((r) => {
      const li = document.createElement('li'); li.className = 'p' + Math.min(r.place, 4) + (r.id === myId ? ' me' : '');
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = r.place + '. ' + (r.isAI ? aiShort(r.aiN) + T('paren', { x: T('or.aiTag') }) : r.name);
      const sc = document.createElement('b'); sc.textContent = T('or.pts', { n: multiR ? r.total : r.score });
      li.append(nm); if (multiR) { const sm = document.createElement('small'); sm.textContent = T('sum.round', { n: r.score }); li.appendChild(sm); } li.appendChild(sc); ol.appendChild(li);
    });
    $('#orAgain').textContent = m.final ? T('room.again') : T('or.next', { n: m.round + 1 });
    $('#orRoom').textContent = T('or.adjust');
    $('#orNote').textContent = '';
    return m.final ? won : roundRank === 1;
  }
  $('#orAgain').onclick = () => { $('#oresult').hidden = true; send({ t: 'start' }); A.unlock(); };
  $('#orRoom').onclick = () => { resultShown = false; $('#oresult').hidden = true; setBoardVisible(false); if (room) renderRoomView(); };
  $('#orHome').onclick = () => { stop(); App.show('home'); };
  $('#leaveBtn').onclick = () => { stop(); App.show('home'); };

  function setPanel(state) {
    $('#olayout').dataset.panel = state; $('#panelToggle').setAttribute('aria-expanded', String(state === 'open'));
    $('#panelToggle').setAttribute('aria-label', T(state === 'open' ? 'room.panelClose' : 'room.panelOpen'));
    const badge = $('#unread'); if (badge) badge.hidden = true;
  }
  $('#panelToggle').onclick = () => setPanel($('#olayout').dataset.panel === 'open' ? 'closed' : 'open');
  wide.addEventListener('change', () => setPanel(wide.matches ? 'open' : 'closed'));

  /* Playables pause/resume：凍結倒數、計時與電腦計時，恢復時整段平移。 */
  window.Playables.onPause(() => {
    pausedAt = Date.now();
    clearInterval(countT); clearInterval(otT);
    if (hub) hub.pause();
    board.setEnabled(false);
  });
  window.Playables.onResume(() => {
    if (!pausedAt) return;
    const delta = Date.now() - pausedAt; pausedAt = 0;
    if (startLocal) startLocal += delta;
    if (hub) hub.resume();
    if (room && room.phase === 'playing' && !resultShown && !$('#boardView').hidden) runCountdown();
    board.setEnabled(canTap());
  });

  window.I18N.onChange(() => {
    if (room) {
      renderTitle(); renderSummary(); setPanel($('#olayout').dataset.panel);
      if (!$('#roomScroll').hidden) renderRoomView();
      if (lastEnd && !$('#oresult').hidden) paintEnd(lastEnd);
    }
    if (window.AmazeScroll) AmazeScroll.refresh();
  });

  return { enter, stop };
})();
