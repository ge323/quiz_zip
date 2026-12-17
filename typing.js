// 타자 배틀: 같은 문장을 동시에 치고 빠른 순서로 순위
const QZTyping = (() => {
  const { rpc, esc, $ } = QZ;

  let token = null, me = '', onRooms = null;
  let st = null, timer = null, active = false, clock = null;
  let round = -1, composing = false, mistakes = 0, counted = {}, finished = false;
  let lastSentPct = -1, lastSentAt = 0, kbHint = false;
  let startAt = 0, endAt = 0;
  // 혼자 연습: 서버는 문장 고르기와 기록만, 진행은 내 화면에서
  let mode = 'team';
  try { mode = localStorage.getItem('qz-ty-mode') === 'solo' ? 'solo' : 'team'; } catch (e) { /* 저장소를 못 쓰면 같이 */ }
  let solo = { status: 'idle', round: 0, text: '', info: null, result: null, lang: 'ko' };
  // 언어: ko = 한글(두벌식 타수), en = English(글자 수 → WPM = 분당 글자 ÷ 5)
  let lang = 'ko';
  try { lang = localStorage.getItem('qz-ty-lang') === 'en' ? 'en' : 'ko'; } catch (e) { /* 저장소를 못 쓰면 한글 */ }
  const num = (cpm, lg) => (lg === 'en' ? Math.round(cpm / 5) : cpm);
  const unit = (lg) => (lg === 'en' ? ' WPM' : '타');
  const speed = (cpm, lg) => `${num(cpm, lg)}${unit(lg)}`;

  // 혼자 모드일 때 화면이 쓰는 상태를 같이 모드와 같은 모양으로
  function soloState() {
    const r = solo.result;
    const pct = r ? 100 : solo.text && solo.status === 'typing' ? Math.floor((100 * correctPrefixOf(solo.text)) / solo.text.length) : 0;
    return {
      status: solo.status, round: solo.round, in_round: true,
      sentence: solo.status === 'typing' || solo.status === 'result' ? solo.text : null,
      runs: solo.round ? [{ name: me, me: true, pct, done: !!(r && r.cpm), cpm: r && r.cpm, rank: null }] : [],
      online: [], records: [], lang: solo.lang,
    };
  }
  const correctPrefixOf = (t) => {
    const v = $('#ty-input').value;
    let i = 0;
    while (i < v.length && i < t.length && v[i] === t[i]) i++;
    return i;
  };

  const say = (msg, ok) => { $('#ty-say').innerHTML = msg ? `<span class="${ok ? 'ok-msg' : 'err'}">${esc(msg)}</span>` : ''; };
  const sec = (ms) => (ms / 1000).toFixed(1);

  // 문장을 한 글자씩: 맞음 / 틀림 / 치는 중
  function drawSentence() {
    const s = st;
    const box = $('#ty-sentence');
    if (!s.sentence) {
      box.innerHTML = s.status === 'countdown' ? '<span class="ty-wait">곧 문장이 나와요…</span>'
        : `<span class="ty-wait">${mode === 'solo' ? `시작하기를 누르면 나만 연습할 ${lang === 'en' ? '영어' : '한글'} 문장이 나와요.` : `시작하기를 누르면 모두에게 같은 ${lang === 'en' ? '영어' : '한글'} 문장이 나와요.`}</span>`;
      return;
    }
    const v = $('#ty-input').value;
    const text = s.sentence;
    let html = '';
    for (let i = 0; i < text.length; i++) {
      let cls = '';
      if (i < v.length) {
        if (v[i] === text[i]) cls = 'ok';
        else if (composing && i === v.length - 1) cls = 'typing';
        else cls = 'bad';
      } else if (i === v.length) cls = 'cur';
      html += `<span class="${cls}${text[i] === ' ' ? ' sp' : ''}">${esc(text[i])}</span>`;
    }
    box.innerHTML = html;
  }

  const correctPrefix = () => {
    const v = $('#ty-input').value, t = st && st.sentence || '';
    let i = 0;
    while (i < v.length && i < t.length && v[i] === t[i]) i++;
    return i;
  };

  // 틀린 글자 세기: 다 친 글자(조합 중인 마지막 글자 빼고)가 문장과 다르면 한 번씩
  function countMistakes() {
    const v = $('#ty-input').value, t = st.sentence || '';
    const upto = composing ? v.length - 1 : v.length;
    for (let i = 0; i < upto; i++) {
      if (v[i] !== t[i] && counted[i] !== v[i]) { mistakes++; counted[i] = v[i]; }
    }
  }
  const accuracy = () => {
    const n = (st.sentence || '').length;
    return Math.round((100 * n) / (n + mistakes));
  };

  async function sendProgress(force) {
    if (mode === 'solo') { if (st) { st = soloState(); renderLanes(); } return; }
    if (!st || st.status !== 'typing' || finished) return;
    const pct = Math.floor((100 * correctPrefix()) / st.sentence.length);
    if (!force && (pct === lastSentPct || Date.now() - lastSentAt < 500)) return;
    lastSentPct = pct; lastSentAt = Date.now();
    rpc('qz_type_progress', { p_token: token, p_round: st.round, p_pct: pct }).catch(() => {});
  }

  async function tryFinish() {
    if (!st || st.status !== 'typing' || finished) return;
    const v = $('#ty-input').value;
    if (v.trim() !== st.sentence) return;
    finished = true;
    $('#ty-input').disabled = true;
    if (mode === 'solo') {
      try {
        const r = await rpc('qz_type_solo_finish', { p_token: token, p_text: v.trim(), p_acc: accuracy() });
        solo.status = 'result'; solo.result = { cpm: r.cpm, ms: r.ms, acc: accuracy(), best: r.best };
        say(`${r.best ? '최고 기록! ' : ''}${speed(r.cpm, solo.lang)} · ${sec(r.ms)}초 · 정확도 ${accuracy()}%`, true);
      } catch (ex) { finished = false; $('#ty-input').disabled = false; say(ex.message); }
      soloPoll();
      return;
    }
    try {
      const r = await rpc('qz_type_finish', { p_token: token, p_round: st.round, p_text: v.trim(), p_acc: accuracy() });
      say(`${r.rank}등! ${speed(r.cpm, st.lang)} · ${sec(r.ms)}초 · 정확도 ${accuracy()}%`, true);
    } catch (ex) { finished = false; $('#ty-input').disabled = false; say(ex.message); }
    poll();
  }

  function render() {
    const s = st;
    // 새 문장이면 입력 칸 비우기
    if (s.round !== round) {
      round = s.round; mistakes = 0; counted = {}; finished = false; lastSentPct = -1;
      $('#ty-input').value = '';
      say('');
    }
    const typing = s.status === 'typing';
    const input = $('#ty-input');
    const canType = typing && s.in_round && !finished && !(s.runs.find((r) => r.me) || {}).done;
    input.disabled = !canType;
    input.placeholder = s.status === 'countdown' ? '준비…'
      : typing ? (s.in_round ? '위 문장을 똑같이 쳐 보세요' : '이번 문장은 구경 중이에요. 다음 문장부터 같이 해요')
      : '시작하기를 누르면 시작해요';
    if (canType && document.activeElement !== input) input.focus();
    drawSentence();

    // 카운트다운
    const cd = $('#ty-count');
    cd.hidden = s.status !== 'countdown';

    renderLanes();
    renderResult();

    // 시작 버튼
    const startBtn = $('#ty-start');
    startBtn.hidden = s.status === 'countdown' || s.status === 'typing';
    startBtn.textContent = s.round > 0 ? '다음 문장' : '시작하기';
    renderSide();
  }

  function renderLanes() {
    const s = st;
    $('#ty-lanes').innerHTML = s.runs.length ? s.runs.map((r) => `<div class="ty-lane ${r.me ? 'me' : ''} ${r.done ? 'done' : ''}">
        <span class="ty-name">${esc(r.name)}${r.me ? ' (나)' : ''}</span>
        <span class="ty-bar"><i style="width:${r.pct}%"></i></span>
        <span class="ty-res">${r.done ? (r.rank ? `${r.rank}등 · ${speed(r.cpm, s.lang)}` : speed(r.cpm, s.lang)) : `${r.pct}%`}</span></div>`).join('')
      : '<p class="w-empty">아직 시작하지 않았어요.</p>';
  }

  function renderResult() {
    const s = st;
    const res = $('#ty-result');
    if (mode === 'solo') {
      const r = solo.result;
      if (s.status === 'result' && r) {
        res.innerHTML = r.cpm ? `<h3>${r.best ? '최고 기록이에요!' : '이번 문장 결과'}</h3><p class="ty-solo-res"><b>${num(r.cpm, solo.lang)}</b>${unit(solo.lang)} · ${sec(r.ms)}초 · 정확도 ${r.acc}%</p>`
          : '<h3>시간이 끝났어요</h3><p class="w-empty">60초 안에 다 치지 못했어요.</p>';
        res.hidden = false;
      } else res.hidden = true;
      return;
    }
    if (s.status === 'result') {
      const done = s.runs.filter((r) => r.done);
      res.innerHTML = `<h3>이번 문장 결과</h3>${done.length ? `<table class="w-table"><thead><tr><th>등수</th><th>이름</th><th>${s.lang === 'en' ? 'WPM' : '타수'}</th><th>정확도</th><th>시간</th></tr></thead>
        <tbody>${done.map((r) => `<tr class="${r.me ? 'is-me' : ''}"><td>${r.rank}</td><td>${esc(r.name)}</td><td><b>${num(r.cpm, s.lang)}</b>${unit(s.lang)}</td><td>${r.acc}%</td><td>${sec(r.ms)}초</td></tr>`).join('')}</tbody></table>`
        : '<p class="w-empty">아무도 다 치지 못했어요.</p>'}`;
      res.hidden = false;
    } else res.hidden = true;
  }

  function renderSide() {
    const s = st;
    if (mode === 'solo') {
      const i = solo.info;
      if (!i) { $('#ty-side').innerHTML = ''; return; }
      const m = i.mine || {};
      $('#ty-side').innerHTML = `<h3>내 연습 기록 · ${lang === 'en' ? 'English' : '한글'}</h3>${m.n ? `<p class="ty-mine">최고 <b>${num(m.best, lang)}</b>${unit(lang)} · 평균 ${speed(m.avg, lang)} · 정확도 ${m.acc}% · ${m.n}번</p>
        <p class="ty-recent"><em>최근</em>${i.recent.map((r) => `<span>${num(r.cpm, lang)}</span>`).join('')}</p>` : '<p class="w-empty">아직 기록이 없어요.</p>'}
        ${i.records.length ? `<h3>친구들 혼자 최고</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>최고</th><th>평균</th><th>횟수</th></tr></thead>
        <tbody>${i.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${num(r.best, lang)}</td><td>${num(r.avg, lang)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>` : ''}
        <p class="w-feed-note">혼자 연습 기록은 같이 하기 기록과 따로, 언어별로 쌓여요. ${lang === 'en' ? 'WPM = 1분에 친 글자 수 ÷ 5' : '타수 = 1분에 누르는 자판 수 (두벌식 기준)'}</p>`;
      return;
    }
    // 오른쪽: 들어와 있는 사람, 기록
    $('#ty-side').innerHTML = `<h3>들어와 있는 사람</h3><p class="om-watchers">${s.online.map(esc).join(', ') || '-'}</p>
      ${s.solo && s.solo.length ? `<p class="w-feed-note">혼자 연습 중: ${s.solo.map(esc).join(', ')}</p>` : ''}
      ${s.records.length ? `<h3>기록 · ${lang === 'en' ? 'English' : '한글'}</h3><table class="w-table w-friends"><thead><tr><th>이름</th><th>최고</th><th>평균</th><th>1등</th></tr></thead>
        <tbody>${s.records.map((r) => `<tr class="${r.name === me ? 'is-me' : ''}"><td>${esc(r.name)}</td><td>${num(r.best, lang)}</td><td>${num(r.avg, lang)}</td><td>${r.wins}</td></tr>`).join('')}</tbody></table>
        <p class="w-feed-note">${lang === 'en' ? 'WPM = 1분에 친 글자 수 ÷ 5' : '타수 = 1분에 누르는 자판 수 (두벌식 기준)'}</p>` : ''}`;
  }

  function tick() {
    if (!st) return;
    const now = Date.now();
    if (mode === 'solo') {
      if (solo.status === 'countdown' && now >= startAt) { solo.status = 'typing'; st = soloState(); render(); }
      else if (solo.status === 'typing' && now >= endAt && !finished) {
        solo.status = 'result'; solo.result = { cpm: 0 }; finished = true; st = soloState(); render();
      }
    }
    if (st.status === 'countdown') {
      const n = Math.max(1, Math.ceil((startAt - now) / 1000));
      $('#ty-count').textContent = n;
      if (now >= startAt && mode !== 'solo') poll();
    }
    const t = $('#ty-timer');
    if (st.status === 'typing') {
      t.hidden = false;
      const left = Math.max(0, Math.ceil((endAt - now) / 1000));
      t.textContent = `${left}초 남음`;
      t.classList.toggle('hurry', left <= 10);
    } else t.hidden = true;
  }

  async function poll() {
    clearTimeout(timer);
    if (!active) return;
    try {
      const s = await rpc('qz_type_state', { p_token: token, p_lang: lang });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'typing' }).catch(() => {}); return; }
      st = s;
      if (s.start_in != null) startAt = Date.now() + s.start_in * 1000;
      if (s.left != null) endAt = Date.now() + s.left * 1000;
      if (onRooms) onRooms(s.rooms);
      render(); tick();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    timer = setTimeout(poll, st && (st.status === 'typing' || st.status === 'countdown') ? 700 : document.hidden ? 8000 : 1500);
  }

  // 혼자 모드: 기록과 접속 표시만 5초마다
  async function soloPoll() {
    clearTimeout(timer);
    if (!active || mode !== 'solo') return;
    try {
      const i = await rpc('qz_type_solo_state', { p_token: token, p_lang: lang });
      if (!active) { rpc('qz_leave', { p_token: token, p_track: 'typing' }).catch(() => {}); return; }
      if (mode !== 'solo') return;
      solo.info = i;
      if (onRooms) onRooms(i.rooms);
      st = soloState(); render(); tick();
    } catch (ex) {
      if (ex.hint === 'login') { exit(); location.reload(); return; }
      say(ex.message);
    }
    timer = setTimeout(soloPoll, document.hidden ? 15000 : 5000);
  }

  function drawMode() {
    $('#ty-lang').querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
    $('#ty-mode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#ty-mode-desc').textContent = mode === 'solo'
      ? '나 혼자 연습해요. 친구가 같이 하기를 시작해도 끌려가지 않아요.'
      : '시작하기를 누르면 지금 들어와 있는 친구 모두에게 같은 문장이 나와요.';
  }
  function startMode() {
    clearTimeout(timer);
    round = -1; st = null; finished = false; say('');
    $('#ty-input').value = ''; $('#ty-result').hidden = true; $('#ty-lanes').innerHTML = ''; $('#ty-side').innerHTML = '';
    drawMode();
    if (mode === 'solo') { solo = { status: 'idle', round: 0, text: '', info: null, result: null }; st = soloState(); render(); soloPoll(); }
    else poll();
  }

  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    const input = $('#ty-input');
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; countMistakes(); drawSentence(); sendProgress(); tryFinish(); });
    input.addEventListener('input', (e) => {
      composing = e.isComposing || composing && e.inputType === 'insertCompositionText';
      if (!st || !st.sentence) return;
      // 자판이 문장과 다른 언어면 한/영 안내
      const v = input.value, enS = !/[가-힣]/.test(st.sentence);
      const wrongKb = enS ? /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(v) : v.length >= 3 && /^[a-z]{3}$/i.test(v.slice(-3));
      if (wrongKb) { kbHint = true; say(`한/영 키를 눌러 ${enS ? '영어' : '한글'}로 바꿔 주세요.`); }
      else if (kbHint) { kbHint = false; say(''); }
      countMistakes(); drawSentence(); sendProgress(); tryFinish();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); composing = false; tryFinish(); } });
    // 붙여넣기 막기
    ['paste', 'drop'].forEach((ev) => input.addEventListener(ev, (e) => { e.preventDefault(); say('붙여넣기는 안 돼요. 직접 쳐 주세요.'); }));
    $('#ty-mode').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b || b.dataset.mode === mode) return;
      if (mode === 'team' && st && st.in_round && st.status === 'typing' && !finished) { say('이번 문장이 끝나면 바꿀 수 있어요.'); return; }
      mode = b.dataset.mode;
      try { localStorage.setItem('qz-ty-mode', mode); } catch (er) { /* 무시 */ }
      startMode();
    });
    $('#ty-lang').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lang]');
      if (!b || b.dataset.lang === lang) return;
      if (st && st.status === 'typing' && !finished && (mode === 'solo' || st.in_round)) { say('이번 문장이 끝나면 바꿀 수 있어요.'); return; }
      lang = b.dataset.lang;
      try { localStorage.setItem('qz-ty-lang', lang); } catch (er) { /* 무시 */ }
      drawMode();
      if (mode === 'solo') soloPoll(); else poll();
    });
    $('#ty-start').addEventListener('click', async () => {
      $('#ty-start').disabled = true;
      if (mode === 'solo') {
        try {
          const r = await rpc('qz_type_solo_start', { p_token: token, p_lang: lang });
          solo.text = r.sentence; solo.lang = r.lang || lang; solo.round += 1; solo.status = 'countdown'; solo.result = null;
          startAt = Date.now() + r.start_in * 1000; endAt = startAt + 60000;
          st = soloState(); render(); tick();
        } catch (ex) { say(ex.message); }
        finally { $('#ty-start').disabled = false; }
        return;
      }
      try { await rpc('qz_type_start', { p_token: token, p_lang: lang }); await poll(); }
      catch (ex) { say(ex.message); }
      finally { $('#ty-start').disabled = false; }
    });
  }

  function enter(opts) {
    token = opts.token; me = opts.me; onRooms = opts.onRooms;
    bindOnce();
    active = true;
    startMode();
    clearInterval(clock); clock = setInterval(tick, 200);
  }
  function exit() { active = false; clearTimeout(timer); clearInterval(clock); }

  return { enter, exit };
})();
