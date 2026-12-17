// 오목: 15×15, 흑이 먼저, 다섯 개 이상 이으면 승리
const QZOmok = (() => {
  const { rpc, esc, $ } = QZ;
  const N = 15;
  const STARS = [48, 56, 112, 168, 176];   // 화점 (3,3) (3,11) (7,7) (11,3) (11,11)

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false, resignArmed = false, sending = false;
  let boardKey = '';
  let coverClosed = -1;   // '판 보기'를 누른 판 번호 (끝난 판을 다시 보려고)
  let deadline = 0, pauseEnd = 0, pausedLeft = 0, tickTimer = null;
  let blurTimer = null, blurAway = false, awayFrozen = null;   // 내가 다른 화면을 보는 중

  const say = (msg, ok) => { $('#omok-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const myTurn = () => st && st.status === 'playing' && !st.paused && st.my_color && st.my_color === st.turn;
  const playingSeat = () => st && st.status === 'playing' && !!st.my_color;
  const secLeft = () => {
    if (!st || st.status !== 'playing') return null;
    if (st.paused) return Math.ceil(pausedLeft);
    if (awayFrozen != null) return Math.ceil(awayFrozen);
    return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  };

  function drawBoard() {
    const s = st;
    const key = [s.board, s.last, (s.win_line || []).join(','), myTurn(), s.my_color].join('|');
    if (key === boardKey) return;
    boardKey = key;
    const win = new Set(s.win_line || []);
    let html = '';
    for (let i = 0; i < N * N; i++) {
      const c = s.board[i];
      const cls = ['pt'];
      if (c === 'B') cls.push('b'); else if (c === 'W') cls.push('w');
      if (i === s.last) cls.push('last');
      if (win.has(i)) cls.push('win');
      if (STARS.includes(i)) cls.push('star');
      const r = Math.floor(i / N) + 1, col = i % N + 1;
      const label = `${r}행 ${col}열${c === 'B' ? ' 흑돌' : c === 'W' ? ' 백돌' : ''}`;
      html += `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${label}" ${c !== '.' || !myTurn() ? 'tabindex="-1"' : ''}></button>`;
    }
    $('#omok-board').innerHTML = html;
    $('#omok-board').classList.toggle('my-turn', myTurn());
    $('#omok-board').dataset.color = s.my_color || '';
  }

  function render() {
    const s = st;
    drawBoard();
    const seat = (color, name) => {
      const mine = s.my_color === color;
      const canSit = s.status !== 'playing' && !name;
      const turnNow = s.status === 'playing' && s.turn === color;
      const away = color === 'B' ? s.black_away : s.white_away;
      return `<div class="om-seat ${turnNow ? 'turn' : ''} ${mine ? 'mine' : ''}">
        <span class="om-stone ${color === 'B' ? 'b' : 'w'}" aria-hidden="true"></span>
        <div><small>${color === 'B' ? '흑 (먼저)' : '백'}</small>
          <b>${name ? `${esc(name)}${mine ? ' (나)' : ''}` : '빈자리'}</b></div>
        ${canSit ? `<button class="sbtn" type="button" data-sit="${color}">여기 앉기</button>` : ''}
        ${away ? '<span class="om-away">자리 비움</span>' : turnNow ? `<span class="om-turn"><span class="om-sec" data-clock>${secLeft() ?? ''}</span>초</span>` : ''}
      </div>`;
    };
    let status = '';
    if (s.status === 'playing' && s.paused) status = '잠깐 멈췄어요.';
    else if (s.status === 'playing') status = myTurn() ? '내 차례예요. 놓을 곳을 눌러 주세요.' : s.my_color ? '상대가 생각하는 중이에요.' : `구경 중이에요. ${s.turn === 'B' ? '흑' : '백'} 차례예요.`;
    else if (s.status === 'over') status = s.note || '판이 끝났어요.';
    else status = !s.black || !s.white ? '흑·백 자리에 한 명씩 앉으면 바로 시작해요.' : '';
    const seated = !!s.my_color;
    const myAgain = s.my_color === 'B' ? s.again_b : s.my_color === 'W' ? s.again_w : false;
    const oppAgain = s.my_color === 'B' ? s.again_w : s.my_color === 'W' ? s.again_b : false;
    const oppName = s.my_color === 'B' ? s.white : s.black;
    $('#omok-side').innerHTML = `
      ${seat('B', s.black)}${seat('W', s.white)}
      <p class="om-status ${s.status === 'over' ? 'over' : ''}">${esc(status)}</p>
      ${s.status === 'over' && seated && oppAgain && !myAgain ? `<div class="om-ask">
        <p><b>${esc(oppName || '')}</b>님이 한 판 더 하재요! (흑백 바꿔서)</p>
        <div class="om-ask-btns"><button class="btn" type="button" id="om-yes">좋아요</button>
        <button class="sbtn" type="button" id="om-no">그만할래요</button></div></div>` : ''}
      ${s.decline ? `<p class="om-decline">${esc(s.decline)}</p>` : ''}
      <div class="om-actions">
        ${s.status === 'playing' && seated ? `<button class="sbtn om-resign" type="button" id="om-resign">${resignArmed ? '정말 기권할까요?' : '기권'}</button>` : ''}
        ${s.status === 'over' && seated && !oppAgain ? (myAgain
          ? `<span class="om-wait">${oppName ? `${esc(oppName)}님의 대답을 기다리는 중…` : '상대가 앉기를 기다리는 중…'}</span>`
          : '<button class="btn" type="button" id="om-again">다시 하기</button>') : ''}
        ${seated && s.status !== 'playing' ? '<button class="sbtn" type="button" id="om-stand">자리에서 일어나기</button>' : ''}
      </div>
      ${s.status === 'playing' ? `<p class="om-moves">${s.moves}수째</p>` : ''}
      ${s.watchers.length ? `<h3>${s.status === 'playing' ? '구경하는 사람' : '들어와 있는 사람 (아직 안 앉음)'}</h3><p class="om-watchers">${s.watchers.map(esc).join(', ')}</p>` : ''}
      ${s.records.length ? `<h3>기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>승</th><th>패</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.win}</td><td>${r.lose}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }

  // 멈춤 안내 (판 위)
  function drawCover() {
    const cover = $('#omok-cover');
    if (st && st.status === 'playing' && st.paused) {
      cover.innerHTML = `<h2>잠깐 멈췄어요</h2><p>${st.pause_by === me ? '내 차례인데 다른 화면을 보고 있었어요.' : `${esc(st.pause_by || '')}님 차례인데 다른 화면을 보고 있어요. 돌아오면 바로 이어서 해요.`}</p><p class="muted-line" id="om-pause-left"></p>`;
      cover.hidden = false;
    } else if (st && st.status === 'over' && st.my_color) {
      const mine = st.my_color === 'B' ? st.again_b : st.again_w;
      const opp = st.my_color === 'B' ? st.again_w : st.again_b;
      const oppName = st.my_color === 'B' ? st.white : st.black;
      const won = st.winner === me;
      cover.innerHTML = `<h2>${st.winner ? (won ? '이겼어요!' : '졌어요') : '비겼어요'}</h2><p>${esc(st.note || '')}</p>
        ${opp && !mine ? `<p class="om-cover-ask"><b>${esc(oppName || '')}</b>님이 한 판 더 하재요!</p>
          <div class="om-ask-btns"><button class="btn" type="button" data-cover="yes">좋아요</button><button class="sbtn" type="button" data-cover="no">그만할래요</button></div>`
        : mine ? `<p class="muted-line">${oppName ? `${esc(oppName)}님의 대답을 기다리는 중…` : '상대가 앉기를 기다리는 중…'}</p>`
        : `<div class="om-ask-btns"><button class="btn" type="button" data-cover="yes">다시 하기</button></div>`}
        <button class="link om-cover-close" type="button" data-cover="close">판 보기</button>`;
      cover.hidden = coverClosed === st.game;
    } else cover.hidden = true;
  }

  // 0.25초마다 시계만 새로
  function tickClock() {
    const v = secLeft();
    document.querySelectorAll('#omok-side [data-clock]').forEach((el) => {
      el.textContent = v ?? '';
      el.closest('.om-turn')?.classList.toggle('hurry', v != null && v <= 10 && !st.paused);
    });
    const pl = $('#om-pause-left');
    if (pl && st && st.paused) {
      const sec = Math.max(0, Math.ceil((pauseEnd - Date.now()) / 1000));
      pl.textContent = `${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, '0')}초 안에 돌아오지 않으면 차례인 사람이 져요.`;
    }
  }

  // 다른 화면으로 가면 '자리 비움' 알리기 (두는 사람만)
  function goAway() {
    if (!playingSeat() || blurAway) return;
    blurAway = true;
    // 내 차례일 때만 내 화면 시계를 멈춰요 (상대 차례면 상대 시간은 계속 가요)
    awayFrozen = !st.paused && st.my_color === st.turn ? Math.max(0, (deadline - Date.now()) / 1000) : null;
    clearTimeout(timer);
    rpc('qz_omok_away', { p_token: token, p_away: true }, { keepalive: true }).catch(() => {});
  }
  function comeBack() {
    clearTimeout(blurTimer);
    if (!blurAway) return;
    blurAway = false; awayFrozen = null;
    rpc('qz_omok_away', { p_token: token, p_away: false }).catch(() => {}).finally(poll);
  }

  async function act(fn, args = {}) {
    try { await rpc(fn, { p_token: token, ...args }); say(''); await poll(); }
    catch (ex) { say(ex.message); }
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_omok_state', { p_token: token });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'omok' }).catch(() => {}); return; }
      const wasMine = myTurn();
      st = s;
      if (s.left != null) deadline = Date.now() + s.left * 1000;
      pausedLeft = s.paused ? (s.left || 0) : 0;
      if (s.pause_left != null) pauseEnd = Date.now() + s.pause_left * 1000;
      if (onRooms) onRooms(s.rooms);
      render();
      drawCover();
      tickClock();
      if (!wasMine && myTurn() && s.moves > 0) say('내 차례예요.', true);
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    if ((blurAway || document.hidden) && playingSeat()) return;   // 두는 중에 자리 비운 동안만 묻지 않기   // 자리 비운 동안은 묻지 않기
    timer = setTimeout(poll, document.hidden ? 8000 : st && st.my_color && st.status === 'playing' ? 1000 : 2000);
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#omok-board').addEventListener('click', async (e) => {
      const b = e.target.closest('.pt');
      if (!b || !myTurn() || sending) return;
      const i = +b.dataset.i;
      if (st.board[i] !== '.') return;
      sending = true;
      // 먼저 내 화면에 놓아 보여 주기
      st.board = st.board.slice(0, i) + st.my_color + st.board.slice(i + 1);
      st.last = i; st.turn = st.my_color === 'B' ? 'W' : 'B';
      boardKey = ''; render();
      try { await rpc('qz_omok_move', { p_token: token, p_game: st.game, p_pos: i }); say(''); }
      catch (ex) { say(ex.message); }
      finally { sending = false; boardKey = ''; poll(); }
    });
    document.addEventListener('visibilitychange', () => {
      if (!active) return;
      if (document.hidden) goAway(); else comeBack();
    });
    addEventListener('blur', () => {
      if (!active) return;
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => { if (active && !document.hasFocus()) goAway(); }, 2000);
    });
    addEventListener('focus', () => { if (active) comeBack(); });
    $('#omok-cover').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cover]');
      if (!b) return;
      if (b.dataset.cover === 'close') { coverClosed = st.game; drawCover(); return; }
      act(b.dataset.cover === 'yes' ? 'qz_omok_again' : 'qz_omok_decline');
    });
    $('#omok-side').addEventListener('click', (e) => {
      const sit = e.target.closest('[data-sit]');
      if (sit) return act('qz_omok_sit', { p_color: sit.dataset.sit });
      if (e.target.closest('#om-stand')) return act('qz_omok_stand');
      if (e.target.closest('#om-again') || e.target.closest('#om-yes')) return act('qz_omok_again');
      if (e.target.closest('#om-no')) return act('qz_omok_decline');
      if (e.target.closest('#om-resign')) {
        if (!resignArmed) { resignArmed = true; render(); setTimeout(() => { resignArmed = false; if (st) render(); }, 3000); return; }
        resignArmed = false;
        return act('qz_omok_resign');
      }
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; boardKey = ''; blurAway = false; awayFrozen = null;
    say('');
    poll();
    clearInterval(tickTimer); tickTimer = setInterval(tickClock, 250);
  }
  function exit() { active = false; clearTimeout(timer); clearInterval(tickTimer); clearTimeout(blurTimer); }

  return { enter, exit };
})();
