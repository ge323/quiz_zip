// 그림 맞히기: 한 명이 그리고 나머지가 맞히기
// 그림은 0~1 좌표의 짧은 선 조각으로 서버에 쌓고, 다른 사람은 0.7초마다 새 조각만 받아 그려요.
const QZDraw = (() => {
  const { rpc, esc, $ } = QZ;
  const W = 1200, H = 900;                      // 그림판 내부 해상도 (4:3)
  const COLORS = ['#23252b', '#8e939b', '#e03a2f', '#f28c28', '#f2c200', '#1f8a5c', '#3554c7', '#8a4fd8', '#ff8fb1', '#8b5a2b'];
  const SIZES = [{ w: 4, label: '가늘게' }, { w: 10, label: '보통' }, { w: 24, label: '굵게' }];

  let token = null, me = '', onRooms = null;
  let st = null;            // 마지막 서버 상태
  let timer = null, tickTimer = null, flushTimer = null;
  let since = 0, turn = -1, drawnTurn = -1;
  let deadline = 0, revealEnd = 0;
  let color = COLORS[0], size = SIZES[1].w, eraser = false;
  let cur = null;           // 그리는 중인 선 {c, w, p, sent}
  const outbox = [];
  let active = false;
  let sayUntil = 0;
  let endArmed = false;
  let pausedLeft = 0, pauseEnd = 0;
  const REACTS = { wow: '👏 미친 작품!', what: '🤔 이게 뭐야', lol: '😂 ㅋㅋㅋ', hurry: '⏰ 빨리빨리' };
  const seenReacts = new Set();
  let lastReact = 0;
  let blurTimer = null, blurAway = false;
  let awayFrozen = null;   // 내가(그리는 사람) 자리를 비운 동안 내 화면 시간을 멈춰 둘 값(초)
  function freezeMine() {
    if (st && st.is_drawer && st.status === 'drawing' && !st.paused) awayFrozen = Math.max(0, (deadline - Date.now()) / 1000);
  }   // 그리는 사람이 다른 창을 눌렀을 때

  // 그림판 위로 반응이 떠올랐다가 사라져요
  function floatReact(kind, name) {
    const layer = $('#react-layer');
    const el = document.createElement('div');
    el.className = 'react-pop';
    el.style.left = `${10 + Math.random() * 70}%`;
    el.innerHTML = `<b>${esc(REACTS[kind] || '')}</b><small>${esc(name)}</small>`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    while (layer.children.length > 12) layer.firstElementChild.remove();
  }

  const canvas = () => $('#board');
  const ctx = () => canvas().getContext('2d');

  // 이번 차례에 그려진 모든 조각을 기억해 두고, 그림판이 지워지면(다른 화면에 다녀오면
  // 브라우저가 그림판을 비우기도 해요) 기억해 둔 대로 다시 그려요.
  let history = [];

  function fillWhite() {
    const c = ctx();
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, W, H);
  }

  // 새 차례: 기억도 지우기
  function clearBoard() { history = []; fillWhite(); }

  function redraw() {
    fillWhite();
    history.forEach(drawSeg);
  }

  function paint(seg) {
    if (seg.clear) { clearBoard(); history.push({ clear: 1 }); return; }
    history.push(seg);
    drawSeg(seg);
  }

  function drawSeg(seg) {
    if (seg.clear) { fillWhite(); return; }
    const c = ctx();
    const p = seg.p || [];
    if (!p.length) return;
    c.strokeStyle = seg.c; c.fillStyle = seg.c;
    c.lineWidth = seg.w * W; c.lineCap = 'round'; c.lineJoin = 'round';
    if (p.length === 1) {
      c.beginPath(); c.arc(p[0][0] * W, p[0][1] * H, (seg.w * W) / 2, 0, Math.PI * 2); c.fill();
      return;
    }
    c.beginPath();
    c.moveTo(p[0][0] * W, p[0][1] * H);
    for (let i = 1; i < p.length; i++) c.lineTo(p[i][0] * W, p[i][1] * H);
    c.stroke();
  }

  // ---------- 그리기 (그리는 사람만) ----------
  const canDraw = () => st && st.status === 'drawing' && st.is_drawer && !st.paused;

  function pos(e) {
    const r = canvas().getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
  }

  function bindCanvas() {
    const cv = canvas();
    cv.addEventListener('pointerdown', (e) => {
      if (!canDraw()) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      cur = { c: eraser ? '#ffffff' : color, w: (eraser ? Math.max(size, 24) * 1.6 : size) / W, p: [pos(e)], sent: 0 };
      paint({ c: cur.c, w: cur.w, p: [cur.p[0]] });
    });
    cv.addEventListener('pointermove', (e) => {
      if (!cur) return;
      const pt = pos(e);
      const last = cur.p[cur.p.length - 1];
      if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.002) return;
      cur.p.push(pt);
      paint({ c: cur.c, w: cur.w, p: [last, pt] });
    });
    const end = () => { if (cur) { queue(); cur = null; flush(); } };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  // 아직 안 보낸 부분을 조각으로 (앞 조각의 마지막 점부터 이어서)
  function queue() {
    if (!cur || cur.p.length <= cur.sent) return;
    const from = Math.max(0, cur.sent - 1);
    outbox.push({ c: cur.c, w: Math.round(cur.w * 100000) / 100000, p: cur.p.slice(from) });
    cur.sent = cur.p.length;
  }

  let sending = false;
  async function flush() {
    queue();
    if (sending || !outbox.length || !st) return;
    sending = true;
    const batch = outbox.splice(0, outbox.length);
    try { await rpc('qz_draw_push', { p_token: token, p_turn: st.turn, p_data: batch }); }
    catch (e) { /* 연결이 잠깐 끊겨도 그리던 건 내 화면에 남아요 */ }
    finally { sending = false; }
  }

  // ---------- 도구 ----------
  function drawTools() {
    $('#tools').innerHTML = `
      <div class="tool-group" role="group" aria-label="펜 색">
        ${COLORS.map((c) => `<button type="button" class="swatch ${!eraser && c === color ? 'on' : ''}" data-color="${c}" style="--c:${c}" aria-label="펜 색 ${c}"></button>`).join('')}
      </div>
      <div class="tool-group" role="group" aria-label="펜 굵기">
        ${SIZES.map((s) => `<button type="button" class="size ${s.w === size ? 'on' : ''}" data-size="${s.w}" aria-label="${s.label}"><i style="width:${Math.max(4, s.w / 1.6)}px;height:${Math.max(4, s.w / 1.6)}px"></i></button>`).join('')}
      </div>
      <div class="tool-group">
        <button type="button" class="tool ${eraser ? 'on' : ''}" data-tool="eraser">지우개</button>
        <button type="button" class="tool" data-tool="clear">전체 지우기</button>
      </div>`;
  }

  function bindTools() {
    $('#tools').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !canDraw()) return;
      if (b.dataset.color) { color = b.dataset.color; eraser = false; }
      else if (b.dataset.size) size = +b.dataset.size;
      else if (b.dataset.tool === 'eraser') eraser = !eraser;
      else if (b.dataset.tool === 'clear') {
        paint({ clear: 1 });
        outbox.push({ clear: 1 });
        flush();
      }
      drawTools();
    });
  }

  // ---------- 화면 ----------
  function render() {
    const s = st;
    $('#tools').classList.toggle('off', !canDraw());

    // 오른쪽 위 제시어
    let word = '';
    if (s.status === 'drawing' && s.is_drawer) {
      word = `<small>제시어</small><b>${esc(s.word)}</b><span>${esc(s.category || '')}</span>
        ${s.solved.length || s.paused ? '' : `<button class="sbtn" id="pass" type="button">어려워요, 다른 단어${s.swaps ? ` (${s.swaps}번 바꿈)` : ''}</button>`}`;
    } else if (s.status === 'drawing') {
      word = `<small>제시어 · ${esc(s.category || '')}</small><b class="slots">${'<i></i>'.repeat(s.word_len || 0)}</b><span>${s.word_len}글자</span>`;
    }

    $('#word-card').innerHTML = word;
    $('#word-card').hidden = !word;
    const pass = $('#pass');
    if (pass) pass.onclick = async () => {
      pass.disabled = true;
      cur = null; outbox.length = 0;          // 그리던 선은 버리고
      try {
        await rpc('qz_draw_pass', { p_token: token, p_turn: s.turn });
        clearBoard();                           // 내 그림판도 지우기 (다른 사람은 서버의 '지우기' 조각으로)
        await poll();
      } catch (ex) { pass.disabled = false; sayUntil = Date.now() + 3000; $('#draw-say').textContent = ex.message; }
    };

    // 가운데 안내 (시작 전, 정답 공개)
    const cover = $('#board-cover');
    if (s.status === 'idle') {
      const n = s.players.length;
      const ended = !!s.note;
      const game = (s.game || []);
      cover.innerHTML = ended
        ? `<h2>게임이 끝났어요</h2>
          <p>${esc(s.note)}${s.game_turns ? ` ${s.game_turns}차례 했어요.` : ''}</p>
          ${game.length ? `<ol class="game-rank">${game.map((t) => `<li class="${t.name === me ? 'is-me' : ''}"><b>${esc(t.name)}</b><span>${t.score}점</span></li>`).join('')}</ol>` : '<p class="muted-line">이번 게임에서는 아무도 점수를 얻지 못했어요.</p>'}
          ${n >= 2 ? '<button class="btn" id="draw-start" type="button">다시 시작하기</button>' : '<p class="muted-line">친구가 한 명 더 들어오면 다시 시작할 수 있어요.</p>'}`
        : `<h2>그림 맞히기</h2>
          <p>한 명이 60초 동안 제시어를 그리고, 나머지가 맞혀요.<br>먼저 맞힐수록 점수가 커요 (3점, 2점, 그다음 1점). 그린 사람은 맞힌 사람 한 명마다 1점.</p>
          ${n >= 2 ? '<button class="btn" id="draw-start" type="button">시작하기</button>' : '<p class="muted-line">친구가 한 명 더 들어오면 시작할 수 있어요.</p>'}
          ${s.top.length ? `<div class="top-mini">${s.top.slice(0, 5).map((t, i) => `<span>${i + 1}. ${esc(t.name)} ${t.score}점</span>`).join('')}</div>` : ''}`;
      cover.hidden = false;
      const startBtn = $('#draw-start');
      if (startBtn) startBtn.onclick = async () => {
        startBtn.disabled = true;
        try { await rpc('qz_draw_start', { p_token: token }); await poll(); }
        catch (ex) { startBtn.disabled = false; sayUntil = Date.now() + 4000; $('#draw-say').textContent = ex.message; }
      };
    } else if (s.paused) {
      const who = esc(s.pause_by || '');
      const drawerAway = s.players.some((p) => p.away && p.drawer);
      cover.innerHTML = `<h2>잠깐 멈췄어요</h2>
        <p>${s.pause_reason === 'away' ? `그리는 사람(${who}님)이 잠깐 자리를 비웠어요. 돌아오면 바로 이어서 해요.` : `${who}님이 게임을 멈췄어요.`}</p>
        ${s.pause_reason === 'manual' && !drawerAway ? '<button class="btn" id="draw-resume" type="button">이어서 하기</button>' : ''}
        <p class="muted-line" id="pause-in"></p>`;
      cover.hidden = false;
      const rs = $('#draw-resume');
      if (rs) rs.onclick = async () => {
        rs.disabled = true;
        try { await rpc('qz_draw_pause', { p_token: token, p_pause: false }); await poll(); }
        catch (ex) { rs.disabled = false; sayUntil = Date.now() + 4000; $('#draw-say').textContent = ex.message; }
      };
    } else if (s.status === 'reveal') {
      cover.innerHTML = `<h2>정답은 <em>${esc(s.word || '')}</em></h2>
        <p>${s.solved.length ? `맞힌 사람: ${s.solved.map(esc).join(', ')}` : '아무도 못 맞혔어요.'}</p>
        <p class="muted-line" id="next-in"></p>`;
      cover.hidden = false;
    } else cover.hidden = true;

    // 게임 끝내기 (두 번 눌러야 끝나요)
    const endBtn = $('#draw-end');
    endBtn.hidden = s.status === 'idle';
    $('#draw-pause').hidden = s.status === 'idle' || s.paused;
    if (s.status === 'idle') { endArmed = false; endBtn.textContent = '게임 끝내기'; }

    // 사람 칸 (모두 같은 크기)
    $('#seats').innerHTML = s.players.map((p) => {
      let line = '<span class="seat-idle">…</span>';
      if (p.away) line = '<span class="seat-away">자리 비움</span>';
      else if (p.drawer && s.status !== 'idle') line = '<span class="seat-drawing">✏️ 그리는 중</span>';
      else if (p.correct) line = `<span class="seat-ok">정답! +${p.turn_pts}</span>`;
      else if (p.last) line = `<span class="bubble">${esc(p.last)}</span>`;
      return `<div class="seat ${p.drawer && s.status !== 'idle' ? 'is-drawer' : ''} ${p.correct ? 'is-ok' : ''} ${p.me ? 'is-me' : ''}">
        <div class="seat-top"><b>${esc(p.name)}${p.me ? ' (나)' : ''}</b><span>${p.score}점</span></div>
        <div class="seat-line">${line}</div></div>`;
    }).join('');

    // 반응 버튼: 그리는 사람 빼고, 그리는 중이거나 정답 공개 때
    const canReact = (s.status === 'drawing' || s.status === 'reveal') && !s.is_drawer;
    $('#react-bar').querySelectorAll('.react').forEach((b) => { b.disabled = !canReact; });
    $('#react-bar').classList.toggle('off', !canReact);

    // 정답 입력
    const input = $('#guess-input');
    const meP = s.players.find((p) => p.me);
    let ph = '정답 입력';
    let can = s.status === 'drawing' && !s.is_drawer && !(meP && meP.correct) && !s.paused;
    if (s.paused) ph = '잠깐 멈춘 중이에요';
    else if (s.status !== 'drawing') ph = s.status === 'idle' ? '게임이 시작되면 정답을 쓸 수 있어요' : '다음 차례를 기다려요';
    else if (s.is_drawer) ph = '그리는 사람은 정답을 쓸 수 없어요';
    else if (meP && meP.correct) ph = '맞혔어요! 다른 친구를 기다려요';
    input.disabled = !can;
    input.placeholder = ph;
    $('#guess-send').disabled = !can;
  }

  function updateClock() {
    const t = $('#timer');
    if (!st) return;
    const pin = $('#pause-in');
    if (pin && st.paused) {
      const sec = Math.max(0, Math.ceil((pauseEnd - Date.now()) / 1000));
      pin.textContent = `${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, '0')}초 안에 이어서 하지 않으면 게임이 끝나요.`;
    }
    if (st.status === 'drawing') {
      const now = st.paused ? deadline - pausedLeft * 1000
        : awayFrozen != null ? deadline - awayFrozen * 1000 : Date.now();   // 멈췄으면 시간 고정
      const left = Math.max(0, Math.ceil((deadline - now) / 1000));
      t.classList.toggle('paused', !!st.paused || awayFrozen != null);
      t.hidden = false;
      t.textContent = `${left}초`;
      t.classList.toggle('hurry', left <= 10);
      t.style.setProperty('--p', `${Math.max(0, Math.min(1, (deadline - now) / 60000)) * 100}%`);
    } else t.hidden = true;
    const next = $('#next-in');
    if (next && st.status === 'reveal') {
      const left = Math.max(0, Math.ceil((revealEnd - Date.now()) / 1000));
      next.textContent = `${left}초 뒤에 다음 차례가 시작돼요.`;
    }
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_draw_state', { p_token: token, p_since: since });
      // 나간 뒤에 늦게 도착한 응답: 서버에는 '접속 중'으로 남았으니 다시 나가기
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'draw' }).catch(() => {}); return; }
      if (s.turn !== turn || (s.status === 'idle' && st && st.status !== 'idle')) {   // 새 차례나 게임 끝: 그림판 비우기
        turn = s.turn; since = 0; clearBoard(); drawnTurn = -1;
      }
      // 그리는 사람은 자기가 그린 건 이미 화면에 있으니, 새로고침 직후 한 번만 서버 그림을 그려요
      const replay = !(s.is_drawer && s.status === 'drawing' && drawnTurn === s.turn);
      if (replay) s.strokes.forEach((k) => k.d.forEach(paint));
      if (s.is_drawer && s.status === 'drawing') drawnTurn = s.turn;
      if (s.strokes.length) since = s.strokes[s.strokes.length - 1].id;
      if (s.left != null) deadline = Date.now() + s.left * 1000;
      pausedLeft = s.paused ? (s.left || 0) : 0;
      if (s.pause_left != null) pauseEnd = Date.now() + s.pause_left * 1000;
      if (s.reveal_left != null) revealEnd = Date.now() + s.reveal_left * 1000;
      (s.reacts || []).forEach((r) => {
        if (seenReacts.has(r.id)) return;
        seenReacts.add(r.id);
        floatReact(r.kind, r.name);
      });
      // 맞히는 사람에게: 제시어가 바뀌었다고 알려 주기
      if (st && st.turn === s.turn && s.swaps > (st.swaps || 0) && !s.is_drawer) {
        sayUntil = Date.now() + 3500;
        $('#draw-say').textContent = '그리는 사람이 제시어를 바꿨어요. 새 그림을 맞혀 보세요!';
      }
      st = s;
      if (onRooms) onRooms(s.rooms);
      render();
      updateClock();
      if (sayUntil && Date.now() > sayUntil) { $('#draw-say').textContent = ''; sayUntil = 0; }
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      sayUntil = Date.now() + 4000;
      $('#draw-say').textContent = ex.message;
    }
    if (document.hidden || blurAway) return;   // 자리 비운 동안은 묻지 않기 (돌아오면 다시 시작)
    timer = setTimeout(poll, st && st.is_drawer && st.status === 'drawing' ? 1200 : 700);
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    bindCanvas();
    bindTools();
    $('#react-bar').addEventListener('click', async (e) => {
      const b = e.target.closest('.react');
      if (!b || b.disabled || !st) return;
      if (Date.now() - lastReact < 1000) return;   // 1초에 한 번
      lastReact = Date.now();
      floatReact(b.dataset.kind, me);
      try {
        const r = await rpc('qz_draw_react', { p_token: token, p_turn: st.turn, p_kind: b.dataset.kind });
        if (r && r.id) seenReacts.add(r.id);
      } catch (ex) { sayUntil = Date.now() + 3000; $('#draw-say').textContent = ex.message; }
    });
    $('#draw-pause').addEventListener('click', async () => {
      const b = $('#draw-pause');
      b.disabled = true;
      try { await rpc('qz_draw_pause', { p_token: token, p_pause: true }); await poll(); }
      catch (ex) { sayUntil = Date.now() + 4000; $('#draw-say').textContent = ex.message; }
      finally { b.disabled = false; }
    });
    // 돌아왔을 때나 브라우저가 그림판을 되살렸을 때 다시 그리기
    canvas().addEventListener('contextrestored', redraw);
    addEventListener('pageshow', () => { if (active) redraw(); });
    // 그리는 사람이 다른 창·다른 프로그램을 누르면(창이 보여도) 2초 뒤 자리 비움 → 시간 멈춤
    addEventListener('blur', () => {
      if (!active) return;
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!active || document.hasFocus() || !st || !st.is_drawer || st.status !== 'drawing') return;
        blurAway = true;
        freezeMine();
        clearTimeout(timer);
        flush();
        rpc('qz_draw_away', { p_token: token, p_away: true }).catch(() => {});
      }, 2000);
    });
    addEventListener('focus', () => {
      clearTimeout(blurTimer);
      if (!active || !blurAway) return;
      blurAway = false;
      awayFrozen = null;
      redraw();
      rpc('qz_draw_away', { p_token: token, p_away: false }).catch(() => {}).finally(poll);
    });
    // 다른 탭·다른 앱으로 가면 '자리 비움'으로 알리고 게임 시간을 멈춰요. 돌아오면 이어서.
    document.addEventListener('visibilitychange', () => {
      if (!active) return;
      if (document.hidden) {
        freezeMine();
        clearTimeout(timer);
        flush();
        rpc('qz_draw_away', { p_token: token, p_away: true }, { keepalive: true }).catch(() => {});
      } else {
        if (!blurAway) awayFrozen = null;
        redraw();
        rpc('qz_draw_away', { p_token: token, p_away: false }).catch(() => {}).finally(poll);
      }
    });
    $('#draw-end').addEventListener('click', async () => {
      const b = $('#draw-end');
      if (!endArmed) {
        endArmed = true;
        b.textContent = '한 번 더 누르면 끝나요';
        setTimeout(() => { endArmed = false; if (!b.hidden) b.textContent = '게임 끝내기'; }, 3000);
        return;
      }
      endArmed = false;
      b.disabled = true;
      try { await rpc('qz_draw_end', { p_token: token }); await poll(); }
      catch (ex) { sayUntil = Date.now() + 4000; $('#draw-say').textContent = ex.message; }
      finally { b.disabled = false; }
    });
    $('#guess-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#guess-input');
      const v = input.value.trim();
      if (!v || !st) return;
      input.value = '';
      try {
        const r = await rpc('qz_draw_guess', { p_token: token, p_turn: st.turn, p_guess: v });
        sayUntil = Date.now() + 3000;
        $('#draw-say').innerHTML = r.correct ? `<span class="ok-msg">정답! +${r.pts || 0}점</span>` : `'${esc(v)}'는 아니에요.`;
        poll();
      } catch (ex) { $('#draw-say').textContent = ex.message; }
      input.focus();
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    drawTools();
    active = true;
    turn = -1; since = 0; drawnTurn = -1; st = null;
    clearBoard();
    poll();
    clearInterval(tickTimer); tickTimer = setInterval(updateClock, 250);
    clearInterval(flushTimer); flushTimer = setInterval(flush, 200);
  }

  function exit() {
    active = false;
    clearTimeout(timer); clearInterval(tickTimer); clearInterval(flushTimer);
    flush();
  }

  return { enter, exit };
})();
