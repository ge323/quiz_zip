(() => {
  const { rpc, esc, $, hand, sheetResult, fmtTime, C } = QZ;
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
    $('#rooms').innerHTML = st.rooms.filter((r) => !['draw', 'lobby', 'semantle', 'omok', 'baseball', 'typing', 'story', 'twenty', 'soup', 'talk'].includes(r.kind)).map((r) => `<button class="room ${r.track === track ? 'on' : ''}" data-track="${r.track}">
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
        <td>${p.excluded ? `<button class="sbtn" data-unex="${esc(p.name)}">제외 풀기</button>` : `<button class="sbtn" data-ex="${esc(p.name)}">이번 회차 제외</button>`}</td></tr>`).join('')
        + (st.players.filter((p) => p.excluded).length > 1 ? '<tr><td colspan="4"><button class="sbtn" data-unex-all="1">제외된 사람 모두 풀기</button></td></tr>' : '')
        || '<tr><td colspan="4" class="lead">이 방에 들어온 사람이 없어요.</td></tr>';
    });

    $('#result-box').hidden = !st.result;
    if (st.result) {
      draw('result', st.result, () => {
        const kind = st.result.kind || 'quiz';
        if (kind !== 'quiz') {
          $('#result').innerHTML = (kind === 'mind' ? QZ.mindSheet : QZ.balanceSheet)(st.result, {
            head: `<h1 class="subject">${esc(room.name)} ${st.round}회차 결과</h1>
              <div class="fields">${st.result.players.map((p) => `<span>${esc(p.name)}<b>${p.score}점</b></span>`).join('')}</div>`,
          });
          return;
        }
        $('#result').innerHTML = sheetResult(st.result, {
          judge: true, appeals: st.appeals || [],
          head: `<h1 class="subject">${esc(room.name)} ${st.round}회차 채점</h1>
            <div class="fields">${st.result.players.map((p) => `<span>${esc(p.name)}<b>${p.score}점</b></span>`).join('')}</div>`,
        });
      });
    }

    const opens = st.open_appeals || [];
    $('#appeal-count').textContent = `${opens.length}건`;
    draw('appeals', opens, () => {
      $('#appeals').innerHTML = opens.length ? `<div style="overflow-x:auto"><table class="plain">
        <thead><tr><th>문제</th><th>정답</th><th>낸 답</th><th>투표</th><th></th></tr></thead>
        <tbody>${opens.map((a) => `<tr>
          <td><b>${esc(a.room)} ${a.round}회차 ${a.no}번</b><br><span class="ql">${esc(a.question)}</span></td>
          <td>${a.kind === 'mind' ? `같은 답으로: ${hand(a.target_answer || '')}` : esc(a.answer)}</td><td>${esc(a.by)}: ${hand(a.mine)}</td>
          <td>찬성 ${a.agree}, 반대 ${a.disagree} (${a.voters}명 중)</td>
          <td><div class="row"><button class="sbtn" data-ap="${a.id}" data-ok="true">${a.kind === 'mind' ? '같은 답 인정' : '정답 인정'}</button>
            <button class="sbtn" data-ap="${a.id}" data-ok="false">인정 안 함</button></div></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="lead">결정을 기다리는 이의 제기가 없어요.</p>';
    });

    $('#report-count').textContent = `${st.reports.length}건`;
    draw('reports', st.reports, () => {
      $('#reports').innerHTML = st.reports.length ? `<div style="overflow-x:auto"><table class="plain">
        <thead><tr><th>신고 시각</th><th>문제</th><th>정답</th><th>사유</th><th>신고자</th><th></th></tr></thead>
        <tbody>${st.reports.map((r) => `<tr>
          <td>${fmtTime(r.at)}</td>
          <td><b>${esc(r.room)} ${r.round}회차 ${r.no}번</b><br><span class="ql">${esc(r.question)}</span></td>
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
    const u = e.target.closest('[data-unex]');
    if (u) act('qz_admin_unexclude', { p_track: track, p_name: u.dataset.unex });
    if (e.target.closest('[data-unex-all]')) act('qz_admin_unexclude', { p_track: track, p_name: null });
  });

  $('#result').addEventListener('click', (e) => {
    const c = e.target.closest('.chip.judge');
    if (!c) return;
    act('qz_admin_judge', { p_track: track, p_round: st.round, p_no: +c.dataset.no, p_name: c.dataset.name, p_ok: c.dataset.ok !== 'true' });
  });

  $('#appeals').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ap]');
    if (b) act('qz_admin_appeal', { p_appeal: +b.dataset.ap, p_accept: b.dataset.ok === 'true' });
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

  // ---------- 문제 넣기 ----------
  const HEAD = ['방', '분야', '문제', '정답', '함께 인정'];
  const TEMPLATE = [
    HEAD,
    ['상식', '과학', '물이 얼음이 되는 온도는 섭씨 몇 도일까요?', '0도', '0|영도'],
    ['아이돌·음악', 'K-pop 노래', "'Super Shy'를 부른 걸그룹은?", '뉴진스', 'NewJeans'],
    ['아이돌·음악', '가사 퀴즈', '(여기에 가사 한두 줄)\n(줄을 바꾸려면 칸 안에서 Alt+Enter)\n이 노래의 제목은?', '(노래 제목)', '(영어 제목)|(다른 표기)'],
  ];
  let parsed = [];

  $('#tpl').onclick = () => {
    const csv = TEMPLATE.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '퀴즈-문제-양식.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // CSV(쉼표)와 엑셀 복사(탭) 둘 다 읽기. 따옴표 안의 줄바꿈·쉼표도 처리
  function parseTable(text) {
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const first = text.split('\n', 1)[0];
    const sep = first.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  const squash = (s) => String(s || '').replace(/[\s·・ㆍ.\-_/]/g, '').toLowerCase();
  function findRoom(name) {
    const n = squash(name);
    if (!n) return null;
    const rooms = (st && st.rooms) || [];
    return rooms.find((r) => squash(r.name) === n || r.track === n)
      || (/(음악|아이돌|music)/.test(n) ? rooms.find((r) => r.track === 'music') : null)
      || (/(상식|general)/.test(n) ? rooms.find((r) => r.track === 'general') : null);
  }

  function readRows(text) {
    const rows = parseTable(text);
    if (!rows.length) return [];
    let idx = { room: 0, cat: 1, q: 2, a: 3, acc: 4 };
    const head = rows[0].map((c) => c.trim());
    if (head.includes('문제') && head.includes('정답')) {
      const at = (names) => head.findIndex((h) => names.includes(h));
      idx = { room: at(['방']), cat: at(['분야']), q: at(['문제']), a: at(['정답']), acc: at(['함께 인정', '인정', '함께인정']) };
      rows.shift();
    }
    const get = (r, i) => (i >= 0 && r[i] != null ? r[i].trim() : '');
    return rows.map((r, i) => {
      const room = findRoom(get(r, idx.room));
      const item = {
        line: i + 1,
        roomName: get(r, idx.room),
        track: room ? room.track : null,
        category: get(r, idx.cat),
        question: get(r, idx.q),
        answer: get(r, idx.a),
        accepts: get(r, idx.acc).split('|').map((x) => x.trim()).filter(Boolean),
      };
      item.errors = [
        !room && '방 이름을 확인해 주세요 (상식 또는 아이돌·음악)',
        !item.category && '분야가 비었어요',
        !item.question && '문제가 비었어요',
        !item.answer && '정답이 비었어요',
        (/^\(.*\)$/.test(item.answer) || TEMPLATE.slice(1).some((t) => t[2] === item.question)) && '양식 예시 줄이에요. 지우거나 내용을 바꿔 주세요',
      ].filter(Boolean);
      return item;
    });
  }

  function showPreview() {
    const box = $('#preview');
    $('#import-msg').textContent = '';
    if (!parsed.length) { box.innerHTML = ''; return; }
    const bad = parsed.filter((p) => p.errors.length);
    box.innerHTML = `<div style="overflow-x:auto;margin-top:14px"><table class="plain preview-table">
      <thead><tr><th>줄</th><th>방</th><th>분야</th><th>문제</th><th>정답</th><th>함께 인정</th></tr></thead>
      <tbody>${parsed.map((p) => `<tr class="${p.errors.length ? 'bad-row' : ''}">
        <td>${p.line}</td><td class="${p.track ? '' : 'bad-cell'}">${esc(p.roomName || '(빈칸)')}</td>
        <td>${esc(p.category)}</td><td><span class="ql">${esc(p.question)}</span>${p.errors.length ? `<div class="err">${p.errors.map(esc).join(', ')}</div>` : ''}</td>
        <td>${esc(p.answer)}</td><td>${p.accepts.map(esc).join(', ')}</td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="margin-top:12px">
        <button class="btn" id="do-import">${parsed.length - bad.length}개 문제 넣기</button>
        <button class="btn quiet" id="clear-import">지우기</button>
        ${bad.length ? `<span class="err">빨간 줄 ${bad.length}개는 빼고 넣어요.</span>` : ''}
      </div>`;
    $('#clear-import').onclick = () => { parsed = []; $('#paste').value = ''; $('#file').value = ''; $('#file-name').textContent = ''; showPreview(); };
    $('#do-import').onclick = doImport;
  }

  async function doImport() {
    const good = parsed.filter((p) => !p.errors.length);
    const msg = $('#import-msg');
    if (!good.length) { msg.innerHTML = '<span class="err">넣을 수 있는 줄이 없어요. 빨간 줄을 고쳐 주세요.</span>'; return; }
    $('#do-import').disabled = true;
    try {
      const r = await rpc('qz_admin_add_questions', {
        p_key: key,
        p_rows: good.map(({ track, category, question, answer, accepts }) => ({ track, category, question, answer, accepts })),
      });
      const byRoom = {};
      r.placed.forEach((x) => { (byRoom[x.track] = byRoom[x.track] || new Set()).add(x.round); });
      const where = Object.entries(byRoom).map(([t, set]) => {
        const name = (st.rooms.find((x) => x.track === t) || {}).name || t;
        const rs = [...set].sort((a, b) => a - b);
        return `${name} ${rs[0]}${rs.length > 1 ? `~${rs[rs.length - 1]}` : ''}회차`;
      }).join(', ');
      parsed = []; $('#paste').value = ''; $('#file').value = ''; $('#file-name').textContent = '';
      showPreview();
      msg.innerHTML = `<span class="ok-msg">${r.added}개를 넣었어요${where ? ` (${esc(where)})` : ''}.</span>${r.skipped ? ` 이미 있는 문제 ${r.skipped}개는 건너뛰었어요.` : ''}`;
      Object.keys(last).forEach((k) => delete last[k]);
      poll();
    } catch (ex) {
      msg.innerHTML = `<span class="err">${esc(ex.message)}</span>`;
      $('#do-import').disabled = false;
    }
  }

  $('#file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('#file-name').textContent = f.name;
    const buf = await f.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (err) { text = new TextDecoder('euc-kr').decode(buf); }  // 엑셀 기본 CSV(한글 Windows)
    $('#paste').value = '';
    parsed = readRows(text);
    showPreview();
  });
  $('#paste').addEventListener('input', () => {
    $('#file').value = ''; $('#file-name').textContent = '';
    parsed = readRows($('#paste').value);
    showPreview();
  });

  if (key) {
    rpc('qz_admin_state', { p_key: key, p_track: track }).then((s) => { st = s; showMain(); }).catch(() => showLogin());
  } else showLogin();
})();
