(() => {
  const { rpc, esc, $, hand, sheetResult, mindSheet, balanceSheet, bars, heatColor, lineChart, bindTips, C } = QZ;
  const CAT_ORDER = {
    general: ['한국사', '세계사·문화', '과학', '생물·건강', '세계 지리', '한국 문화·지리',
      '우주·지구', '약어·IT', '우리말·음식', '숫자·스포츠', '연도'],
    music: ['아이돌 그룹', 'K-pop 노래', '데뷔곡', '초성 퀴즈', '유닛·솔로', '서바이벌·오디션', '기록·화제', '가요 역사', '음악 상식', '클래식', '팝'],
    play: ['신조어', '이모지', '맞춤법'],
    mind: ['음식', '생활', '연예', '상상', '우리 중에'],
    balance: ['음식', '일상', '상상', '취향'],
  };

  let token = localStorage.getItem('qz-token');
  let me = localStorage.getItem('qz-name') || '';
  let track = localStorage.getItem('qz-room') || 'general';
  let view = 'room';
  let rooms = [];
  let state = null;
  let viewKey = '';
  // '방 나가기'를 누른 방: '다시 들어가기'를 누르기 전까지 상태를 묻지 않음(접속 표시 안 함). 다른 탭에 다녀오거나 새로고침해도 유지
  let leftSet = new Set();
  try { leftSet = new Set(JSON.parse(localStorage.getItem('qz-left') || '[]')); } catch (e) { /* 무시 */ }
  const saveLeft = () => { try { localStorage.setItem('qz-left', JSON.stringify([...leftSet])); } catch (e) { /* 무시 */ } };
  let readyMode = null;   // '방|회차': 혼자 들어온 채점 방은 준비 화면으로
  let timer = null;
  let busy = false;
  let resultKey = '';

  if (C.TITLE) { $('#wordmark').textContent = C.TITLE; document.title = C.TITLE; }

  // ---------- 로그인 ----------
  function showLogin(msg = '') {
    clearTimeout(timer);
    ['#room', '#stats'].forEach((s) => { $(s).hidden = true; });
    $('#rooms').hidden = true;
    $('#login').hidden = false;
    $('#me').innerHTML = '';
    $('#name').value = me;
    $('#login-err').textContent = msg;
    ($('#name').value ? $('#pin') : $('#name')).focus();
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#login-err').textContent = '';
    try {
      const r = await rpc('qz_join', { p_name: $('#name').value, p_pin: $('#pin').value });
      if (!r.ok) { $('#login-err').textContent = r.error; return; }
      token = r.token; me = r.name;
      localStorage.setItem('qz-token', token);
      localStorage.setItem('qz-name', me);
      $('#pin').value = '';
      start();
    } catch (ex) { $('#login-err').textContent = ex.message; }
  });

  function start() {
    $('#login').hidden = true;
    $('#rooms').hidden = false;
    $('#me').innerHTML = `${esc(me)} <button class="link" id="logout">로그아웃</button>`;
    $('#logout').onclick = () => {
      leave();
      localStorage.removeItem('qz-token');
      token = null;
      showLogin();
    };
    go(view, track);
  }

  // ---------- 방 이동 ----------
  function leave() {
    if (view === 'room' && token) rpc('qz_leave', { p_token: token, p_track: track }, { keepalive: true }).catch(() => {});
    if (view === 'friend' && token) rpc('qz_leave', { p_token: token, p_track: 'friend' }, { keepalive: true }).catch(() => {});
  }
  addEventListener('pagehide', leave);

  function go(nextView, nextTrack) {
    if ((view === 'room' && (nextView !== 'room' || (nextTrack && nextTrack !== track)))
        || (view === 'friend' && nextView !== 'friend')) leave();
    view = nextView;
    if (nextTrack) track = nextTrack;
    localStorage.setItem('qz-room', track);
    document.body.dataset.track = track;
    $('#room').hidden = view !== 'room';
    $('#stats').hidden = view !== 'stats';
    $('#friend').hidden = view !== 'friend';
    if (view === 'friend') document.body.dataset.track = 'mind';
    const isDraw = view === 'room' && kindOf(track) === 'draw';
    const isWord = view === 'room' && kindOf(track) === 'semantle';
    const isOmok = view === 'room' && kindOf(track) === 'omok';
    const isBB = view === 'room' && kindOf(track) === 'baseball';
    const isTY = view === 'room' && kindOf(track) === 'typing';
    const isST = view === 'room' && kindOf(track) === 'story';
    const isTW = view === 'room' && kindOf(track) === 'twenty';
    const isSP = view === 'room' && kindOf(track) === 'soup';
    const isTK = view === 'room' && kindOf(track) === 'talk';
    $('#talk').hidden = !isTK;
    if (isTK) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isTK && (typeof QZTalk !== 'undefined')) QZTalk.exit();
    $('#soup').hidden = !isSP;
    if (isSP) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isSP && (typeof QZSoup !== 'undefined')) QZSoup.exit();
    $('#twenty').hidden = !isTW;
    if (isTW) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isTW && (typeof QZTwenty !== 'undefined')) QZTwenty.exit();
    $('#story').hidden = !isST;
    if (isST) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isST && (typeof QZStory !== 'undefined')) QZStory.exit();
    $('#typing').hidden = !isTY;
    if (isTY) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isTY && (typeof QZTyping !== 'undefined')) QZTyping.exit();
    $('#baseball').hidden = !isBB;
    if (isBB) { $('#room').hidden = true; document.body.dataset.track = 'word'; }
    if (!isBB && (typeof QZBaseball !== 'undefined')) QZBaseball.exit();
    $('#omok').hidden = !isOmok;
    if (isOmok) { $('#room').hidden = true; document.body.dataset.track = 'mind'; }
    if (!isOmok && (typeof QZOmok !== 'undefined')) QZOmok.exit();
    $('#draw').hidden = !isDraw;
    $('#word').hidden = !isWord;
    if (isWord) $('#room').hidden = true;
    if (!isWord && (typeof QZWord !== 'undefined')) QZWord.exit();
    if (isDraw) { $('#room').hidden = true; document.body.dataset.track = 'mind'; }
    // 게임 파일(draw.js, word.js)이 아직 안 올라왔어도 사이트 나머지는 돌아가게
    if (!isDraw && (typeof QZDraw !== 'undefined')) QZDraw.exit();
    drawRooms();
    clearTimeout(timer);
    if ((isWord && !(typeof QZWord !== 'undefined')) || (isDraw && !(typeof QZDraw !== 'undefined')) || (isOmok && !(typeof QZOmok !== 'undefined')) || (isBB && !(typeof QZBaseball !== 'undefined')) || (isTY && !(typeof QZTyping !== 'undefined')) || (isST && !(typeof QZStory !== 'undefined')) || (isTW && !(typeof QZTwenty !== 'undefined')) || (isSP && !(typeof QZSoup !== 'undefined')) || (isTK && !(typeof QZTalk !== 'undefined'))) {
      $('#word').hidden = true; $('#draw').hidden = true; $('#omok').hidden = true; $('#baseball').hidden = true; $('#typing').hidden = true; $('#story').hidden = true; $('#twenty').hidden = true; $('#soup').hidden = true; $('#talk').hidden = true;
      $('#people').innerHTML = '';
      $('#room').hidden = false;
      $('#sheet-area').innerHTML = `<div class="sheet"><div class="empty"><h2>게임 파일을 불러오지 못했어요</h2><p>${isWord ? 'word.js' : isOmok ? 'omok.js' : isBB ? 'baseball.js' : isTY ? 'typing.js' : isST ? 'story.js' : isTW ? 'twenty.js' : isSP ? 'soup.js' : isTK ? 'talk.js' : 'draw.js'} 파일이 사이트에 올라가 있는지 확인하고 Ctrl+F5로 새로고침해 주세요.</p></div></div>`;
    } else if (isTK) {
      QZTalk.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isSP) {
      QZSoup.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isTW) {
      QZTwenty.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isST) {
      QZStory.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isTY) {
      QZTyping.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isBB) {
      QZBaseball.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isOmok) {
      QZOmok.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isWord) {
      QZWord.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (isDraw) {
      QZDraw.enter({ token, me, onRooms: (r) => { rooms = r; drawRooms(); } });
    } else if (view === 'room') {
      viewKey = ''; state = null;
      $('#sheet-area').innerHTML = ''; $('#people').innerHTML = ''; $('#room-leave').hidden = false; $('#room .people-note').hidden = false;
      const r = rooms.find((x) => x.track === track);
      $('#room-back').hidden = !(r && r.grp);
      if (leftSet.has(track)) showLeft(); else poll();
    } else if (view === 'friend') { drawFriend(); lobbyPoll(); }
    else loadStats();
  }

  function roomLabel(r) {
    if (r.kind === 'talk') {
      const t = r.online && r.status === 'answering' ? '고르는 중' : r.online && r.status === 'result' ? '토론 중' : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    if (r.kind === 'twenty' || r.kind === 'soup') {
      const t = r.online && r.status === 'answering' ? '푸는 중' : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    if (r.kind === 'story') {
      const t = r.online && r.status === 'answering' ? '쓰는 중' : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    if (r.kind === 'typing') {
      const t = r.online && r.status === 'answering' ? '치는 중' : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    if (r.kind === 'omok' || r.kind === 'baseball') {
      const t = r.online && r.status === 'answering' ? '두는 중' : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    if (r.kind === 'semantle') return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}하루 한 단어`;
    if (r.kind === 'draw') {
      const t = r.online ? ({ answering: '그리는 중', result: '정답 공개' }[r.status] || '대기 중') : '대기 중';
      return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${t}`;
    }
    // 방에 아무도 없으면 '푸는 중'·'채점' 대신 '준비 중'
    const here = view === 'room' && r.track === track ? 1 : 0;   // 내가 있는 방이면 나는 빼고 세기
    const s = r.online - here <= 0 && r.status === 'result' ? '다음 회차 준비 중'
      : !r.online && r.status === 'answering' ? `${r.round}회차 준비 중`
      : { idle: '시작 전', answering: `${r.round}회차 푸는 중`, result: `${r.round}회차 채점`, finished: '모두 풀었어요' }[r.status];
    return `${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${s}`;
  }

  const GROUP_NAME = { friend: '우정' };
  function drawRooms() {
    const list = rooms.length ? rooms : [{ track: 'general', name: '상식' }, { track: 'music', name: '아이돌·음악' }];
    const cur = list.find((r) => r.track === track);
    const html = [];
    const seen = new Set();
    list.forEach((r) => {
      if (!r.grp) {
        html.push(`<button class="room ${view === 'room' && r.track === track ? 'on' : ''}" data-track="${r.track}">
          <b>${esc(r.name)}</b><small>${r.status ? roomLabel(r) : '&nbsp;'}</small></button>`);
      } else if (!seen.has(r.grp)) {
        seen.add(r.grp);
        const members = list.filter((x) => x.grp === r.grp);
        const online = members.reduce((n, x) => n + (x.online || 0), 0);
        const on = view === 'friend' || (view === 'room' && cur && cur.grp === r.grp);
        html.push(`<button class="room ${on ? 'on' : ''}" data-grp="${r.grp}">
          <b>${esc(GROUP_NAME[r.grp] || r.grp)}</b><small>${online ? `<span class="live" aria-hidden="true"></span>${online}명, ` : ''}게임 ${members.filter((x) => x.kind !== 'lobby').length}개</small></button>`);
      }
    });
    html.push(`<button class="room ${view === 'stats' ? 'on' : ''}" data-track="stats"><b>기록</b><small>점수와 그래프</small></button>`);
    $('#rooms').innerHTML = html.join('');
  }
  $('#rooms').addEventListener('click', (e) => {
    const b = e.target.closest('.room');
    if (!b) return;
    if (b.dataset.grp) go('friend');
    else if (b.dataset.track === 'stats') go('stats');
    else go('room', b.dataset.track);
  });

  // ---------- 우정: 게임 고르기 ----------
  const GAME_INFO = {
    mind: { desc: '질문을 보고 가장 먼저 떠오르는 답을 써요. 다른 친구와 같은 답이면 통한 거예요.', ex: '치킨 하면 떠오르는 브랜드는?' },
    balance: { desc: '둘 중 하나를 골라요. 더 많은 친구가 고른 쪽을 고르면 점수를 받아요.', ex: '짜장면 vs 짬뽕' },
    draw: { desc: '한 명이 60초 동안 제시어를 그리고, 나머지가 맞혀요. 차례는 돌아가요.', ex: '고양이를 그려 볼까?' },
    talk: { desc: '밸런스 질문을 몰래 고르고 이유를 한 줄 써요. 모두 고르면 공개! 반박하고, 설득당하면 마음을 바꿔요.', ex: '연봉 1.5배 매일 야근 vs 지금 연봉 칼퇴' },
    soup: { desc: '이상한 상황이 하나 주어져요. 예/아니요 질문으로 숨은 사연을 알아내면 성공. AI가 답해 주고, 협동·개인 모드가 있어요.', ex: '왜 맑은 날 우산을 썼을까?' },
    twenty: { desc: 'AI가 단어 하나를 정해요. 예/아니요 질문 20번 안에 맞혀 보세요. 협동(같이 한 문제)과 개인 모드가 있어요.', ex: '살아 있어? → 아니요 · 먹을 수 있어? → 예' },
    story: { desc: '모두에게 같은 단어 3개가 나와요. 3분 안에 그 단어로 짧은 이야기를 쓰면 AI가 채점해요. 혼자서도 할 수 있어요.', ex: '우산 · 고양이 · 엘리베이터' },
    typing: { desc: '모두에게 같은 문장이 나와요. 빠르고 정확하게 치는 순서로 등수와 타수가 나와요.', ex: '가는 말이 고와야 오는 말이 곱다.' },
    baseball: { desc: '서로 비밀 숫자를 정하고 번갈아 맞혀요. 3자리·4자리 중에 골라요. 숫자 표만 보여서 조용해요.', ex: '123 → 1S 1B' },
    omok: { desc: '흑과 백 자리에 한 명씩 앉아 다섯 개를 먼저 이으면 이겨요. 나머지는 구경할 수 있어요.', ex: '시간 제한 없이 한 수씩' },
  };
  // 우정 탭(게임 고르는 화면)에 있는 동안: 여기 있다고 알리고, 방 목록 새로 받기
  async function lobbyPoll() {
    clearTimeout(timer);
    try {
      const s = await rpc('qz_lobby', { p_token: token });
      if (view !== 'friend') {   // 이미 다른 곳으로 갔으면 다시 빠지기
        rpc('qz_leave', { p_token: token, p_track: 'friend' }).catch(() => {});
        return;
      }
      rooms = s.rooms;
      drawRooms();
      drawFriend();
    } catch (ex) {
      if (ex.hint === 'login') { showLogin('다시 로그인해 주세요.'); return; }
    }
    if (view === 'friend') timer = setTimeout(lobbyPoll, document.hidden ? 10000 : 3000);
  }

  function drawFriend() {
    const games = rooms.filter((r) => r.grp === 'friend' && r.kind !== 'lobby');
    $('#game-cards').innerHTML = games.length ? games.map((r) => `
      <button class="game-card" data-track="${r.track}">
        <span class="game-name">${esc(r.name)}</span>
        <span class="game-desc">${esc((GAME_INFO[r.kind] || {}).desc || '')}</span>
        <span class="game-ex">예) ${esc((GAME_INFO[r.kind] || {}).ex || '')}</span>
        <span class="game-status">${r.status ? roomLabel(r) : ''}</span>
        <span class="game-go">들어가기</span>
      </button>`).join('')
      : '<p class="lead">우정 게임이 아직 준비되지 않았어요. 관리자에게 8단계 SQL 실행을 부탁해 주세요.</p>';
  }
  $('#game-cards').addEventListener('click', (e) => {
    const b = e.target.closest('.game-card');
    if (b) go('room', b.dataset.track);
  });
  $('#room-back').addEventListener('click', () => go('friend'));
  $('#draw-back').addEventListener('click', () => go('friend'));
  $('#omok-back').addEventListener('click', () => go('friend'));
  $('#bb-back').addEventListener('click', () => go('friend'));
  $('#ty-back').addEventListener('click', () => go('friend'));
  $('#st-back').addEventListener('click', () => go('friend'));
  $('#tw-back').addEventListener('click', () => go('friend'));
  $('#sp-back').addEventListener('click', () => go('friend'));
  $('#tk-back').addEventListener('click', () => go('friend'));

  // ---------- 방: 3초마다 상태 받기 ----------
  async function poll() {
    clearTimeout(timer);
    const myTrack = track;
    if (leftSet.has(myTrack)) return;
    try {
      const s = await rpc('qz_state', { p_token: token, p_track: myTrack });
      // 다른 방으로 옮긴 뒤 늦게 도착한 응답: 그 방에 '접속 중'으로 다시 찍혔으니 한 번 더 나가기
      if (view !== 'room' || track !== myTrack || leftSet.has(myTrack)) {
        rpc('qz_leave', { p_token: token, p_track: myTrack }).catch(() => {});
        return;
      }
      if (['draw', 'semantle', 'omok', 'baseball', 'typing', 'story', 'twenty', 'soup', 'talk'].includes(s.kind)) { rooms = s.rooms; go('room', myTrack); return; }
      // 방에 들어온 순간 채점 상태인데 다른 사람이 아무도 없으면, 지난 채점 결과 대신 준비 화면
      if (!state) {
        const others = ((s.rooms.find((r) => r.track === s.track) || {}).online || 1) - 1;
        readyMode = s.status === 'result' && others <= 0 ? `${s.track}|${s.round}` : null;
      }
      state = s;
      rooms = s.rooms;
      $('#room-back').hidden = !s.grp;
      drawRooms();
      render();
      notifyAppeals(s);
    } catch (ex) {
      if (ex.hint === 'login') { showLogin('다시 로그인해 주세요.'); return; }
      const say = $('#say'); if (say) say.textContent = ex.message;
    }
    if (view === 'room') timer = setTimeout(poll, document.hidden ? 10000 : 3000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && token && view === 'room' && !['draw', 'semantle', 'omok', 'baseball', 'typing', 'story', 'twenty', 'soup', 'talk'].includes(kindOf(track))) poll(); });

  // 방 나가기: 이 방에서 바로 빠져서 채점·회차 진행이 나를 기다리지 않게
  function showLeft() {
    // 방 목록이 아직 없으면(새로고침 직후) 한 번 받아 오기: 우정 대기실로 잠깐 묻고 바로 빠짐
    if (!rooms.length) {
      const t = track;
      rpc('qz_lobby', { p_token: token }).then((s) => {
        rpc('qz_leave', { p_token: token, p_track: 'friend' }).catch(() => {});
        rooms = s.rooms; drawRooms();
        if (view === 'room' && track === t && leftSet.has(t)) showLeft();
      }).catch(() => {});
    }
    $('#people').innerHTML = '';
    $('#room-leave').hidden = true;
    $('#room .people-note').hidden = true;
    $('#sheet-area').innerHTML = `<div class="sheet"><div class="empty">
      <h2>${esc(roomName())} 방에서 나왔어요</h2>
      <p>이제 이 방의 채점과 다음 회차는 나를 기다리지 않아요. 쓰던 답은 제출되지 않아요.</p>
      <button class="btn" id="rejoin" type="button">다시 들어가기</button></div></div>`;
    $('#rejoin').onclick = () => { leftSet.delete(track); saveLeft(); go('room', track); };
  }
  $('#room-leave').addEventListener('click', () => {
    if (view !== 'room' || !token) return;
    leftSet.add(track); saveLeft();
    clearTimeout(timer);
    rpc('qz_leave', { p_token: token, p_track: track }).catch(() => {});
    viewKey = ''; state = null;
    const r = rooms.find((x) => x.track === track);
    if (r && r.online) { r.online -= 1; drawRooms(); }   // 위 탭의 인원 수도 바로 줄이기
    showLeft();
  });

  const roomName = () => (rooms.find((r) => r.track === track) || {}).name || '';

  const kindOf = (t) => ((rooms.find((r) => r.track === t) || {}).kind || 'quiz');
  const isQuiz = () => !state || !state.kind || state.kind === 'quiz';

  function head(extra = '') {
    const s = state;
    return `<h1 class="subject">${esc(roomName())}${isQuiz() ? ' 영역' : ''}</h1>
      <div class="round-no">${s.round ? `제 ${s.round} 회` : ''}</div>
      <div class="fields"><span>성명<b>${esc(me)}</b></span><span id="count"></span>${extra}</div>`;
  }

  function counts() {
    const ps = state.players;
    return {
      sub: ps.filter((p) => p.state === '제출 완료').length,
      all: ps.filter((p) => p.state === '제출 완료' || p.state === '작성 중').length,
      on: ps.filter((p) => !['접속 끊김', '제외'].includes(p.state)).length,
      ready: ps.filter((p) => p.state === '다음 회차 대기').length,
    };
  }

  function render() {
    const s = state;
    $('#people').innerHTML = s.players.map((p) => `<span class="person" data-s="${esc(p.state)}">
      <span class="dot"></span>${esc(p.name)}${p.name === me ? ' (나)' : ''} <small>${esc(p.state)}</small></span>`).join('');

    const isReady = s.status === 'result' && readyMode === `${s.track}|${s.round}`;
    const key = [s.track, s.status, s.round, s.submitted, s.excluded, s.ready, s.note || '', isReady].join('|');
    // 결과 화면에서 점수나 이의 제기가 바뀌면 답안지만 다시 그리기 (펜 애니메이션 없이)
    const rkey = s.status === 'result' ? JSON.stringify([s.result.players, s.appeals]) : '';
    if (key === viewKey && rkey !== resultKey && s.status === 'result' && !isReady) { resultKey = rkey; drawResult(false); }
    if (key !== viewKey) {
      resultKey = rkey;
      const before = viewKey;
      viewKey = key;
      const area = $('#sheet-area');
      if (s.status === 'idle') area.innerHTML = empty(s.note ? '이 회차는 다시 해요' : '아직 시작 전이에요', s.note || '관리자가 회차를 시작하면 여기에 문제가 나와요.');
      else if (s.status === 'finished') area.innerHTML = empty('준비된 회차를 모두 풀었어요', '기록 탭에서 지금까지의 점수를 볼 수 있어요.');
      else if (s.status === 'answering' && s.excluded) area.innerHTML = empty('이번 회차는 쉬어 가요', '관리자가 이번 회차에서 제외했어요. 다음 회차부터 함께해요.');
      else if (s.status === 'answering' && !s.submitted) drawWriting();
      else if (s.status === 'answering') drawSubmitted();
      else if (isReady) area.innerHTML = `<div class="sheet"><div class="empty">
          <h2>${s.round}회차는 끝났어요</h2>
          <p>지난 채점 결과는 기록 탭에서 볼 수 있어요. 다음 회차를 시작할까요?</p>
          <button class="btn" id="ready" ${s.ready ? 'disabled' : ''}>${s.ready ? '기다리는 중' : '다음 회차 시작'}</button>
          <p class="say" id="say"></p></div></div>`;
      else if (s.status === 'result') drawResult(!before.includes('|result|'));
      if (isReady) {
        $('#ready').onclick = async () => {
          $('#ready').disabled = true;
          try { await rpc('qz_ready', { p_token: token, p_track: s.track }); await poll(); }
          catch (ex) { $('#ready').disabled = false; $('#say').textContent = ex.message; }
        };
      }
    }
    const c = counts();
    const count = $('#count');
    if (count) count.innerHTML = s.status === 'answering' ? `제출<b>${c.sub} / ${c.all}명</b>` : '';
    const say = $('#say');
    if (say && s.status === 'answering' && s.submitted) say.textContent = `제출했어요. 다른 사람을 기다리는 중이에요. (${c.sub}/${c.all}명 제출)`;
    if (say && s.status === 'result' && isReady) say.textContent = s.ready ? `다른 사람을 기다리는 중이에요. (${c.ready}/${c.on}명)` : '';
    else if (say && s.status === 'result') {
      say.textContent = s.ready
        ? `다음 회차를 기다리는 중이에요. (${c.ready}/${c.on}명) 모두 누르면 넘어가요.`
        : `확인했으면 '다음 회차'를 눌러 주세요. (${c.ready}/${c.on}명)`;
    }
  }

  const empty = (t, d) => `<div class="sheet"><div class="empty"><h2>${t}</h2><p>${d}</p></div></div>`;

  // 답안 작성 (새로고침해도 쓰던 답이 남도록 임시 저장)
  // 저장 형식: { at: 저장 시각, a: { 번호: { q: 문제, v: 답 } } } — 같은 문제일 때만, 6시간 안에만 불러와요
  const DRAFT_TTL = 6 * 60 * 60 * 1000;
  function cleanDrafts() {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('qz-draft')) continue;
        let old = true;
        if (k.startsWith('qz-draft2-')) {
          try { old = Date.now() - (JSON.parse(localStorage.getItem(k)).at || 0) > DRAFT_TTL; } catch (e) { old = true; }
        }
        if (old) localStorage.removeItem(k);
      }
    } catch (e) { /* 저장소를 못 쓰면 임시 저장 없이 진행 */ }
  }

  function drawWriting() {
    const s = state;
    if (s.kind === 'balance') return drawBalanceWriting();
    cleanDrafts();
    const dkey = `qz-draft2-${s.track}-${s.round}`;
    let saved = {};
    try { saved = (JSON.parse(localStorage.getItem(dkey) || '{}').a) || {}; } catch (e) { saved = {}; }
    const draft = {};
    s.questions.forEach((q) => {
      const d = saved[q.no];
      if (d && d.q === q.question && d.v) draft[q.no] = { q: q.question, v: d.v };
    });
    const restored = Object.keys(draft).length;
    const saveDraft = () => {
      try { localStorage.setItem(dkey, JSON.stringify({ at: Date.now(), a: draft })); } catch (e) { /* 무시 */ }
    };
    const salt = Math.random().toString(36).slice(2, 8);  // 브라우저 자동 완성 막기
    $('#sheet-area').innerHTML = `<div class="sheet">
      <div class="sheet-head">${head()}</div>
      ${restored ? `<div class="restored" id="restored"><span>전에 이 회차에서 쓰던 답 ${restored}개를 불러왔어요.</span><button class="sbtn" id="clear-draft" type="button">모두 지우기</button></div>` : ''}
      <form id="answer-form" autocomplete="off" onsubmit="return false">
      ${s.questions.map((q) => `<div class="q-row">
        <div class="q-no">${q.no}</div>
        <div class="q-text"><label for="a${q.no}"><span class="ql">${esc(q.question)}</span></label></div>
        <div class="q-ans"><input id="a${q.no}" name="qa-${salt}-${q.no}" data-no="${q.no}" maxlength="100"
          autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore
          ${s.kind === 'mind' ? 'placeholder="떠오르는 답 하나"' : ''} value="${esc(draft[q.no] ? draft[q.no].v : '')}"></div>
      </div>`).join('')}
      </form>
      <div class="sheet-foot"><button class="btn" id="submit">답안 제출</button><p class="say" id="say">${s.kind === 'mind' ? '정답은 없어요. 친구와 같은 답이면 통한 거예요.' : '제출하면 고칠 수 없어요.'}</p></div>
    </div>`;
    const inputs = [...document.querySelectorAll('.q-ans input')];
    const btn = $('#submit');
    let confirmBlank = false;
    const resetBtn = () => { confirmBlank = false; btn.textContent = '답안 제출'; };
    inputs.forEach((inp, i) => {
      inp.addEventListener('input', () => {
        const q = s.questions.find((x) => String(x.no) === inp.dataset.no);
        if (inp.value) draft[inp.dataset.no] = { q: q.question, v: inp.value }; else delete draft[inp.dataset.no];
        saveDraft();
        resetBtn();
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (inputs[i + 1] || btn).focus(); }
      });
    });
    const clearBtn = $('#clear-draft');
    if (clearBtn) clearBtn.onclick = () => {
      inputs.forEach((x) => { x.value = ''; });
      Object.keys(draft).forEach((k) => delete draft[k]);
      try { localStorage.removeItem(dkey); } catch (e) { /* 무시 */ }
      $('#restored').remove();
      resetBtn();
      inputs[0]?.focus();
    };
    btn.onclick = async () => {
      const answers = {};
      inputs.forEach((x) => { answers[x.dataset.no] = x.value.trim(); });
      const blanks = inputs.filter((x) => !x.value.trim()).length;
      if (blanks && !confirmBlank) { confirmBlank = true; btn.textContent = `빈칸 ${blanks}개, 그래도 제출`; return; }
      if (busy) return;
      busy = true; btn.disabled = true;
      try {
        await rpc('qz_submit', { p_token: token, p_track: s.track, p_round: s.round, p_answers: answers });
        try { localStorage.removeItem(dkey); } catch (e) { /* 무시 */ }
        await poll();
      } catch (ex) { $('#say').textContent = ex.message; btn.disabled = false; }
      finally { busy = false; }
    };
    (inputs.find((x) => !x.value) || inputs[0])?.focus();
  }

  // 밸런스 게임: 둘 중 하나 고르기
  function drawBalanceWriting() {
    const s = state;
    const dkey = `qz-draft2-${s.track}-${s.round}`;
    const pick = {};
    try {
      const saved = JSON.parse(localStorage.getItem(dkey) || '{}');
      if (Date.now() - (saved.at || 0) < DRAFT_TTL) {
        s.questions.forEach((q) => { const d = (saved.a || {})[q.no]; if (d && d.q === q.question && (d.v === 'A' || d.v === 'B')) pick[q.no] = d.v; });
      }
    } catch (e) { /* 무시 */ }
    $('#sheet-area').innerHTML = `<div class="sheet">
      <div class="sheet-head">${head()}</div>
      ${s.questions.map((q) => `<div class="q-row bal-row">
        <div class="q-no">${q.no}</div>
        <div class="q-text"><div class="ql">${esc(q.question)}</div>
          <div class="opts" role="radiogroup" aria-label="${esc(q.question)}">
            ${['A', 'B'].map((k) => `<button type="button" class="opt ${pick[q.no] === k ? 'on' : ''}" role="radio" aria-checked="${pick[q.no] === k}" data-no="${q.no}" data-v="${k}">
              <i>${k}</i>${esc(k === 'A' ? q.opt_a : q.opt_b)}</button>`).join('')}
          </div></div>
      </div>`).join('')}
      <div class="sheet-foot"><button class="btn" id="submit">선택 제출</button><p class="say" id="say">정답은 없어요. 더 많은 친구가 고른 쪽이면 1점이에요.</p></div>
    </div>`;
    const save = () => {
      const a = {};
      s.questions.forEach((q) => { if (pick[q.no]) a[q.no] = { q: q.question, v: pick[q.no] }; });
      try { localStorage.setItem(dkey, JSON.stringify({ at: Date.now(), a })); } catch (e) { /* 무시 */ }
    };
    $('#sheet-area').querySelectorAll('.opt').forEach((b) => {
      b.onclick = () => {
        pick[b.dataset.no] = b.dataset.v;
        b.parentElement.querySelectorAll('.opt').forEach((x) => {
          const on = x === b;
          x.classList.toggle('on', on);
          x.setAttribute('aria-checked', String(on));
        });
        save();
        $('#say').textContent = '정답은 없어요. 더 많은 친구가 고른 쪽이면 1점이에요.';
      };
    });
    $('#submit').onclick = async () => {
      const left = s.questions.filter((q) => !pick[q.no]);
      if (left.length) { $('#say').textContent = `${left.map((q) => q.no).join(', ')}번을 아직 고르지 않았어요.`; return; }
      if (busy) return;
      busy = true; $('#submit').disabled = true;
      try {
        await rpc('qz_submit', { p_token: token, p_track: s.track, p_round: s.round, p_answers: pick });
        try { localStorage.removeItem(dkey); } catch (e) { /* 무시 */ }
        await poll();
      } catch (ex) { $('#say').textContent = ex.message; $('#submit').disabled = false; }
      finally { busy = false; }
    };
  }

  function drawSubmitted() {
    const s = state;
    $('#sheet-area').innerHTML = `<div class="sheet">
      <div class="sheet-head">${head()}</div>
      ${(s.mine || []).map((q) => `<div class="q-row">
        <div class="q-no">${q.no}</div><div class="q-text"><span class="ql">${esc(q.question)}</span></div>
        <div class="q-ans">${s.kind === 'balance'
          ? hand(q.answer === 'A' ? q.opt_a : q.answer === 'B' ? q.opt_b : '')
          : hand(q.answer)}</div></div>`).join('')}
      <div class="sheet-foot"><p class="say" id="say"></p></div>
    </div>`;
  }

  function drawResult(animate) {
    const s = state;
    const res = s.result;
    const submitted = res.players.some((p) => p.name === me);
    const board = res.players.length > 1 ? `<div class="panel" style="margin-top:14px">
        <h2>이번 회차 점수</h2>
        ${bars(res.players.map((p) => ({ label: p.name, value: p.score / res.rows.length, val: `${p.score}점`, me: p.name === me,
          tip: `${esc(p.name)}: ${res.rows.length}문제 중 ${p.score}개 ${s.kind === 'mind' ? '통함' : s.kind === 'balance' ? '다수파' : '정답'}` })))}
      </div>` : '';
    if (!isQuiz()) {
      const render2 = s.kind === 'mind' ? mindSheet : balanceSheet;
      $('#sheet-area').innerHTML = render2(res, {
        me, animate, appeals: s.appeals || [], canAppeal: submitted, canVote: submitted,
        head: head(submitted ? '' : '<span>이번 회차는 참여하지 않았어요</span>'),
        foot: `<button class="btn" id="ready" ${s.ready ? 'disabled' : ''}>${s.ready ? '기다리는 중' : '다음 회차'}</button><p class="say" id="say"></p>`,
      }) + board;
      const boardEl2 = $('#sheet-area .panel');
      if (boardEl2) bindTips(boardEl2);
      $('#sheet-area .result').onclick = async (e) => {
        const sm = e.target.closest('.same-btn');
        const vt = e.target.closest('.vote-btn');
        if (!sm && !vt) return;
        const btn = sm || vt;
        btn.disabled = true;
        try {
          if (sm) await rpc('qz_appeal_same', { p_token: token, p_track: s.track, p_no: +sm.dataset.no, p_target: sm.dataset.target });
          else await rpc('qz_vote', { p_token: token, p_appeal: +vt.dataset.id, p_agree: vt.dataset.agree === 'true' });
          await poll();
        } catch (ex) {
          btn.disabled = false;
          btn.insertAdjacentHTML('afterend', `<span class="err" style="margin-left:8px">${esc(ex.message)}</span>`);
        }
      };
      $('#ready').onclick = async () => {
        $('#ready').disabled = true;
        try { await rpc('qz_ready', { p_token: token, p_track: s.track }); await poll(); }
        catch (ex) { $('#ready').disabled = false; $('#say').textContent = ex.message; }
      };
      return;
    }
    const keep = { no: $('#rep-no')?.value, reason: $('#rep-reason')?.value || '', msg: $('#rep-msg')?.innerHTML || '' };
    $('#sheet-area').innerHTML = sheetResult(res, {
      me, animate, appeals: s.appeals || [], canAppeal: submitted, canVote: submitted,
      head: head(submitted ? '' : '<span>이번 회차는 제출하지 않았어요</span>'),
      foot: `<button class="btn" id="ready" ${s.ready ? 'disabled' : ''}>${s.ready ? '기다리는 중' : '다음 회차'}</button>
        <p class="say" id="say"></p>
        <div class="report">
          <select id="rep-no" aria-label="신고할 문제">${res.rows.map((r) => `<option value="${r.no}">${r.no}번</option>`).join('')}</select>
          <input id="rep-reason" maxlength="200" aria-label="신고 사유" placeholder="문제 신고 사유 (예: 영어로 썼는데 오답이에요)">
          <button class="sbtn" id="rep-send">신고</button>
          <span id="rep-msg"></span>
        </div>`,
    }) + board;
    if (keep.no) { $('#rep-no').value = keep.no; $('#rep-reason').value = keep.reason; $('#rep-msg').innerHTML = keep.msg; }
    const boardEl = $('#sheet-area .panel');
    if (boardEl) bindTips(boardEl);
    $('#sheet-area .result').onclick = async (e) => {
      const ap = e.target.closest('.appeal-btn');
      const vt = e.target.closest('.vote-btn');
      if (!ap && !vt) return;
      const btn = ap || vt;
      btn.disabled = true;
      try {
        if (ap) await rpc('qz_appeal', { p_token: token, p_track: s.track, p_no: +ap.dataset.appealNo });
        else await rpc('qz_vote', { p_token: token, p_appeal: +vt.dataset.id, p_agree: vt.dataset.agree === 'true' });
        await poll();
      } catch (ex) {
        btn.disabled = false;
        btn.insertAdjacentHTML('afterend', `<span class="err" style="margin-left:8px">${esc(ex.message)}</span>`);
      }
    };
    $('#ready').onclick = async () => {
      $('#ready').disabled = true;
      try { await rpc('qz_ready', { p_token: token, p_track: s.track }); await poll(); }
      catch (ex) { $('#ready').disabled = false; $('#say').textContent = ex.message; }
    };
    $('#rep-send').onclick = async () => {
      const msg = $('#rep-msg');
      try {
        await rpc('qz_report', { p_token: token, p_track: s.track, p_round: s.round, p_no: +$('#rep-no').value, p_reason: $('#rep-reason').value });
        $('#rep-reason').value = '';
        msg.innerHTML = '<span class="ok-msg">신고를 보냈어요.</span>';
      } catch (ex) { msg.innerHTML = `<span class="err">${esc(ex.message)}</span>`; }
    };
  }

  // ---------- 아래쪽 작은 알림 ----------
  const SEEN_KEY = 'qz-seen-appeals';
  let seen = {};
  try { seen = JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}'); } catch (e) { seen = {}; }

  function toast(text, no) {
    const box = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span>${text}</span>${no ? '<button class="go">보기</button>' : ''}<button class="x" aria-label="알림 닫기">✕</button>`;
    const close = () => el.remove();
    el.querySelector('.x').onclick = close;
    const go = el.querySelector('.go');
    if (go) go.onclick = () => {
      const row = document.querySelector(`.q-row[data-qno="${no}"]`);
      if (row) {
        row.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
        row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
      }
      close();
    };
    box.appendChild(el);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(close, 8000);
  }

  // 새 이의 제기와 내 이의 제기 결과를 알림으로
  function notifyAppeals(s) {
    if (s.status !== 'result' || !s.appeals) return;
    s.appeals.forEach((a) => {
      const k = `${s.track}|${s.round}|${a.id}`;
      const before = seen[k];
      if (before === a.status) return;
      seen[k] = a.status;
      const same = a.target_answer != null;
      if (a.name !== me && a.status === 'open' && !before) {
        toast(same ? `<b>${esc(a.name)}</b>님이 ${a.no}번 답을 '${esc(a.target_answer)}'와 같은 답으로 쳐 달라고 했어요`
          : `<b>${esc(a.name)}</b>님이 ${a.no}번 문제에 이의 제기를 보냈어요`, a.no);
      } else if (a.name === me && a.status !== 'open' && before === 'open') {
        toast(same
          ? (a.status === 'accepted' ? `${a.no}번 내 답이 '${esc(a.target_answer)}'와 같은 답으로 인정됐어요` : `${a.no}번 내 답은 다른 답으로 남았어요`)
          : (a.status === 'accepted' ? `${a.no}번 내 답이 정답으로 인정됐어요` : `${a.no}번 내 이의 제기는 인정되지 않았어요`), a.no);
      }
    });
    try { sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) { /* 알림 기록 저장 실패는 무시 */ }
  }

  // ---------- 기록 ----------
  let statTrack = null;
  let statTab = 'overall';
  let stats = null;
  let wrongName = null;
  let wrongCat = '';
  const lineOff = [];

  function drawStatRooms() {
    const list = (rooms.length ? rooms : [{ track: 'general', name: '상식' }, { track: 'music', name: '아이돌·음악' }]).filter((r) => !['draw', 'lobby', 'semantle', 'omok', 'baseball', 'typing', 'story', 'twenty', 'soup', 'talk'].includes(r.kind));
    $('#stat-room').innerHTML = list.map((r) => `<button data-t="${r.track}" class="${r.track === statTrack ? 'on' : ''}">${esc(r.name)}</button>`).join('');
  }
  $('#stat-room').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    statTrack = b.dataset.t; wrongCat = ''; lineOff.length = 0;
    loadStats();
  });
  $('#stat-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-st]');
    if (!b) return;
    statTab = b.dataset.st;
    document.querySelectorAll('#stat-tabs button').forEach((x) => x.classList.toggle('on', x === b));
    drawStats();
  });
  $('#period').addEventListener('change', loadStats);

  function syncSubtabs() {
    const quiz = kindOf(statTrack) === 'quiz';
    document.querySelectorAll('#stat-tabs button').forEach((b) => {
      const st = b.dataset.st;
      b.hidden = quiz ? st === 'pairs' : (st === 'wrong' || st === 'hard');
      if (st === 'overall') b.textContent = W().rate;
    });
    if ($(`#stat-tabs button[data-st="${statTab}"]`).hidden) {
      statTab = 'overall';
      document.querySelectorAll('#stat-tabs button').forEach((x) => x.classList.toggle('on', x.dataset.st === 'overall'));
    }
  }

  async function loadStats() {
    const notStat = (t) => ['draw', 'lobby', 'semantle', 'omok', 'baseball', 'typing', 'story', 'twenty', 'soup', 'talk'].includes(kindOf(t));
    if (!statTrack || notStat(statTrack)) statTrack = notStat(track) ? 'general' : track;
    document.body.dataset.track = statTrack;
    drawStatRooms();
    syncSubtabs();
    $('#stats-area').innerHTML = '<div class="panel"><p class="lead">불러오는 중이에요.</p></div>';
    try {
      stats = await rpc('qz_stats', { p_token: token, p_track: statTrack, p_period: $('#period').value });
      drawStats();
    } catch (ex) {
      if (ex.hint === 'login') return showLogin('다시 로그인해 주세요.');
      $('#stats-area').innerHTML = `<div class="panel"><p class="err">${esc(ex.message)}</p></div>`;
    }
  }

  const pct = (c, t) => (t ? `${(c * 100 / t).toFixed(1)}%` : '-');
  const WORD = {
    quiz: { rate: '정답률', title: '정답률 순위', lead: '맞힌 문항 수를 푼 문항 수로 나눈 값이에요. 관리자가 바꾼 판정도 반영돼요.', unit: '맞힘', cat: '분야별 정답률', catLead: '칸이 진할수록 잘 맞힌 분야예요.' },
    mind: { rate: '통한 비율', title: '통한 비율 순위', lead: '다른 친구와 같은 답을 쓴 비율이에요.', unit: '통함', cat: '분야별 통한 비율', catLead: '칸이 진할수록 친구들과 잘 통한 분야예요.' },
    balance: { rate: '다수파 비율', title: '다수파 비율 순위', lead: '더 많은 친구가 고른 쪽을 고른 비율이에요. 높을수록 무난한 취향이에요.', unit: '다수파', cat: '분야별 다수파 비율', catLead: '칸이 진할수록 그 분야에서 다수와 같은 선택을 했어요.' },
  };
  const W = () => WORD[kindOf(statTrack)] || WORD.quiz;
  const ranked = () => stats.overall.map((o) => o.name);
  const byName = () => [...ranked()].sort((a, b) => a.localeCompare(b, 'ko'));  // 색은 이름 순서로 고정
  const cats = () => {
    const have = new Set(stats.categories);
    const order = CAT_ORDER[statTrack] || [];
    return [...order.filter((c) => have.has(c)), ...stats.categories.filter((c) => !order.includes(c))];
  };

  let tipsBound = false;
  function drawStats() {
    if (!stats) return;
    const area = $('#stats-area');
    if (!tipsBound) { bindTips(area); tipsBound = true; }
    if (!stats.overall.length) {
      area.innerHTML = '<div class="panel"><h2>아직 채점된 회차가 없어요</h2><p class="lead">이 방에서 회차를 하나 끝내면 여기에 그래프가 생겨요.</p></div>';
      return;
    }
    ({ overall: drawOverall, cats: drawCats, rounds: drawRounds, wrong: drawWrong, hard: drawHard, pairs: drawPairs })[statTab](area);
  }

  function drawOverall(area) {
    const o = stats.overall;
    const top = o[0];
    const most = [...o].sort((a, b) => b.firsts - a.firsts)[0];
    const maxRounds = Math.max(...o.map((x) => x.rounds));
    area.innerHTML = `<div class="panel">
      <h2>${W().title}</h2><p class="lead">${W().lead}</p>
      ${bars(o.map((p) => ({
        label: p.name, value: p.rate / 100, val: `${p.rate.toFixed(1)}%`, sub: `${p.correct}/${p.total}`, me: p.name === me,
        tip: `${esc(p.name)}<br>참여 ${p.rounds}회차, 최고 ${p.best}점, 회차 1위 ${p.firsts}번`,
      })))}
      <div class="kpis">
        <div class="kpi"><small>${W().rate} 1위</small><b>${esc(top.name)}</b> ${top.rate.toFixed(1)}%</div>
        <div class="kpi"><small>회차 1위를 가장 많이 한 사람</small><b>${esc(most.name)}</b> ${most.firsts}번</div>
        <div class="kpi"><small>채점된 회차</small><b>${stats.rounds.length}</b>회차</div>
      </div></div>
      <div class="panel"><h2>참여 회차와 1위 횟수</h2><p class="lead">회차 1위는 공동 1위를 포함해요.</p>
      ${bars([...o].sort((a, b) => b.rounds - a.rounds).map((p) => ({
        label: p.name, value: p.rounds / maxRounds, val: `${p.rounds}회차`, sub: `1위 ${p.firsts}번`, me: p.name === me,
        tip: `${esc(p.name)}: ${p.rounds}회차 참여, 그중 ${p.firsts}번 1위`,
      })))}</div>`;
  }

  function drawCats(area) {
    const ns = ranked();
    const rows = cats().map((cat) => {
      const cells = ns.map((n) => stats.cats.find((x) => x.name === n && x.category === cat));
      return `<tr><th scope="row">${esc(cat)}</th>${cells.map((c, i) => {
        if (!c) return '<td class="none">-</td>';
        const v = c.correct / c.total;
        const col = heatColor(v, statTrack);
        return `<td style="background:${col.bg};color:${col.fg}" data-tip="${esc(`${esc(ns[i])}, ${esc(cat)}<br>${c.total}문제 중 ${c.correct}개 ${W().unit} (${pct(c.correct, c.total)})`)}">${Math.round(v * 100)}</td>`;
      }).join('')}</tr>`;
    }).join('');
    area.innerHTML = `<div class="panel">
      <h2>${W().cat}</h2><p class="lead">${W().catLead} 숫자는 %이고, 칸에 마우스를 올리면 문제 수가 보여요.</p>
      <div style="overflow-x:auto"><table class="heat">
        <thead><tr><th></th>${ns.map((n) => `<th scope="col">${esc(n)}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody></table></div>
      <div class="heat-legend">0%<i></i>100%</div></div>`;
  }

  function drawRounds(area) {
    const ns = byName();
    area.innerHTML = `<div class="panel">
      <h2>회차별 점수</h2><p class="lead">이름을 눌러 선을 켜고 끌 수 있어요. 그래프에서 회차를 누르면 그 회차 답안지가 아래에 나와요.</p>
      <div id="line"></div>
      <button class="sbtn table-toggle" id="as-table">표로 보기</button>
      <div id="round-table" hidden></div>
      <div class="detail-slot" id="detail"></div></div>`;
    const pick = async (round) => {
      const d = $('#detail');
      d.innerHTML = '<p class="lead">불러오는 중이에요.</p>';
      try {
        const res = await rpc('qz_round_detail', { p_token: token, p_track: statTrack, p_round: round });
        const k = kindOf(statTrack);
        const fn = k === 'mind' ? QZ.mindSheet : k === 'balance' ? QZ.balanceSheet : sheetResult;
        d.innerHTML = fn(res, { me, head: `<h1 class="subject">${round}회차 답안지</h1>` });
        d.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      } catch (ex) { d.innerHTML = `<p class="err">${esc(ex.message)}</p>`; }
    };
    lineChart($('#line'), stats.rounds, ns, { maxY: kindOf(statTrack) === 'quiz' ? 10 : 5, off: lineOff, onPick: pick });
    $('#as-table').onclick = () => {
      const t = $('#round-table');
      t.hidden = !t.hidden;
      $('#as-table').textContent = t.hidden ? '표로 보기' : '표 닫기';
      t.innerHTML = `<div style="overflow-x:auto"><table class="plain"><thead><tr><th>회차</th>${ns.map((n) => `<th>${esc(n)}</th>`).join('')}</tr></thead>
        <tbody>${[...stats.rounds].reverse().map((r) => `<tr><td><button class="link" data-r="${r.round}">${r.round}회차</button></td>${ns.map((n) => `<td>${r.scores[n] ?? '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      t.onclick = (e) => { const b = e.target.closest('[data-r]'); if (b) pick(+b.dataset.r); };
    };
  }

  async function drawWrong(area) {
    const ns = ranked();
    if (!wrongName || !ns.includes(wrongName)) wrongName = ns.includes(me) ? me : ns[0];
    area.innerHTML = `<div class="panel">
      <div class="filters"><label>이름 <select id="w-name">${ns.map((n) => `<option ${n === wrongName ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>
      <h2>분야별 틀린 문제</h2><p class="lead">막대를 누르면 그 분야만 모아 봐요.</p>
      <div id="w-bars"><p class="lead">불러오는 중이에요.</p></div>
      <div class="notes" id="w-list"></div></div>`;
    $('#w-name').onchange = (e) => { wrongName = e.target.value; wrongCat = ''; drawWrong(area); };
    try {
      const all = await rpc('qz_wrong', { p_token: token, p_track: statTrack, p_name: wrongName, p_category: '', p_period: $('#period').value });
      if (statTab !== 'wrong') return;
      const by = {};
      all.forEach((w) => { by[w.category] = (by[w.category] || 0) + 1; });
      const mx = Math.max(1, ...Object.values(by));
      const list = cats().filter((c) => by[c]);
      $('#w-bars').innerHTML = list.length ? bars(list.map((c) => ({
        label: c, value: by[c] / mx, val: `${by[c]}개`, key: c, sel: c === wrongCat, tip: wrongCat === c ? '눌러서 전체 보기' : '눌러서 이 분야만 보기',
      })), { clickable: true }) : '<p class="lead">틀린 문제가 없어요.</p>';
      $('#w-bars').onclick = (e) => {
        const b = e.target.closest('[data-key]');
        if (!b) return;
        wrongCat = wrongCat === b.dataset.key ? '' : b.dataset.key;
        drawWrong(area);
      };
      const shown = all.filter((w) => !wrongCat || w.category === wrongCat);
      $('#w-list').innerHTML = `<p class="lead">${wrongCat ? `${esc(wrongCat)}에서 ` : ''}틀린 문제 ${shown.length}개, 최근 회차부터</p>` +
        shown.map((w) => `<div class="note-row">
          <div class="where"><b>${w.round}회차 ${w.no}번</b>${esc(w.category)}</div>
          <div><div><span class="ql">${esc(w.question)}</span></div>
            <div class="qa">${hand(w.mine)}<span class="ans">정답 ${esc(w.answer)}</span></div></div>
        </div>`).join('');
    } catch (ex) { $('#w-bars').innerHTML = `<p class="err">${esc(ex.message)}</p>`; }
  }

  // 궁합: 두 사람이 같은 답을 고른 비율
  async function drawPairs(area) {
    area.innerHTML = '<div class="panel"><p class="lead">불러오는 중이에요.</p></div>';
    let pairs = [];
    try { pairs = await rpc('qz_pairs', { p_token: token, p_track: statTrack, p_period: $('#period').value }); }
    catch (ex) { area.innerHTML = `<div class="panel"><p class="err">${esc(ex.message)}</p></div>`; return; }
    if (statTab !== 'pairs') return;
    if (!pairs.length) { area.innerHTML = '<div class="panel"><h2>아직 궁합을 볼 수 없어요</h2><p class="lead">두 명 이상이 같은 회차를 끝내면 궁합이 생겨요.</p></div>'; return; }
    const ns = byName();
    const find = (a, b) => pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
    const what = kindOf(statTrack) === 'mind' ? '같은 답을 쓴' : '같은 쪽을 고른';
    const top = pairs.slice(0, 5);
    const mine = pairs.filter((p) => p.a === me || p.b === me);
    const best = mine[0];
    area.innerHTML = `<div class="panel">
      <h2>우리 궁합</h2><p class="lead">두 사람이 함께 한 질문 중 ${what} 비율이에요. 칸이 진할수록 잘 통해요.</p>
      ${best ? `<div class="kpis" style="margin:0 0 18px"><div class="kpi"><small>나와 가장 잘 통하는 친구</small><b>${esc(best.a === me ? best.b : best.a)}</b> ${pct(best.same, best.total)}</div></div>` : ''}
      <div style="overflow-x:auto"><table class="heat">
        <thead><tr><th></th>${ns.map((n) => `<th scope="col">${esc(n)}</th>`).join('')}</tr></thead>
        <tbody>${ns.map((a) => `<tr><th scope="row">${esc(a)}</th>${ns.map((b) => {
          if (a === b) return '<td class="none">-</td>';
          const p = find(a, b);
          if (!p) return '<td class="none">-</td>';
          const v = p.same / p.total;
          const col = heatColor(v, statTrack);
          return `<td style="background:${col.bg};color:${col.fg}" data-tip="${esc(`${esc(a)} · ${esc(b)}<br>${p.total}문제 중 ${p.same}개 같음`)}">${Math.round(v * 100)}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="heat-legend">0%<i></i>100%</div></div>
      <div class="panel"><h2>가장 잘 통하는 짝</h2>
      ${bars(top.map((p) => ({ label: `${p.a} · ${p.b}`, value: p.same / p.total, val: pct(p.same, p.total), sub: `${p.same}/${p.total}`,
        me: p.a === me || p.b === me, tip: `${esc(p.a)} · ${esc(p.b)}: ${p.total}문제 중 ${p.same}개 같음` })))}</div>`;
  }

  function drawHard(area) {
    area.innerHTML = `<div class="panel">
      <h2>어려운 문제</h2><p class="lead">2명 이상 푼 문제 중 맞힌 비율이 낮은 순서예요.</p>
      ${stats.hard.length ? stats.hard.map((h) => `<div class="note-row">
        <div class="where"><b>${h.round}회차 ${h.no}번</b>${esc(h.category)}</div>
        <div><div><span class="ql">${esc(h.question)}</span></div>
          <div class="qa"><span class="ans">정답 ${esc(h.answer)}</span>
            <span class="mini" data-tip="${h.total}명 중 ${h.correct}명이 맞혔어요"><span><i style="width:${h.correct / h.total * 100}%"></i></span>${h.correct}/${h.total}명</span></div>
          <div class="others">${h.cells.map((c) => `<span class="chip ${c.ok ? 'o' : 'x'}"><i>${c.ok ? 'O' : 'X'}</i>${esc(c.name)} ${hand(c.answer)}</span>`).join('')}</div>
        </div></div>`).join('') : '<p class="lead">2명 이상 푼 문제가 아직 없어요.</p>'}</div>`;
  }

  // 밝기를 바꾸면 그래프 색도 다시 그리기
  document.addEventListener('qz-theme', () => { if (view === 'stats' && stats) drawStats(); });

  // ---------- 시작 ----------
  if (token) start(); else showLogin();
})();
