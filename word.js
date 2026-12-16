// 오늘의 단어: 하루 한 단어, 뜻이 얼마나 가까운지(유사도·순위)로 맞히기
const QZWord = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false, giveArmed = false;
  let last = null;           // 방금 추측한 단어 (표 맨 위에 따로 보여 주기)
  let alertTimer = null;

  // 순위 막대: 1000위 안이면 가까울수록 길게
  const rankCell = (g) => {
    if (g.rank === 0) return '<span class="w-rank ok">정답!</span>';
    if (g.rank == null) return '<span class="w-rank out">1000위 밖</span>';
    const pct = Math.max(4, Math.round((1001 - g.rank) / 10));
    return `<span class="w-rank"><span class="w-bar"><i style="width:${pct}%"></i></span>${g.rank}위</span>`;
  };
  const row = (g, cls = '') => `<tr class="${cls}">
      <td class="w-seq">${g.seq ?? ''}</td><td class="w-word">${esc(g.word)}</td>
      <td class="w-sim">${g.sim}</td><td>${rankCell(g)}</td></tr>`;

  function popup(msg) {
    const el = $('#word-alert');
    el.innerHTML = `<p>${esc(msg)}</p><button class="sbtn" type="button">확인</button>`;
    el.hidden = false;
    el.querySelector('button').onclick = () => { el.hidden = true; $('#word-input').focus(); };
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }
  const say = (msg, ok) => { $('#word-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };

  function render() {
    const s = st;
    const done = s.solved || s.gave_up;
    const h = s.hint || {};
    const d = new Date(`${s.day}T00:00:00`);
    $('#word-head').innerHTML = `
      <div class="w-title"><b>오늘의 단어</b><span>제 ${s.n}회 · ${d.getMonth() + 1}월 ${d.getDate()}일</span></div>
      <p class="w-hint">정답과 가장 비슷한 단어의 유사도는 <b>${Math.round(h.top1 ?? 0)}</b>, 10번째는 <b>${Math.round(h.top10 ?? 0)}</b>, 1000번째는 <b>${Math.round(h.top1000 ?? 0)}</b>이에요.</p>
      ${s.yesterday ? `<p class="w-yesterday">어제의 단어: ${esc(s.yesterday)}</p>` : ''}`;

    // 끝났을 때
    const end = $('#word-end');
    if (done) {
      end.innerHTML = `${s.solved
        ? `<h2>정답은 <em>${esc(s.answer)}</em>! ${s.tries}번 만에 맞혔어요</h2>`
        : `<h2>오늘의 단어는 <em>${esc(s.answer)}</em>였어요</h2><p>${s.tries}번 시도하고 포기했어요.</p>`}
        <p class="w-top-label">정답과 가장 비슷한 단어 10개</p>
        <ol class="w-top">${(s.top10 || []).map((t) => `<li>${esc(t.word)}<span>${t.sim}</span></li>`).join('')}</ol>
        <p class="muted-line">내일 새 단어가 나와요.</p>`;
      end.hidden = false;
    } else end.hidden = true;

    // 입력
    const input = $('#word-input');
    input.disabled = done;
    $('#word-send').disabled = done;
    $('#word-give').hidden = done || !s.guesses.length;
    input.placeholder = done ? '오늘은 끝났어요' : '단어를 써 보세요 (예: 사과, 여행하다)';

    // 내 추측 표: 방금 단어는 맨 위에 따로, 나머지는 유사도 순
    const g = s.guesses;
    const lastRow = last && !done ? g.find((x) => x.word === last) : null;
    $('#word-table').innerHTML = g.length ? `
      <table class="w-table">
        <thead><tr><th>#</th><th>추측한 단어</th><th>유사도</th><th>순위</th></tr></thead>
        <tbody>${lastRow ? row(lastRow, 'w-last') : ''}${g.map((x) => row(x, x.rank === 0 ? 'w-answer' : '')).join('')}</tbody>
      </table>`
      : `<p class="w-empty">${done ? '' : '아무 단어나 하나 써 보세요. 유사도가 높을수록, 순위가 작을수록 정답에 가까워요.'}</p>`;

    // 친구들 오늘 진행 (단어는 안 보여요)
    $('#word-friends').innerHTML = `<h3>오늘 같이 하는 사람</h3>
      <table class="w-table w-friends"><thead><tr><th>이름</th><th>시도</th><th>가장 가까운 순위</th><th></th></tr></thead>
      <tbody>${s.players.map((p) => `<tr class="${p.me ? 'is-me' : ''}">
        <td>${p.online ? '<span class="live" aria-hidden="true"></span>' : ''}${esc(p.name)}${p.me ? ' (나)' : ''}</td>
        <td>${p.tries}번</td>
        <td>${p.solved ? '-' : p.best ? `${p.best}위` : p.tries ? '1000위 밖' : '-'}</td>
        <td>${p.solved ? '<span class="ok-msg">맞힘</span>' : p.gave_up ? '포기' : p.tries ? '푸는 중' : ''}</td></tr>`).join('')}</tbody></table>
      ${s.records.length ? `<h3>지금까지 기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>맞힌 날</th><th>평균 시도</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.days}일</td><td>${r.avg}번</td></tr>`).join('')}</tbody></table>` : ''}`;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_sem_state', { p_token: token });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'word' }).catch(() => {}); return; }
      st = s;
      if (onRooms) onRooms(s.rooms);
      if (!s.ready) {
        $('#word-head').innerHTML = '<div class="w-title"><b>오늘의 단어</b></div><p class="w-hint">문제가 아직 준비되지 않았어요. 관리자가 19단계 SQL을 모두 실행했는지 확인해 주세요.</p>';
      } else render();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    timer = setTimeout(poll, document.hidden ? 15000 : 5000);
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#word-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#word-input');
      const v = input.value.trim();
      if (!v || !st) return;
      $('#word-send').disabled = true;
      try {
        const r = await rpc('qz_sem_guess', { p_token: token, p_word: v });
        input.value = '';
        last = r.word;
        if (r.dup) popup(`이미 추측한 단어예요: ${r.word}`);
        else if (r.solved) say(`정답! ${r.seq}번 만에 맞혔어요.`, true);
        else say('');
        await poll();
      } catch (ex) {
        if (ex.hint === 'unknown') say(ex.message);
        else say(ex.message);
        input.select();
      } finally {
        if (st && !(st.solved || st.gave_up)) $('#word-send').disabled = false;
        input.focus();
      }
    });
    $('#word-give').addEventListener('click', async () => {
      const b = $('#word-give');
      if (!giveArmed) {
        giveArmed = true; b.textContent = '정말 포기할까요?';
        setTimeout(() => { giveArmed = false; b.textContent = '포기'; }, 3000);
        return;
      }
      giveArmed = false; b.textContent = '포기';
      try { await rpc('qz_sem_giveup', { p_token: token }); await poll(); } catch (ex) { say(ex.message); }
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; last = null;
    say('');
    poll();
    setTimeout(() => $('#word-input').focus(), 50);
  }
  function exit() { active = false; clearTimeout(timer); }

  return { enter, exit };
})();
