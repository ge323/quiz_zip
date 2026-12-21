// AI 스무고개: 서버가 단어를 고르고 AI는 예/아니요만. 협동(한 문제 같이) / 개인(나만의 문제)
const QZTwenty = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false;
  let mode = 'coop';
  try { mode = localStorage.getItem('qz-tw-mode') === 'solo' ? 'solo' : 'coop'; } catch (e) { /* 저장소를 못 쓰면 협동 */ }
  let gameId = null, sending = false, giveArmed = false, lastLen = 0;
  let foldOpen = {};
  try { foldOpen = JSON.parse(localStorage.getItem('qz-tw-fold') || '{}'); } catch (e) { /* 무시 */ }

  const say = (msg, ok) => { $('#tw-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const ANS = {
    yes: ['예', 'yes'], no: ['아니요', 'no'], maybe: ['애매해요', 'maybe'],
    correct: ['정답!', 'correct'], wrong: ['땡', 'wrong'],
    invalid: ['예/아니요로 물어봐 주세요 (안 셈)', 'skip'], error: ['AI가 답하지 못했어요 (안 셈)', 'skip'],
    limit: ['AI 무료 한도 초과 (안 셈)', 'skip'],
  };


  // '납득 안 가요': 끝난 판을 AI가 다시 보고 해명. 틀린 답이 있었으면 판정 오류로 기록에서 뺌
  function appealHtml(g, labels) {
    const a = g.appeal;
    if (!a) return `<div class="ap-box"><button class="btn ghost ap-btn" data-appeal type="button">납득 안 가요</button><span class="ap-hint">AI가 정답 기준으로 지난 답을 다시 살펴보고 해명해요</span></div>`;
    if (a.waiting) return '<div class="ap-box"><p class="ap-wait">AI가 지난 답을 다시 살펴보는 중이에요…</p></div>';
    if (a.error) return `<div class="ap-box"><p class="ap-wait">해명을 받지 못했어요${a.error === '429' ? ' (AI 무료 한도 초과)' : ''}.</p><button class="btn ghost ap-btn" data-appeal type="button">다시 요청</button></div>`;
    const byId = {};
    g.log.forEach((q) => { byId[q.id] = q; });
    const wrong = (a.wrong || []).filter((w) => byId[w.id]);
    return `<div class="ap-box done"><p class="ap-sum">${esc(a.summary || '')}</p>
      ${wrong.length ? `<ul class="ap-list">${wrong.map((w) => {
        const q = byId[w.id];
        return `<li><b>“${esc(q.text)}”</b><span><s>${esc(labels[q.answer] || q.answer)}</s> → <em>${esc(labels[w.should] || w.should)}</em></span><small>${esc(w.why || '')}</small></li>`;
      }).join('')}</ul>` : ''}
      <p class="ap-note">${g.void ? '판정 오류가 있었던 판이라 기록에서 뺐어요.' : 'AI가 다시 봐도 판정에 문제는 없었어요.'}</p></div>`;
  }
  function wrongIds(g) {
    return new Set(g && g.appeal && g.appeal.wrong ? g.appeal.wrong.map((w) => w.id) : []);
  }

  function render() {
    const s = st, g = s.game;
    $('#tw-mode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#tw-mode-desc').textContent = mode === 'coop'
      ? '들어와 있는 사람이 한 문제를 같이 풀어요. 질문 20번을 함께 쓰고(정답 말하기는 안 세요), 누가 맞히면 모두 성공이에요.'
      : '나만의 문제를 풀어요. 친구 화면에는 결과만 기록돼요.';

    if (!g || (g.id !== gameId)) { giveArmed = false; }
    gameId = g ? g.id : null;
    const playing = g && g.status === 'playing';

    // 위 정보
    $('#tw-head').innerHTML = g
      ? `<span class="tw-cat">분야 <b>${esc(g.category)}</b></span><span class="tw-left">질문 <b>${g.asked}</b> / 20</span>${playing && g.asked >= 20 ? `<span class="tw-final">마지막 정답 기회 <b>${g.final_left}</b>번</span>` : ''}
         <span class="tw-bar"><i style="width:${Math.min(100, g.asked * 5)}%"></i></span>`
      : '<span class="ty-wait">새 문제를 누르면 AI가 단어 하나를 정해요. 예/아니요 질문으로 20번 안에 맞혀 보세요.</span>';

    // 질문 기록 (최신이 아래)
    const log = g ? g.log : [];
    const bad = wrongIds(g);
    $('#tw-log').innerHTML = log.length ? `<table class="w-table tw-table"><thead><tr><th>#</th><th>질문</th>${mode === 'coop' ? '<th>누가</th>' : ''}<th>AI 답</th></tr></thead><tbody>
      ${log.map((q, i) => {
        const a = q.answer ? ANS[q.answer] || [q.answer, 'skip'] : ['생각 중…', 'wait'];
        return `<tr class="tw-${a[1]} ${q.kind === 'guess' ? 'tw-guess' : ''}"><td class="w-seq">${i + 1}</td>
          <td>${q.kind === 'guess' ? '<span class="tw-tag">정답?</span> ' : ''}${esc(q.text)}</td>
          ${mode === 'coop' ? `<td class="w-who">${esc(q.name)}</td>` : ''}<td class="tw-ans">${esc(a[0])}${bad.has(q.id) ? ' <span class="ap-tag">판정 오류</span>' : ''}</td></tr>`;
      }).join('')}</tbody></table>` : (g ? '<p class="w-empty">첫 질문을 해 보세요. 예) 살아 있는 거야? 손에 들 수 있어?</p>' : '');
    if (log.length !== lastLen) { lastLen = log.length; const box = $('#tw-log'); box.scrollTop = box.scrollHeight; }

    // 입력
    $('#tw-form').hidden = !playing;
    // 질문 20번을 다 쓰면 정답 말하기만 (마지막 기회 3번)
    const lastOnly = playing && g.asked >= 20;
    $('#tw-form').querySelector('button[type=submit]').disabled = lastOnly;
    $('#tw-input').placeholder = lastOnly ? '질문은 끝났어요. 정답을 써서 정답 말하기' : '예/아니요로 답할 수 있는 질문 (예: 먹을 수 있어?)';
    $('#tw-give').textContent = giveArmed ? (mode === 'coop' ? '정말 모두 포기할까요?' : '정말 포기할까요?') : '포기';

    // 끝
    const end = $('#tw-end');
    if (g && !playing) {
      const msg = g.status === 'won'
        ? (mode === 'coop' ? `${esc(g.solved_by)}님이 맞혔어요! 모두 성공` : `맞혔어요! 질문 ${g.asked}번 만에`)
        : g.status === 'lost' ? '질문 20번과 마지막 정답 기회 3번을 다 썼어요' : `${mode === 'coop' ? `${esc(g.solved_by)}님이 ` : ''}포기했어요`;
      end.innerHTML = `<p class="tw-result ${g.status === 'won' ? 'won' : ''}">${msg}</p><p class="tw-answer">정답은 <b>${esc(g.answer)}</b></p>` + appealHtml(g, { yes: '예', no: '아니요', maybe: '애매해요' });
      end.hidden = false;
    } else end.hidden = true;

    // 새 문제 버튼 (협동은 요청 → 모두 좋아요)
    const btn = $('#tw-start'), ask = $('#tw-ask');
    btn.hidden = playing;
    ask.hidden = true;
    btn.classList.remove('ghost');
    if (!playing) {
      if (mode === 'solo') btn.textContent = '새 문제';
      else {
        const alone = s.online.length <= 1;
        const waiting = s.online.filter((n) => !s.ready.includes(n));
        if (s.i_ready) {
          btn.textContent = '요청 취소'; btn.classList.add('ghost');
          ask.innerHTML = `<b>새 문제 기다리는 중</b> · ${s.ready.length}/${s.online.length}명 좋아요${waiting.length ? ` · 아직: ${waiting.map(esc).join(', ')}` : ''}`;
          ask.hidden = false;
        } else if (s.ready.length) {
          btn.textContent = '좋아요, 새 문제 해요';
          ask.innerHTML = `<b>${s.ready.map(esc).join(', ')}님이 새 문제 하재요!</b> 모두 좋아요를 누르면 시작해요.`;
          ask.hidden = false;
        } else btn.textContent = alone ? '새 문제' : '새 문제 하자고 하기';
      }
    }

    // 오른쪽
    const recent = mode === 'coop' && s.coop_recent.length
      ? `<table class="w-table w-friends"><tbody>${s.coop_recent.map((r) => `<tr><td>${esc(r.word)}</td><td>${r.status === 'won' ? `성공 · ${r.asked}번` : r.status === 'lost' ? '실패' : '포기'}</td><td>${r.status === 'won' ? esc(r.by || '') : ''}</td></tr>`).join('')}</tbody></table>` : '';
    // 협동 최근 문제·개인 기록은 접어 둘 수 있게 (펼침 상태는 이 브라우저에 기억)
    const fold = (key, title, body) => body ? `<details class="tw-fold" data-fold="${key}" ${foldOpen[key] ? 'open' : ''}><summary>${title}</summary>${body}</details>` : '';
    const recBody = s.records.length ? `<table class="w-table w-friends"><thead><tr><th>이름</th><th>맞힘</th><th>판</th><th>평균</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.won}</td><td>${r.n}</td><td>${r.avg == null ? '-' : `${r.avg}번`}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">평균 = 맞힐 때까지 쓴 질문 수</p>` : '';
    $('#tw-side').innerHTML = `<h3>${mode === 'coop' ? '같이 푸는 사람' : '협동 모드에 있는 사람'}</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.solo_people.length ? `<p class="w-feed-note">개인 모드: ${s.solo_people.map(esc).join(', ')}</p>` : ''}
      ${notes(g)}
      ${fold('recent', '협동 최근 문제', recent)}
      ${fold('records', '개인 기록', recBody)}
      <p class="w-feed-note">AI(Groq)는 예·아니요·애매해요만 답해요. 정답 확인은 서버가 해요.</p>`;
  }

  // 단서 정리: 지금까지 '예'를 받은 질문 + 애매해요 + 이미 틀린 정답 (자동으로 모임)
  function notes(g) {
    if (!g) return '';
    const bad = wrongIds(g);
    const pick = (a) => g.log.filter((q) => q.kind === 'q' && q.answer === a && !bad.has(q.id));
    const yes = pick('yes'), maybe = pick('maybe');
    const tried = g.log.filter((q) => q.kind === 'guess' && q.answer === 'wrong');
    return `<div class="tw-notes"><h3>단서 정리 <small>분야 ${esc(g.category)}</small></h3>
      ${yes.length ? `<ul class="tw-yes">${yes.map((q) => `<li>${esc(q.text)}</li>`).join('')}</ul>` : '<p class="w-empty">‘예’를 받은 질문이 여기 모여요.</p>'}
      ${maybe.length ? `<p class="tw-notes-sub">애매해요</p><ul class="tw-maybe">${maybe.map((q) => `<li>${esc(q.text)}</li>`).join('')}</ul>` : ''}
      ${tried.length ? `<p class="tw-notes-sub">이미 틀린 답</p><p class="tw-tried">${tried.map((q) => `<span>${esc(q.text)}</span>`).join('')}</p>` : ''}</div>`;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const asked = mode;
      const s = await rpc('qz_tw_state', { p_token: token, p_mode: mode });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'twenty' }).catch(() => {}); return; }
      if (asked !== mode) return;
      st = s;
      if (onRooms) onRooms(s.rooms);
      render();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    const thinking = st && st.game && (st.game.log.some((q) => !q.answer) || (st.game.appeal && st.game.appeal.waiting));
    timer = setTimeout(poll, document.hidden ? 10000 : thinking ? 800 : mode === 'coop' ? 2000 : 4000);
  }

  async function send(guess) {
    const input = $('#tw-input');
    const v = input.value.trim();
    if (!v || !gameId || sending) return;
    sending = true;
    try {
      const r = await rpc('qz_tw_ask', { p_token: token, p_game: gameId, p_text: v, p_guess: !!guess });
      input.value = '';
      say(r.answer === 'correct' ? '정답!' : r.answer === 'wrong' ? '땡! 정답이 아니에요.' : '', r.answer === 'correct');
      await poll();
    } catch (ex) { say(ex.message); }
    finally { sending = false; input.focus(); }
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#tw-form').addEventListener('submit', (e) => { e.preventDefault(); send(false); });
    $('#tw-guess').addEventListener('click', () => send(true));
    $('#tw-end').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-appeal]');
      if (!b || !gameId) return;
      b.disabled = true;
      try { await rpc('qz_tw_appeal', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); b.disabled = false; }
    });
    $('#tw-give').addEventListener('click', async () => {
      if (!giveArmed) { giveArmed = true; render(); setTimeout(() => { giveArmed = false; if (st) render(); }, 4000); return; }
      giveArmed = false;
      try { await rpc('qz_tw_giveup', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); }
    });
    $('#tw-start').addEventListener('click', async () => {
      $('#tw-start').disabled = true;
      try {
        await rpc('qz_tw_start', { p_token: token, p_mode: mode, p_on: !(mode === 'coop' && st && st.i_ready) });
        say(''); await poll();
        if (st && st.game && st.game.status === 'playing') $('#tw-input').focus();
      } catch (ex) { say(ex.message); }
      finally { $('#tw-start').disabled = false; }
    });
    $('#tw-side').addEventListener('toggle', (e) => {
      const d = e.target.closest && e.target.closest('[data-fold]');
      if (!d) return;
      foldOpen[d.dataset.fold] = d.open;
      try { localStorage.setItem('qz-tw-fold', JSON.stringify(foldOpen)); } catch (er) { /* 무시 */ }
    }, true);
    $('#tw-mode').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b || b.dataset.mode === mode) return;
      mode = b.dataset.mode;
      try { localStorage.setItem('qz-tw-mode', mode); } catch (er) { /* 무시 */ }
      st = null; gameId = null; lastLen = 0; say('');
      poll();
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; gameId = null; lastLen = 0;
    say('');
    poll();
  }
  function exit() { active = false; clearTimeout(timer); }

  return { enter, exit };
})();
