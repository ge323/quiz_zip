// 숫자 야구: 3자리 / 4자리, 두 사람이 번갈아 상대 숫자 맞히기
const QZBaseball = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false;
  let resignArmed = false, showSecret = false;
  let marks = new Array(10).fill(false);   // 위쪽 0~9 표시 (내 화면에만)
  let marksGame = -1;
  let lastCount = -1;

  // ok: true = 초록, 'plain' = 보통 글씨, 그 밖 = 빨강(오류)
  const say = (msg, ok) => { $('#bb-say').innerHTML = msg ? `<span class="${ok === 'plain' ? 'bb-plain' : ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const result = (g) => (g.s === st.digits ? '<b class="ok-msg">정답!</b>' : g.s || g.b ? `${g.s ? `${g.s}S` : ''} ${g.b ? `${g.b}B` : ''}`.trim() : '<span class="bb-out">아웃</span>');

  // 숫자 표시는 판마다 따로 기억 (새로고침해도 그대로)
  function loadMarks(game) {
    if (marksGame === game) return;
    marksGame = game;
    marks = new Array(10).fill(false);
    try {
      const saved = JSON.parse(localStorage.getItem('qz-bb-marks') || '{}');
      if (saved.game === game && Array.isArray(saved.m)) marks = saved.m.map(Boolean);
    } catch (e) { /* 없으면 새로 */ }
  }
  function saveMarks() {
    try { localStorage.setItem('qz-bb-marks', JSON.stringify({ game: marksGame, m: marks })); } catch (e) { /* 무시 */ }
  }

  function drawPad() {
    $('#bb-pad').innerHTML = `${marks.map((x, d) => `<button type="button" class="bb-digit ${x ? 'x' : ''}" data-d="${d}"
        aria-pressed="${x}" aria-label="${d}${x ? ', 없는 숫자로 표시함' : ''}">${d}</button>`).join('')}
      <button type="button" class="link bb-clear" id="bb-clear">표시 지우기</button>`;
  }

  function render() {
    const s = st;
    loadMarks(s.game);
    const seat = s.my_seat;
    const meKey = seat === 1 ? '1' : '2';
    const oppName = seat === 1 ? s.p2 : seat === 2 ? s.p1 : null;
    const myTurn = s.status === 'playing' && seat && s.turn === seat;
    const playing = s.status === 'setup' || s.status === 'playing';

    // 위: 제목, 자릿수
    const canDigits = !playing || (s.status === 'setup' && !s.set1 && !s.set2);
    $('#bb-head').innerHTML = `
      <div class="w-title"><b>숫자 야구</b><span>${s.digits}자리 · 서로 다른 숫자 0~9</span>
        <span class="seg w-mode" role="group" aria-label="자릿수">
          <button type="button" data-digits="3" class="${s.digits === 3 ? 'on' : ''}" ${canDigits ? '' : 'disabled'}>3자리</button>
          <button type="button" data-digits="4" class="${s.digits === 4 ? 'on' : ''}" ${canDigits ? '' : 'disabled'}>4자리</button></span></div>
      <p class="w-mode-desc">자리·숫자 모두 맞으면 S(스트라이크), 숫자만 맞으면 B(볼), 하나도 없으면 아웃. 아래 숫자를 누르면 X로 지워 둘 수 있어요 (내 화면에만 보여요).</p>
      ${seat && s.my_secret ? `<p class="bb-mine">내 숫자: <b>${showSecret ? esc(s.my_secret) : '●'.repeat(s.digits)}</b>
        <button type="button" class="link" id="bb-show">${showSecret ? '가리기' : '보기'}</button></p>` : ''}`;

    drawPad();

    // 결과 (끝났을 때)
    const end = $('#bb-end');
    if (s.status === 'over') {
      const again = seat === 1 ? s.again1 : seat === 2 ? s.again2 : false;
      const oppAgain = seat === 1 ? s.again2 : seat === 2 ? s.again1 : false;
      end.innerHTML = `<h2>${seat ? (s.draw ? '비겼어요' : s.winner === me ? '이겼어요!' : '졌어요') : '판이 끝났어요'}</h2>
        <p>${esc(s.note || '')}</p>
        <p class="bb-secrets">${esc(s.p1 || '?')}님 숫자 <b>${esc(s.secret1 || '?')}</b> · ${esc(s.p2 || '?')}님 숫자 <b>${esc(s.secret2 || '?')}</b></p>
        ${seat ? (oppAgain && !again ? `<p><b>${esc(oppName || '')}</b>님이 한 판 더 하재요! (순서 바꿔서)</p>
            <div class="om-ask-btns"><button class="btn" type="button" data-act="again">좋아요</button><button class="sbtn" type="button" data-act="decline">그만할래요</button></div>`
          : again ? `<p class="muted-line">${oppName ? `${esc(oppName)}님의 대답을 기다리는 중…` : '상대가 앉기를 기다리는 중…'}</p>`
          : '<div class="om-ask-btns"><button class="btn" type="button" data-act="again">다시 하기</button></div>') : ''}
        ${s.decline ? `<p class="om-decline">${esc(s.decline)}</p>` : ''}`;
      end.hidden = false;
    } else end.hidden = true;

    // 입력
    const input = $('#bb-input');
    const send = $('#bb-send');
    let ph = '', can = false, label = '보내기';
    if (s.status === 'setup' && seat) {
      const mySet = seat === 1 ? s.set1 : s.set2;
      can = !mySet; label = '정하기';
      ph = mySet ? `${oppName || '상대'}님이 숫자를 정하는 중이에요` : `내 비밀 숫자 ${s.digits}자리 (서로 다른 숫자)`;
    } else if (s.status === 'playing' && seat) {
      can = myTurn;
      ph = myTurn ? (s.last_chance ? `마지막 기회! ${oppName}님 숫자 ${s.digits}자리` : `${oppName}님 숫자 ${s.digits}자리를 맞혀 보세요`) : `${oppName}님 차례예요`;
    } else if (!seat) ph = s.status === 'playing' || s.status === 'setup' ? '구경 중이에요' : '오른쪽에서 자리에 앉으면 시작해요';
    else ph = '판이 끝났어요';
    input.disabled = !can; send.disabled = !can; send.textContent = label;
    input.maxLength = s.digits;
    input.placeholder = ph;
    input.dataset.mode = s.status === 'setup' ? 'secret' : 'guess';

    // 추측 표: 내 추측 / 상대 추측 (구경이면 1번·2번)
    const gs = s.guesses || [];
    const table = (title, list, note) => `<div class="bb-col"><h3>${title}</h3>
      ${list.length ? `<table class="w-table bb-table"><thead><tr><th>#</th><th>숫자</th><th>결과</th></tr></thead>
        <tbody>${list.slice().reverse().map((g) => `<tr class="${g.s === s.digits ? 'w-answer' : ''}"><td class="w-seq">${g.n}</td>
          <td class="bb-num">${esc(g.guess)}</td><td>${result(g)}</td></tr>`).join('')}</tbody></table>`
        : `<p class="w-empty">${note}</p>`}</div>`;
    if (seat) {
      const mine = gs.filter((g) => g.seat === seat);
      const theirs = gs.filter((g) => g.seat !== seat);
      $('#bb-tables').innerHTML = table('내 추측', mine, '아직 추측하지 않았어요.') + table(`${esc(oppName || '상대')}님 추측 (내 숫자를 맞히는 중)`, theirs, '아직 없어요.');
    } else {
      $('#bb-tables').innerHTML = table(`${esc(s.p1 || '1번')}님 추측`, gs.filter((g) => g.seat === 1), '아직 없어요.')
        + table(`${esc(s.p2 || '2번')}님 추측`, gs.filter((g) => g.seat === 2), '아직 없어요.');
    }

    // 오른쪽: 자리, 상태
    const seatBox = (n, name) => {
      const mine = seat === n;
      const turnNow = s.status === 'playing' && s.turn === n;
      const setDone = n === 1 ? s.set1 : s.set2;
      return `<div class="om-seat ${turnNow ? 'turn' : ''}">
        <span class="bb-badge">${n === 1 ? '먼저' : '나중'}</span>
        <div><small>${n === 1 ? '먼저 하는 사람' : '나중에 하는 사람'}</small><b>${name ? `${esc(name)}${mine ? ' (나)' : ''}` : '빈자리'}</b></div>
        ${!playing && !name ? `<button class="sbtn" type="button" data-sit="${n}">여기 앉기</button>` : ''}
        ${s.status === 'setup' && name ? `<span class="om-turn">${setDone ? '숫자 정함' : '정하는 중'}</span>` : ''}
        ${turnNow ? '<span class="om-turn">차례</span>' : ''}
      </div>`;
    };
    let status = '';
    if (s.status === 'setup') status = '둘 다 비밀 숫자를 정하면 시작해요.';
    else if (s.status === 'playing') status = s.last_chance ? `${s.p1}님이 맞혔어요! ${s.p2}님 마지막 기회예요.` : myTurn ? '내 차례예요.' : seat ? '상대가 생각하는 중이에요.' : `${s.turn === 1 ? s.p1 : s.p2}님 차례예요.`;
    else if (s.status === 'over') status = s.note || '';
    else status = '두 자리에 한 명씩 앉으면 시작해요.';
    $('#bb-side').innerHTML = `${seatBox(1, s.p1)}${seatBox(2, s.p2)}
      <p class="om-status ${s.status === 'over' ? 'over' : ''}">${esc(status)}</p>
      <div class="om-actions">
        ${playing && seat ? `<button class="sbtn om-resign" type="button" data-act="resign">${resignArmed ? '정말 기권할까요?' : '기권'}</button>` : ''}
        ${seat && !playing ? '<button class="sbtn" type="button" data-act="stand">자리에서 일어나기</button>' : ''}
      </div>
      ${s.watchers.length ? `<h3>${playing ? '구경하는 사람' : '들어와 있는 사람 (아직 안 앉음)'}</h3><p class="om-watchers">${s.watchers.map(esc).join(', ')}</p>` : ''}
      ${s.records.length ? `<h3>기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>승</th><th>패</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.win}</td><td>${r.lose}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }

  async function act(fn, args = {}) {
    try { await rpc(fn, { p_token: token, ...args }); say(''); await poll(); }
    catch (ex) { say(ex.message); }
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_bb_state', { p_token: token });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'baseball' }).catch(() => {}); return; }
      const wasMine = st && st.status === 'playing' && st.my_seat && st.turn === st.my_seat;
      st = s;
      if (onRooms) onRooms(s.rooms);
      render();
      const nowMine = s.status === 'playing' && s.my_seat && s.turn === s.my_seat;
      if (nowMine && !wasMine) { $('#bb-input').focus(); if (s.guesses.length) say(s.last_chance ? '상대가 맞혔어요! 마지막 기회예요.' : '내 차례예요.', true); }
      if (s.guesses.length !== lastCount) lastCount = s.guesses.length;
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    timer = setTimeout(poll, document.hidden ? 8000 : st && st.my_seat ? 1500 : 3000);
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#bb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#bb-input');
      const v = input.value.replace(/\s/g, '');
      if (!v || !st) return;
      $('#bb-send').disabled = true;
      try {
        if (input.dataset.mode === 'secret') {
          await rpc('qz_bb_secret', { p_token: token, p_game: st.game, p_secret: v });
          say('내 숫자를 정했어요.', true);
        } else {
          const r = await rpc('qz_bb_guess', { p_token: token, p_game: st.game, p_guess: v });
          say(r.s === st.digits ? '정답!' : `${v} → ${r.s || r.b ? `${r.s}S ${r.b}B` : '아웃'}`, r.s === st.digits ? true : 'plain');
        }
        input.value = '';
        await poll();
      } catch (ex) {
        say(ex.message);
        $('#bb-send').disabled = false;
        input.select();
      }
    });
    // 숫자만 입력
    $('#bb-input').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/[^0-9]/g, ''); });
    $('#bb-pad').addEventListener('click', (e) => {
      if (e.target.closest('#bb-clear')) { marks = new Array(10).fill(false); saveMarks(); drawPad(); return; }
      const b = e.target.closest('[data-d]');
      if (!b) return;
      marks[+b.dataset.d] = !marks[+b.dataset.d];
      saveMarks(); drawPad();
    });
    $('#bb-head').addEventListener('click', (e) => {
      if (e.target.closest('#bb-show')) { showSecret = !showSecret; render(); return; }
      const d = e.target.closest('[data-digits]');
      if (d && !d.disabled) act('qz_bb_digits', { p_digits: +d.dataset.digits });
    });
    const onAct = (e) => {
      const sit = e.target.closest('[data-sit]');
      if (sit) return act('qz_bb_sit', { p_seat: +sit.dataset.sit });
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'resign') {
        if (!resignArmed) { resignArmed = true; render(); setTimeout(() => { resignArmed = false; if (st) render(); }, 3000); return; }
        resignArmed = false; return act('qz_bb_resign');
      }
      return act({ again: 'qz_bb_again', decline: 'qz_bb_decline', stand: 'qz_bb_stand' }[a]);
    };
    $('#bb-side').addEventListener('click', onAct);
    $('#bb-end').addEventListener('click', onAct);
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; showSecret = false; lastCount = -1;
    say('');
    poll();
  }
  function exit() { active = false; clearTimeout(timer); }

  return { enter, exit };
})();
