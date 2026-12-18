// 십이층: 밸런스 질문 → 몰래 고르고 이유 한 줄 → 한꺼번에 공개 → 반박·마음 바꾸기
const QZTalk = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false;
  let round = -1, choice = 0, sending = false, lastMsgs = 0, editing = false;

  const say = (msg, ok) => { $('#tk-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const L = ['A', 'B', 'C', 'D'];

  function render() {
    const s = st, q = s.q;
    if (s.round !== round) { round = s.round; choice = 0; editing = false; lastMsgs = 0; $('#tk-reason').value = ''; say(''); }
    const picking = s.status === 'pick';
    const talking = s.status === 'talk';
    const mine = s.mine;

    // 맛 선택 (모두 같이 쓰는 설정, 다음 질문부터)
    $('#tk-spicy').querySelectorAll('[data-sp]').forEach((b) => b.classList.toggle('on', (b.dataset.sp === '1') === !!s.spicy));

    // 질문 카드
    $('#tk-q').innerHTML = q
      ? `<div class="tk-card"><span class="tk-cat">${esc(q.cat)}${q.spicy ? ' · 매운맛' : ''}</span><p>${esc(q.text)}</p></div>`
      : '<div class="tk-intro"><p>밸런스 질문이 나오면 <b>몰래 고르고 이유를 한 줄</b> 써요. 모두 고르면 한꺼번에 공개!</p><p class="tk-sub">공개 뒤에는 반박하고, 설득당하면 마음을 바꿔요. 상대를 내 쪽으로 넘어오게 하면 설득 점수.</p></div>';

    // 고르기
    const canPick = q && (picking || (talking && !mine));
    const showPicker = canPick && (!mine || editing);
    $('#tk-pick').hidden = !showPicker;
    if (showPicker) {
      if (!choice && mine) choice = mine.pick;
      $('#tk-opts').innerHTML = q.opts.map((o, i) => `<button type="button" class="tk-opt ${choice === i + 1 ? 'on' : ''}" data-i="${i + 1}"><b>${L[i]}</b><span>${esc(o)}</span></button>`).join('');
      $('#tk-opts').className = `tk-opts n${q.opts.length}`;
    }
    // 고른 뒤 기다리는 중
    const waitBox = $('#tk-wait');
    if (picking && mine && !editing) {
      const left = s.people.filter((p) => !p.done).map((p) => p.name);
      waitBox.innerHTML = `<p class="tk-mine"><b>${L[mine.pick - 1]}</b> ${esc(q.opts[mine.pick - 1])}<span>“${esc(mine.reason)}”</span></p>
        <p class="tk-waiting">${left.length ? `${left.map(esc).join(', ')}님이 고르는 중이에요. 다 고르면 한꺼번에 공개돼요.` : '곧 공개돼요…'}
        <button class="link" id="tk-edit" type="button">다시 고르기</button></p>`;
      waitBox.hidden = false;
      $('#tk-edit').onclick = () => { editing = true; choice = mine.pick; $('#tk-reason').value = mine.reason; render(); };
    } else waitBox.hidden = true;

    // 고르는 중 사람 표시
    $('#tk-people').innerHTML = picking
      ? s.people.map((p) => `<span class="st-person ${p.done ? 'done' : ''}">${esc(p.name)}${p.me ? ' (나)' : ''} · ${p.done ? '골랐어요' : '고르는 중'}</span>`).join('')
        + (s.in_round ? ' <button class="link tk-skip" id="tk-skip" type="button">이 질문 넘기기</button>' : '')
      : '';
    const sk = $('#tk-skip');
    if (sk) sk.onclick = async () => { try { await rpc('qz_talk_skip', { p_token: token, p_round: s.round }); await poll(); } catch (ex) { say(ex.message); } };

    // 공개: 보기별 칸
    const board = $('#tk-board');
    if (talking && q) {
      const voters = s.people.filter((p) => p.pick);
      const total = voters.length || 1;
      board.innerHTML = `<div class="tk-cols n${q.opts.length}">${q.opts.map((o, i) => {
        const who = voters.filter((p) => p.pick === i + 1);
        const pct = Math.round((who.length * 100) / total);
        const myHere = mine && mine.pick === i + 1;
        return `<section class="tk-col ${myHere ? 'mine' : ''}">
          <header><b>${L[i]}</b><span>${esc(o)}</span></header>
          <div class="tk-bar"><i style="width:${pct}%"></i></div><p class="tk-count">${who.length}명 · ${pct}%</p>
          <ul>${who.map((p) => `<li><span class="tk-name">${esc(p.name)}${p.me ? ' (나)' : ''}${p.first !== p.pick ? ` <em>${L[p.first - 1]}에서 넘어옴</em>` : ''}</span><span class="tk-reason">“${esc(p.reason)}”</span></li>`).join('') || '<li class="w-empty">아무도 안 골랐어요</li>'}</ul>
          ${mine && !myHere ? `<button class="btn ghost tk-switch" type="button" data-i="${i + 1}">이쪽으로 마음 바꾸기</button>` : ''}
        </section>`;
      }).join('')}</div>`;
      board.hidden = false;
    } else board.hidden = true;

    // 토론
    const chat = $('#tk-chat');
    $('#tk-talk').hidden = !(talking && mine);
    if (talking) {
      const msgs = s.msgs || [];
      chat.innerHTML = msgs.length ? msgs.map((m) => m.kind === 'switch'
        ? `<li class="tk-sys"><b>${esc(m.name)}</b>님이 <b>${esc(m.text)}</b> 쪽으로 마음을 바꿨어요</li>`
        : `<li class="${m.me ? 'me' : ''}"><span class="tk-who">${esc(m.name)}</span><span class="tk-text">${esc(m.text)}</span></li>`).join('')
        : '<li class="w-empty">반박이나 한마디로 토론을 시작해 보세요.</li>';
      if (msgs.length !== lastMsgs) { lastMsgs = msgs.length; chat.scrollTop = chat.scrollHeight; }
      chat.hidden = false;
    } else chat.hidden = true;

    // 다음 질문 (요청 → 모두 좋아요)
    const btn = $('#tk-start'), ask = $('#tk-ask');
    const between = !picking;
    const next = s.round > 0 ? '다음 질문' : '첫 질문';
    const waiting = s.online.filter((n) => !s.ready.includes(n));
    btn.hidden = !between;
    ask.hidden = !between || !s.ready.length;
    btn.classList.remove('ghost');
    if (between) {
      if (s.i_ready) {
        btn.textContent = '요청 취소'; btn.classList.add('ghost');
        ask.innerHTML = `<b>${next} 기다리는 중</b> · ${s.ready.length}/${s.online.length}명 좋아요${waiting.length ? ` · 아직: ${waiting.map(esc).join(', ')}` : ''}`;
      } else if (s.ready.length) {
        btn.textContent = `좋아요, ${next} 해요`;
        ask.innerHTML = `<b>${s.ready.map(esc).join(', ')}님이 ${next} 하재요!</b> 모두 좋아요를 누르면 시작해요.`;
      } else btn.textContent = s.online.length <= 1 ? (s.round > 0 ? '다음 질문' : '시작하기') : `${next} 하자고 하기`;
    }

    // 오른쪽
    $('#tk-side').innerHTML = `<h3>들어와 있는 사람</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.match.length ? `<h3>나와 통하는 정도</h3><ul class="tk-match">${s.match.map((m) => {
        const pct = Math.round((m.same * 100) / m.n);
        return `<li><span>${esc(m.name)}</span><span class="tk-bar"><i style="width:${pct}%"></i></span><b>${pct}%</b><small>${m.n}문제</small></li>`;
      }).join('')}</ul>` : ''}
      ${s.records.length ? `<h3>기록</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>설득</th><th>바꿈</th><th>판</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${r.won}</td><td>${r.moved}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">설득 = 내 쪽으로 넘어온 사람 수 · 바꿈 = 내가 마음을 바꾼 횟수</p>` : ''}
      <p class="w-feed-note">질문은 모두 새로 지은 거예요. 매운맛은 연애 심화·이별 질문이 섞여요.</p>`;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_talk_state', { p_token: token });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'talk' }).catch(() => {}); return; }
      st = s;
      if (onRooms) onRooms(s.rooms);
      render();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    timer = setTimeout(poll, document.hidden ? 8000 : st && st.status !== 'idle' ? 2000 : 3000);
  }

  async function submitPick() {
    if (!st || sending) return;
    if (!choice) { say('보기를 하나 골라 주세요.'); return; }
    const reason = $('#tk-reason').value.trim();
    if (reason.length < 2) { say('왜 그걸 골랐는지 한 줄 써 주세요.'); $('#tk-reason').focus(); return; }
    sending = true;
    try {
      await rpc('qz_talk_pick', { p_token: token, p_round: st.round, p_pick: choice, p_reason: reason });
      editing = false; say('');
      await poll();
    } catch (ex) { say(ex.message); }
    finally { sending = false; }
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    $('#tk-opts').addEventListener('click', (e) => {
      const b = e.target.closest('.tk-opt');
      if (!b) return;
      choice = Number(b.dataset.i); render(); $('#tk-reason').focus();
    });
    $('#tk-pick').addEventListener('submit', (e) => { e.preventDefault(); submitPick(); });
    $('#tk-board').addEventListener('click', async (e) => {
      const b = e.target.closest('.tk-switch');
      if (!b) return;
      b.disabled = true;
      try { await rpc('qz_talk_switch', { p_token: token, p_round: st.round, p_pick: Number(b.dataset.i) }); await poll(); }
      catch (ex) { say(ex.message); b.disabled = false; }
    });
    $('#tk-talk').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = $('#tk-msg'), v = inp.value.trim();
      if (!v || sending) return;
      sending = true;
      try { await rpc('qz_talk_say', { p_token: token, p_round: st.round, p_text: v }); inp.value = ''; await poll(); }
      catch (ex) { say(ex.message); }
      finally { sending = false; inp.focus(); }
    });
    $('#tk-spicy').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-sp]');
      if (!b) return;
      try {
        await rpc('qz_talk_spicy', { p_token: token, p_on: b.dataset.sp === '1' });
        say(b.dataset.sp === '1' ? '다음 질문부터 매운맛이 섞여요.' : '다음 질문부터 순한 맛만 나와요.', true);
        await poll();
      } catch (ex) { say(ex.message); }
    });
    $('#tk-start').addEventListener('click', async () => {
      $('#tk-start').disabled = true;
      try { await rpc('qz_talk_ready', { p_token: token, p_on: !(st && st.i_ready) }); await poll(); }
      catch (ex) { say(ex.message); }
      finally { $('#tk-start').disabled = false; }
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true; st = null; round = -1;
    say('');
    poll();
  }
  function exit() { active = false; clearTimeout(timer); }

  return { enter, exit };
})();
