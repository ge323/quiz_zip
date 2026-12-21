// 상황 퍼즐(바다거북 수프): 진상은 서버에만, AI는 예/아니요/상관없어요만. 협동 / 개인
const QZSoup = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false;
  let mode = 'coop';
  try { mode = localStorage.getItem('qz-sp-mode') === 'solo' ? 'solo' : 'coop'; } catch (e) { /* 저장소를 못 쓰면 협동 */ }
  let gameId = null, sending = false, giveArmed = false, lastLen = 0;

  const say = (msg, ok) => { $('#sp-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };

  // 답 꼬리표: [글자, 종류]. 종류로 색을 정해요
  const BADGE = {
    yes: ['예', 'yes'], no: ['아니요', 'no'], irrelevant: ['상관없어요', 'irr'], partly: ['부분적으로', 'part'],
    correct: ['정답!', 'correct'], close: ['거의 맞았어요', 'close'], wrong: ['아니에요', 'wrong'],
    invalid: ['안 셈', 'skip'], error: ['안 셈', 'skip'], limit: ['안 셈', 'skip'],
  };
  const SKIP_NOTE = { invalid: '예/아니요로 답할 수 있게 물어봐 주세요', error: 'AI가 답하지 못했어요. 다시 물어봐 주세요', limit: 'AI 무료 한도를 다 썼어요' };
  let inputMode = 'q';   // q = 질문하기, solve = 정답 말하기

  function drawInputMode() {
    $('#sp-imode').querySelectorAll('[data-im]').forEach((b) => b.classList.toggle('on', b.dataset.im === inputMode));
    const inp = $('#sp-input');
    inp.placeholder = inputMode === 'q'
      ? '예/아니요 질문 (예: 사람과 관련 있어?)'
      : '알아낸 사연을 문장으로 써 주세요';
    $('#sp-send').textContent = inputMode === 'q' ? '질문하기' : '정답 말하기';
    $('#sp-form').classList.toggle('solve', inputMode === 'solve');
  }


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
    $('#sp-mode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#sp-mode-desc').textContent = mode === 'coop'
      ? '들어와 있는 사람이 한 퍼즐을 같이 풀어요. 30번을 함께 쓰고, 누가 맞히면 모두 성공이에요.'
      : '나만의 퍼즐을 풀어요. 이미 본 퍼즐은 다시 안 나와요.';

    if (!g || g.id !== gameId) { giveArmed = false; }
    gameId = g ? g.id : null;
    const playing = g && g.status === 'playing';

    // 문제 카드 + 공개한 힌트
    const left = g ? g.hints_total - g.hints_used : 0;
    $('#sp-head').innerHTML = g
      ? `<div class="sp-card"><span class="sp-title">${esc(g.title)}</span><p>${esc(g.situation)}</p>
          ${g.hints.length ? `<ul class="sp-hints">${g.hints.map((h, i) => `<li><b>힌트 ${i + 1}</b>${esc(h)}</li>`).join('')}</ul>` : ''}</div>
         <div class="sp-meter"><span>남은 기회 <b>${Math.max(0, 30 - g.asked)}</b> / 30</span>
           <span class="tw-bar"><i style="width:${Math.min(100, (g.asked * 100) / 30)}%"></i></span>
           ${playing ? `<button class="btn ghost sp-hint" id="sp-hint" type="button" ${left ? '' : 'disabled'}>${left ? `힌트 보기 · ${left}개 남음` : '힌트를 모두 봤어요'}</button>` : ''}</div>`
      : `<div class="sp-intro"><p>이상한 상황이 하나 나와요. <b>예/아니요 질문</b>으로 숨은 사연을 알아내고, 알 것 같으면 <b>정답 말하기</b>로 사연을 써 보세요.</p>
          <p class="sp-sub">퍼즐 ${s.total}개 · 30번 안에 맞히기 · 막히면 힌트 2개</p></div>`;
    const hb = $('#sp-hint');
    if (hb) hb.onclick = async () => {
      hb.disabled = true;
      try { await rpc('qz_soup_hint', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); hb.disabled = false; }
    };

    // 질문 기록: 한 줄에 [답 꼬리표] 질문 · 누가
    const log = g ? g.log.filter((q) => q.kind !== 'hint') : [];
    const bad = wrongIds(g);
    let no = 0;
    $('#sp-log').innerHTML = log.length ? `<ol class="sp-list">${log.map((q) => {
        const b = q.answer ? BADGE[q.answer] || [q.answer, 'skip'] : ['생각 중', 'wait'];
        if (b[1] !== 'skip' && b[1] !== 'wait') no += 1;
        const note = SKIP_NOTE[q.answer] ? `<small class="sp-note">${esc(SKIP_NOTE[q.answer])}</small>` : '';
        return `<li class="sp-row ${q.kind === 'solve' ? 'solve' : ''} a-${b[1]}">
          <span class="sp-no">${b[1] === 'skip' || b[1] === 'wait' ? '' : no}</span>
          <span class="sp-badge b-${b[1]}">${esc(b[0])}</span>
          <span class="sp-q">${q.kind === 'solve' ? '<em>정답 말하기</em>' : ''}${esc(q.text)}${note}${bad.has(q.id) ? ' <span class="ap-tag">판정 오류</span>' : ''}</span>
          ${mode === 'coop' ? `<span class="sp-who">${esc(q.name)}</span>` : ''}</li>`;
      }).join('')}</ol>`
      : (playing ? `<div class="sp-tips"><b>질문 요령</b><ul>
          <li>누가·어디서·왜를 예/아니요로 바꿔 물어요: “사람을 돕는 행동이야?”, “회사 안에서 일어난 일이야?”</li>
          <li>‘상관없어요’가 나오면 그 방향은 버려요. ‘부분적으로’는 거의 다 온 신호예요.</li>
          <li>사연이 보이면 위의 <b>정답 말하기</b>를 눌러 문장으로 써요. 핵심만 맞으면 표현은 달라도 돼요.</li></ul></div>` : '');
    if (log.length !== lastLen) { lastLen = log.length; const box = $('#sp-log'); box.scrollTop = box.scrollHeight; }

    // 입력
    $('#sp-form').hidden = !playing;
    $('#sp-give').textContent = giveArmed ? (mode === 'coop' ? '정말 모두 포기할까요?' : '정말 포기할까요?') : '포기';

    // 끝
    const end = $('#sp-end');
    if (g && !playing) {
      const msg = g.status === 'won'
        ? (mode === 'coop' ? `${esc(g.solved_by)}님이 맞혔어요! 모두 성공` : `맞혔어요! ${g.asked}번 만에${g.hints_used ? ` (힌트 ${g.hints_used}개)` : ''}`)
        : g.status === 'lost' ? '30번을 다 썼어요' : `${mode === 'coop' ? `${esc(g.solved_by)}님이 ` : ''}포기했어요`;
      end.innerHTML = `<p class="tw-result ${g.status === 'won' ? 'won' : ''}">${msg}</p><p class="sp-truth-label">진상</p><p class="sp-truth">${esc(g.truth)}</p>` + appealHtml(g, { yes: '예', no: '아니요', irrelevant: '상관없어요', partly: '부분적으로', correct: '정답', close: '거의 맞음', wrong: '아니에요' });
      end.hidden = false;
    } else end.hidden = true;

    // 새 퍼즐 버튼 (협동은 요청 → 모두 좋아요)
    const btn = $('#sp-start'), ask = $('#sp-ask');
    btn.hidden = playing;
    ask.hidden = true;
    btn.classList.remove('ghost');
    if (!playing) {
      if (mode === 'solo') btn.textContent = '새 퍼즐';
      else {
        const alone = s.online.length <= 1;
        const waiting = s.online.filter((n) => !s.ready.includes(n));
        if (s.i_ready) {
          btn.textContent = '요청 취소'; btn.classList.add('ghost');
          ask.innerHTML = `<b>새 퍼즐 기다리는 중</b> · ${s.ready.length}/${s.online.length}명 좋아요${waiting.length ? ` · 아직: ${waiting.map(esc).join(', ')}` : ''}`;
          ask.hidden = false;
        } else if (s.ready.length) {
          btn.textContent = '좋아요, 새 퍼즐 해요';
          ask.innerHTML = `<b>${s.ready.map(esc).join(', ')}님이 새 퍼즐 하재요!</b> 모두 좋아요를 누르면 시작해요.`;
          ask.hidden = false;
        } else btn.textContent = alone ? '새 퍼즐' : '새 퍼즐 하자고 하기';
      }
    }

    // 오른쪽: 단서 노트(예·부분적으로 받은 질문) → 사람 → 기록
    const clues = g ? g.log.filter((q) => q.kind === 'q' && (q.answer === 'yes' || q.answer === 'partly')) : [];
    const nos = g ? g.log.filter((q) => q.kind === 'q' && q.answer === 'no') : [];
    const note = g ? `<h3>단서 노트</h3>${clues.length
        ? `<ul class="sp-clues">${clues.map((q) => `<li><span class="sp-badge b-${q.answer === 'yes' ? 'yes' : 'part'}">${q.answer === 'yes' ? '예' : '부분'}</span>${esc(q.text)}</li>`).join('')}</ul>`
        : '<p class="w-empty">‘예’나 ‘부분적으로’를 받은 질문이 여기 모여요.</p>'}
        ${nos.length ? `<details class="sp-nos"><summary>아니요 ${nos.length}개</summary><ul>${nos.map((q) => `<li>${esc(q.text)}</li>`).join('')}</ul></details>` : ''}` : '';
    const recent = mode === 'coop' && s.coop_recent.length
      ? `<h3>협동 최근 퍼즐</h3><table class="w-table w-friends"><tbody>${s.coop_recent.map((r) => `<tr><td>${esc(r.title)}</td><td>${r.status === 'won' ? `성공 · ${r.asked}번` : r.status === 'lost' ? '실패' : '포기'}</td><td>${r.status === 'won' ? esc(r.by || '') : ''}</td></tr>`).join('')}</tbody></table>` : '';
    $('#sp-side').innerHTML = `${note}
      <h3>${mode === 'coop' ? '같이 푸는 사람' : '협동 모드에 있는 사람'}</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.solo_people.length ? `<p class="w-feed-note">개인 모드: ${s.solo_people.map(esc).join(', ')}</p>` : ''}
      ${recent}
      ${s.records.length ? `<h3>개인 기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>맞힘</th><th>판</th><th>평균</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.won}</td><td>${r.n}</td><td>${r.avg == null ? '-' : `${r.avg}번`}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">평균 = 맞힐 때까지 쓴 횟수</p>` : ''}
      <p class="w-feed-note">진상은 서버에만 있어요. AI(Groq)는 정해진 답만 하고, 정답 말하기는 진상과 비교해 판정해요.</p>`;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const asked = mode;
      const s = await rpc('qz_soup_state', { p_token: token, p_mode: mode });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'soup' }).catch(() => {}); return; }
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
    const input = $('#sp-input');
    const v = input.value.trim();
    if (!v || !gameId || sending) return;
    sending = true;
    try {
      await rpc('qz_soup_ask', { p_token: token, p_game: gameId, p_text: v, p_solve: !!guess });
      input.value = '';
      say('');
      if (guess) { inputMode = 'q'; drawInputMode(); }
      await poll();
    } catch (ex) { say(ex.message); }
    finally { sending = false; input.focus(); }
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#sp-form').addEventListener('submit', (e) => { e.preventDefault(); send(inputMode === 'solve'); });
    $('#sp-imode').addEventListener('click', (e) => {
      const b = e.target.closest('[data-im]');
      if (!b) return;
      inputMode = b.dataset.im; drawInputMode(); $('#sp-input').focus();
    });
    drawInputMode();
    $('#sp-end').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-appeal]');
      if (!b || !gameId) return;
      b.disabled = true;
      try { await rpc('qz_soup_appeal', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); b.disabled = false; }
    });
    $('#sp-give').addEventListener('click', async () => {
      if (!giveArmed) { giveArmed = true; render(); setTimeout(() => { giveArmed = false; if (st) render(); }, 4000); return; }
      giveArmed = false;
      try { await rpc('qz_soup_giveup', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); }
    });
    $('#sp-start').addEventListener('click', async () => {
      $('#sp-start').disabled = true;
      try {
        await rpc('qz_soup_start', { p_token: token, p_mode: mode, p_on: !(mode === 'coop' && st && st.i_ready) });
        say(''); await poll();
        if (st && st.game && st.game.status === 'playing') $('#sp-input').focus();
      } catch (ex) { say(ex.message); }
      finally { $('#sp-start').disabled = false; }
    });
    $('#sp-mode').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b || b.dataset.mode === mode) return;
      mode = b.dataset.mode;
      try { localStorage.setItem('qz-sp-mode', mode); } catch (er) { /* 무시 */ }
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
