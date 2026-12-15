(() => {
  const { rpc, esc, $, sheetResult, fmtTime, C } = QZ;
  let key = sessionStorage.getItem('qz-admin-key') || '';
  let track = localStorage.getItem('qz-admin-room') || 'general';
  let st = null;
  let timer = null;
  const last = {};

  if (C.TITLE) $('#wordmark').textContent = C.TITLE;

  // 같은 내용이면 다시 그리지 않기 (입력 중인 칸이 지워지지 않게)
  function draw(id, data, fn) {
    const sig = JSON.stringify(data);
    if (last[id] === sig) return;
    last[id] = sig;
    fn();
  }

  function showLogin(msg = '') {
    clearTimeout(timer);
    $('#main').hidden = true;
    $('#rooms').hidden = true;
    $('#login').hidden = false;
    $('#me').innerHTML = '';
    $('#login-err').textContent = msg;
    $('#key').focus();
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    key = $('#key').value;
    try {
      st = await rpc('qz_admin_state', { p_key: key, p_track: track });
      sessionStorage.setItem('qz-admin-key', key);
      $('#key').value = '';
      showMain();
    } catch (ex) { $('#login-err').textContent = ex.message; }
  });

  function showMain() {
    $('#login').hidden = true;
    $('#main').hidden = false;
    $('#rooms').hidden = false;
    $('#me').innerHTML = '<button class="link" id="logout">로그아웃</button>';
    $('#logout').onclick = () => { sessionStorage.removeItem('qz-admin-key'); key = ''; showLogin(); };
    const url = new URL('./', location.href).href;
    $('#play-url').href = url;
    $('#play-url').textContent = url;
    switchRoom(track);
  }

  function switchRoom(t) {
    track = t;
    localStorage.setItem('qz-admin-room', t);
    document.body.dataset.track = t;
    Object.keys(last).forEach((k) => delete last[k]);
    poll();
  }

  $('#rooms').addEventListener('click', (e) => {
    const b = e.target.closest('.room');
    if (b && b.dataset.track !== track) switchRoom(b.dataset.track);
  });

  $('#copy-url').onclick = async () => {
    try { await navigator.clipboard.writeText($('#play-url').href); $('#copy-url').textContent = '복사했어요'; }
    catch (e) { $('#copy-url').textContent = '주소를 직접 복사해 주세요'; }
    setTimeout(() => { $('#copy-url').textContent = '주소 복사'; }, 1500);
  };

  async function poll() {
    clearTimeout(timer);
    const myTrack = track;
    try {
      const s = await rpc('qz_admin_state', { p_key: key, p_track: myTrack });
      if (myTrack !== track) return;
      st = s;
      $('#admin-err').textContent = '';
      render();
    } catch (ex) {
      if (ex.hint === 'admin') return showLogin(ex.message);
      $('#admin-err').textContent = ex.message;
    }
    timer = setTimeout(poll, document.hidden ? 10000 : 3000);
  }

  async function act(fn, args = {}) {
    try {
      await rpc(fn, { p_key: key, ...args });
      await poll();
    } catch (ex) { $('#admin-err').textContent = ex.message; }
  }

  const STATUS = { idle: '시작 전', answering: '푸는 중', result: '채점 완료', finished: '모든 회차 완료' };

  function render() {
    const room = st.rooms.find((r) => r.track === track) || {};
    $('#rooms').innerHTML = st.rooms.map((r) => `<button class="room ${r.track === track ? 'on' : ''}" data-track="${r.track}">
      <b>${esc(r.name)}</b><small>${r.online ? `<span class="live" aria-hidden="true"></span>${r.online}명, ` : ''}${r.round ? `${r.round}회차 ` : ''}${STATUS[r.status]}</small></button>`).join('');
    $('#room-title').textContent = `${room.name} 방 진행`;

    draw('rounds', [st.rounds, st.round], () => {
      const sel = $('#round-select');
      const keep = sel.dataset.track === track ? sel.value : '';
      sel.dataset.track = track;
      const nextUndone = (st.rounds.find((r) => !r.done && r.round !== st.round) || {}).round;
      sel.innerHTML = st.rounds.map((r) => `<option value="${r.round}">${r.round}회차${
        r.round === st.round ? ' (지금)' : r.done ? ' (끝남)' : ''}</option>`).join('');
      sel.value = keep && st.rounds.some((r) => String(r.round) === keep) ? keep : String(st.round || nextUndone || 1);
    });
    $('#round-status').textContent = `${st.round ? `지금 ${st.round}회차, ${STATUS[st.status]}` : STATUS[st.status]}. 끝난 회차 ${room.done}/${room.total}`;
    $('#reveal').disabled = st.status !== 'answering';
    $('#next').disabled = !(st.status === 'result' || st.status === 'idle');

    draw('players', st.players, () => {
      $('#players').innerHTML = st.players.map((p) => `<tr>
        <td>${esc(p.name)}</td><td class="lead" style="margin:0">${esc(p.ip || '-')}</td><td>${esc(p.state)}</td>
        <td>${p.excluded ? '' : `<button class="sbtn" data-ex="${esc(p.name)}">이번 회차 제외</button>`}</td></tr>`).join('')
        || '<tr><td colspan="4" class="lead">이 방에 들어온 사람이 없어요.</td></tr>';
    });

    $('#result-box').hidden = !st.result;
    if (st.result) {
      draw('result', st.result, () => {
        $('#result').innerHTML = sheetResult(st.result, {
          judge: true,
          head: `<h1 class="subject">${esc(room.name)} ${st.round}회차 채점</h1>
            <div class="fields">${st.result.players.map((p) => `<span>${esc(p.name)}<b>${p.score}점</b></span>`).join('')}</div>`,
        });
      });
    }

    $('#report-count').textContent = `${st.reports.length}건`;
    draw('reports', st.reports, () => {
      $('#reports').innerHTML = st.reports.length ? `<div style="overflow-x:auto"><table class="plain">
        <thead><tr><th>신고 시각</th><th>문제</th><th>정답</th><th>사유</th><th>신고자</th><th></th></tr></thead>
        <tbody>${st.reports.map((r) => `<tr>
          <td>${fmtTime(r.at)}</td>
          <td><b>${esc(r.room)} ${r.round}회차 ${r.no}번</b><br>${esc(r.question)}</td>
          <td>${esc(r.answer)}${r.accepts.length ? `<div class="lead" style="margin:0">함께 인정: ${r.accepts.map(esc).join(', ')}</div>` : ''}</td>
          <td>${esc(r.reason)}</td><td>${esc(r.by || '-')}</td>
          <td><div class="row">
            <input type="text" class="acc-input field-inline" aria-label="인정할 답" placeholder="인정할 답" style="width:120px">
            <button class="sbtn" data-acc="${r.track}|${r.round}|${r.no}">인정 답 추가</button>
            <button class="sbtn" data-resolve="${r.id}">처리 완료</button>
          </div></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="lead">신고된 문제가 없어요.</p>';
    });
  }

  $('#start-round').onclick = () => {
    const r = +$('#round-select').value;
    const done = st.rounds.find((x) => x.round === r)?.done;
    if (st.status === 'answering' && r !== st.round && !confirm(`지금 ${st.round}회차를 푸는 중이에요. ${r}회차로 바꿀까요?`)) return;
    if (done && !confirm(`${r}회차는 이미 끝났어요. 다시 열까요? 이미 제출한 사람의 답은 그대로 남아요.`)) return;
    act('qz_admin_start', { p_track: track, p_round: r });
  };
  $('#reveal').onclick = () => act('qz_admin_reveal', { p_track: track });
  $('#next').onclick = () => act('qz_admin_next', { p_track: track });

  $('#players').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ex]');
    if (b) act('qz_admin_exclude', { p_track: track, p_name: b.dataset.ex });
  });

  $('#result').addEventListener('click', (e) => {
    const c = e.target.closest('.chip.judge');
    if (!c) return;
    act('qz_admin_judge', { p_track: track, p_round: st.round, p_no: +c.dataset.no, p_name: c.dataset.name, p_ok: c.dataset.ok !== 'true' });
  });

  $('#reports').addEventListener('click', (e) => {
    const a = e.target.closest('[data-acc]');
    if (a) {
      const [t, round, no] = a.dataset.acc.split('|');
      const v = a.parentElement.querySelector('.acc-input').value;
      delete last.reports;
      act('qz_admin_accept', { p_track: t, p_round: +round, p_no: +no, p_answer: v });
      return;
    }
    const r = e.target.closest('[data-resolve]');
    if (r) act('qz_admin_resolve', { p_id: +r.dataset.resolve });
  });

  if (key) {
    rpc('qz_admin_state', { p_key: key, p_track: track }).then((s) => { st = s; showMain(); }).catch(() => showLogin());
  } else showLogin();
})();
