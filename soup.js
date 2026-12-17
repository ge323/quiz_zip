// 상황 퍼즐(바다거북 수프): 진상은 서버에만, AI는 예/아니요/상관없어요만. 협동 / 개인
const QZSoup = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false;
  let mode = 'coop';
  try { mode = localStorage.getItem('qz-sp-mode') === 'solo' ? 'solo' : 'coop'; } catch (e) { /* 저장소를 못 쓰면 협동 */ }
  let gameId = null, sending = false, giveArmed = false, lastLen = 0;

  const say = (msg, ok) => { $('#sp-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const ANS = {
    yes: ['예', 'yes'], no: ['아니요', 'no'], irrelevant: ['상관없어요', 'irr'], partly: ['부분적으로 맞아요', 'maybe'],
    correct: ['정답!', 'correct'], close: ['거의 맞았어요!', 'close'], wrong: ['아니에요', 'wrong'], hint: ['힌트', 'hint'],
    invalid: ['예/아니요로 물어봐 주세요 (안 셈)', 'skip'], error: ['AI가 답하지 못했어요 (안 셈)', 'skip'],
    limit: ['AI 무료 한도 초과 (안 셈)', 'skip'],
  };

  function render() {
    const s = st, g = s.game;
    $('#sp-mode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#sp-mode-desc').textContent = mode === 'coop'
      ? '들어와 있는 사람이 한 퍼즐을 같이 풀어요. 30번을 함께 쓰고, 누가 맞히면 모두 성공이에요.'
      : '나만의 퍼즐을 풀어요. 이미 푼 퍼즐은 다시 안 나와요.';

    if (!g || (g.id !== gameId)) { giveArmed = false; }
    gameId = g ? g.id : null;
    const playing = g && g.status === 'playing';

    // 문제 카드
    $('#sp-head').innerHTML = g
      ? `<div class="sp-card"><b>${esc(g.title)}</b><p>${esc(g.situation)}</p></div>
         <div class="tw-head"><span class="tw-left">질문 <b>${g.asked}</b> / 30</span>
         <span class="tw-bar"><i style="width:${Math.min(100, (g.asked * 100) / 30)}%"></i></span>
         ${playing ? `<button class="link sp-hint" id="sp-hint" type="button" ${g.hints_used >= g.hints_total ? 'disabled' : ''}>힌트 보기 (${g.hints_used}/${g.hints_total})</button>` : ''}</div>`
      : `<span class="ty-wait">새 퍼즐을 누르면 이상한 상황이 하나 나와요. 예/아니요 질문으로 숨은 사연을 알아내 보세요. (퍼즐 ${s.total}개)</span>`;
    const hb = $('#sp-hint');
    if (hb) hb.onclick = async () => {
      hb.disabled = true;
      try { await rpc('qz_soup_hint', { p_token: token, p_game: gameId }); await poll(); } catch (ex) { say(ex.message); hb.disabled = false; }
    };

    // 질문 기록 (최신이 아래). 힌트 줄은 번호 없이
    const log = g ? g.log : [];
    let no = 0;
    $('#sp-log').innerHTML = log.length ? `<table class="w-table tw-table"><thead><tr><th>#</th><th>질문</th>${mode === 'coop' ? '<th>누가</th>' : ''}<th>AI 답</th></tr></thead><tbody>
      ${log.map((q) => {
        if (q.kind === 'hint') return `<tr class="tw-hint"><td></td><td colspan="${mode === 'coop' ? 3 : 2}"><span class="tw-tag">힌트</span> ${esc(q.text)}</td></tr>`;
        const a = q.answer ? ANS[q.answer] || [q.answer, 'skip'] : ['생각 중…', 'wait'];
        if (!['skip'].includes(a[1])) no += 1;
        return `<tr class="tw-${a[1]} ${q.kind === 'solve' ? 'tw-guess' : ''}"><td class="w-seq">${a[1] === 'skip' ? '' : no}</td>
          <td>${q.kind === 'solve' ? '<span class="tw-tag">정답?</span> ' : ''}${esc(q.text)}</td>
          ${mode === 'coop' ? `<td class="w-who">${esc(q.name)}</td>` : ''}<td class="tw-ans">${esc(a[0])}</td></tr>`;
      }).join('')}</tbody></table>` : (g ? '<p class="w-empty">첫 질문을 해 보세요. 예) 민수는 회사 사람이야? 날씨와 관련 있어?</p>' : '');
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
      end.innerHTML = `<p class="tw-result ${g.status === 'won' ? 'won' : ''}">${msg}</p><p class="sp-truth-label">진상</p><p class="sp-truth">${esc(g.truth)}</p>`;
      end.hidden = false;
    } else end.hidden = true;

    // 새 문제 버튼 (협동은 요청 → 모두 좋아요)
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

    // 오른쪽
    const recent = mode === 'coop' && s.coop_recent.length
      ? `<h3>협동 최근 퍼즐</h3><table class="w-table w-friends"><tbody>${s.coop_recent.map((r) => `<tr><td>${esc(r.title)}</td><td>${r.status === 'won' ? `성공 · ${r.asked}번` : r.status === 'lost' ? '실패' : '포기'}</td><td>${r.status === 'won' ? esc(r.by || '') : ''}</td></tr>`).join('')}</tbody></table>` : '';
    $('#sp-side').innerHTML = `<h3>${mode === 'coop' ? '같이 푸는 사람' : '협동 모드에 있는 사람'}</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.solo_people.length ? `<p class="w-feed-note">개인 모드: ${s.solo_people.map(esc).join(', ')}</p>` : ''}
      ${recent}
      ${s.records.length ? `<h3>개인 기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>맞힘</th><th>판</th><th>평균</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.won}</td><td>${r.n}</td><td>${r.avg == null ? '-' : `${r.avg}번`}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">평균 = 맞힐 때까지 쓴 질문 수</p>` : ''}
      <p class="w-feed-note">진상은 서버에만 있어요. AI(Groq)는 예·아니요·상관없어요로만 답하고, 정답 말하기는 진상과 비교해 판정해요.</p>`;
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
    const thinking = st && st.game && st.game.log.some((q) => !q.answer);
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
      await poll();
    } catch (ex) { say(ex.message); }
    finally { sending = false; input.focus(); }
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#sp-form').addEventListener('submit', (e) => { e.preventDefault(); send(false); });
    $('#sp-guess').addEventListener('click', () => send(true));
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
