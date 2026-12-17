// 단어 이야기: 같은 단어 3개로 짧은 이야기 → AI 채점(안 되면 친구 투표)
const QZStory = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false, clock = null;
  let round = -1, endAt = 0, sending = false, lastStatus = '';

  const say = (msg, ok) => { $('#st-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const norm = (x) => (x || '').replace(/\s/g, '');

  // 글 속 제시어를 굵게
  function mark(body, words) {
    let h = esc(body);
    (words || []).forEach((w) => { h = h.split(esc(w)).join(`<mark>${esc(w)}</mark>`); });
    return h;
  }

  // 단어 칩: 쓰는 중이면 넣은 단어에 ✓
  function drawWords() {
    const s = st, box = $('#st-words');
    if (!s || !s.words || !s.words.length || s.status === 'idle') {
      box.innerHTML = '<span class="ty-wait">시작하기를 누르면 들어와 있는 사람 모두에게 같은 단어 3개가 나와요.</span>';
      return;
    }
    const v = norm($('#st-text').value);
    const writing = s.status === 'writing';
    box.innerHTML = s.words.map((w) => {
      const has = writing && v.includes(norm(w));
      return `<span class="st-word ${has ? 'has' : ''}">${has ? '✓ ' : ''}${esc(w)}</span>`;
    }).join('');
  }

  function drawCount() {
    const n = $('#st-text').value.trim().length;
    $('#st-count').textContent = `${n} / 300자`;
    $('#st-count').classList.toggle('over', n > 300);
  }

  function render() {
    const s = st;
    if (s.round !== round) {
      round = s.round;
      $('#st-text').value = s.mine || '';
      say('');
    }
    if (s.status !== lastStatus) { if (lastStatus) say(''); lastStatus = s.status; }
    const writing = s.status === 'writing';
    const canWrite = writing && s.in_round;
    $('#st-write').hidden = !canWrite;
    if (canWrite && !$('#st-text').value && s.mine) $('#st-text').value = s.mine;
    $('#st-send').textContent = s.mine ? '고쳐서 다시 내기' : '내기';
    drawWords(); drawCount();

    // 상태 안내
    const info = $('#st-info');
    const notes = {
      idle: '',
      writing: s.in_round ? (s.mine ? '냈어요! 시간이 끝나기 전까지는 고칠 수 있어요.' : '세 단어를 모두 넣어 짧은 이야기를 써 주세요.') : '이번 판은 구경 중이에요. 다음 판부터 같이 해요.',
      judging: 'AI가 이야기를 읽고 채점하는 중이에요…',
      voting: s.my_vote ? `${s.my_vote}번에 투표했어요. 다른 사람을 기다리는 중이에요.` : '가장 이야기를 잘 만든 글에 투표해 주세요. (내 글 빼고)',
      result: '',
    };
    info.innerHTML = [s.note ? `<p class="st-note">${esc(s.note)}</p>` : '', notes[s.status] ? `<p>${esc(notes[s.status])}</p>` : ''].join('');

    // 쓰는 중: 누가 냈는지
    $('#st-people').innerHTML = (writing || s.status === 'judging') && s.people.length
      ? s.people.map((p) => `<span class="st-person ${p.done ? 'done' : ''}">${esc(p.name)}${p.me ? ' (나)' : ''} · ${p.done ? '냈어요' : '쓰는 중'}</span>`).join('')
      : '';

    // 투표 / 결과
    const list = $('#st-entries');
    if (s.status === 'voting') {
      const canVote = s.entries.some((e) => e.mine);
      list.innerHTML = s.entries.map((e) => `<article class="st-card ${e.mine ? 'mine' : ''} ${s.my_vote === e.no ? 'picked' : ''}">
          <header><b>${e.no}번</b>${e.mine ? '<span>내 글</span>' : ''}</header>
          <p>${mark(e.body, s.words)}</p>
          ${canVote && !e.mine ? `<button class="btn ghost st-vote" type="button" data-no="${e.no}">${s.my_vote === e.no ? '투표함' : '이 글에 투표'}</button>` : ''}
        </article>`).join('');
    } else if (s.status === 'result' && s.entries) {
      const ai = s.judge === 'ai';
      list.innerHTML = `<h3>${ai ? 'AI 채점 결과' : s.judge === 'vote' ? '투표 결과' : '이번 판 이야기'}</h3>` + s.entries.map((e, i) => `<article class="st-card ${e.win ? 'win' : ''} ${e.mine ? 'mine' : ''}">
          <header><b>${e.win ? '1등' : ai || s.judge === 'vote' ? `${i + 1}위` : ''}</b><span class="st-name">${esc(e.name)}${e.mine ? ' (나)' : ''}</span>
            <span class="st-score">${ai ? `<b>${e.score}</b>점` : s.judge === 'vote' ? `<b>${e.votes}</b>표` : ''}</span></header>
          <p>${mark(e.body, s.words)}</p>
          ${ai && e.comment ? `<p class="st-comment">AI 한 줄 평 · ${esc(e.comment)}</p>` : ''}
        </article>`).join('');
    } else list.innerHTML = '';

    // 다음 판: 요청 → 들어와 있는 사람 모두 좋아요 → 시작
    const startBtn = $('#st-start'), ask = $('#st-ask');
    const between = !['writing', 'judging', 'voting'].includes(s.status);
    const next = s.round > 0 ? '다음 판' : '게임';
    const alone = s.online.length <= 1;
    const waiting = s.online.filter((n) => !s.ready.includes(n));
    startBtn.hidden = !between;
    ask.hidden = !between || !s.ready.length;
    if (between) {
      if (s.i_ready) {
        startBtn.textContent = '요청 취소';
        startBtn.classList.add('ghost');
        ask.innerHTML = `<b>${next} 기다리는 중</b> · ${s.ready.length}/${s.online.length}명 좋아요${waiting.length ? ` · 아직: ${waiting.map(esc).join(', ')}` : ''}`;
      } else {
        startBtn.classList.remove('ghost');
        startBtn.textContent = s.ready.length ? `좋아요, ${next} 해요` : alone ? (s.round > 0 ? '다음 판' : '시작하기') : `${next} 하자고 하기`;
        if (s.ready.length) ask.innerHTML = `<b>${s.ready.map(esc).join(', ')}님이 ${next} 하재요!</b> 모두 좋아요를 누르면 시작해요.`;
      }
    }

    // 오른쪽
    $('#st-side').innerHTML = `<h3>들어와 있는 사람</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.records.length ? `<h3>기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>1등</th><th>판</th><th>평균</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.wins}</td><td>${r.n}</td><td>${r.avg == null ? '-' : r.avg}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">평균 = AI 점수 평균 (투표로 정한 판은 빼고)</p>` : ''}
      <p class="w-feed-note">AI 채점은 Groq를 써요. 이름 없이 번호로만 보내요.</p>`;
  }

  function tick() {
    const t = $('#st-timer');
    if (st && (st.status === 'writing' || st.status === 'voting')) {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      t.hidden = false;
      t.textContent = left >= 60 ? `${Math.floor(left / 60)}분 ${String(left % 60).padStart(2, '0')}초 남음` : `${left}초 남음`;
      t.classList.toggle('hurry', left <= 20);
    } else t.hidden = true;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_story_state', { p_token: token });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'story' }).catch(() => {}); return; }
      st = s;
      if (s.left != null) endAt = Date.now() + s.left * 1000;
      if (onRooms) onRooms(s.rooms);
      render(); tick();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    const busy = st && ['writing', 'judging', 'voting'].includes(st.status);
    timer = setTimeout(poll, document.hidden ? 8000 : st && st.status === 'judging' ? 1500 : busy ? 2500 : 3000);
  }

  async function send() {
    if (!st || st.status !== 'writing' || sending) return;
    const body = $('#st-text').value.trim();
    const miss = st.words.filter((w) => !norm(body).includes(norm(w)));
    if (miss.length) { say(`빠진 단어가 있어요: ${miss.join(', ')}`); return; }
    if (body.length < 15) { say('조금만 더 길게 써 주세요. (15자 이상)'); return; }
    if (body.length > 300) { say('300자까지 쓸 수 있어요.'); return; }
    sending = true; $('#st-send').disabled = true;
    try {
      await rpc('qz_story_submit', { p_token: token, p_round: st.round, p_body: body });
      say(st.mine ? '고친 이야기를 냈어요.' : '냈어요!', true);
      await poll();
    } catch (ex) { say(ex.message); }
    finally { sending = false; $('#st-send').disabled = false; }
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#st-text').addEventListener('input', () => { drawWords(); drawCount(); });
    $('#st-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
    $('#st-send').addEventListener('click', send);
    $('#st-entries').addEventListener('click', async (e) => {
      const b = e.target.closest('.st-vote');
      if (!b) return;
      b.disabled = true;
      try { await rpc('qz_story_vote', { p_token: token, p_round: st.round, p_no: Number(b.dataset.no) }); await poll(); }
      catch (ex) { say(ex.message); b.disabled = false; }
    });
    $('#st-start').addEventListener('click', async () => {
      $('#st-start').disabled = true;
      try {
        const r = await rpc('qz_story_ready', { p_token: token, p_on: !(st && st.i_ready) });
        if (r.started) { round = -1; $('#st-text').value = ''; }
        await poll();
      }
      catch (ex) { say(ex.message); }
      finally { $('#st-start').disabled = false; }
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; round = -1; lastStatus = '';
    say('');
    poll();
    clearInterval(clock); clock = setInterval(tick, 500);
  }
  function exit() { active = false; clearTimeout(timer); clearInterval(clock); }

  return { enter, exit };
})();
