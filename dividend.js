// 길드 재화 분배 (연합장부 > 길드장부) — 제한 기능: 아래X폭군 연합 서버 한 곳만. 담당 = 브랜치S.
// DB 쪽은 web/dividend.sql (div_* 함수만 부름). 나중에 GRP 로 떼어 낼 것이라 이 파일 하나에 화면을 모두 둠.
// 화면 모듈 하나를 셸 셋이 같이 씀: 웹 탭 · Ask2Bella 메뉴 · Bella-GRP 앱. 셸은 window.BELLA_WEB = { sb, q, G, toast } 만 주면 됨.
// 앱 셸은 여기에 tok(vb_code_login 토큰)도 넣음 → 모든 호출이 div_t(tok, fn, args) 로 감. G() 는 대상 서버 id 를 돌려주면 됨.
// 웹 연결(브랜치5): 탭 버튼 data-tab="dividend" (이 서버에서만 보임) · TABS / MEMBER_TABS 에 dividend: (v) => window.bellaDividend(v)
// 권한: 봇 주인 · 마스터 → 수퍼바이저 → 매니저(길드별) → 운영진(길드별) · 길드원은 보기만
(() => {
  const DIV_GID = "1549769873440112750";
  window.BELLA_DIV_GID = DIV_GID;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = (n) => Number(n || 0).toLocaleString("ko-KR");
  const num = (n) => { const x = Number(n || 0); return Number.isInteger(x) ? String(x) : x.toFixed(2); };
  const METHOD = { rotation: "주간 순번", rate: "연합 출석률", boss: "보스별", common: "연합 공동분배" };
  const METHOD_HELP = {
    rotation: "이 회차 수입 전부 → 차례인 길드 (출석 0이어도 받음)",
    rate: "연합 보스 점수 합 비율로 길드에",
    boss: "보스가 붙은 수입마다 그 보스 점수 비율로 길드에",
    common: "길드를 거치지 않고 연합 전체 길드원에게 각자 점수 비율로",
  };
  const APPROVE = { leader: "운영진 한 명이 확정", majority: "운영진 과반", unanimous: "운영진 만장일치" };
  const ROLE = { supervisor: "수퍼바이저", manager: "매니저", officer: "운영진" };
  const STATUS = { draft: "초안", voting: "투표 중", confirmed: "확정", canceled: "취소" };
  // 연습모드: 연습 회차는 운영비 · 주간 순번 · 내 몫에 안 들어감
  const PR = (x) => x ? ` <span class="chip" style="background:#fde68a;color:#78350f;padding:0 6px;border-radius:8px;font-size:12px">연습</span>` : "";
  const STEPS = [
    ["역할 정하기", "🔑 권한 탭에서 수퍼바이저 → 길드 매니저 → 운영진 순서로 사람을 정해요."],
    ["회차 만들기", "🤝 연합장부에서 「+ 연습 회차」를 눌러요."],
    ["수입 넣기", "수입 칸에 항목 · 금액을 넣고 「+」를 눌러요."],
    ["확정", "미리 보기를 보고 「확정」을 눌러요. 받은 길드마다 연습 길드 회차가 생겨요."],
    ["길드장부", "🏰 길드장부 탭에서 연습 회차를 열고 「올리기」를 눌러요."],
    ["투표", "결정 방식이 과반 · 만장일치면 운영진이 「찬성」 · 「반대」를 눌러요."],
  ];
  const guide = (now) => `<div class="card" style="border-left:4px solid #f59e0b"><h2>연습 따라 하기 <span class="muted small">(진짜 장부 · 운영비 · 내 몫에는 안 들어가요)</span></h2>
    <ol style="margin:4px 0 4px 18px;padding:0">${STEPS.map(([t, d], i) => `<li style="${i + 1 === now ? "font-weight:bold" : "opacity:.75"}">${i + 1 === now ? "👉 " : ""}${t} — ${d}</li>`).join("")}</ol>
    <p class="muted small">다 해 봤으면 「회차 취소」로 언제든 지워도 돼요. 한 일은 로그노트에 「연습」 꼬리표로 남아요.</p></div>`;
  // 날짜 (KST): 화면은 시작일 ~ 끝일(포함), 저장은 [시작 0시, 끝 다음날 0시)
  const dayIso = (d) => `${d}T00:00:00+09:00`;
  const addDay = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const isoDay = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
  const span = (a, b) => `${isoDay(a)} ~ ${addDay(isoDay(b), -1)}`;
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  let ui = { view: null, grp: null, rid: null, gid: null };

  window.bellaDividend = async function (v) {
    const W = window.BELLA_WEB, { sb, q, G } = W;
    // 웹 = 디스코드 로그인으로 함수를 바로 부름 · 앱(Ask2Bella · Bella-GRP) = BELLA_WEB.tok(코드 로그인 토큰)이 있으면 div_t 로 감쌈
    const rpc = (fn, args) => W.tok ? q(sb.rpc("div_t", { tok: W.tok, fn, args: args || {} })) : q(sb.rpc(fn, { gid: G(), ...args }));
    if (G() !== DIV_GID) { v.innerHTML = `<div class="card muted">이 서버에서는 쓰지 않는 기능이에요.</div>`; return; }
    const me = await rpc("div_me");
    if (!me || !me.on) { v.innerHTML = `<div class="card muted">이 서버 길드원만 볼 수 있어요.</div>`; return; }
    const ledgers = (me.beta_grps || []).filter((g) => (me.officer_of || []).includes(g));
    // 길드장부 탭: 쓰는 길드(운영진) + '길드원 공개'가 켜진 내 길드(보기만)
    const gtabs = me.my_open && me.grp && !ledgers.includes(me.grp) ? [...ledgers, me.grp] : ledgers;
    const canRoles = me.top || me.sup || (me.manager_of || []).length > 0;
    const views = [["my", "🙋 내 몫"], ...(me.union_view ? [["union", "🤝 연합장부"]] : []), ...gtabs.map((g) => [`g:${g}`, `🏰 ${g} 길드장부`]),
                   ...(canRoles ? [["roles", "🔑 권한"]] : []), ...(me.union_view || ledgers.length ? [["log", "📒 로그노트"]] : [])];
    if (!ui.view || !views.some(([k]) => k === ui.view)) { ui.view = "my"; ui.rid = null; }
    const nav = `<div class="row" style="margin-bottom:8px">${views.map(([k, t]) =>
      `<button data-dv="${esc(k)}" class="${ui.view === k ? "primary" : ""}">${esc(t)}</button>`).join("")}</div>`;
    v.innerHTML = nav + `<div id="dv-body"><div class="card muted">불러오는 중…</div></div>`;
    v.querySelectorAll("[data-dv]").forEach((b) => (b.onclick = () => { ui.view = b.dataset.dv; ui.rid = null; window.bellaDividend(v); }));
    const body = v.querySelector("#dv-body");
    const again = () => window.bellaDividend(v);
    try {
      if (ui.view === "my") await myView(body, rpc);
      else if (ui.view === "roles") await rolesView(body, rpc, again, me);
      else if (ui.view === "log") await logView(body, rpc, again, me, ledgers);
      else if (ui.view === "union") await (ui.rid ? unionRound(body, rpc, again) : unionView(body, rpc, again));
      else { const grp = ui.view.slice(2); await (ui.rid ? guildRound(body, rpc, again, grp) : guildView(body, rpc, again, grp)); }
    } catch (e) { console.error(e); body.innerHTML = `<div class="card">불러오지 못했어요: ${esc(e.message)}</div>`; }
  };

  // 보기만 하는 사람: 그린 뒤 입력은 잠그고, 쓰기 버튼 · 추가 줄(.ed-only)은 뺌 (열기 · 목록으로는 남김)
  function lock(box) {
    box.querySelectorAll(".ed-only").forEach((x) => x.remove());
    box.querySelectorAll("input, select, textarea").forEach((x) => (x.disabled = true));
    box.querySelectorAll("button:not([data-open]):not(#dv-back)").forEach((b) => b.remove());
  }

  // ---------- 내 몫 (길드원, 보기만) ----------
  async function myView(box, rpc) {
    const d = await rpc("div_my");
    if (d.grp && !d.open && !d.mine.length && !d.common.length) {
      box.innerHTML = `<div class="card"><h2>🙋 내 몫</h2><p class="muted small">${esc(d.grp)} 길드장부가 아직 길드원에게 공개되지 않았어요.</p></div>`;
      return;
    }
    box.innerHTML = `<div class="card"><h2>🙋 내 몫</h2>
      ${d.mine.length ? `<table><tr><th>기간</th><th>길드</th><th>내 점수</th><th>내 몫</th></tr>
        ${d.mine.map((r) => `<tr><td>${esc(span(r.from_at, r.to_at))}</td><td>${esc(r.grp)}</td><td>${num(r.score)}</td><td><b>${won(r.amount)}</b></td></tr>`).join("")}</table>`
        : `<p class="muted small">아직 확정된 분배가 없어요.</p>`}
      ${d.common.length ? `<h3>연합 공동분배</h3><table><tr><th>기간</th><th>내 점수</th><th>내 몫</th></tr>
        ${d.common.map((r) => `<tr><td>${esc(span(r.from_at, r.to_at))}</td><td>${num(r.score)}</td><td><b>${won(r.amount)}</b></td></tr>`).join("")}</table>` : ""}
    </div>
    ${d.grp && d.open ? `<div class="card"><h2>${esc(d.grp)} 길드 분배 기록</h2>
      ${d.guild.length ? `<table><tr><th>기간</th><th>연합에서 받은 몫</th><th>길드 수입</th><th>공제</th><th>분배액</th><th>받은 사람</th></tr>
        ${d.guild.map((r) => `<tr><td>${esc(span(r.from_at, r.to_at))}</td><td>${won(r.received)}</td><td>${won(r.extra)}</td><td>${won(r.deduct_total)}</td>
          <td><b>${won(r.distributable)}</b></td><td>${r.people}명</td></tr>`).join("")}</table>` : `<p class="muted small">아직 확정된 회차가 없어요.</p>`}
    </div>` : ""}`;
  }

  // ---------- 권한 (봇 주인 · 마스터 → 수퍼바이저 → 매니저 → 운영진) ----------
  async function rolesView(box, rpc, again, me) {
    const d = await rpc("div_roles_get");
    const mgrOf = me.manager_of || [];
    const list = (role, grp) => d.roles.filter((x) => x.role === role && (grp == null || x.grp === grp));
    const who = (x) => `<span class="chk">${esc(x.name)} <button data-del="${esc(x.user_id)}" data-role="${x.role}" data-grp="${esc(x.grp)}">−</button></span>`;
    const pick = (id, grp) => `<select id="${id}">${d.members.filter((m) => grp == null || m.grp === grp)
      .map((m) => `<option value="${esc(m.user_id)}">${esc(m.name)}${m.grp ? ` (${esc(m.grp)})` : ""}</option>`).join("")}</select>`;
    let h = "";
    if (me.sup) {
      h += `<div class="card"><h2>수퍼바이저 <span class="muted small">(연합 길드 구성 · 연합장부 · 매니저 지정)</span></h2>
        <div class="members">${list("supervisor").map(who).join("") || `<span class="muted small">없음</span>`}</div>
        ${me.top ? `<div class="row">${pick("rs-user")}<button id="rs-add">+ 수퍼바이저</button></div>` : `<p class="muted small">수퍼바이저 지정은 봇 주인 · 마스터만</p>`}</div>
      <div class="card"><h2>길드별 매니저 <span class="muted small">(그 길드 운영진 지정)</span></h2>
        ${d.grps.map((g) => `<div class="row"><b>${esc(g)}</b> ${list("manager", g).map(who).join("") || `<span class="muted small">없음</span>`}
          ${pick(`rm-user-${esc(g)}`, g)}<button data-madd="${esc(g)}">+ 매니저</button></div>`).join("")}</div>`;
    }
    const og = me.sup ? d.grps : mgrOf;
    h += `<div class="card"><h2>길드 운영진 <span class="muted small">(길드장부 쓰기 · 투표, 매니저도 운영진으로 침)</span></h2>
      ${og.map((g) => `<div class="row"><b>${esc(g)}</b> ${list("officer", g).map(who).join("") || `<span class="muted small">없음</span>`}
        ${mgrOf.includes(g) ? `${pick(`ro-user-${esc(g)}`, g)}<button data-oadd="${esc(g)}">+ 운영진</button>` : ""}</div>`).join("")}
      ${me.sup && !mgrOf.length ? `<p class="muted small">운영진 지정은 그 길드 매니저만 해요.</p>` : ""}</div>`;
    box.innerHTML = h;
    const set = async (role, gp, uid, on) => { await rpc("div_role_set", { role_: role, gp, uid, on_: on }); again(); };
    const rs = box.querySelector("#rs-add");
    if (rs) rs.onclick = () => set("supervisor", "", box.querySelector("#rs-user").value, true);
    box.querySelectorAll("[data-madd]").forEach((b) => (b.onclick = () => set("manager", b.dataset.madd, box.querySelector(`#rm-user-${CSS.escape(b.dataset.madd)}`).value, true)));
    box.querySelectorAll("[data-oadd]").forEach((b) => (b.onclick = () => set("officer", b.dataset.oadd, box.querySelector(`#ro-user-${CSS.escape(b.dataset.oadd)}`).value, true)));
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
      if (confirm(`${ROLE[b.dataset.role]}에서 뺄까요?`)) set(b.dataset.role, b.dataset.grp, b.dataset.del, false);
    }));
  }

  // ---------- 골든멤버 (점수 × 가중치) · 기타누락자 (그 회차 분배에서 빠짐) — 연합장부 · 길드장부 같이 씀 ----------
  function goldenCard(list, members, scope) {
    return `<div class="card"><h2>⭐ 골든멤버 <span class="muted small">(이름 · 가중치 — 그 사람 점수에 곱함, 1 = 보통)</span></h2>
      ${list.map((x) => `<div class="row"><span style="min-width:9em">${esc(x.name)}</span>
          <input type="number" class="gm-w" data-uid="${esc(x.user_id)}" min="0" max="100" step="0.1" value="${num(x.weight)}" style="width:6em">
          <button class="gm-del" data-uid="${esc(x.user_id)}">−</button></div>`).join("") || `<p class="muted small">없음</p>`}
      <div class="row ed-only"><select id="gm-user">${members.filter((m) => !list.some((x) => x.user_id === m.user_id))
        .map((m) => `<option value="${esc(m.user_id)}">${esc(m.name)}${m.grp ? ` (${esc(m.grp)})` : ""}</option>`).join("")}</select>
        <input type="number" id="gm-w" min="0" max="100" step="0.1" value="1.5" style="width:6em"><button id="gm-add">+ 골든멤버</button></div>
    </div>`;
  }
  function bindGolden(box, rpc, again, scope) {
    const set = async (uid, w) => { await rpc("div_golden_set", { sc_: scope, uid, w_: w }); again(); };
    box.querySelectorAll(".gm-w").forEach((x) => (x.onchange = () => {
      const w = Number(x.value);
      if (!(w >= 0 && w <= 100)) return window.BELLA_WEB.toast("가중치는 0~100", true);
      set(x.dataset.uid, w);
    }));
    box.querySelectorAll(".gm-del").forEach((b) => (b.onclick = () => set(b.dataset.uid, null)));
    const add = box.querySelector("#gm-add");
    if (add) add.onclick = () => {
      const uid = box.querySelector("#gm-user").value, w = Number(box.querySelector("#gm-w").value);
      if (!uid) return;
      if (!(w >= 0 && w <= 100)) return window.BELLA_WEB.toast("가중치는 0~100", true);
      set(uid, w);
    };
  }
  function missingCard(list, members, draft) {
    return `<div class="card"><h2>기타누락자 <span class="muted small">(이 회차 분배에서 빠지는 사람)</span></h2>
      ${list.map((x) => `<div class="row">${esc(x.name)}${x.memo ? ` <span class="muted small">— ${esc(x.memo)}</span>` : ""}
          ${draft ? `<button class="ms-del" data-uid="${esc(x.user_id)}">−</button>` : ""}</div>`).join("") || `<p class="muted small">없음</p>`}
      ${draft ? `<div class="row ed-only"><select id="ms-user">${members.filter((m) => !list.some((x) => x.user_id === m.user_id))
          .map((m) => `<option value="${esc(m.user_id)}">${esc(m.name)}${m.grp ? ` (${esc(m.grp)})` : ""}</option>`).join("")}</select>
        <input id="ms-memo" maxlength="200" placeholder="사유 (선택)"><button id="ms-add">+ 기타누락자</button></div>` : ""}
    </div>`;
  }
  function bindMissing(box, rpc, again, kind, rid) {
    const set = async (uid, on, memo) => { await rpc("div_missing_set", { k_: kind, rid, uid, on_: on, memo_: memo || "" }); again(); };
    box.querySelectorAll(".ms-del").forEach((b) => (b.onclick = () => set(b.dataset.uid, false)));
    const add = box.querySelector("#ms-add");
    if (add) add.onclick = () => { const uid = box.querySelector("#ms-user").value; if (uid) set(uid, true, box.querySelector("#ms-memo").value); };
  }

  // ---------- 로그노트 (추가만 — 고치거나 지울 수 없음) ----------
  async function logView(box, rpc, again, me, ledgers) {
    const opts = [...(me.sup ? [["", "전부"]] : me.union_view ? [["", "연합"]] : []), ...ledgers.map((g) => [g, g])];
    if (ui.logGrp === undefined || !opts.some(([k]) => k === ui.logGrp)) ui.logGrp = opts[0] ? opts[0][0] : "";
    const rows = await rpc("div_lognote_get", { gp: ui.logGrp || null, lim: 300 });
    // 내용 칸: 바뀐 값만 "이름: 전 → 후". 기록 자체엔 행 전부가 남지만 화면엔 군더더기 열(번호 · 서버 id · 만든 시각 등)은 뺌
    const HIDE = new Set(["id", "practice", "guild_id", "created_at", "created_by", "updated_at", "updated_by", "by_user", "at", "round_id", "g_round_id", "union_round_id"]);
    const val = (v) => v == null || v === "" ? "∅" : Array.isArray(v)
      ? (v.length && typeof v[0] === "object" ? `${v.length}건` : v.join(", ") || "∅")
      : typeof v === "object" ? JSON.stringify(v) : String(v);
    const LBL = { grp: "길드", name: "이름", user_id: "디스코드 id", role: "권한", scope: "목록", weight: "가중치", memo: "메모", note: "메모",
      kind: "항목", amount: "금액", boss: "보스", from_at: "시작", to_at: "끝", method: "방식", target_grp: "받는 길드", status: "상태",
      net: "분배 대상 합", remainder: "남은 양", shares: "몫", extra: "길드 수입", received: "받은 몫", bosses: "보스", approve: "결정 방식",
      deductions: "공제", remainder_to_fund: "남은 양 운영비로", deduct_total: "공제 합", distributable: "분배액", base: "받은 몫 + 길드 수입",
      total_score: "점수 합", rows: "받는 사람", yes: "찬성", kinds: "연합 수입 항목", union_bosses: "연합 보스", union_grps: "연합 길드",
      rotation: "주간 순번", beta_grps: "길드장부 베타", voter_ids: "투표할 운영진",
      member_open: "길드원 공개", open_by_officer: "운영진도 공개 스위치", practice: "연습" };
    const line = (k, t) => `<div><b>${esc(LBL[k] || k)}</b>: ${t}</div>`;
    const diff = (b, a) => {
      const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
      if (!obj(b) && !obj(a)) return `${b == null ? "" : esc(val(b))}${b != null && a != null ? " → " : ""}${a == null ? "" : esc(val(a))}`;
      const keys = [...new Set([...Object.keys(b || {}), ...Object.keys(a || {})])].filter((k) => !HIDE.has(k));
      if (b && a) return keys.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
        .map((k) => line(k, `${esc(val(b[k]))} → ${esc(val(a[k]))}`)).join("") || `<span class="muted small">바뀐 값 없음</span>`;
      const x = a || b;
      return (a ? "" : `<div class="muted small">지운 것</div>`) + keys.filter((k) => x[k] != null && x[k] !== "").map((k) => line(k, esc(val(x[k])))).join("");
    };
    box.innerHTML = `<div class="card"><h2>📒 로그노트 <span class="muted small">(누가 언제 무엇을 바꿨는지 — 고치거나 지울 수 없어요)</span></h2>
      ${opts.length > 1 ? `<div class="row">${opts.map(([k, t]) => `<button data-lg="${esc(k)}" class="${ui.logGrp === k ? "primary" : ""}">${esc(t)}</button>`).join("")}</div>` : ""}
      ${rows.length ? `<table><tr><th>시각</th><th>누가</th><th>길드</th><th>무엇</th><th>대상</th><th>내용</th></tr>
        ${rows.map((l) => `<tr><td>${esc((l.at || "").slice(0, 16).replace("T", " "))}</td><td>${esc(l.who || "")}</td><td>${esc(l.grp || "연합")}</td>
          <td>${esc(l.action)}${PR(l.practice)}</td><td>${esc(l.target || "")}</td><td style="font-size:12px;word-break:break-all">${diff(l.before, l.after)}</td></tr>`).join("")}</table>`
        : `<p class="muted small">기록 없음</p>`}</div>`;
    box.querySelectorAll("[data-lg]").forEach((b) => (b.onclick = () => { ui.logGrp = b.dataset.lg; again(); }));
  }

  // ---------- 연합장부 (수퍼바이저) ----------
  async function unionView(box, rpc, again) {
    const [u, rounds] = await Promise.all([rpc("div_union_get"), rpc("div_round_list")]);
    const cur = { kinds: u.kinds.map((k) => ({ ...k })), union_bosses: [...u.union_bosses], rotation: [...u.rotation],
                  union_grps: [...u.union_grps], beta_grps: [...u.beta_grps] };
    const grps = u.grps;
    const draw = (msg) => {
      box.innerHTML = `
      <div class="card"><h2>🤝 연합장부 설정${u.can_edit ? "" : ` <span class="muted small">(보기만 — 고치는 건 수퍼바이저)</span>`}</h2>
        <h3>연합 수입 항목 <span class="muted small">(끄면 기록은 남고 분배 합계에서 빠짐)</span></h3>
        <div>${cur.kinds.map((k, i) => `<div class="row"><input class="dk-name" data-i="${i}" value="${esc(k.name)}" maxlength="20" style="width:9em">
            <label class="chk"><input type="checkbox" class="dk-on" data-i="${i}" ${k.on ? "checked" : ""}> 연합장부에 넣기</label>
            <button class="dk-del" data-i="${i}">−</button></div>`).join("")}
          <button id="dk-add">+ 항목</button></div>
        <h3>연합 길드 구성 <span class="muted small">(안 고르면 서버의 모든 길드)</span></h3>
        <div class="members">${grps.map((g) => `<label class="chk"><input type="checkbox" class="dg-union" value="${esc(g)}" ${cur.union_grps.includes(g) ? "checked" : ""}> ${esc(g)}</label>`).join("")}</div>
        <h3>연합 보스 <span class="muted small">(연합 출석으로 세는 보스 — 순번 말고 다른 방식은 이 보스 출석만 셈)</span></h3>
        <div class="members">${u.bosses.map((b) => `<label class="chk"><input type="checkbox" class="du-boss" value="${esc(b.name)}" ${cur.union_bosses.includes(b.name) ? "checked" : ""}> ${esc(b.label)}</label>`).join("")}</div>
        <h3>주간 순번</h3>
        <div>${cur.rotation.map((g, i) => `<div class="row"><b>${i + 1}.</b> ${esc(g)}
            <button class="dr-up" data-i="${i}" ${i ? "" : "disabled"}>↑</button><button class="dr-down" data-i="${i}" ${i < cur.rotation.length - 1 ? "" : "disabled"}>↓</button>
            <button class="dr-del" data-i="${i}">−</button></div>`).join("") || `<p class="muted small">순번 없음</p>`}
          <div class="row"><select id="dr-pick">${grps.filter((g) => !cur.rotation.includes(g)).map((g) => `<option>${esc(g)}</option>`).join("")}</select><button id="dr-add">+ 순번에 넣기</button></div></div>
        <h3>길드장부 여는 길드 <span class="muted small">(베타)</span></h3>
        <div class="members">${grps.map((g) => `<label class="chk"><input type="checkbox" class="db-grp" value="${esc(g)}" ${cur.beta_grps.includes(g) ? "checked" : ""}> ${esc(g)}</label>`).join("")}</div>
        <p class="row"><button id="du-save" class="primary">저장</button><span class="muted small">${esc(msg || "")}</span></p>
      </div>
      ${goldenCard(u.golden || [], u.members || [], "union")}
      <div class="card"><h2>연합 회차</h2>
        <p class="ed-only"><button id="dn-new" class="primary">+ 새 회차</button> <button id="dn-prac">+ 연습 회차</button>
          <span class="muted small">처음이면 연습 회차로 따라 해 보세요</span></p>
        ${rounds.length ? `<table><tr><th>기간</th><th>방식</th><th>받는 길드</th><th>수입</th><th>상태</th><th></th></tr>
          ${rounds.map((r) => `<tr><td>${esc(span(r.from_at, r.to_at))}${PR(r.practice)}</td><td>${METHOD[r.method]}</td><td>${esc(r.target_grp || "")}</td>
            <td>${won(r.income)}</td><td>${STATUS[r.status]}</td><td><button data-open="${r.id}">열기</button></td></tr>`).join("")}</table>`
          : `<p class="muted small">아직 회차가 없어요.</p>`}
      </div>`;
      const all = (sel) => [...box.querySelectorAll(sel)];
      const sync = () => {
        all(".dk-name").forEach((x) => (cur.kinds[x.dataset.i].name = x.value));
        all(".dk-on").forEach((x) => (cur.kinds[x.dataset.i].on = x.checked));
        cur.union_bosses = all(".du-boss").filter((x) => x.checked).map((x) => x.value);
        cur.beta_grps = all(".db-grp").filter((x) => x.checked).map((x) => x.value);
        cur.union_grps = all(".dg-union").filter((x) => x.checked).map((x) => x.value);
      };
      const redo = (fn) => () => { sync(); fn(); draw("바꾼 것이 있어요 — 저장해야 들어가요"); };
      box.querySelector("#dk-add").onclick = redo(() => cur.kinds.push({ name: "", on: true }));
      all(".dk-del").forEach((b) => (b.onclick = redo(() => cur.kinds.splice(+b.dataset.i, 1))));
      all(".dr-up").forEach((b) => (b.onclick = redo(() => { const i = +b.dataset.i; [cur.rotation[i - 1], cur.rotation[i]] = [cur.rotation[i], cur.rotation[i - 1]]; })));
      all(".dr-down").forEach((b) => (b.onclick = redo(() => { const i = +b.dataset.i; [cur.rotation[i + 1], cur.rotation[i]] = [cur.rotation[i], cur.rotation[i + 1]]; })));
      all(".dr-del").forEach((b) => (b.onclick = redo(() => cur.rotation.splice(+b.dataset.i, 1))));
      box.querySelector("#dr-add").onclick = redo(() => { const g = box.querySelector("#dr-pick").value; if (g) cur.rotation.push(g); });
      box.querySelector("#du-save").onclick = async () => {
        sync();
        await rpc("div_union_set", { cfg: cur });
        window.BELLA_WEB.toast("연합장부 설정을 저장했어요"); again();
      };
      const newRound = (practice) => async () => {
        const seg = await thisWeek();
        ui.rid = await rpc("div_round_save", { rid: null, cfg: { from_at: seg.s, to_at: seg.e, method: "rotation", note: "", practice } }); again();
      };
      box.querySelector("#dn-new").onclick = newRound(false);
      box.querySelector("#dn-prac").onclick = newRound(true);
      all("[data-open]").forEach((b) => (b.onclick = () => { ui.rid = b.dataset.open; again(); }));
      bindGolden(box, rpc, again, "union");
      if (!u.can_edit) lock(box);
    };
    draw();
  }

  // 지금 출석 구간 (app.js segmentsOf 가 있으면 그것 — 출석 탭과 같은 7일 구간), 없으면 오늘부터 7일
  async function thisWeek() {
    const W = window.BELLA_WEB;
    if (W.segmentsOf) {
      try {
        const segs = await W.segmentsOf(W.G()), now = Date.now();
        const s = (segs || []).find((x) => Date.parse(x.start) <= now && (!x.end || now < Date.parse(x.end)));   // 지금 구간은 end = null
        if (s) return { s: s.start, e: s.end || dayIso(addDay(isoDay(s.start), 7)) };
      } catch (e) { /* 아래 기본값 */ }
    }
    const d = today();
    return { s: dayIso(d), e: dayIso(addDay(d, 7)) };
  }

  function periodInputs(r, draft) {
    return `<label>시작 <input type="date" id="dp-from" value="${isoDay(r.from_at)}" ${draft ? "" : "disabled"}></label>
      <label>끝(포함) <input type="date" id="dp-to" value="${addDay(isoDay(r.to_at), -1)}" ${draft ? "" : "disabled"}></label>`;
  }
  const readPeriod = (box) => {
    const f = box.querySelector("#dp-from").value, t = box.querySelector("#dp-to").value;
    if (!f || !t) throw new Error("기간을 고르세요");
    return { from_at: dayIso(f), to_at: dayIso(addDay(t, 1)) };
  };

  async function unionRound(box, rpc, again) {
    const [d, u] = await Promise.all([rpc("div_round_get", { rid: ui.rid }), rpc("div_union_get")]);
    const r = d.round, draft = r.status === "draft";
    box.innerHTML = `${r.practice && u.can_edit ? guide(draft ? (d.income.length ? 4 : 3) : 5) : ""}
      <div class="card"><p><button id="dv-back">← 연합 회차 목록</button></p>
        <h2>연합 회차 · ${STATUS[r.status]}${PR(r.practice)}</h2>
        <div class="row">${periodInputs(r, draft)}</div>
        <div class="row"><b>분배 방식</b> <select id="dp-method" ${draft ? "" : "disabled"}>${Object.entries(METHOD).map(([k, t]) => `<option value="${k}" ${r.method === k ? "selected" : ""}>${t}</option>`).join("")}</select>
          <span class="muted small">${esc(METHOD_HELP[r.method])}</span></div>
        ${r.method === "rotation" ? `<div class="row"><b>받는 길드</b> <select id="dp-target" ${draft ? "" : "disabled"}>${u.grps.map((g) => `<option ${r.target_grp === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>
          <span class="muted small">순번상 다음: ${esc(d.next_turn || "순번 없음")} — 건너뛰려면 다른 길드를 고르세요</span></div>` : ""}
        <div class="row"><b>메모</b> <input id="dp-note" value="${esc(r.note)}" maxlength="200" style="width:20em" ${draft ? "" : "disabled"}></div>
        ${draft ? `<p class="row"><button id="dp-save" class="primary">저장</button></p>` : ""}
      </div>
      <div class="card"><h2>수입</h2>
        <table><tr><th>항목</th><th>금액</th><th>보스</th><th>메모</th><th></th></tr>
          ${d.income.map((i) => `<tr class="${i.on ? "" : "muted"}"><td>${esc(i.kind)}${i.on ? "" : " (연합장부 제외)"}</td><td>${won(i.amount)}</td><td>${esc(i.boss || "")}</td><td>${esc(i.memo)}</td>
            <td>${draft ? `<button data-idel="${i.id}">−</button>` : ""}</td></tr>`).join("")}
          ${draft ? `<tr class="ed-only"><td><select id="di-kind">${u.kinds.map((k) => `<option>${esc(k.name)}</option>`).join("")}</select></td>
            <td><input id="di-amt" type="number" min="0" step="1" style="width:9em"></td>
            <td><select id="di-boss"><option value="">(없음)</option>${u.bosses.map((b) => `<option value="${esc(b.name)}">${esc(b.label)}</option>`).join("")}</select></td>
            <td><input id="di-memo" maxlength="200"></td><td><button id="di-add">+</button></td></tr>` : ""}
        </table>
        <p>분배 대상 합: <b>${won(d.net)}</b></p>
      </div>
      ${r.method === "rotation" ? "" : missingCard(d.missing || [], d.members || [], draft)}
      <div class="card"><h2>${draft ? "미리 보기" : "확정 결과"}</h2>
        ${d.shares.length ? `<table><tr><th>길드</th>${r.method === "common" ? "<th>이름</th>" : ""}<th>점수</th><th>몫</th></tr>
          ${d.shares.map((s) => `<tr><td>${esc(s.grp)}</td>${r.method === "common" ? `<td>${esc(s.name)}</td>` : ""}<td>${s.score == null ? "" : num(s.score)}</td><td><b>${won(s.amount)}</b></td></tr>`).join("")}</table>
          ${r.status === "confirmed" ? `<p class="muted small">버리고 남은 양: ${won(r.remainder)}</p>` : ""}`
          : `<p class="muted small">${r.method === "rotation" ? "받는 길드를 고르세요" : "연합 보스 출석 점수가 없거나 연합 보스를 아직 안 골랐어요"}</p>`}
        <p class="row">${draft ? `<button id="dp-confirm" class="primary">확정</button>` : ""}${r.status !== "canceled" ? `<button id="dp-cancel">회차 취소</button>` : ""}</p>
        ${draft && r.method !== "common" ? `<p class="muted small ed-only">확정하면 받은 길드마다 길드 회차 초안이 생겨요.</p>` : ""}
      </div>`;
    const $ = (s) => box.querySelector(s);
    const toast = window.BELLA_WEB.toast;
    $("#dv-back").onclick = () => { ui.rid = null; again(); };
    bindMissing(box, rpc, again, "union", r.id);
    const save = async () => rpc("div_round_save", { rid: r.id, cfg: { ...readPeriod(box), method: $("#dp-method").value,
      target_grp: $("#dp-target") ? $("#dp-target").value : null, note: $("#dp-note").value } });
    if (draft) {
      $("#dp-method").onchange = async () => { await save(); again(); };
      $("#dp-save").onclick = async () => { await save(); toast("저장했어요"); again(); };
      $("#di-add").onclick = async () => {
        const amt = $("#di-amt").value;
        if (amt === "" || !/^\d+$/.test(amt)) return toast("금액은 0 이상 정수", true);
        await rpc("div_income_add", { rid: r.id, kind: $("#di-kind").value, amount: Number(amt), boss: $("#di-boss").value || null, memo: $("#di-memo").value });
        again();
      };
      box.querySelectorAll("[data-idel]").forEach((b) => (b.onclick = async () => { await rpc("div_income_del", { iid: b.dataset.idel }); again(); }));
      $("#dp-confirm").onclick = async () => {
        if (!confirm("확정하면 이 회차 몫이 고정돼요. 확정할까요?")) return;
        await save(); await rpc("div_round_confirm", { rid: r.id }); toast("확정했어요"); again();
      };
    }
    if ($("#dp-cancel")) $("#dp-cancel").onclick = async () => {
      if (!confirm("이 연합 회차를 취소할까요? (초안 길드 회차도 같이 취소)")) return;
      await rpc("div_round_cancel", { rid: r.id }); toast("취소했어요"); again();
    };
    if (!u.can_edit) lock(box);
  }

  // ---------- 길드장부 ----------
  async function guildView(box, rpc, again, grp) {
    const d = await rpc("div_guild_get", { gp: grp });
    const st = JSON.parse(JSON.stringify(d.settings));
    const draw = (msg) => {
      box.innerHTML = `
      <div class="card"><h2>🏰 ${esc(grp)} 길드장부 설정 <span class="muted small">(베타${d.can_edit ? "" : " · 보기만"})</span></h2>
        <div class="row"><b>길드원 공개</b> ${d.can_open
          ? `<label class="chk"><input type="checkbox" id="dg-open" ${d.member_open ? "checked" : ""}> 켜면 ${esc(grp)} 길드원도 이 장부와 자기 몫을 봐요</label>`
          : `<span>${d.member_open ? "켬 — 길드원도 봐요" : "끔 — 매니저 · 운영진만 봐요"}</span>
             <span class="muted small">(바꾸는 건 그 길드 매니저${d.open_by_officer ? " · 운영진" : ""})</span>`}</div>
        ${d.is_manager ? `<div class="row"><b>공개 스위치</b> <label class="chk"><input type="checkbox" id="dg-open-off" ${d.open_by_officer ? "checked" : ""}>
             운영진도 길드원 공개를 켜고 끌 수 있게</label> <span class="muted small">(끄면 매니저만)</span></div>` : ""}
        <div class="row"><b>최종 결정</b> ${Object.entries(APPROVE).map(([k, t]) => `<label class="chk"><input type="radio" name="dg-ap" value="${k}" ${st.approve === k ? "checked" : ""}> ${t}</label>`).join("")}</div>
        <h3>공제 목록 <span class="muted small">(받은 몫 + 길드 수입에서 먼저 뗌)</span></h3>
        ${st.deductions.map((x, i) => `<div class="row"><input class="dd-name" data-i="${i}" value="${esc(x.name)}" maxlength="20" placeholder="이름" style="width:8em">
            <select class="dd-mode" data-i="${i}"><option value="pct" ${x.mode === "pct" ? "selected" : ""}>%</option><option value="fixed" ${x.mode === "fixed" ? "selected" : ""}>정액</option></select>
            <input class="dd-val" data-i="${i}" type="number" min="0" step="any" value="${esc(x.value)}" style="width:8em">
            <label class="chk"><input type="checkbox" class="dd-fund" data-i="${i}" ${x.to_fund ? "checked" : ""}> 운영비로 적립</label>
            <button class="dd-del" data-i="${i}">−</button></div>`).join("") || `<p class="muted small">공제 없음</p>`}
        <p><button id="dd-add">+ 공제 항목</button></p>
        <label class="chk"><input type="checkbox" id="dg-rem" ${st.remainder_to_fund ? "checked" : ""}> 분배 후 남은 양을 운영비에 넣기</label>
        <p class="row"><button id="dg-save" class="primary">저장</button><span class="muted small">${esc(msg || "")}</span></p>
      </div>
      ${goldenCard(d.golden || [], d.members || [], grp)}
      <div class="card"><h2>운영비 잔고: ${won(d.fund)}</h2>
        ${d.fund_log.length ? `<table>${d.fund_log.map((f) => `<tr><td>${esc((f.at || "").slice(0, 10))}</td><td>${esc(f.reason)}</td><td>${won(f.delta)}</td></tr>`).join("")}</table>` : `<p class="muted small">기록 없음</p>`}
      </div>
      <div class="card"><h2>길드 회차</h2>
        <p class="ed-only"><button id="dg-new" class="primary">+ 길드 자체 회차</button> <button id="dg-prac">+ 연습 회차</button> <span class="muted small">연합에서 받은 몫은 연합 회차를 확정하면 자동으로 생겨요</span></p>
        ${d.rounds.length ? `<table><tr><th>기간</th><th>받은 몫</th><th>길드 수입</th><th>분배액</th><th>상태</th><th></th></tr>
          ${d.rounds.map((r) => `<tr><td>${esc(span(r.from_at, r.to_at))}${PR(r.practice)}</td><td>${won(r.received)}</td><td>${won(r.extra)}</td><td>${r.distributable == null ? "" : won(r.distributable)}</td>
            <td>${STATUS[r.status]}</td><td><button data-open="${r.id}">열기</button></td></tr>`).join("")}</table>` : `<p class="muted small">아직 회차가 없어요.</p>`}
      </div>`;
      const all = (s) => [...box.querySelectorAll(s)];
      const sync = () => {
        st.approve = box.querySelector("[name=dg-ap]:checked")?.value || "leader";
        st.remainder_to_fund = box.querySelector("#dg-rem").checked;
        all(".dd-name").forEach((x) => (st.deductions[x.dataset.i].name = x.value));
        all(".dd-mode").forEach((x) => (st.deductions[x.dataset.i].mode = x.value));
        all(".dd-val").forEach((x) => (st.deductions[x.dataset.i].value = Number(x.value || 0)));
        all(".dd-fund").forEach((x) => (st.deductions[x.dataset.i].to_fund = x.checked));
      };
      const redo = (fn) => () => { sync(); fn(); draw("바꾼 것이 있어요 — 저장해야 들어가요"); };
      box.querySelector("#dd-add").onclick = redo(() => st.deductions.push({ name: "", mode: "pct", value: 0, to_fund: true }));
      all(".dd-del").forEach((b) => (b.onclick = redo(() => st.deductions.splice(+b.dataset.i, 1))));
      box.querySelector("#dg-save").onclick = async () => { sync(); await rpc("div_guild_set", { gp: grp, cfg: st }); window.BELLA_WEB.toast("저장했어요"); again(); };
      const newRound = (practice) => async () => {
        const seg = await thisWeek();
        ui.rid = await rpc("div_g_save", { gp: grp, xid: null, cfg: { from_at: seg.s, to_at: seg.e, bosses: null, extra: practice ? 1000 : 0, note: "", practice } }); again();
      };
      box.querySelector("#dg-new").onclick = newRound(false);
      box.querySelector("#dg-prac").onclick = newRound(true);
      all("[data-open]").forEach((b) => (b.onclick = () => { ui.rid = b.dataset.open; again(); }));
      bindGolden(box, rpc, again, grp);
      const op = box.querySelector("#dg-open");
      if (op) op.onchange = async () => {
        await rpc("div_guild_open", { gp: grp, on_: op.checked });
        window.BELLA_WEB.toast(op.checked ? "길드원에게 공개했어요" : "길드원 공개를 껐어요"); again();
      };
      const oo = box.querySelector("#dg-open-off");
      if (oo) oo.onchange = async () => {
        await rpc("div_guild_open_officer", { gp: grp, on_: oo.checked });
        window.BELLA_WEB.toast(oo.checked ? "운영진도 공개 스위치를 바꿀 수 있어요" : "공개 스위치는 매니저만 바꿔요"); again();
      };
      if (!d.can_edit) lock(box);
    };
    draw();
  }

  async function guildRound(box, rpc, again, grp) {
    const W = window.BELLA_WEB;
    const d = await rpc("div_g_get", { gp: grp, xid: ui.rid }), bosses = d.bosses || [];
    const r = d.round, c = d.calc, draft = r.status === "draft", sel = r.bosses || [];
    box.innerHTML = `${r.practice && d.can_edit ? guide(r.status === "voting" ? 6 : 5) : ""}
      <div class="card"><p><button id="dv-back">← ${esc(grp)} 길드장부</button></p>
        <h2>${esc(grp)} 길드 회차 · ${STATUS[r.status]}${r.status === "voting" ? ` (${APPROVE[r.approve]})` : ""}${PR(r.practice)}</h2>
        <div class="row">${periodInputs(r, draft)}</div>
        <h3>출석 셀 보스 <span class="muted small">(아무것도 안 고르면 기간 안 출석 전부)</span></h3>
        <div class="members">${bosses.map((b) => `<label class="chk"><input type="checkbox" class="gb" value="${esc(b.name)}" ${sel.includes(b.name) ? "checked" : ""} ${draft ? "" : "disabled"}> ${esc(b.label)}</label>`).join("")}</div>
        <div class="row"><b>연합에서 받은 몫</b> ${won(r.received)}</div>
        <div class="row"><b>길드 자체 수입</b> <input id="gr-extra" type="number" min="0" step="1" value="${r.extra}" style="width:9em" ${draft ? "" : "disabled"}></div>
        <div class="row"><b>메모</b> <input id="gr-note" value="${esc(r.note)}" maxlength="200" style="width:20em" ${draft ? "" : "disabled"}></div>
        ${draft ? `<p class="row"><button id="gr-save" class="primary">저장하고 다시 계산</button></p>` : ""}
      </div>
      ${missingCard(d.missing || [], d.members || [], draft)}
      <div class="card"><h2>${draft ? "미리 보기" : "몫"}</h2>
        <p>받은 몫 + 길드 수입 = <b>${won(c.base)}</b></p>
        ${(c.deductions || []).map((x) => `<div class="muted">− ${esc(x.name)} ${x.mode === "pct" ? `${num(x.value)}%` : "정액"}: ${won(x.amount)}${x.to_fund ? " (운영비 적립)" : ""}</div>`).join("")}
        <p>분배액: <b>${won(c.distributable)}</b> · 버리고 남은 양: ${won(c.remainder)}</p>
        <table><tr><th>이름</th><th>점수</th><th>몫</th></tr>
          ${(c.rows || []).map((x) => `<tr class="${x.missing ? "muted" : ""}"><td>${esc(x.name)}${Number(x.weight) !== 1 ? ` <span class="small">⭐×${num(x.weight)}</span>` : ""}${x.missing ? ` <span class="small">(기타누락자)</span>` : ""}</td>
            <td>${num(x.score)}</td><td><b>${won(x.amount)}</b></td></tr>`).join("")}</table>
        ${r.status === "voting" ? `<h3>운영진 투표 (${APPROVE[r.approve]}) — 대상 ${d.votes.voters}명</h3>
          <p>${d.votes.list.map((x) => `${esc(x.name)}: ${x.yes ? "찬성" : "반대"}`).join(" · ") || `<span class="muted small">아직 없음</span>`}</p>
          ${d.votes.can_vote ? `<p class="row"><button data-vote="1" class="${d.votes.my_vote === true ? "primary" : ""}">찬성</button>
            <button data-vote="0" class="${d.votes.my_vote === false ? "primary" : ""}">반대</button></p>` : ""}` : ""}
        <p class="row">${draft ? `<button id="gr-submit" class="primary">올리기</button>` : ""}
          ${r.status === "voting" ? `<button id="gr-back">초안으로 되돌리기</button>` : ""}
          ${draft || r.status === "voting" || (r.practice && r.status === "confirmed") ? `<button id="gr-cancel">회차 취소</button>` : ""}</p>
        ${draft ? `<p class="muted small ed-only">올리면 몫이 고정돼요. 결정 방식이 '운영진 한 명이 확정'이면 바로 확정, 아니면 운영진 투표가 시작돼요.</p>` : ""}
      </div>`;
    const $ = (s) => box.querySelector(s);
    const toast = W.toast;
    $("#dv-back").onclick = () => { ui.rid = null; again(); };
    bindMissing(box, rpc, again, "guild", r.id);
    const save = () => rpc("div_g_save", { gp: grp, xid: r.id, cfg: { ...readPeriod(box),
      bosses: [...box.querySelectorAll(".gb")].filter((x) => x.checked).map((x) => x.value),
      extra: Number($("#gr-extra").value || 0), note: $("#gr-note").value } });
    if (draft) {
      $("#gr-save").onclick = async () => { await save(); toast("저장했어요"); again(); };
      $("#gr-submit").onclick = async () => {
        if (!confirm("올리면 몫이 고정돼요. 올릴까요?")) return;
        await save();
        const st = await rpc("div_g_submit", { gp: grp, xid: r.id });
        toast(st === "confirmed" ? "확정했어요" : "투표를 시작했어요"); again();
      };
    }
    box.querySelectorAll("[data-vote]").forEach((b) => (b.onclick = async () => {
      const st = await rpc("div_vote", { xid: r.id, yes: b.dataset.vote === "1" });
      toast(st === "confirmed" ? "투표했어요 — 기준을 넘어 확정됐어요" : "투표했어요"); again();
    }));
    if ($("#gr-back")) $("#gr-back").onclick = async () => { await rpc("div_g_cancel", { gp: grp, xid: r.id, back_to_draft: true }); again(); };
    if ($("#gr-cancel")) $("#gr-cancel").onclick = async () => {
      if (!confirm("이 길드 회차를 취소할까요?")) return;
      await rpc("div_g_cancel", { gp: grp, xid: r.id, back_to_draft: false }); toast("취소했어요"); again();
    };
    if (!d.can_edit) lock(box);
  }
})();
