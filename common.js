// 공통 도우미 (참가자 화면·관리자 화면 같이 사용)
const QZ = (() => {
  const C = window.QZ_CONFIG;

  async function rpc(fn, args = {}, opts = {}) {
    let r;
    try {
      r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: C.SUPABASE_KEY },
        body: JSON.stringify(args),
        keepalive: !!opts.keepalive,
      });
    } catch (e) {
      const err = new Error('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.');
      err.network = true;
      throw err;
    }
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) {
      const err = new Error((data && data.message) || '요청을 처리하지 못했어요.');
      err.hint = data && data.hint;
      throw err;
    }
    return data;
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const hand = (a) => (a && a.trim() ? `<span class="hand">${esc(a)}</span>` : '<span class="blank">빈칸</span>');

  // ---------- 빨간 펜 표시 ----------
  const CIRCLE = 'M29 5 C44 5 52 16 50 28 C48 41 34 49 20 45 C8 41 3 28 8 17 C12 9 20 6 33 7';
  const SLASH = 'M10 46 C21 34 33 21 48 6';
  const SCORE = 'M64 8 C94 6 116 22 114 46 C112 72 84 86 54 82 C24 78 4 62 7 40 C10 18 34 6 70 9';
  const markSvg = (ok, i, animate) => `<svg class="marks ${animate ? 'draw' : ''}" style="--i:${i}" viewBox="0 0 56 52" preserveAspectRatio="none" aria-hidden="true"><path d="${ok ? CIRCLE : SLASH}"/></svg>`;

  // 이의 제기: 내 오답에는 버튼, 다른 사람 이의 제기에는 투표 칸
  function appealHtml(r, myCell, opts) {
    const list = (opts.appeals || []).filter((a) => a.no === r.no);
    const mineAp = list.find((a) => a.name === opts.me);
    let html = '';
    if (myCell && !myCell.ok && !mineAp && opts.canAppeal && (myCell.answer || '').trim()) {
      html += `<button class="sbtn appeal-btn" data-appeal-no="${r.no}">이의 제기</button>`;
    }
    html += list.map((a) => {
      const who = a.name === opts.me ? '내 답' : `${esc(a.name)}님의 답`;
      const count = `찬성 ${a.agree}, 반대 ${a.disagree}. 정답이 되려면 ${a.need}표가 필요해요`;
      if (a.status === 'accepted') return `<div class="appeal done">${who} ${hand(a.answer)}: ${a.decided_by === 'admin' ? '관리자가' : '투표로'} 정답으로 인정됐어요</div>`;
      if (a.status === 'rejected') return `<div class="appeal done">${who} ${hand(a.answer)}: 인정되지 않았어요</div>`;
      const canVote = opts.canVote && a.name !== opts.me && a.my_vote == null;
      const voted = a.my_vote == null ? '' : `<span class="tag">내 표: ${a.my_vote ? '인정' : '아니요'}</span>`;
      return `<div class="appeal">
        <div>${who} ${hand(a.answer)}${a.name === opts.me ? '에 이의 제기 중이에요' : '도 정답으로 인정할까요?'}</div>
        <div class="row">${canVote ? `<button class="sbtn vote-btn" data-id="${a.id}" data-agree="true">인정</button>
          <button class="sbtn vote-btn" data-id="${a.id}" data-agree="false">아니요</button>` : ''}
          <span class="tag">${count}</span>${voted}</div></div>`;
    }).join('');
    return html;
  }

  // 채점된 답안지 한 장 (opts: me, judge(관리자), animate, head(머리 HTML), appeals, canAppeal, canVote)
  function sheetResult(res, opts = {}) {
    const me = opts.me;
    const mine = res.players.find((p) => p.name === me);
    const total = res.rows.length;
    const scoreHtml = mine
      ? `<div class="score" aria-label="${mine.score}점 / ${total}점"><b>${mine.score}</b><span>/${total}</span>
           <svg class="${opts.animate ? 'draw' : ''}" style="--i:${total + 1}" viewBox="0 0 120 90" preserveAspectRatio="none" aria-hidden="true">
           <path d="${SCORE}" style="fill:none;stroke:var(--pen);stroke-width:2.5;stroke-linecap:round"/></svg></div>`
      : '';
    const rows = res.rows.map((r, i) => {
      const myCell = me ? r.cells.find((c) => c.name === me) : null;
      const others = r.cells.filter((c) => c.name !== me);
      const chips = others.map((c) => `<span class="chip ${c.ok ? 'o' : 'x'} ${opts.judge ? 'judge' : ''}"
          ${opts.judge ? `data-no="${r.no}" data-name="${esc(c.name)}" data-ok="${c.ok}" title="눌러서 판정 바꾸기"` : ''}>
          <i>${c.ok ? 'O' : 'X'}</i>${esc(c.name)} ${hand(c.answer)}${c.override ? '<span class="tag">판정 변경</span>' : ''}</span>`).join('');
      return `<div class="q-row" data-qno="${r.no}">
        <div class="q-no"><span>${r.no}</span>${myCell ? markSvg(myCell.ok, i, opts.animate) : ''}</div>
        <div class="q-text">
          <div><span class="ql">${esc(r.question)}</span></div>
          <div class="mine-line">
            ${myCell ? hand(myCell.answer) : ''}
            <span class="right-answer ${myCell && !myCell.ok ? 'wrong' : ''}">정답 ${esc(r.answer)}</span>
            ${myCell && myCell.override ? '<span class="chip"><span class="tag">판정 변경</span></span>' : ''}
          </div>
          ${chips ? `<div class="others">${chips}</div>` : ''}
          ${appealHtml(r, myCell, opts)}
        </div>
      </div>`;
    }).join('');
    return `<div class="sheet result">
      <div class="sheet-head">${opts.head || ''}${scoreHtml}</div>
      ${rows}
      ${opts.foot ? `<div class="sheet-foot">${opts.foot}</div>` : ''}
    </div>`;
  }

  // ---------- 우정 게임 결과 ----------
  function scoreBlock(score, total, animate, label) {
    return `<div class="score" aria-label="${label} ${score} / ${total}"><b>${score}</b><span>/${total}</span>
      <svg class="${animate ? 'draw' : ''}" style="--i:${total + 1}" viewBox="0 0 120 90" preserveAspectRatio="none" aria-hidden="true">
      <path d="${SCORE}" style="fill:none;stroke:var(--pen);stroke-width:2.5;stroke-linecap:round"/></svg></div>`;
  }

  // 이심전심: 같은 답끼리 묶어서 보여 주기
  function mindSheet(res, opts = {}) {
    const me = opts.me;
    const mine = res.players.find((p) => p.name === me);
    const total = res.rows.length;
    const rows = res.rows.map((r, i) => {
      const groups = {};
      r.cells.forEach((c) => {
        const k = (c.key || '').trim() ? c.key : '__blank';
        (groups[k] = groups[k] || []).push(c);
      });
      const list = Object.entries(groups).sort((a, b) => (a[0] === '__blank') - (b[0] === '__blank') || b[1].length - a[1].length);
      const myCell = me ? r.cells.find((c) => c.name === me) : null;
      const aps = (opts.appeals || []).filter((a) => a.no === r.no);
      const myOpen = aps.some((a) => a.name === me && a.status === 'open');
      // 내 답이 있고 투표 중인 게 없으면, 다른 답 묶음에 '내 답과 같아요' 버튼
      const canSame = opts.canAppeal && myCell && (myCell.answer || '').trim() && !myOpen;
      const chips = list.map(([k, cs]) => {
        const isMine = cs.some((c) => c.name === me);
        const shown = k === '__blank' ? '<span class="blank">빈칸</span>' : cs.map((c) => c.answer.trim())
          .filter((v, j, arr) => arr.indexOf(v) === j).slice(0, 3).map(hand).join('<span class="grp-sep">=</span>');
        const same = canSame && !isMine && k !== '__blank'
          ? `<button class="sbtn same-btn" type="button" data-no="${r.no}" data-target="${esc(k)}">내 답과 같은 뜻이에요</button>` : '';
        return `<div class="grp ${cs.length > 1 && k !== '__blank' ? 'match' : ''} ${isMine ? 'mine' : ''}">
          <div class="grp-top">${shown}${cs.length > 1 && k !== '__blank' ? `<span class="cnt">${cs.length}명</span>` : ''}</div>
          <div class="grp-who">${cs.map((c) => esc(c.name)).join(', ')}</div>${same}</div>`;
      }).join('');
      const apHtml = aps.map((a) => {
        const who = a.name === me ? '내 답' : `${esc(a.name)}님의 답`;
        const pair = `${hand(a.answer)}<span class="grp-sep">=</span>${hand(a.target_answer || '')}`;
        if (a.status === 'accepted') return `<div class="appeal done">${who} ${pair}: ${a.decided_by === 'admin' ? '관리자가' : '투표로'} 같은 답으로 인정했어요</div>`;
        if (a.status === 'rejected') return `<div class="appeal done">${who} ${pair}: 다른 답으로 남았어요</div>`;
        const canVote = opts.canVote && a.name !== me && a.my_vote == null;
        const voted = a.my_vote == null ? '' : `<span class="tag">내 표: ${a.my_vote ? '같은 답' : '아니요'}</span>`;
        return `<div class="appeal">
          <div>${who} ${pair}${a.name === me ? ', 같은 답으로 쳐 달라고 올렸어요' : ', 같은 답으로 칠까요?'}</div>
          <div class="row">${canVote ? `<button class="sbtn vote-btn" data-id="${a.id}" data-agree="true">같은 답</button>
            <button class="sbtn vote-btn" data-id="${a.id}" data-agree="false">아니요</button>` : ''}
            <span class="tag">찬성 ${a.agree}, 반대 ${a.disagree}. ${a.need}표가 필요해요</span>${voted}</div></div>`;
      }).join('');
      return `<div class="q-row" data-qno="${r.no}">
        <div class="q-no"><span>${r.no}</span>${myCell && myCell.ok ? `<svg class="marks ${opts.animate ? 'draw' : ''}" style="--i:${i}" viewBox="0 0 56 52" preserveAspectRatio="none" aria-hidden="true"><path d="${CIRCLE}"/></svg>` : ''}</div>
        <div class="q-text"><div class="ql">${esc(r.question)}</div>
          <div class="groups">${chips}</div>${apHtml}</div></div>`;
    }).join('');
    return `<div class="sheet result">
      <div class="sheet-head">${opts.head || ''}${mine ? scoreBlock(mine.score, total, opts.animate, '통한 답') : ''}</div>
      ${rows}
      ${opts.foot ? `<div class="sheet-foot">${opts.foot}</div>` : ''}
    </div>`;
  }

  // 밸런스 게임: A/B 비율과 누가 골랐는지
  function balanceSheet(res, opts = {}) {
    const me = opts.me;
    const mine = res.players.find((p) => p.name === me);
    const total = res.rows.length;
    const rows = res.rows.map((r, i) => {
      const pick = { A: r.cells.filter((c) => c.answer === 'A'), B: r.cells.filter((c) => c.answer === 'B') };
      const n = pick.A.length + pick.B.length;
      const major = pick.A.length > pick.B.length ? 'A' : pick.B.length > pick.A.length ? 'B' : '';
      const myCell = me ? r.cells.find((c) => c.name === me) : null;
      const side = (k) => {
        const p = n ? Math.round(pick[k].length * 100 / n) : 0;
        const isMine = myCell && myCell.answer === k;
        return `<div class="opt-res ${major === k ? 'major' : ''} ${isMine ? 'mine' : ''}">
          <div class="opt-fill" style="width:${p}%"></div>
          <div class="opt-line"><i>${k}</i><span class="opt-name">${esc(k === 'A' ? r.opt_a : r.opt_b)}</span><b>${p}%</b></div>
          <div class="opt-who">${pick[k].length ? pick[k].map((c) => esc(c.name)).join(', ') : '<span class="blank">아무도 안 골랐어요</span>'}${major === k ? '<span class="tag">다수</span>' : ''}</div>
        </div>`;
      };
      return `<div class="q-row" data-qno="${r.no}">
        <div class="q-no"><span>${r.no}</span>${myCell && myCell.ok ? `<svg class="marks ${opts.animate ? 'draw' : ''}" style="--i:${i}" viewBox="0 0 56 52" preserveAspectRatio="none" aria-hidden="true"><path d="${CIRCLE}"/></svg>` : ''}</div>
        <div class="q-text"><div class="ql">${esc(r.question)}</div>
          <div class="opts-res">${side('A')}${side('B')}</div>
          ${!major && n ? '<div class="tie">반반으로 갈렸어요. 이 질문은 아무도 점수를 받지 않아요.</div>' : ''}</div></div>`;
    }).join('');
    return `<div class="sheet result">
      <div class="sheet-head">${opts.head || ''}${mine ? scoreBlock(mine.score, total, opts.animate, '다수파') : ''}</div>
      ${rows}
      ${opts.foot ? `<div class="sheet-foot">${opts.foot}</div>` : ''}
    </div>`;
  }

  // ---------- 그래프 ----------
  const PALETTE_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  const PALETTE_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  const isDark = () => document.documentElement.dataset.theme === 'dark';

  // ---------- 밝게 / 어둡게 ----------
  // 화면 밝기 패널: 밝기 슬라이더 + 어둡게 보기
  function setDim(pct) {
    document.documentElement.style.setProperty('--dim', pct / 100);
    try { localStorage.setItem('qz-dim', String(pct)); } catch (e) { /* 저장 못 해도 이번 화면에는 적용 */ }
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('qz-theme', t); } catch (e) { /* 저장 못 해도 이번 화면에는 적용 */ }
    const d = document.getElementById('dark-toggle');
    if (d) { d.textContent = t === 'dark' ? '밝은 색으로 보기' : '어두운 색으로 보기'; d.setAttribute('aria-pressed', String(t === 'dark')); }
    document.dispatchEvent(new CustomEvent('qz-theme'));
  }
  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('theme-btn');
    if (!b) return;
    let dim = 0;
    try { dim = +localStorage.getItem('qz-dim') || 0; } catch (e) { dim = 0; }
    const panel = document.createElement('div');
    panel.className = 'view-panel';
    panel.id = 'view-panel';
    panel.hidden = true;
    panel.innerHTML = `<label for="dim">밝기</label>
      <div class="dim-row"><input id="dim" type="range" min="0" max="70" step="5" value="${70 - dim}" aria-label="화면 밝기">
      <output id="dim-out"></output></div>
      <button class="sbtn" id="dark-toggle" type="button"></button>`;
    b.closest('header').appendChild(panel);
    const range = panel.querySelector('#dim');
    const out = panel.querySelector('#dim-out');
    // 슬라이더 오른쪽 끝이 가장 밝음(100%), 왼쪽 끝이 가장 어두움(30%)
    const show = () => { const pct = 70 - +range.value; out.textContent = `${100 - pct}%`; setDim(pct); };
    range.addEventListener('input', show);
    show();
    setTheme(isDark() ? 'dark' : 'light');
    panel.querySelector('#dark-toggle').onclick = () => setTheme(isDark() ? 'light' : 'dark');
    const open = (on) => { panel.hidden = !on; b.setAttribute('aria-expanded', String(on)); if (on) range.focus(); };
    b.onclick = (e) => { e.stopPropagation(); open(panel.hidden); };
    panel.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => open(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); b.focus(); } });
  });

  let tipEl = null;
  function tip(html, x, y) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.appendChild(tipEl); }
    tipEl.innerHTML = html;
    tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let left = x + 14, top = y - h - 10;
    if (left + w > innerWidth - 8) left = x - w - 14;
    if (top < 8) top = y + 16;
    tipEl.style.left = left + 'px';
    tipEl.style.top = top + 'px';
  }
  function untip() { if (tipEl) tipEl.hidden = true; }

  // data-tip 속성이 있는 요소에 마우스를 올리면 툴팁
  function bindTips(root) {
    root.addEventListener('pointermove', (e) => {
      const t = e.target.closest('[data-tip]');
      if (t && root.contains(t)) tip(t.dataset.tip, e.clientX, e.clientY);
      else if (!e.target.closest('.chart')) untip();  // 선 그래프는 자체 툴팁
    });
    root.addEventListener('pointerleave', untip);
  }

  // 가로 막대 목록: items = [{label, value(0~1), val, sub, tip, me, key, sel}]
  function bars(items, opts = {}) {
    return `<div class="bars ${opts.clickable ? 'clickable' : ''}">${items.map((it) => `
      <div class="who ${it.me ? 'me-row' : ''}">${esc(it.label)}</div>
      <div class="track-bar ${it.sel ? 'sel' : ''}" ${it.key != null ? `data-key="${esc(it.key)}"` : ''} data-tip="${esc(it.tip || '')}">
        <span style="width:${Math.max(0, Math.min(1, it.value)) * 100}%"></span></div>
      <div class="val">${it.val}${it.sub ? `<small>${it.sub}</small>` : ''}</div>`).join('')}</div>`;
  }

  // 방 색으로 0~1 값을 칠하기 (연한 색 → 진한 색)
  function heatColor(v, track) {
    const dark = isDark();
    const RAMP = {
      general: { light: [[252, 235, 241], [200, 50, 107]], dark: [[52, 32, 41], [240, 122, 162]] },
      music: { light: [[235, 239, 252], [53, 84, 199]], dark: [[35, 42, 68], [139, 160, 255]] },
      play: { light: [[230, 245, 238], [31, 138, 92]], dark: [[29, 51, 41], [95, 211, 155]] },
      mind: { light: [[251, 238, 230], [194, 87, 26]], dark: [[53, 38, 29], [255, 154, 92]] },
      balance: { light: [[251, 238, 230], [194, 87, 26]], dark: [[53, 38, 29], [255, 154, 92]] },
    };
    const [from, to] = (RAMP[track] || RAMP.general)[dark ? 'dark' : 'light'];
    const c = from.map((f, i) => Math.round(f + (to[i] - f) * v));
    const fg = dark ? (v > 0.55 ? '#16181d' : '#e7e8eb') : (v > 0.55 ? '#fff' : '#23252b');
    return { bg: `rgb(${c.join(',')})`, fg };
  }

  // 선 그래프: rounds = [{round, scores:{이름:점수}}], names, maxY
  function lineChart(el, rounds, names, opts = {}) {
    const colors = {};
    const PALETTE = isDark() ? PALETTE_DARK : PALETTE_LIGHT;
    names.forEach((n, i) => { colors[n] = PALETTE[i % PALETTE.length]; });
    const off = new Set(opts.off || []);
    const W = 760, H = 300, L = 34, R = names.length <= 4 ? 70 : 16, T = 14, B = 30;
    const maxY = opts.maxY || 10;
    const xs = rounds.map((r) => r.round);
    const x = (i) => L + (rounds.length <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (rounds.length - 1));
    const y = (v) => T + (H - T - B) * (1 - v / maxY);

    function render() {
      const shown = names.filter((n) => !off.has(n));
      const step = Math.max(1, Math.ceil(rounds.length / 12));
      const grid = [0, maxY / 2, maxY].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
      const yl = [0, maxY / 2, maxY].map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
      const xl = rounds.map((r, i) => (i % step === 0 || i === rounds.length - 1)
        ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${r.round}</text>` : '').join('');
      const series = shown.map((n) => {
        let d = '', pen = false;
        const dots = [];
        rounds.forEach((r, i) => {
          const v = r.scores[n];
          if (v == null) { pen = false; return; }
          d += `${pen ? 'L' : 'M'}${x(i)} ${y(v)} `;
          pen = true;
          if (rounds.length <= 30) dots.push(`<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${colors[n]}"/>`);
        });
        return `<g class="series"><path d="${d}" stroke="${colors[n]}"/>${dots.join('')}</g>`;
      }).join('');
      // 4명 이하면 선 끝에 이름 직접 표시
      let ends = '';
      if (shown.length <= 4) {
        const placed = [];
        shown.forEach((n) => {
          for (let i = rounds.length - 1; i >= 0; i--) {
            const v = rounds[i].scores[n];
            if (v == null) continue;
            let yy = y(v) + 4;
            while (placed.some((p) => Math.abs(p - yy) < 14)) yy += 14;
            placed.push(yy);
            ends += `<text class="endlabel" x="${x(rounds.length - 1) + 10}" y="${yy}">${esc(n)}</text>`;
            break;
          }
        });
      }
      el.innerHTML = `
        <div class="legend">${names.map((n) => `<button data-n="${esc(n)}" class="${off.has(n) ? 'off' : ''}" aria-pressed="${!off.has(n)}"><i style="background:${colors[n]}"></i>${esc(n)}</button>`).join('')}</div>
        <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="회차별 점수 선 그래프">
          <g class="grid">${grid}</g><g class="axis">${yl}${xl}</g>
          ${series}<g class="ends">${ends}</g>
          <line class="cross" y1="${T}" y2="${H - B}" x1="-10" x2="-10"/>
          <rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" style="cursor:pointer"/>
        </svg></div>`;
      const svg = el.querySelector('svg');
      const cross = el.querySelector('.cross');
      const hit = el.querySelector('.hit');
      const idxAt = (e) => {
        const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
        const p = pt.matrixTransform(svg.getScreenCTM().inverse());
        let best = 0, bd = Infinity;
        rounds.forEach((r, i) => { const d = Math.abs(x(i) - p.x); if (d < bd) { bd = d; best = i; } });
        return best;
      };
      hit.addEventListener('pointermove', (e) => {
        const i = idxAt(e);
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
        const r = rounds[i];
        const lines = shown.filter((n) => r.scores[n] != null)
          .sort((a, b) => r.scores[b] - r.scores[a])
          .map((n) => `<div><i style="background:${colors[n]}"></i>${esc(n)} ${r.scores[n]}점</div>`).join('');
        tip(`<b>${r.round}회차</b>${lines || '<div>참여한 사람 없음</div>'}<div style="opacity:.7">눌러서 답안지 보기</div>`, e.clientX, e.clientY);
      });
      hit.addEventListener('pointerleave', () => { cross.setAttribute('x1', -10); cross.setAttribute('x2', -10); untip(); });
      hit.addEventListener('click', (e) => opts.onPick && opts.onPick(rounds[idxAt(e)].round));
      el.querySelector('.legend').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-n]');
        if (!b) return;
        const n = b.dataset.n;
        if (off.has(n)) off.delete(n); else off.add(n);
        render();
      });
    }
    render();
  }

  const fmtTime = (iso) => new Date(iso).toLocaleString('ko-KR', {
    month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });

  return { rpc, esc, $, hand, sheetResult, mindSheet, balanceSheet, bars, heatColor, lineChart, bindTips, tip, untip, fmtTime, setTheme, C };
})();
