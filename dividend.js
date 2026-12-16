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
  // 가중치 = 사람마다 점수에 곱하는 배수. 화면은 절대 퍼센트 (사용자 결정 12/09): 1.5 → 150%, 0.4 → 40%, 0 → 0% (몫 없음).
  // 입력도 퍼센트 (40 → 저장 0.4). 저장은 소수 둘째 자리까지라 1% 단위
  const wpct = (w, blank = "규칙") => {
    if (w === "" || w == null) return blank;
    const x = Number(w);
    if (!Number.isFinite(x)) return "";
    return x === 0 ? "0% (분배 없음)" : `${Math.round(x * 1000) / 10}%`;
  };
  const toPct = (w) => (w === "" || w == null ? "" : String(Math.round(Number(w) * 1000) / 10));   // 배수 → 입력칸 %
  const fromPct = (v) => (v === "" || v == null ? null : Math.round(Number(v)) / 100);                // 입력칸 % → 배수
  const pnote = (v, blank) => (v === "" || v == null ? blank : Number(v) === 0 ? "분배 없음" : `×${Math.round(Number(v)) / 100}`);
  const WP = (v, blank = "규칙") => `<span class="wp muted small" style="display:inline-block;min-width:4.5em">${esc(pnote(v, blank))}</span>`;
  // % 칸(input.wpi) 바로 뒤 배수를 입력하는 동안 바꿈 (저장 전에도)
  const livePct = (root) => root.querySelectorAll("input.wpi").forEach((x) => {
    const sp = x.nextElementSibling;
    if (sp && x.addEventListener) x.addEventListener("input", () => { sp.textContent = pnote(x.value, x.dataset.blank ?? "규칙"); });
  });
  const METHOD = { rotation: "주간 순번", rate: "연합 출석률", boss: "보스별", common: "연합 공동분배", manual: "수동분배", equal: "균등분배", headcount: "인원수분배" };
  const METHOD_HELP = {
    rotation: "이 차수 수입 전부 → 차례인 길드 (출석 0이어도 받음)",
    rate: "연합 점수 항목(보스 · 전투) 점수 합 비율로 길드에",
    boss: "보스가 붙은 수입마다 그 보스 점수 비율로 길드에",
    common: "길드를 거치지 않고 연합 전체 길드원에게 각자 점수 비율로",
    manual: "길드마다 금액을 직접 넣어요 (마지막 길드는 남은 금액이 자동으로)",
    equal: "연합 길드마다 같은 금액",
    headcount: "연합 길드 인원수 비율로 (장부 길드원 명단 기준)",
  };
  const APPROVE = { leader: "운영진 한 명이 확정", majority: "운영진 과반", unanimous: "운영진 만장일치" };
  const ROLE = { supervisor: "수퍼바이저", manager: "매니저", officer: "운영진", dist: "내판 확인" };
  const STATUS = { draft: "초안", voting: "투표 중", confirmed: "확정", canceled: "취소" };
  // 연습모드: 연습 차수는 운영비 · 주간 순번 · 분배금 확인에 안 들어감
  const PR = (x) => x ? ` <span class="chip" style="background:#fde68a;color:#78350f;padding:0 6px;border-radius:8px;font-size:12px">연습</span>` : "";
  const STEPS = [
    ["역할 정하기", "🔑 권한 탭에서 수퍼바이저 → 길드 매니저 → 운영진 순서로 사람을 정해요."],
    ["차수 만들기", "🤝 연합장부 아래 「📜 지난 차수 · 연습」을 펼쳐 「+ 연습 차수」를 눌러요."],
    ["수입 넣기", "맨 위 항목 · 금액 칸에 금액을 넣고 「+」를 눌러요. 바로 아래 계산 결과가 나와요."],
    ["확정", "계산 결과를 보고 「확정」을 눌러요. 받은 길드마다 연습 길드 차수가 생겨요."],
    ["길드장부", "🏰 길드장부 탭 「📜 지난 차수 · 연습」에서 연습 차수를 열고 「올리기」를 눌러요."],
    ["투표", "결정 방식이 과반 · 만장일치면 운영진이 「찬성」 · 「반대」를 눌러요."],
  ];
  const guide = (now) => `<div class="card" style="border-left:4px solid #f59e0b"><h2>연습 따라 하기 <span class="muted small">(진짜 장부 · 운영비 · 분배금 확인에는 안 들어가요)</span></h2>
    <ol style="margin:4px 0 4px 18px;padding:0">${STEPS.map(([t, d], i) => `<li style="${i + 1 === now ? "font-weight:bold" : "opacity:.75"}">${i + 1 === now ? "👉 " : ""}${t} — ${d}</li>`).join("")}</ol>
    <p class="muted small">다 해 봤으면 「차수 취소」로 언제든 지워도 돼요. 한 일은 로그노트에 「연습」 꼬리표로 남아요.</p></div>`;
  // 날짜 (KST): 화면은 시작일 ~ 끝일(포함), 저장은 [시작 0시, 끝 다음날 0시)
  const dayIso = (d) => `${d}T00:00:00+09:00`;
  const addDay = (d, n) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const isoDay = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
  const span = (a, b) => `${isoDay(a)} ~ ${addDay(isoDay(b), -1)}`;
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  let ui = { view: null, grp: null, rid: null, gid: null, vers: {}, seen: {}, uid: null };

  // 동시 저장 충돌 (사용자 지시 12/09): 쓰기 함수는 화면을 열 때 받은 버전표(_vers)를 같이 보냄.
  // 그 뒤 다른 사람이 저장했으면 서버가 저장하지 않고 누가 · 언제를 돌려줌 → 물어봄 (예 = 덮어쓰기, 아니오 = 최신으로 다시 불러오기)
  const WRITES = new Set(["div_dist_off", "div_dist_set", "div_union_set", "div_role_set", "div_round_save", "div_income_add", "div_income_del", "div_guild_set",
    "div_guild_open", "div_guild_open_officer", "div_g_save", "div_golden_save", "div_golden_set", "div_growth_set", "div_missing_set"]);
  // 예 / 아니오 창 (앱 웹뷰에서도 되게 confirm() 대신 화면 안 창)
  const ask = (title, msg) => new Promise((done) => {
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:9999";
    o.innerHTML = `<div class="card" style="max-width:420px;margin:16px"><h2>${esc(title)}</h2><p>${esc(msg)}</p>
      <div class="row"><button class="primary" data-a="1">예</button><button data-a="0">아니오</button></div></div>`;
    o.querySelectorAll("[data-a]").forEach((b) => (b.onclick = () => { o.remove(); done(b.dataset.a === "1"); }));
    document.body.appendChild(o);
  });

  window.bellaDividend = async function (v) {
    const W = window.BELLA_WEB, { sb, q, G } = W;
    // 웹 = 디스코드 로그인으로 함수를 바로 부름 · 앱(Ask2Bella · Bella-GRP) = BELLA_WEB.tok(코드 로그인 토큰)이 있으면 div_t 로 감쌈
    const call = (fn, args) => W.tok ? q(sb.rpc("div_t", { tok: W.tok, fn, args: args || {} }))
      : WRITES.has(fn) ? q(sb.rpc("div_w", { gid: G(), fn, args: args || {} })) : q(sb.rpc(fn, { gid: G(), ...args }));
    const again = () => window.bellaDividend(v);
    const rpc = async (fn, args, force) => {
      if (!WRITES.has(fn)) return call(fn, args);
      const res = await call(fn, { ...(args || {}), _vers: ui.vers, ...(force ? { _force: true } : {}) });
      if (res && res._conflict) {
        const c = res._conflict;
        if (await ask(`방금 ${c.name}님이 저장하셨어요`, `${c.name}님이 작업한 버전을 덮어씁니다. 진행할까요?`)) return rpc(fn, args, true);
        again();                       // 아니오: 저장 안 하고 최신으로 다시 불러오기
        return new Promise(() => {});  // 부른 쪽의 다음 동작(다시 그리기 등)은 멈춤
      }
      if (res && res._unit) { ui.vers[res._unit] = { v: res._v, by: ui.uid }; return res.r; }
      return res;
    };
    if (G() !== DIV_GID) { v.innerHTML = `<div class="card muted">이 서버에서는 쓰지 않는 기능이에요.</div>`; return; }
    const me = await rpc("div_me");
    if (!me || !me.on) { v.innerHTML = `<div class="card muted">이 서버 길드원만 볼 수 있어요.</div>`; return; }
    ui.vers = me.vers || {}; ui.uid = me.uid;
    // 창에 다시 포커스가 오면 한 번 가볍게 확인 (계속 폴링하지 않음)
    ui.onFocus = async () => {
      if (Date.now() - (ui.lastCheck || 0) < 5000) return;
      ui.lastCheck = Date.now();
      const now = await call("div_ver_get").catch(() => null);
      const mine = (u, x) => ui.view === "union" ? !x.grp && u !== "roles" : ui.view === "roles" ? u === "roles" : ui.view.startsWith("g:") && x.grp === ui.view.slice(2);
      Object.entries(now || {}).forEach(([u, x]) => {
        if (x.by === ui.uid || Number(x.v) === Number((ui.vers[u] || {}).v || 0) || ui.seen[u + "@" + x.v] || !mine(u, x)) return;
        ui.seen[u + "@" + x.v] = true;
        W.toast(`방금 ${x.name}님이 저장하셨어요`);
      });
    };
    if (!window.__dvFocus && window.addEventListener) {
      window.__dvFocus = true;
      window.addEventListener("focus", () => ui.onFocus && ui.onFocus());
      document.addEventListener && document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ui.onFocus && ui.onFocus());
    }
    // 마스터(사용자 결정 12/10)는 길드장부 여는 길드 전부, 나머지는 자기가 운영진 · 매니저인 길드만
    const ledgers = (me.beta_grps || []).filter((g) => me.master || (me.officer_of || []).includes(g));
    // 길드장부 탭: 쓰는 길드(운영진 · 마스터) + '길드원 공개'가 켜진 내 길드(보기만)
    const gtabs = me.my_open && me.grp && !ledgers.includes(me.grp) ? [...ledgers, me.grp] : ledgers;
    const canRoles = me.top || me.sup || (me.manager_of || []).length > 0;
    // 분배 기록 (내판, 12/17): 그 길드 매니저 · 운영진 · 마스터 + '내판 확인' 사람 + 수퍼바이저(내 길드) — SQL div_dist_view 와 같은 기준
    const distGrps = [...new Set([...(me.master ? me.beta_grps || [] : []), ...(me.officer_of || []), ...(me.dist_of || []), ...(me.sup && me.grp ? [me.grp] : [])])];
    const views = [["my", "🙋 분배금 확인"], ...(me.union_view ? [["union", "🤝 연합장부"]] : []), ...gtabs.map((g) => [`g:${g}`, `🏰 ${g} 길드장부`]),
                   ...(canRoles ? [["roles", "🔑 권한"]] : []), ...(me.union_view || me.trade ? [["trade", "🧾 거래 기록"]] : []), ...(distGrps.length ? [["dist", "☰ 분배 기록"]] : []),
                   ...(me.union_view || ledgers.length ? [["log", "📒 로그노트"]] : [])];
    if (!ui.view || !views.some(([k]) => k === ui.view)) { ui.view = "my"; ui.rid = null; }
    const nav = `<div class="row" style="margin-bottom:8px">${views.map(([k, t]) =>
      `<button data-dv="${esc(k)}" class="${ui.view === k ? "primary" : ""}">${esc(t)}</button>`).join("")}</div>`;
    v.innerHTML = nav + `<div id="dv-body"><div class="card muted">불러오는 중…</div></div>`;
    v.querySelectorAll("[data-dv]").forEach((b) => (b.onclick = () => { ui.view = b.dataset.dv; ui.rid = null; window.bellaDividend(v); }));
    const body = v.querySelector("#dv-body");
    try {
      if (ui.view === "my") await myView(body, rpc);
      else if (ui.view === "roles") await rolesView(body, rpc, again, me);
      else if (ui.view === "log") await logView(body, rpc, again, me, ledgers);
      else if (ui.view === "trade") await tradeView(body, rpc, again, me);
      else if (ui.view === "dist") await distView(body, rpc, again, distGrps);
      else if (ui.view === "union") await unionView(body, rpc, again);
      else await guildView(body, rpc, again, ui.view.slice(2));
    } catch (e) { console.error(e); body.innerHTML = `<div class="card">불러오지 못했어요: ${esc(e.message)}</div>`; }
    // Bella-GRP 받기 (사용자 12/16): 웹에서만 (앱 안에서는 안 보임). 분배 탭 볼 수 있는 사람 + 기록 확인 권한 길드원 = SQL div_grp_build 가 같은 기준으로 거름
    if (!W.tok && (me.union_view || me.trade)) await grpGet(v, W).catch(() => {});
  };

  // 이 PC 가 64비트인지 32비트인지 (12/17 사용자 "그래야할듯 하군"): 브라우저 정보 먼저, 없으면 UA (Win64 · x64 · WOW64), 모르면 64
  async function osBits() {
    try {
      const h = navigator.userAgentData && navigator.userAgentData.getHighEntropyValues ? await navigator.userAgentData.getHighEntropyValues(["architecture", "bitness"]) : null;
      if (h && (h.bitness === "32" || h.bitness === "64")) return +h.bitness;
    } catch (e) {}
    const ua = navigator.userAgent || "";
    if (/Win64|x64|WOW64|amd64|arm64|aarch64/i.test(ua)) return 64;
    if (/Windows NT/i.test(ua)) return 32;
    return 64;
  }
  async function grpGet(v, W) {
    const b = await W.q(W.sb.rpc("div_grp_build", { gid: W.G() }));
    if (!b || !b.path) return;
    const tag = (p) => (p.match(/-([am]\d+)(?:-x86)?\./) || [])[1] || p.split("/").pop();
    // 64 · 32비트 (32비트 짝이 있을 때만 둘): 이 PC 에 맞는 쪽을 앞에 크게, 다른 쪽은 작게
    const bits = await osBits(), b64 = [b.path, `Bella-GRP 받기 64비트 (${esc(tag(b.path))})`], b32 = b.path32 ? [b.path32, `Bella-GRP 받기 32비트 (${esc(tag(b.path32))})`] : null;
    const [m, s] = b32 && bits === 32 ? [b32, b64] : [b64, b32];
    v.insertAdjacentHTML("beforeend", `<div class="card"><div class="row"><button class="primary" data-grp="${esc(m[0])}">${m[1]}</button>${s ? ` <button class="ghost small" data-grp="${esc(s[0])}">${s[1]}</button>` : ""}
      <span class="muted small">Windows 10 · 11 (zip) · ${(Number(b.size) / 1048576).toFixed(1)}MB · 올린 날 ${esc((b.uploaded_at || "").slice(0, 10))}</span></div>
      <p class="muted small">받기 주소는 2분 동안만 열려요. 파일은 남에게 넘기지 마세요.</p></div>`);
    v.querySelectorAll("[data-grp]").forEach((btn) => (btn.onclick = async () => {
      const p = btn.dataset.grp, name = p.split("/").pop();
      const { data, error } = await W.sb.storage.from("vb-builds").createSignedUrl(p, 120, { download: name });
      if (error || !data || !data.signedUrl) { W.toast(`받기 실패: ${(error && error.message) || "권한이 없어요"}`, "red"); return; }
      location.href = data.signedUrl;
    }));
  }

  // 보기만 하는 사람: 그린 뒤 입력은 잠그고, 쓰기 버튼 · 추가 줄(.ed-only)은 뺌 (열기 · 목록으로는 남김)
  function lock(box) {
    box.querySelectorAll(".ed-only").forEach((x) => x.remove());
    box.querySelectorAll("input, select, textarea").forEach((x) => (x.disabled = true));
    box.querySelectorAll("button:not([data-open]):not(#dv-back)").forEach((b) => b.remove());
  }

  // ---------- 분배금 확인 (길드원, 보기만) ----------
  async function myView(box, rpc) {
    const d = await rpc("div_my");
    if (d.grp && !d.open && !d.mine.length && !d.common.length) {
      box.innerHTML = `<div class="card"><h2>🙋 분배금 확인</h2><p class="muted small">${esc(d.grp)} 길드장부가 아직 길드원에게 공개되지 않았어요.</p></div>`;
      return;
    }
    box.innerHTML = `<div class="card"><h2>🙋 분배금 확인</h2>
      ${d.mine.length ? `<table><tr><th>차수 · 기간</th><th>길드</th><th>내 점수</th><th>분배금</th></tr>
        ${d.mine.map((r) => `<tr><td>${r.no ? `${esc(r.no)} · ` : ""}${esc(span(r.from_at, r.to_at))}</td><td>${esc(r.grp)}</td><td>${num(r.score)}</td><td><b>${won(r.amount)}</b></td></tr>`).join("")}</table>`
        : `<p class="muted small">아직 확정된 분배가 없어요.</p>`}
      ${d.common.length ? `<h3>연합장부 (공동분배 · 세비)</h3><table><tr><th>차수 · 기간</th><th>내 점수</th><th>분배금</th></tr>
        ${d.common.map((r) => `<tr><td>${r.no ? `${esc(r.no)} · ` : ""}${esc(span(r.from_at, r.to_at))}</td><td>${num(r.score)}</td><td><b>${won(r.amount)}</b></td></tr>`).join("")}</table>` : ""}
    </div>
    ${d.grp && d.open ? `<div class="card"><h2>${esc(d.grp)} 길드 분배 기록</h2>
      ${d.guild.length ? `<table><tr><th>차수 · 기간</th><th>연합분배금</th><th>길드내판금</th><th>외판수익금</th><th>공제</th><th>분배액</th><th>받은 사람</th></tr>
        ${d.guild.map((r) => `<tr><td>${r.no ? `${esc(r.no)} · ` : ""}${esc(span(r.from_at, r.to_at))}</td><td>${won(r.received)}</td><td>${won(r.extra)}</td><td>${won(r.gaepan || 0)}</td><td>${won(r.deduct_total)}</td>
          <td><b>${won(r.distributable)}</b></td><td>${r.people}명</td></tr>`).join("")}</table>` : `<p class="muted small">아직 확정된 차수가 없어요.</p>`}
    </div>` : ""}`;
  }

  // ---------- 권한 (봇 주인 · 마스터 → 수퍼바이저 → 매니저 → 운영진) ----------
  async function rolesView(box, rpc, again, me) {
    formCss();
    const d = await rpc("div_roles_get");
    const mgrOf = me.manager_of || [];
    const list = (role, grp) => d.roles.filter((x) => x.role === role && (grp == null || x.grp === grp));
    const who = (x) => `<span class="chk">${esc(x.name)} <button data-del="${esc(x.user_id)}" data-role="${x.role}" data-grp="${esc(x.grp)}">−</button></span>`;
    const pick = (id, grp) => `<select id="${id}" class="dv-pick"><option value="">---</option>${d.members.filter((m) => grp == null || m.grp === grp)
      .map((m) => `<option value="${esc(m.user_id)}">${esc(m.name)}${m.grp ? ` (${esc(m.grp)})` : ""}</option>`).join("")}</select>`;
    // 칸 틀 (12/10 사용자): 모든 카드가 같은 열 — 길드 · 지정된 사람 · 고르기 · 버튼. 칸 이름은 칸 위
    const none = `<span class="muted small">없음</span>`;
    const head = (who2) => `<div class="dv-h">길드</div><div class="dv-h">${who2}</div><div class="dv-h"></div><div class="dv-h"></div><div class="dv-hl"></div>`;
    const line = (label, people, pk, btn) => `<div><b>${label}</b></div><div class="dv-p">${people || none}</div><div>${pk || ""}</div><div>${btn || ""}</div>`;
    let h = "";
    if (me.sup) {
      h += `<div class="card"><h2>수퍼바이저 <span class="muted small">(연합 길드 구성 · 연합장부 관리 · 매니저 지정권 보유자)</span></h2>
        <div class="dv-rl">${head("수퍼바이저")}${line("연합", list("supervisor").map(who).join(""), me.top ? pick("rs-user") : "", me.top ? `<button id="rs-add">+ 추가</button>` : "")}</div>
        ${me.top ? "" : `<p class="muted small">수퍼바이저 지정은 봇 주인 · 마스터만</p>`}</div>
      <div class="card"><h2>길드별 매니저 <span class="muted small">(담당 길드 운영진 지정권 보유자)</span></h2>
        <div class="dv-rl">${head("매니저")}${d.grps.map((g) => line(esc(g), list("manager", g).map(who).join(""), pick(`rm-user-${esc(g)}`, g), `<button data-madd="${esc(g)}">+ 추가</button>`)).join("")}</div></div>`;
    }
    const og = me.sup ? d.grps : mgrOf;
    h += `<div class="card"><h2>길드 운영진 <span class="muted small">(길드장부 관리자, 길드분배 투표권자, 매니저도 운영진에 포함)</span></h2>
      <div class="dv-rl">${head("운영진")}${og.map((g) => line(esc(g), list("officer", g).map(who).join(""),
        mgrOf.includes(g) ? pick(`ro-user-${esc(g)}`, g) : "", mgrOf.includes(g) ? `<button data-oadd="${esc(g)}">+ 추가</button>` : "")).join("")}</div>
      ${me.sup && !mgrOf.length ? `<p class="muted small">운영진 지정은 길드 매니저 고유 권한입니다.</p>` : ""}</div>`;
    // 내판 확인 (설계 12번, 12/17): 그 길드 매니저 이상이 사람마다 엶 = PC 앱 ☰ 내판 확인 · 화 · 토 알림 받는 사람
    const dg = me.sup ? d.grps : mgrOf;
    if (dg.length) h += `<div class="card"><h2>내판 확인</h2>
      <div class="dv-rl">${head("내판 확인")}${dg.map((g) => line(esc(g), list("dist", g).map(who).join(""), pick(`rd-user-${esc(g)}`, g), `<button data-dadd="${esc(g)}">+ 추가</button>`)).join("")}</div></div>`;
    box.innerHTML = h;
    const set = async (role, gp, uid, on) => {
      if (on && !uid) return window.BELLA_WEB.toast("사람을 골라 주세요", true);
      await rpc("div_role_set", { role_: role, gp, uid, on_: on }); again(); };
    const rs = box.querySelector("#rs-add");
    if (rs) rs.onclick = () => set("supervisor", "", box.querySelector("#rs-user").value, true);
    box.querySelectorAll("[data-madd]").forEach((b) => (b.onclick = () => set("manager", b.dataset.madd, box.querySelector(`#rm-user-${CSS.escape(b.dataset.madd)}`).value, true)));
    box.querySelectorAll("[data-oadd]").forEach((b) => (b.onclick = () => set("officer", b.dataset.oadd, box.querySelector(`#ro-user-${CSS.escape(b.dataset.oadd)}`).value, true)));
    box.querySelectorAll("[data-dadd]").forEach((b) => (b.onclick = () => set("dist", b.dataset.dadd, box.querySelector(`#rd-user-${CSS.escape(b.dataset.dadd)}`).value, true)));
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
      if (confirm(`${ROLE[b.dataset.role]}에서 뺄까요?`)) set(b.dataset.role, b.dataset.grp, b.dataset.del, false);
    }));
  }

  // ---------- 골든멤버 (점수 × 가중치) · 기타누락자 (그 차수 분배에서 빠짐) — 연합장부 · 길드장부 같이 씀 ----------
  // 골든멤버 = 이름 · 가중치 · 세비 (사용자 결정 12/09). 가중치 빈칸 = 규칙(없으면 1), 0 = 몫 없이 세비만. 세비 = 정액(빈칸 0)
  function goldenCard(list, members, scope) {
    return `<div class="card"><h2>⭐ 골든멤버 <span class="muted small">(이름 · 가중치 · 세비 — 가중치는 점수에 곱하는 %, 100% = 보통 · 빈칸 = 규칙 · 0% = 분배금 없이 세비만 · 세비 = 운영진 비용 · 수고비 같은 정액, 공제 다음, 분배금보다 먼저 줌)</span></h2>
      ${list.length ? `<table><tr><th>이름</th><th>가중치</th><th>세비</th><th></th></tr>${list.map((x) => `<tr><td>${esc(x.name)}</td>
          <td><input type="number" class="gm-w wpi" data-uid="${esc(x.user_id)}" min="0" max="10000" step="1" value="${toPct(x.weight)}" placeholder="규칙" style="width:6em">% ${WP(toPct(x.weight))}</td>
          <td><input type="number" class="gm-fee" data-uid="${esc(x.user_id)}" min="0" step="1" value="${Number(x.fee || 0) ? esc(x.fee) : ""}" placeholder="0" style="width:8em"></td>
          <td><button class="gm-del" data-uid="${esc(x.user_id)}">−</button></td></tr>`).join("")}</table>` : `<p class="muted small">없음</p>`}
      <div class="row ed-only"><select id="gm-user">${members.filter((m) => !list.some((x) => x.user_id === m.user_id))
        .map((m) => `<option value="${esc(m.user_id)}">${esc(m.name)}${m.grp ? ` (${esc(m.grp)})` : ""}</option>`).join("")}</select>
        가중치 <input type="number" id="gm-w" class="wpi" min="0" max="10000" step="1" placeholder="규칙" style="width:6em">% ${WP("")}
        세비 <input type="number" id="gm-fee" min="0" step="1" placeholder="0" style="width:8em"><button id="gm-add">+ 골든멤버</button></div>
    </div>`;
  }
  function bindGolden(box, rpc, again, scope) {
    const toast = window.BELLA_WEB.toast;
    livePct(box);
    // 칸 읽기: 가중치 빈칸 = null(규칙), 세비 빈칸 = 0
    const read = (wEl, fEl) => {
      const w = fromPct(wEl.value), f = fEl.value === "" ? 0 : Number(fEl.value);
      if (w != null && !(w >= 0 && w <= 100)) { toast("가중치는 0~10000% (빈칸 = 규칙)", true); return null; }
      if (!(Number.isInteger(f) && f >= 0)) { toast("세비는 0 이상 정수", true); return null; }
      return { w_: w, fee_: f };
    };
    const save = async (uid, v) => { await rpc("div_golden_save", { sc_: scope, uid, ...v }); again(); };
    const row = (uid) => [box.querySelector(`.gm-w[data-uid="${uid}"]`), box.querySelector(`.gm-fee[data-uid="${uid}"]`)];
    box.querySelectorAll(".gm-w, .gm-fee").forEach((x) => (x.onchange = () => { const v = read(...row(x.dataset.uid)); if (v) save(x.dataset.uid, v); }));
    box.querySelectorAll(".gm-del").forEach((b) => (b.onclick = async () => { await rpc("div_golden_set", { sc_: scope, uid: b.dataset.del || b.dataset.uid, w_: null }); again(); }));
    const add = box.querySelector("#gm-add");
    if (add) add.onclick = () => {
      const uid = box.querySelector("#gm-user").value;
      if (!uid) return;
      const v = read(box.querySelector("#gm-w"), box.querySelector("#gm-fee"));
      if (v) save(uid, v);
    };
  }
  function missingCard(list, members, draft, fee = true) {
    return `<div class="card"><h2>기타누락자 <span class="muted small">(이 차수 분배에서 빠지는 사람${fee ? " — 세비도 없음" : ""})</span></h2>
      ${list.map((x) => `<div class="row">${esc(x.name)} ${fee ? `<span class="muted small">— 세비 없음</span>` : ""}${x.memo ? ` <span class="muted small">— ${esc(x.memo)}</span>` : ""}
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
    const HIDE = new Set(["id", "practice", "guild_id", "created_at", "created_by", "updated_at", "updated_by", "by_user", "at", "round_id", "g_round_id", "union_round_id", "people_snap"]);
    const val = (v, k) => (k === "growth" || k === "growth_rule") && v && typeof v === "object" ? ruleText(v) : k === "weight" && v != null ? wpct(v) : v == null || v === "" ? "∅" : Array.isArray(v)
      ? (v.length && typeof v[0] === "object" ? `${v.length}건` : v.join(", ") || "∅")
      : typeof v === "object" ? JSON.stringify(v) : String(v);
    const LBL = { grp: "길드", name: "이름", user_id: "디스코드 id", role: "권한", scope: "목록", weight: "가중치", fee: "세비", share: "분배금", fee_total: "세비 합", by: "앞서 저장한 사람", fn: "저장한 곳", pool: "세비 뒤 나눌 돈", short: "모자란 돈", memo: "메모", note: "메모",
      kind: "항목", amount: "금액", boss: "보스", from_at: "시작", to_at: "끝", method: "방식", target_grp: "받는 길드", status: "상태",
      net: "분배 대상 합", remainder: "남은 양", shares: "분배금", extra: "길드내판금", received: "연합분배금", received_src: "연합분배금 출처", gaepan: "외판수익금 (계산)", gaepan_hand: "외판수익금",
      dist_min: "제외 기준", bid_min: "입찰 기록 시트 기준", auto_off: "자동으로 뺀 줄", item: "아이템", winner: "낙찰자", price: "금액", end_at: "경매 종료 시간",
      union_round: "연합 차수", cnt: "개수", date: "거래 날짜", bosses: "보스", approve: "결정 방식",
      deductions: "공제", remainder_to_fund: "남은 양 운영비로", deduct_total: "공제 합", distributable: "분배액", base: "연합분배금 + 길드내판금 + 외판수익금",
      total_score: "점수 합", rows: "받는 사람", yes: "찬성", kinds: "연합 수입 항목", union_bosses: "연합 점수 항목", union_grps: "연합 길드",
      rotation: "주간 순번", beta_grps: "길드장부 베타", voter_ids: "투표할 운영진",
      member_open: "길드원 공개", open_by_officer: "운영진도 공개 스위치", practice: "연습", growth: "성장도 규칙", growth_rule: "성장도 규칙" };
    const line = (k, t) => `<div><b>${esc(LBL[k] || k)}</b>: ${t}</div>`;
    const diff = (b, a) => {
      const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
      if (!obj(b) && !obj(a)) return `${b == null ? "" : esc(val(b))}${b != null && a != null ? " → " : ""}${a == null ? "" : esc(val(a))}`;
      const keys = [...new Set([...Object.keys(b || {}), ...Object.keys(a || {})])].filter((k) => !HIDE.has(k));
      if (b && a) return keys.filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
        .map((k) => line(k, `${esc(val(b[k], k))} → ${esc(val(a[k], k))}`)).join("") || `<span class="muted small">바뀐 값 없음</span>`;
      const x = a || b;
      return (a ? "" : `<div class="muted small">지운 것</div>`) + keys.filter((k) => x[k] != null && x[k] !== "").map((k) => line(k, esc(val(x[k], k)))).join("");
    };
    box.innerHTML = `<div class="card"><h2>📒 로그노트 <span class="muted small">(누가 언제 무엇을 바꿨는지 — 고치거나 지울 수 없어요)</span></h2>
      ${opts.length > 1 ? `<div class="row">${opts.map(([k, t]) => `<button data-lg="${esc(k)}" class="${ui.logGrp === k ? "primary" : ""}">${esc(t)}</button>`).join("")}</div>` : ""}
      ${rows.length ? `<table><tr><th>시각</th><th>누가</th><th>길드</th><th>무엇</th><th>대상</th><th>내용</th></tr>
        ${rows.map((l) => `<tr><td>${esc((l.at || "").slice(0, 16).replace("T", " "))}</td><td>${esc(l.who || "")}</td><td>${esc(l.grp || "연합")}</td>
          <td>${esc(l.action)}${PR(l.practice)}</td><td>${esc(l.tlabel || l.target || "")}</td><td style="font-size:12px;word-break:break-all">${diff(l.before, l.after)}</td></tr>`).join("")}</table>`
        : `<p class="muted small">기록 없음</p>`}</div>`;
    box.querySelectorAll("[data-lg]").forEach((b) => (b.onclick = () => { ui.logGrp = b.dataset.lg; again(); }));
  }

  // ---------- 거래 기록 (사용자 결정 12/16) ----------
  // 원본 = DB(앱 [거래 기록]으로 담은 줄). 구글 시트는 사본. 매니저 · 운영진 · 수퍼바이저는 자기 길드 사람이 담은 줄만, 마스터는 전부 (DB가 거름)
  // 일반 길드원은 기록 확인 권한(me.trade = 봇 vb_can 같은 기준)이 있을 때만 탭, 자기가 제출한 줄만 (사용자 12/16 "뿔피리랑 같으면")
  // 기간 = 거래 날짜. 처음엔 최근 30일. 합계는 화면에 걸러 보이는 줄만 더함
  // ---------- 분배 기록 (내판, 설계 docs/reports/내판-기록-설계-브랜치7-1-2026-12-17.md 5 · 6 · 7 · 11번) ----------
  // 원본 = 봇 표 vb_dist_rows (PC 앱 ☰ 내판 확인 → 맥 판독, 제외 기준 이하 줄은 저장 안 함). 주 = 그 주 시작 수요일. 합계 = 뺀 줄 빼고
  const wkLabel = (w) => w ? `${w.slice(5).replace("-", "/")}(수) ~ ${addDay(w, 6).slice(5).replace("-", "/")}(화)` : "";
  async function distView(box, rpc, again, grps) {
    if (!ui.ds || !grps.includes(ui.ds.gp)) ui.ds = { gp: grps[0], week: "", q: "", win: "" };
    const f = ui.ds;
    const d = await rpc("div_dist_get", { gp: f.gp, week: f.week || null });
    f.week = d.week || "";
    const rows = d.rows || [];
    const wins = [...new Set(rows.map((r) => r.winner).filter(Boolean))].sort();
    if (f.win && !wins.includes(f.win)) f.win = "";
    const kw = f.q.trim().toLowerCase();
    const shown = rows.filter((r) => (!f.win || r.winner === f.win) && (!kw || String(r.item || "").toLowerCase().includes(kw)));
    const live = shown.filter((r) => !r.off);
    const sel = (id, cur, list, all, lbl) => `<select id="${id}">${all != null ? `<option value="">${all}</option>` : ""}${list.map((x) => `<option value="${esc(x)}" ${x === cur ? "selected" : ""}>${esc(lbl ? lbl(x) : x)}</option>`).join("")}</select>`;
    const tm = (t) => esc((t || "").slice(0, 16).replace("T", " "));
    box.innerHTML = `<div class="card"><h2>☰ 분배 기록</h2>
      <div class="row">${grps.length > 1 ? sel("ds-gp", f.gp, grps) : `<b>${esc(f.gp)}</b>`}
        ${(d.weeks || []).length ? sel("ds-wk", f.week, d.weeks, null, wkLabel) : ""}
        <input id="ds-q" placeholder="아이템 찾기" value="${esc(f.q)}"> ${sel("ds-win", f.win, wins, "낙찰자 전부")}
        <button id="ds-pack" ${live.length ? "" : "disabled"}>묶음 그림 받기</button></div>
      <div class="row">제외 기준 <input id="ds-dmin" type="number" min="0" step="1" value="${esc(d.dist_min)}" style="width:90px" ${d.can_min ? "" : "disabled"}>
        입찰 기록 시트 기준 <input id="ds-bmin" type="number" min="0" step="1" value="${esc(d.bid_min)}" style="width:90px" ${d.can_min ? "" : "disabled"}>
        ${d.can_min ? `<button id="ds-mset">저장</button>` : ""}</div>
      <p>합계 <b>${won(live.reduce((a, r) => a + Number(r.price || 0), 0))}</b> · ${won(live.length)}건</p>
      ${shown.length ? `<table><tr><th>아이템 정보</th><th>획득처</th><th>경매 방식</th><th>낙찰자</th><th>분배 금액</th><th>분배 인원</th><th>경매 종료 시간</th><th>제출</th><th></th></tr>
        ${shown.map((r) => `<tr style="${r.off ? "opacity:.45" : ""}"><td>${esc(r.item)}${Number(r.cnt) > 1 ? ` <span class="muted small">×${won(r.cnt)}</span>` : ""}</td>
          <td>${esc(r.src || "")}</td><td>${esc(r.method || "")}</td><td>${esc(r.winner || "")}</td><td style="text-align:right">${won(r.price)}</td>
          <td style="text-align:right">${r.people == null ? "" : won(r.people)}</td><td class="muted small">${tm(r.end_at)}</td><td>${esc(r.who)}</td>
          <td>${r.can_off ? `<button class="small" data-doff="${esc(r.id)}" data-on="${r.off ? "0" : "1"}">${r.off ? "되살리기" : "빼기"}</button>` : ""}</td></tr>`).join("")}</table>`
        : `<p class="muted small">${rows.length ? "고른 조건에 맞는 줄이 없어요" : "분배 기록이 없어요"}</p>`}</div>`;
    const $ = (s) => box.querySelector(s);
    const re = () => distView(box, rpc, again, grps);
    if ($("#ds-gp")) $("#ds-gp").onchange = () => { f.gp = $("#ds-gp").value; f.week = ""; re(); };
    if ($("#ds-wk")) $("#ds-wk").onchange = () => { f.week = $("#ds-wk").value; re(); };
    $("#ds-q").onchange = () => { f.q = $("#ds-q").value; re(); };
    $("#ds-win").onchange = () => { f.win = $("#ds-win").value; re(); };
    if ($("#ds-mset")) $("#ds-mset").onclick = async () => {
      const a = $("#ds-dmin").value, b = $("#ds-bmin").value;
      if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return window.BELLA_WEB.toast("기준 금액은 0 이상 정수", true);
      await rpc("div_dist_set", { gp: f.gp, dist_min_: Number(a), bid_min_: Number(b) });
      window.BELLA_WEB.toast("저장했어요"); re();
    };
    box.querySelectorAll("[data-doff]").forEach((b) => (b.onclick = async () => {
      await rpc("div_dist_off", { gp: f.gp, row_id: b.dataset.doff, on_: b.dataset.on === "1" }); re();
    }));
    $("#ds-pack").onclick = () => distPack(rpc, f.gp, f.week).catch((e) => window.BELLA_WEB.toast(e.message || String(e), true));
  }
  // 묶음 그림 (설계 11번): 머리줄 띠 1번 + 줄 띠 10개를 세로로 이어 붙임, 마지막 장은 남은 개수만. 아래 꼬리 한 줄 = 길드 · 주 · 이 장 합계 · n/m장
  async function distPack(rpc, gp, week) {
    const p = await rpc("div_dist_pack", { gp, week });
    const rows = p.rows || [];
    if (!rows.length) return;
    const load = (b64) => new Promise((done) => {
      if (!b64) return done(null);
      const im = new Image(); im.onload = () => done(im); im.onerror = () => done(null);
      im.src = b64.startsWith("data:") ? b64 : `data:image/jpeg;base64,${b64}`;
    });
    const head = await load(p.head), strips = await Promise.all(rows.map((r) => load(r.strip)));
    const W = Math.max(head ? head.width : 0, ...strips.map((x) => (x ? x.width : 0)), 640);
    const hgt = (im) => (im ? Math.round(im.height * W / im.width) : 44);
    const m = Math.ceil(rows.length / 10);
    for (let i = 0; i < m; i++) {
      const part = rows.slice(i * 10, i * 10 + 10), ims = strips.slice(i * 10, i * 10 + 10);
      const hh = head ? hgt(head) : 0, foot = 44, H = hh + ims.reduce((a, im) => a + hgt(im), 0) + foot;
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const g = cv.getContext("2d");
      g.fillStyle = "#15110c"; g.fillRect(0, 0, W, H);
      if (head) g.drawImage(head, 0, 0, W, hh);
      let y = hh;
      g.font = "20px 'Malgun Gothic', sans-serif"; g.textBaseline = "middle";
      part.forEach((r, j) => {
        const im = ims[j], h = hgt(im);
        if (im) g.drawImage(im, 0, y, W, h);
        else { g.fillStyle = "#f1e6d0"; g.fillText(`${r.item} · ${r.winner || ""} · ${won(r.price)}`, 16, y + h / 2); }
        y += h;
      });
      g.fillStyle = "#f1e6d0";
      g.fillText(`${gp} · ${wkLabel(week)} · 합계 ${won(part.reduce((a, r) => a + Number(r.price || 0), 0))} · ${i + 1}/${m}장`, 16, y + foot / 2);
      const blob = await new Promise((done) => cv.toBlob(done, "image/png"));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `분배기록_${gp}_${week}_${i + 1}of${m}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  }

  async function tradeView(box, rpc, again, me) {
    const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
    if (!ui.tr) ui.tr = { s: ymd(new Date(Date.now() - 29 * 86400e3)), e: ymd(new Date()), kind: "", grp: "", who: "", q: "" };
    const f = ui.tr;
    const rows = await rpc("div_trades_get", { s: f.s || null, e: f.e || null });
    const grps = [...new Set(rows.map((r) => r.grp || "(길드 모름)"))].sort();
    const whos = [...new Set(rows.map((r) => r.who))].sort();
    if (f.grp && !grps.includes(f.grp)) f.grp = "";
    if (f.who && !whos.includes(f.who)) f.who = "";
    const kw = f.q.trim().toLowerCase();
    const shown = rows.filter((r) => (!f.kind || r.kind === f.kind) && (!f.grp || (r.grp || "(길드 모름)") === f.grp) && (!f.who || r.who === f.who)
      && (!kw || `${r.name} ${r.opts || ""}`.toLowerCase().includes(kw)));
    const sum = (k, key) => shown.filter((r) => r.kind === k).reduce((a, r) => a + Number(r[key] || 0), 0);
    const n = (k) => shown.filter((r) => r.kind === k).length;
    const sel = (id, cur, list, all) => `<select id="${id}"><option value="">${all}</option>${list.map((x) => `<option ${x === cur ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
    box.innerHTML = `<div class="card"><h2>🧾 거래 기록 <span class="muted small">(앱 [거래 기록]으로 담은 줄 · 같은 줄은 한 번만)</span></h2>
      <div class="row">거래 날짜 <input type="date" id="tr-s" value="${esc(f.s)}"> ~ <input type="date" id="tr-e" value="${esc(f.e)}">
        ${sel("tr-kind", f.kind, ["구매", "판매"], "구매 · 판매")} ${grps.length > 1 ? sel("tr-grp", f.grp, grps, "모든 길드") : ""}
        ${sel("tr-who", f.who, whos, "제출 전부")} <input id="tr-q" placeholder="물품 · 옵션 찾기" value="${esc(f.q)}"></div>
      <p>판매 ${won(n("판매"))}건 · 거래 가격 합 ${won(sum("판매", "price"))} · 정산 가격 합 ${won(sum("판매", "settle"))}
        &nbsp;|&nbsp; 구매 ${won(n("구매"))}건 · 거래 가격 합 ${won(sum("구매", "price"))} <span class="muted small">(다이아)</span></p>
      ${shown.length ? `<table><tr><th>거래 날짜</th><th>형태</th><th>물품</th><th>옵션</th><th>개수</th><th>거래 가격</th><th>정산 가격</th><th>공동 재화</th><th>제출</th><th>길드</th><th>기준시각</th><th></th></tr>
        ${shown.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.kind)}</td><td>${esc(r.name)}</td><td style="font-size:12px">${esc(r.opts || "")}</td>
          <td style="text-align:right">${won(r.cnt)}</td><td style="text-align:right">${won(r.price)}</td><td style="text-align:right">${r.settle == null ? "" : won(r.settle)}</td>
          <td>${r.kind === "구매" ? `<input type="checkbox" data-tcom="${esc(r.id)}" ${r.common ? "checked" : ""} ${r.can_common ? "" : "disabled"}>` : ""}</td>
          <td>${esc(r.who)}</td><td>${esc(r.grp || "")}</td><td class="muted small">${esc((r.at || "").slice(0, 16).replace("T", " "))}</td>
          <td>${r.uid === ui.uid ? `<button class="small" data-tdel="${esc(r.id)}">빼기</button>` : ""}</td></tr>`).join("")}</table>`
        : `<p class="muted small">${rows.length ? "고른 조건에 맞는 줄이 없어요" : "이 기간에 담은 거래 기록이 없어요"}</p>`}</div>`;
    const on = (id, k, reload) => { const el = box.querySelector("#" + id); if (el) el.onchange = () => { f[k] = el.value; reload ? again() : tradeView(box, rpc, again, me); }; };
    on("tr-s", "s", true); on("tr-e", "e", true); on("tr-kind", "kind"); on("tr-grp", "grp"); on("tr-who", "who"); on("tr-q", "q");
    // 공동 재화 (설계 9번, 12/17): 구매 줄마다 켬/끔 — 제출한 사람 + 그 길드 운영진 이상. 외판수익금에서 빼는 구매
    box.querySelectorAll("[data-tcom]").forEach((c) => (c.onchange = async () => {
      try { await rpc("div_trade_common", { row_id: c.dataset.tcom, on_: c.checked }); } catch { c.checked = !c.checked; return; }
      tradeView(box, rpc, again, me);
    }));
    // 빼기 (사용자 제안 12/16): 내가 제출한 줄에만 버튼. 한 번 묻고 DB에서 그 줄을 지움 (흔적 없음, 시트는 봇이 DB 보고 다시 씀)
    box.querySelectorAll("[data-tdel]").forEach((b) => (b.onclick = async () => {
      const r = rows.find((x) => x.id === b.dataset.tdel);
      if (!r || !(await ask("이 줄을 뺄까요?", `${r.date} ${r.kind} ${r.name}${r.opts ? ` (${r.opts})` : ""} — 빼면 거래 기록과 시트에서 지워지고 되살릴 수 없어요.`))) return;
      await rpc("div_trade_del", { row_id: r.id });
      again();
    }));
  }

  // ---------- 성장도 가중치 (사용자 결정 12/09) ----------
  // 성장률 = (현재 성장도 − 이전 성장도) ÷ 이전 성장도. 규칙은 장부마다: 없음 / 퍼센트 방식 / 등수 방식. 숫자는 장부 맡은 사람이 넣음 (기본값 없음)
  const SRC = { golden: "수동 · 골든멤버", rule: "규칙", na: "비교 불가", nodata: "기록 없음", none: "" };
  const pctOf = (r) => (r == null ? "비교 불가" : `${(Number(r) * 100).toFixed(1)}%`);
  // 이중 가중치 글: 성장도 헤더 × 성장도 상세 + 출석 헤더 × 출석 상세 (옛 규칙 = 헤더 50% · 출석 상세 100%)
  const head = (g, k) => (g && g[k] != null ? g[k] : 0.5);
  const attText = (att) => !att || !att.length ? "모두 100%"
    : att.map((s, i) => (s.top == null ? `나머지 ${wpct(s.w)}` : `${i === 0 ? "상위" : "차상위"} ${num(s.top)}% ${wpct(s.w)}`)).join(" · ");
  function ruleText(g) {
    return `성장도 ${wpct(head(g, "pw"))} × [${powerText(g)}] + 출석 ${wpct(head(g, "aw"))} × [${attText(g && g.att)}]`;
  }
  // 성장도 기준 셋 (12/16 사용자: 올랐나를 숫자로도 · 전투력 → 성장도 = 게임 길드원 화면 칸 이름) — 성장률 = 오른 비율, 오른 숫자 = 현재 − 이전, 성장도 = 현재 값
  const BASIS = { growth: "성장률", gain: "오른 숫자", power: "성장도" };
  function powerText(g) {
    if (!g || !g.mode || g.mode === "none") return "모두 100%";
    const st = g.steps || [];
    const bn = BASIS[g.basis] || BASIS.growth;
    return `${bn} · ${g.mode === "pct" ? "구간" : "등수"} — ` + st.map((s, i) => (i === st.length - 1 ? `나머지 ${wpct(s.w)}`
      : g.mode === "pct" ? (g.basis === "growth" || !g.basis ? `성장률 ${num(s.lt)}% 미만 ${wpct(s.w)}` : `${bn} ${won(s.lt)} 미만 ${wpct(s.w)}`) : `${s.to}등까지 ${wpct(s.w)}`)).join(" · ");
  }
  // 성장률 비교 = 기록 묶음 두 개 (사용자 결정 12/09): 한 번에 올린 기록 덩어리(앞 기록과 6시간 넘게 떨어지면 새 묶음).
  // 자동 = 이전: 차수 시작 전 마지막 묶음 · 현재: 차수 끝 전 마지막 묶음. 요일 · 주기 규칙 없음
  const kst = (iso) => new Date(Date.parse(iso) + 9 * 3600e3);
  const bat = (iso, n) => {   // 12/02(수) 00:30 · 109건
    if (!iso) return "";
    const t = kst(iso), p2 = (x) => String(x).padStart(2, "0");
    return `${p2(t.getUTCMonth() + 1)}/${p2(t.getUTCDate())}(${"일월화수목금토"[t.getUTCDay()]}) ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}${n != null ? ` · ${num(n)}건` : ""}`;
  };
  const same = (a, b) => !!a && !!b && Date.parse(a) === Date.parse(b);
  // 성장 기록은 길드마다 (growth_records.grp): 연합장부는 gdays.by = 길드마다 하나, 길드장부는 gdays 하나
  const dayList = () => { const g = ui.gdays; return !g ? [] : g.by ? g.by : [g]; };
  const day1 = (g, pw) => {
    if (!g.cur) return "성장도 기록이 아직 없어요 — 모두 비교 불가 (100%)";
    const how = (k) => (g["pick_" + k] ? "고름" : "자동");
    if (pw) return `현재 = ${bat(g.cur, g.cur_n)} (${how("cur")})`;
    return g.prev ? `이전 = ${bat(g.prev, g.prev_n)} (${how("prev")}) · 현재 = ${bat(g.cur, g.cur_n)} (${how("cur")})`
      : `현재 = ${bat(g.cur, g.cur_n)} · 그 전에 올린 기록 없음 — 모두 비교 불가 (100%)`;
  };
  const daysText = (pw) => {
    const L = dayList();
    if (!L.length) return pw ? "현재 = 차수 끝 전에 마지막으로 올린 성장도 기록" : "이전 = 차수 시작 전에 마지막으로 올린 성장도 기록 · 현재 = 차수 끝 전에 마지막으로 올린 성장도 기록";
    return L.map((g) => (ui.gdays.by && g.grp ? `${g.grp}: ` : "") + day1(g, pw)).join(" / ");
  };
  // 규칙 칸: el 안에서만 다시 그림. save(rule) = 저장 함수
  // 점수 항목 칸의 오른쪽 점수 (12/10 사용자: 이름 왼쪽 · 점수 오른쪽). ⭐ 평점 규칙: 비운 칸 = 1점, 분류별이면 보스 · 전투 칸 점수
  function itemScore(sc, name) {
    sc = sc || {};
    const battle = name.startsWith("전투:"), key = battle ? name.slice(3) : name;
    const pt = (part, k) => { const v = sc[part] && sc[part][k]; return typeof v === "number" ? v : 1; };
    return sc.mode === "item" ? pt(battle ? "battle" : "boss", key) : pt("cat", battle ? "전투" : "보스");
  }
  function scoreCell(b, sc, cls, checked, disabled) {
    const n = itemScore(sc, b.name);
    return `<label class="${n > 0 ? "" : "dv-zero"}" title="⭐ 평점 ${n}점"><input type="checkbox" class="${cls}" value="${esc(b.name)}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>`
      + `<span class="dv-nm">${esc(b.label)}</span><span class="dv-pt">${n}</span></label>`;
  }
  // 지금 평점 미리보기 (읽기만): 웹 ⭐ 평점(att_score)의 보스 · 전투별 점수
  function showScore() {
    formCss();
    const sc = ui.attScore || {};
    const MODE = { item: "보스 · 전투 종류별", cat: "분류별" };
    const PART = { boss: "보스", battle: "전투", cat: "분류" };
    const parts = Object.entries(sc).filter(([, v]) => v && typeof v === "object" && Object.keys(v).length);
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:9999";
    o.innerHTML = `<div class="card" style="width:min(960px,calc(100vw - 32px));max-height:85vh;overflow:auto;margin:16px;position:relative">
      <button data-x type="button" title="닫기" style="position:absolute;top:10px;right:12px">✕</button>
      <h2>⭐ 지금 평점 (출석 점수)</h2>
      ${sc.mode ? `<p class="muted small">점수 방식: ${esc(MODE[sc.mode] || sc.mode)} · 비운 칸은 1점</p>` : ""}
      ${parts.length ? parts.map(([k, v]) => `<h3>${esc(PART[k] || k)}</h3><div class="dv-cb">${Object.entries(v).map(([n, x]) =>
          `<div class="dv-it ${Number(x) > 0 ? "" : "dv-zero"}"><span class="dv-nm">${esc(n)}</span><span class="dv-pt">${esc(x)}</span></div>`).join("")}</div>`).join("")
        : `<p class="muted">평점 설정이 없어요 (출석 한 번 = 1점).</p>`}
      <p class="muted small">평점은 웹 ⭐ 평점에서 바꿔요. 여기서는 보기만 해요.</p></div>`;
    const close = () => { o.remove(); document.removeEventListener("keydown", esc_); };
    const esc_ = (e) => { if (e.key === "Escape") close(); };
    o.addEventListener("click", (e) => { if (e.target === o) close(); });   // 창 바깥을 누르면 닫힘
    o.querySelector("[data-x]").onclick = close;
    document.addEventListener("keydown", esc_);
    document.body.appendChild(o);
  }
  // 이전 · 현재 고르기: 차수마다 (연합장부는 길드마다 한 줄). 빈칸 = 자동. 고르면 바로 그 차수에 저장, 확정하면 고정
  function dayPicker(editable) {
    const L = dayList();
    if (!ui.gdays) return `<p class="muted small">성장률 비교: 자동 (차수 시작 전 · 끝 전에 마지막으로 올린 성장도 기록) — 차수(초안)가 생기면 날짜를 고를 수 있어요</p>`;
    if (!editable || !ui.gdaysSave) return `<p class="muted small">성장률 비교: ${esc(daysText(false))}</p>`;
    const opt = (g, k) => `<option value="">자동${!g["pick_" + k] && g[k] ? ` (${esc(bat(g[k], g[k + "_n"]))})` : ""}</option>`
      + (g.list || []).map((x) => `<option value="${esc(x.start)}" ${same(g["pick_" + k], x.start) ? "selected" : ""}>${esc(bat(x.start, x.n))}</option>`).join("");
    const multi = !!ui.gdays.by;
    return L.map((g, i) => `<div class="dv-r" data-gd="${i}"><span class="dv-l">${multi && g.grp ? esc(g.grp) : "성장률 비교"}</span>
      <div class="dv-pc"><span>이전</span><select data-k="prev">${opt(g, "prev")}</select><span>현재</span><select data-k="cur">${opt(g, "cur")}</select></div></div>`).join("")
      + `<p class="muted small">날짜 · 시각 = 한 번에 올린 성장도 기록의 첫 시각 (6시간 안에 이어 올린 것까지 같이) · 사람마다 자기 길드 기록 중 그때 올린 마지막 값 · 건수 = ${multi ? "그 길드" : "이 길드"} 기록 수 · 이 차수에만 저장 · 확정하면 고정</p>`;
  }
  function bindDays(el) {
    const rows = [...el.querySelectorAll("[data-gd]")];
    if (!rows.length) return;
    const L = dayList(), multi = !!ui.gdays.by;
    rows.forEach((row) => {
      const a = row.querySelector('[data-k="prev"]'), b = row.querySelector('[data-k="cur"]');
      a.onchange = b.onchange = async () => {
        if (a.value && b.value && Date.parse(a.value) >= Date.parse(b.value)) {
          a.value = ""; b.value = "";
          return window.BELLA_WEB.toast("이전 날짜가 현재 날짜보다 앞이어야 해요", true);
        }
        if (!multi) return ui.gdaysSave(a.value || null, b.value || null);
        const picks = {};
        rows.forEach((r2, i) => {
          const g = L[i], p = r2.querySelector('[data-k="prev"]').value, c = r2.querySelector('[data-k="cur"]').value;
          if (g && (p || c)) picks[g.grp || "_"] = { prev: p || null, cur: c || null };   // "_" = 길드 표시 전 기록 (서버 전체)
        });
        await ui.gdaysSave(picks);
      };
    });
  }
  // 규칙 칸 = 성장도 가중치(왼쪽) + 출석 가중치(오른쪽). el 안에서만 다시 그림. save(rule) = 저장 함수
  function mountGrowth(el, rule, editable, save, note) {
    formCss();
    const tail = `최종 가중치 = 성장도 비중 × 성장도 상세 + 출석 비중 × 출석 상세 (예: 50% × 100% + 50% × 40% = 70%) · 가중치 = 점수에 곱하는 % (100% = 보통) · 성장도 · 출석 비중 합 = 100% (한쪽을 넣으면 다른 쪽이 맞춰져요) · 구간 가중치는 합이 100%일 필요 없음 · 성장률 비교: ${daysText(false)} (자동 = 차수 시작 전 · 끝 전에 마지막으로 올린 기록 · 날짜를 고르면 그때 올린 기록) · 성장률 · 오른 숫자: 이전 · 현재 중 한쪽 기록이 없으면 성장도 상세 100% (비교 불가) · 성장도: 현재 기록이 없으면 100% (기록 없음) · 출석률 = 이 차수 점수 항목 출석 점수의 순위 백분위 (1등 쪽이 상위) · 골든멤버 가중치를 넣은 사람은 그 값이 최종${note ? ` · ${note}` : ""}`;
    const pv = `<button class="gw-pv" type="button" title="지금 평점 보기">미리보기</button>`;
    if (!editable) {
      el.innerHTML = `<div class="card"><h2>📈 가중치 규칙</h2><div class="row" style="align-items:flex-start">
        <div style="flex:1 1 48%;min-width:220px"><h3>성장도 가중치</h3>
          <div class="dv-r"><span class="dv-l">비중 설정</span><div class="dv-c">${esc(wpct(head(rule, "pw")))}</div></div><hr class="dv-sep">
          <div class="dv-r"><span class="dv-l">구간</span><div class="dv-c">${esc(powerText(rule))}</div></div>${dayPicker(false)}</div>
        <div style="flex:1 1 48%;min-width:220px"><h3 class="dv-ph">출석 가중치 ${pv}</h3>
          <div class="dv-r"><span class="dv-l">비중 설정</span><div class="dv-c">${esc(wpct(head(rule, "aw")))}</div></div><hr class="dv-sep">
          <div class="dv-r"><span class="dv-l">구간</span><div class="dv-c">${esc(attText(rule && rule.att))}</div></div></div></div>
        <p class="muted small">${esc(tail)}</p></div>`;
      el.querySelectorAll(".gw-pv").forEach((b) => (b.onclick = showScore));
      return;
    }
    const key = (m) => (m === "pct" ? "lt" : "to");
    const blank = () => [{ lim: "", w: "" }, { lim: "", w: "" }];
    const st = { mode: (rule && rule.mode) || "none", basis: (rule && rule.basis) || "growth",
                 rows: ((rule && rule.steps) || []).map((s) => ({ lim: s.lt ?? s.to ?? "", w: toPct(s.w) })),   // w = 화면 %
                 pw: toPct(head(rule, "pw")), aw: toPct(head(rule, "aw")),
                 att: ((rule && rule.att) || []).map((s) => ({ top: s.top ?? "", w: toPct(s.w) })) };
    const draw = (msg) => {
      const last = st.rows.length - 1, alast = st.att.length - 1;
      const pw = st.basis === "power", bn = BASIS[st.basis] || BASIS.growth;
      let cum = 0;
      el.innerHTML = `<div class="card"><h2>📈 가중치 규칙</h2>
        <div class="row" style="align-items:flex-start;gap:12px">
        <div style="flex:1 1 48%;min-width:260px;border:1px solid rgba(127,127,127,.3);border-radius:8px;padding:8px">
          <h3>성장도 가중치</h3>
          <div class="dv-r"><span class="dv-l">비중 설정</span><div class="dv-c"><input id="gw-pw" class="wpi" data-blank="" type="number" min="0" max="100" step="1" value="${esc(st.pw)}" style="width:5em">% ${WP(st.pw, "")}</div></div><hr class="dv-sep">
          <div class="dv-r"><span class="dv-l">기준</span><div class="dv-c">${Object.entries(BASIS).map(([m, t]) =>
            `<label><input type="radio" name="gw-basis" value="${m}" ${st.basis === m ? "checked" : ""} ${st.mode === "none" ? "disabled" : ""}> ${t}</label>`).join("")}</div></div>
          <div class="dv-r"><span class="dv-l"></span><div class="dv-c muted small">${esc(pw ? `현재 성장도 (${daysText(true)})` : st.basis === "gain" ? `현재 성장도 − 이전 성장도 (${daysText(false)})` : `(현재 성장도 − 이전 성장도) ÷ 이전 성장도 (${daysText(false)})`)}</div></div>
          ${dayPicker(true)}
          <div class="dv-r"><span class="dv-l">방식</span><div class="dv-c">${[["none", "없음"], ["pct", "구간"], ["rank", "등수"]].map(([m, t]) =>
            `<label><input type="radio" name="gw-mode" value="${m}" ${st.mode === m ? "checked" : ""}> ${t}</label>`).join("")}</div></div>
          ${st.mode === "none" ? `<div class="dv-r"><span class="dv-l">구간</span><div class="dv-c muted small">성장도 상세 = 모두 100%</div></div>` : `<div class="dv-s">${st.rows.map((r, i) => {
              // 한 줄 = 6칸: 라벨 · 값 · 단위 · → · 가중치(% · 미리보기) · 빼기
              const lim = i === last ? ["나머지", "", ""]
                : st.mode === "pct"
                  ? (pw ? ["성장도", `<input class="gw-lim" data-i="${i}" type="number" min="0" step="1" value="${esc(r.lim)}">`, "미만"]
                     : st.basis === "gain" ? ["오른 숫자", `<input class="gw-lim" data-i="${i}" type="number" step="1" value="${esc(r.lim)}">`, "미만"]
                        : ["성장률", `<input class="gw-lim" data-i="${i}" type="number" step="any" value="${esc(r.lim)}">`, "% 미만"])
                  : ["", `<input class="gw-lim" data-i="${i}" type="number" min="1" step="1" value="${esc(r.lim)}">`, "등까지"];
              return `<span class="dv-l">${lim[0]}</span><span>${lim[1]}</span><span>${lim[2]}</span><span>→</span>
                <span class="dv-w"><input class="gw-w wpi" data-i="${i}" data-blank="" type="number" min="0" max="10000" step="1" value="${esc(r.w)}">% ${WP(r.w, "")}</span>
                <span>${i === last ? "" : `<button class="gw-del" data-i="${i}">−</button>`}</span>`; }).join("")}</div>`}
          ${st.mode === "none" ? "" : `<p><button id="gw-add">+ 구간</button> <span class="muted small">${st.mode === "pct" ? `위에서부터 ${bn}${st.basis === "growth" ? "이" : "가"} 작은 구간` : `위에서부터 1등 쪽 (${bn} 높은 순)`}</span></p>`}
        </div>
        <div style="flex:1 1 48%;min-width:260px;border:1px solid rgba(127,127,127,.3);border-radius:8px;padding:8px">
          <h3 class="dv-ph">출석 가중치 ${pv}</h3>
          <div class="dv-r"><span class="dv-l">비중 설정</span><div class="dv-c"><input id="gw-aw" class="wpi" data-blank="" type="number" min="0" max="100" step="1" value="${esc(st.aw)}" style="width:5em">% ${WP(st.aw, "")}</div></div><hr class="dv-sep">
          <div class="dv-r"><span class="dv-l">기준</span><div class="dv-c muted small">출석률 = 이 차수 점수 항목 출석 점수의 순위 백분위</div></div>
          ${!st.att.length ? `<div class="dv-r"><span class="dv-l">구간</span><div class="dv-c muted small">출석 상세 = 모두 100%</div></div>` : `<div class="dv-s">${st.att.map((r, i) => {
              if (i !== alast) cum += Number(r.top) || 0;
              return `<span class="dv-l">${i === alast ? "나머지" : i === 0 ? "상위" : "차상위"}</span>
                <span>${i === alast ? "" : `<input class="ga-top" data-i="${i}" type="number" min="0" max="100" step="any" value="${esc(r.top)}">`}</span>
                <span>${i === alast ? "" : `% <span class="muted small">(누적 ${num(cum)}%)</span>`}</span><span>→</span>
                <span class="dv-w"><input class="ga-w wpi" data-i="${i}" data-blank="" type="number" min="0" max="10000" step="1" value="${esc(r.w)}">% ${WP(r.w, "")}</span>
                <span>${i === alast ? "" : `<button class="ga-del" data-i="${i}">−</button>`}</span>`; }).join("")}</div>`}
          <p><button id="ga-add">+ 구간</button>${st.att.length ? ` <button id="ga-clear">구간 모두 지우기</button>` : ""}</p>
        </div></div>
        <p class="row"><button id="gw-save" class="primary">규칙 저장</button><span class="muted small">${esc(msg || "")}</span></p>
        <p class="muted small">${esc(tail)}</p></div>`;
      const all = (s) => [...el.querySelectorAll(s)];
      livePct(el);
      bindDays(el);
      all(".gw-pv").forEach((b) => (b.onclick = showScore));
      // 성장도 · 출석 비중 합 = 100% (12/16 사용자): 한쪽을 넣으면 다른 쪽이 100 − 그 값
      const pair = (a, b) => { const x = el.querySelector(a), y = el.querySelector(b); if (!x || !y || !x.addEventListener) return;
        x.addEventListener("input", () => { if (x.value === "") return; const n = Math.min(100, Math.max(0, Number(x.value)));
          y.value = String(Math.round((100 - n) * 100) / 100); if (y.nextElementSibling) y.nextElementSibling.textContent = pnote(y.value, ""); }); };
      pair("#gw-pw", "#gw-aw"); pair("#gw-aw", "#gw-pw");
      const sync = () => {
        all(".gw-lim").forEach((x) => (st.rows[x.dataset.i].lim = x.value));
        all(".gw-w").forEach((x) => (st.rows[x.dataset.i].w = x.value));
        all(".ga-top").forEach((x) => (st.att[x.dataset.i].top = x.value));
        all(".ga-w").forEach((x) => (st.att[x.dataset.i].w = x.value));
        st.pw = el.querySelector("#gw-pw").value; st.aw = el.querySelector("#gw-aw").value;
      };
      const redo = (fn) => () => { sync(); fn(); draw("바꾼 것이 있어요 — 「규칙 저장」을 눌러야 들어가요"); };
      all("[name=gw-mode]").forEach((x) => (x.onchange = redo(() => { st.mode = x.value; st.rows = x.value === "none" ? [] : blank(); })));
      all("[name=gw-basis]").forEach((x) => (x.onchange = redo(() => { st.basis = x.value; if (st.mode === "pct") st.rows = blank(); })));
      const add = el.querySelector("#gw-add");
      if (add) add.onclick = redo(() => st.rows.splice(st.rows.length - 1, 0, { lim: "", w: "" }));
      all(".gw-del").forEach((b) => (b.onclick = redo(() => st.rows.splice(+b.dataset.i, 1))));
      el.querySelector("#ga-add").onclick = redo(() => { if (!st.att.length) st.att = [{ top: "", w: "" }, { top: "", w: "" }]; else st.att.splice(st.att.length - 1, 0, { top: "", w: "" }); });
      const clr = el.querySelector("#ga-clear");
      if (clr) clr.onclick = redo(() => (st.att = []));
      all(".ga-del").forEach((b) => (b.onclick = redo(() => { st.att.splice(+b.dataset.i, 1); if (st.att.length === 1) st.att = []; })));
      el.querySelector("#gw-save").onclick = async () => {
        sync();
        const n = st.rows.length, an = st.att.length;
        if (String(st.pw) === "" || String(st.aw) === "") return window.BELLA_WEB.toast("성장도 · 출석 비중 설정을 넣으세요", true);
        if (Math.abs(Number(st.pw) + Number(st.aw) - 100) > 0.001) return window.BELLA_WEB.toast("성장도 · 출석 비중 합이 100%여야 해요", true);
        if (st.mode !== "none" && st.rows.some((r, i) => String(r.w) === "" || (i < n - 1 && String(r.lim) === "")))
          return window.BELLA_WEB.toast("빈 칸을 채우세요 — 숫자는 직접 넣어요", true);
        if (st.att.some((r, i) => String(r.w) === "" || (i < an - 1 && String(r.top) === "")))
          return window.BELLA_WEB.toast("출석 구간 빈 칸을 채우세요", true);
        const p = st.mode === "none" ? { mode: "none" }
          : { basis: st.basis, mode: st.mode, steps: st.rows.map((r, i) => ({ [key(st.mode)]: i === n - 1 ? null : Number(r.lim), w: fromPct(r.w) })) };
        await save({ ...p, pw: fromPct(st.pw), aw: fromPct(st.aw),
                     att: st.att.map((r, i) => ({ top: i === an - 1 ? null : Number(r.top), w: fromPct(r.w) })) });
      };
    };
    draw();
  }
  // 사람마다: 이전 · 현재 성장도, 성장률, 가중치(규칙인지 수동인지), 점수 × 가중치, 몫
  function peopleTable(rows, opt) {
    if (!rows || !rows.length) return `<p class="muted small">점수 있는 사람이 없어요.</p>`;
    const gc = opt.growth !== false;   // 연합장부 = 성장도 칸 없음
    return `<table><tr><th>이름</th>${opt.grp ? "<th>길드</th>" : ""}${gc ? "<th>이전 성장도</th><th>현재 성장도</th><th>성장률</th>" : ""}<th>가중치</th><th>점수 × 가중치</th>${opt.amount ? "<th>세비 + 분배금 = 받는 돈</th>" : opt.fee ? "<th>세비 (직접 받음)</th>" : ""}</tr>
      ${rows.map((x) => `<tr class="${x.missing ? "muted" : ""}"><td>${esc(x.name)}${x.char && x.char !== x.name ? ` <span class="muted small">${esc(x.char)}</span>` : ""}${x.missing ? ` <span class="small">(기타누락자 — 세비 없음)</span>` : ""}</td>
        ${opt.grp ? `<td>${esc(x.grp || "")}</td>` : ""}
        ${gc ? `<td>${x.prev == null ? "" : won(x.prev)}</td><td>${x.cur == null ? "" : won(x.cur)}</td>
        <td>${x.src === "nodata" ? "기록 없음" : x.src || x.prev != null || x.cur != null ? pctOf(x.rate) : ""}</td>` : ""}
        <td>${x.src === "golden" || x.pd == null ? esc(wpct(x.weight))
              : `<span class="small">${esc(`${wpct(opt.rule && opt.rule.pw != null ? opt.rule.pw : 0.5)}×${wpct(x.pd)} + ${wpct(opt.rule && opt.rule.aw != null ? opt.rule.aw : 0.5)}×${wpct(x.ad)} = `.replace(/ \(분배 없음\)/g, ""))}</span><b>${esc(wpct(x.weight))}</b>`}${SRC[x.src] ? ` <span class="muted small">(${SRC[x.src]}${x.apct != null && x.src !== "golden" ? ` · 출석 상위 ${num(x.apct)}%` : ""})</span>` : x.apct != null ? ` <span class="muted small">(출석 상위 ${num(x.apct)}%)</span>` : ""}</td>
        <td>${x.raw == null ? `<b>${num(x.score)}</b>` : `${num(x.raw)} × ${esc(wpct(x.weight).replace(" (분배 없음)", ""))} = <b>${num(x.score)}</b>`}</td>
        ${opt.amount ? `<td>${x.fee != null ? `${won(x.fee)} + ${won(x.share)} = ` : ""}<b>${won(x.amount)}</b></td>` : opt.fee ? `<td>${Number(x.fee) ? won(x.fee) : ""}</td>` : ""}</tr>`).join("")}</table>`;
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

  const readPeriod = (box) => {
    const f = box.querySelector("#dp-from").value, t = box.querySelector("#dp-to").value;
    if (!f || !t) throw new Error("기간을 고르세요");
    return { from_at: dayIso(f), to_at: dayIso(addDay(t, 1)) };
  };
  // 설정 접기: 다시 그려도 열린 채로
  const fold = (id, title, inner) => `<details id="${id}" class="card" ${ui.open && ui.open[id] ? "open" : ""}><summary><b>${title}</b></summary>${inner}</details>`;
  const bindFold = (box) => box.querySelectorAll("details[id]").forEach((x) => (x.ontoggle = () => { (ui.open ||= {})[x.id] = x.open; }));

  // ---------- 연합장부 ----------
  // 연합장부 = 같이 번 수입과 길드별로 나눠 가는 것만 (사용자 결정 12/09). 가중치 · 골든멤버 없음.
  // 순서: [기간 · 메모] ─ [수입 항목 · 금액 · 분배 대상 합] ─ [분배 방식] → [길드별 분배]. 순번 칸은 주간 순번일 때만, 기타누락자는 공동분배일 때만,
  // 연합 점수 항목은 출석으로 나누는 분배 방식(연합 출석률 · 공동분배)일 때만 보여요. 처음 금액을 넣을 때 초안이 저절로 생김.
  // 연합장부 줄 맞춤 (12/10 사용자: 라벨 한 열 · 같은 너비 · 같은 굵기, 입력칸은 그 옆 한 줄)
  // 연합장부 칸 틀 (12/10 사용자): 열 너비 · 자리를 한 번 정하고 기간 · 수입 항목 · 분배 방식이 같은 틀에 맞춰 섬. 칸 이름은 칸 위에.
  //   열 = 항목 22% · 금액 16% · 보스 22% · 메모 나머지 · 버튼 48px. 구역 사이 분리선
  function formCss() {
    if (document.getElementById("dv-form-css")) return;
    const st = document.createElement("style");
    st.id = "dv-form-css";
    st.textContent = ".dv-g{display:grid;grid-template-columns:22% 16% 22% minmax(0,1fr) 48px;gap:10px 8px;max-width:980px;align-items:end}"
      + ".dv-g>.dv-k{display:flex;flex-direction:column;gap:4px;min-width:0}"
      + ".dv-g>.dv-k>.dv-n{font-size:12px;color:var(--muted)}"
      + ".dv-g>.dv-k input,.dv-g>.dv-k select{width:100%;box-sizing:border-box}"
      + ".dv-g>.dv-k2{grid-column:span 2}.dv-g>.dv-k3{grid-column:span 3}"
      + ".dv-g>.dv-v{padding:6px 2px}.dv-g>.dv-h{font-size:12px;color:var(--muted);padding-bottom:2px;border-bottom:1px solid var(--line)}"
      + ".dv-hr{border:0;border-top:1px solid var(--line);margin:18px 0 14px;max-width:980px}"
      + ".dv-sum{font-weight:700}"
      // 길드장부 · 권한 · 가중치 규칙도 같은 규칙 (12/10 사용자): 라벨 열 너비 하나(.dv-r · .dv-s 첫 열 6em), 체크박스는 같은 너비 칸 격자(.dv-cb)
      + ".dv-cb{display:grid;grid-template-columns:repeat(auto-fill,minmax(14em,1fr));gap:4px 12px;max-width:1200px}"
      + ".dv-cb>label{display:flex;gap:6px;align-items:center;min-width:0;padding:3px 6px;border-radius:6px}"
      + ".dv-cb>label:hover{background:rgba(255,255,255,.04)}"
      + ".dv-cb>label>.dv-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      + ".dv-cb>label>.dv-pt{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--muted);min-width:2em;text-align:right}"
      + ".dv-cb>label.dv-zero,.dv-cb>.dv-it.dv-zero{opacity:.45}"
      + ".dv-cb>.dv-it{display:flex;gap:6px;align-items:center;min-width:0;padding:3px 6px}"
      + ".dv-cb>.dv-it>.dv-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
      + ".dv-cb>.dv-it>.dv-pt{margin-left:auto;font-variant-numeric:tabular-nums;color:var(--muted);min-width:2em;text-align:right}"
      + ".dv-ph{display:flex;align-items:center;gap:8px}.dv-ph>.gw-pv{margin-left:auto;margin-right:4px;font-size:12px;padding:3px 10px}"
      + ".dv-sep{border:0;border-top:1px solid var(--line);margin:10px 0}"
      + ".dv-r{display:grid;grid-template-columns:6em minmax(0,1fr);gap:6px 10px;align-items:center;margin:6px 0}"
      + ".dv-r>.dv-l{font-size:12px;color:var(--muted)}.dv-r>.dv-c{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;min-width:0}"
      + ".dv-r>.dv-c>label{display:inline-flex;gap:6px;align-items:center}"
      + ".dv-s{display:grid;grid-template-columns:6em minmax(3em,7em) auto auto minmax(0,1fr) auto;gap:6px 6px;align-items:center;margin:6px 0}"
      + ".dv-s input{width:100%;box-sizing:border-box}.dv-s>.dv-l{font-size:12px;color:var(--muted)}"
      + ".dv-s .dv-w{display:flex;gap:4px;align-items:center;min-width:0}.dv-s .dv-w>input{width:5em;flex:none}"
      + ".dv-pc{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center;width:100%}.dv-pc select{width:100%;min-width:0}"
      + ".dv-rl{display:grid;grid-template-columns:8em minmax(0,1fr) 16em 6em;column-gap:10px;row-gap:4px;align-items:stretch;max-width:1100px;margin-top:12px}"
      + ".dv-rl>*:not(.dv-h):not(.dv-hl){min-height:40px;display:flex;align-items:center}"
      + ".dv-rl>.dv-hl{grid-column:1/-1;border-top:1px solid var(--line);margin:2px 0 4px}"
      + ".dv-rl>.dv-p>.chk{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 4px 0 10px;box-sizing:border-box;border:1px solid var(--line);border-radius:6px}"
      + ".dv-rl>.dv-p>.chk>button{height:22px;min-height:0;padding:0 7px;line-height:1;font-size:12px;border-radius:4px;margin:0}"
      + ".dv-rl .dv-pick{background:#fff;color:#1e2a4a;border-color:#c9d1e6}.dv-rl .dv-pick option{background:#fff;color:#1e2a4a}"
      + ".dv-rl>div>button{width:100%}"
      + ".dv-rl>.dv-h{font-size:12px;color:var(--muted);padding-bottom:2px}.dv-rl select{width:100%;min-width:0}"
      + ".dv-rl>.dv-p{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-width:0}"
      + ".dv-dd{display:grid;grid-template-columns:minmax(0,10em) 5em minmax(0,8em) auto 40px;gap:6px 8px;align-items:center;max-width:620px}"
      + ".dv-dd>input,.dv-dd>select{width:100%;box-sizing:border-box}.dv-dd>.dv-h{font-size:12px;color:var(--muted);border-bottom:1px solid var(--line)}"
      // 모바일(760px 이하): 한 줄에 한 칸씩
      + "@media (max-width:760px){.dv-g,.dv-rl,.dv-dd{grid-template-columns:minmax(0,1fr)}.dv-g>*,.dv-rl>*{grid-column:auto!important}"
      + ".dv-g>.dv-h,.dv-rl>.dv-h,.dv-dd>.dv-h{display:none}.dv-r{grid-template-columns:minmax(0,1fr);gap:2px}"
      + ".dv-s{grid-template-columns:4.5em minmax(3em,1fr) auto auto minmax(0,1fr) auto}"
      + ".dv-cb{grid-template-columns:repeat(auto-fill,minmax(9em,1fr))}}";
    document.head.appendChild(st);
  }
  async function unionView(box, rpc, again) {
    formCss();
    const [u, rounds] = await Promise.all([rpc("div_union_get"), rpc("div_round_list")]);
    const rid = ui.rid || (rounds.find((x) => x.status === "draft" && !x.practice) || {}).id || null;
    const d = rid ? await rpc("div_round_get", { rid }) : null;
    const r = d ? d.round : null, draft = !r || r.status === "draft", ed = !!u.can_edit;
    if (!r && !ui.blank) { const seg = await thisWeek(); ui.blank = { from_at: seg.s, to_at: seg.e, method: "rotation", target_grp: "", note: "" }; }
    const f = r || ui.blank;
    const cur = { kinds: u.kinds.map((k) => ({ ...k })), union_bosses: [...u.union_bosses], rotation: [...u.rotation],
                  union_grps: [...u.union_grps], beta_grps: [...u.beta_grps] };
    const grps = u.grps;
    const useBosses = f.method === "rate" || f.method === "common";
    // 길드원 명단에 없는 길드 (이전 뒤 옛 이름 등) = 빨갛게 (사용자 결정 12/09)
    const gone = (g) => !!g && !grps.includes(g);
    const gname = (g) => gone(g) ? `<span style="color:#b91c1c"><b>${esc(g)}</b> (길드원 없음)</span>` : esc(g);   // 출석 점수로 나누는 분배 방식만 연합 점수 항목을 씀
    const scoreHead = { rate: "연합 출석 점수", boss: "연합 출석 점수", headcount: "인원수" }[f.method] || "";
    const draw = (msg) => {
      const shares = d ? d.shares : [];
      box.innerHTML = `${r && r.practice && ed ? guide(draft ? (d.income.length ? 4 : 3) : 5) : ""}
      <div class="card"><h2>🤝 연합장부 · ${r ? `${r.practice ? "연습 차수" : `${esc(r.no || "")} · ${draft ? "이번 분배" : "지난 차수"}`} · ${STATUS[r.status]}` : "이번 분배"}${PR(r && r.practice)}${ed ? "" : ` <span class="muted small">(보기만 — 고치는 건 수퍼바이저)</span>`}</h2>
        ${ui.rid ? `<p><button id="dv-back">← 이번 분배로</button></p>` : ""}
        <div class="dv-g">
          <label class="dv-k"><span class="dv-n">시작</span><input type="date" id="dp-from" value="${isoDay(f.from_at)}" ${draft ? "" : "disabled"}></label>
          <label class="dv-k"><span class="dv-n">끝(포함)</span><input type="date" id="dp-to" value="${addDay(isoDay(f.to_at), -1)}" ${draft ? "" : "disabled"}></label>
          <label class="dv-k dv-k2"><span class="dv-n">메모</span><input id="dp-note" value="${esc(f.note)}" maxlength="200" ${draft ? "" : "disabled"}></label>
        </div>
        <hr class="dv-hr">
        <h3>수입 항목 · 금액</h3>
        <div class="dv-g">
          <div class="dv-h">항목</div><div class="dv-h">금액</div><div class="dv-h">보스</div><div class="dv-h">메모</div><div class="dv-h"></div>
          ${(d ? d.income : []).map((i) => `<div class="dv-v ${i.on ? "" : "muted"}">${esc(i.kind)}${i.on ? "" : " (연합장부 제외)"}</div><div class="dv-v ${i.on ? "" : "muted"}">${won(i.amount)}</div><div class="dv-v ${i.on ? "" : "muted"}">${esc((i.boss || "").replace(/^전투:/, "⚔️ "))}</div><div class="dv-v ${i.on ? "" : "muted"}">${esc(i.memo)}</div>
            <div class="dv-v">${draft ? `<button data-idel="${i.id}">−</button>` : ""}</div>`).join("")}
          ${draft ? `<div class="dv-k ed-only"><select id="di-kind">${u.kinds.map((k) => `<option>${esc(k.name)}</option>`).join("")}</select></div>
            <div class="dv-k ed-only"><input id="di-amt" type="number" min="0" step="1" placeholder="금액"></div>
            <div class="dv-k ed-only"><select id="di-boss"><option value="">(없음)</option>${u.bosses.map((b) => `<option value="${esc(b.name)}">${esc(b.label)}</option>`).join("")}</select></div>
            <div class="dv-k ed-only"><input id="di-memo" maxlength="200" placeholder="메모"></div><div class="dv-k ed-only"><button id="di-add" class="primary">+</button></div>` : ""}
          <div class="dv-v dv-sum">분배 대상 합</div><div class="dv-v dv-sum">${won(d ? d.net : 0)}</div>
        </div>
        <hr class="dv-hr">
        <h3>분배 방식</h3>
        <div class="dv-g">
          <label class="dv-k"><span class="dv-n">분배 방식</span><select id="dp-method" ${draft ? "" : "disabled"}>${Object.entries(METHOD).map(([k, t]) => `<option value="${k}" ${f.method === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        ${f.method === "rotation" ? `<label class="dv-k"><span class="dv-n">받는 길드</span><select id="dp-target" ${draft ? "" : "disabled"}>${r ? "" : `<option value="">순번상 다음 길드</option>`}${grps.map((g) => `<option ${f.target_grp === g ? "selected" : ""}>${esc(g)}</option>`).join("")}${gone(f.target_grp) ? `<option value="${esc(f.target_grp)}" selected>${esc(f.target_grp)} (길드원 없음)</option>` : ""}</select>
          </label>` : ""}
          <div class="dv-v muted small ${f.method === "rotation" ? "dv-k2" : "dv-k3"}">${esc(METHOD_HELP[f.method])}${f.method === "rotation" && d ? `<br>순번상 다음: ${d.next_turn ? gname(d.next_turn) : "순번 없음"} — 건너뛰려면 다른 길드를 고르세요` : ""}</div>
        </div>
        ${f.method === "rotation" && gone(f.target_grp) ? `<p style="color:#b91c1c"><b>받는 길드 ${esc(f.target_grp)}에 길드원이 없어요 — 순번 · 연합 길드 설정을 고쳐 주세요</b></p>` : ""}
        ${f.method === "manual" ? (() => {   // 수동분배: 연합 구성 길드 수만큼 칸, 마지막 칸 = 남은 금액 자동
          const L = (d && d.ugrps) || (u.union_grps.length ? u.union_grps : grps), sp = (r && r.split) || ui.split || {};
          const used = L.slice(0, -1).reduce((a, g) => a + (Number(sp[g]) || 0), 0), net = d ? Number(d.net) || 0 : 0, rest = net - used;
          return `<div class="dv-g" style="margin-top:10px">${L.map((g, i) => i < L.length - 1
            ? `<label class="dv-k"><span class="dv-n">${gname(g)}</span><input type="number" min="0" step="1" class="dp-split" data-g="${esc(g)}" value="${sp[g] != null ? esc(sp[g]) : ""}" ${draft ? "" : "disabled"}></label>`
            : `<div class="dv-k"><span class="dv-n">${gname(g)} (남은 금액 자동)</span><div class="dv-v"><b>${won(Math.max(rest, 0))}</b></div></div>`).join("")}</div>
            <div>${rest < 0 ? `<p style="color:#b91c1c"><b>넣은 금액 합이 분배 대상 합보다 ${won(-rest)} 많아요 — 확정할 수 없어요.</b></p>` : ""}</div>`;
        })() : ""}
      </div>
      <div class="card"><h2>${f.method === "common" ? "사람별 분배" : "길드별 분배"} <span class="muted small">${draft ? "(미리 보기)" : "(확정)"}</span></h2>
        ${!d ? `<p class="muted small">${ed ? "위에 금액을 넣으면 여기 바로 계산이 나와요." : "진행 중인 분배가 없어요."}</p>`
          : f.method === "common" ? "" : shares.length ? `<table><tr><th>길드</th>${scoreHead ? `<th>${scoreHead}</th>` : ""}<th>받는 돈</th></tr>
            ${shares.filter((s) => !s.user_id).map((s) => `<tr><td>${esc(s.grp)} 길드</td>${scoreHead ? `<td>${s.score == null ? "" : num(s.score)}</td>` : ""}<td><b>${won(s.amount)}</b></td></tr>`).join("")}</table>`
          : `<p class="muted small">${f.method === "rotation" ? "받는 길드를 고르세요" : f.method === "boss" ? "수입마다 보스를 붙이고, 그 보스 출석 기록이 있어야 나눠요" : "연합 점수 항목 출석 점수가 없거나 연합 점수 항목을 아직 안 골랐어요 (설정에서 체크)"}</p>`}
        ${d && f.method === "common" ? `${(d.people || []).length ? `<table><tr><th>이름</th><th>길드</th><th>연합 출석 점수</th><th>받는 돈</th></tr>
            ${d.people.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.grp || "")}</td><td>${num(x.raw)}</td><td><b>${won(x.amount)}</b></td></tr>`).join("")}</table>`
          : `<p class="muted small">연합 점수 항목 출석 점수가 없거나 연합 점수 항목을 아직 안 골랐어요 (설정에서 체크)</p>`}` : ""}
        ${d && r.status === "confirmed" ? `<p class="muted small">버리고 남은 양: ${won(r.remainder)}</p>` : ""}
        ${d ? `<p class="row">${draft ? `<button id="dp-confirm" class="primary">확정</button>` : ""}${r.status !== "canceled" ? `<button id="dp-cancel">차수 취소</button>` : ""}</p>` : ""}
        ${d && draft && f.method !== "common" ? `<p class="muted small ed-only">확정하면 이 내용이 차수로 남고, 받은 길드마다 길드장부에 분배가 생겨요.</p>` : ""}
      </div>
      ${d && f.method === "common" ? missingCard(d.missing || [], d.members || [], draft, false) : ""}
      ${fold("dv-uset", `⚙️ 연합장부 설정 (수입 항목 · 연합 길드${useBosses ? " · 연합 점수 항목" : ""}${f.method === "rotation" ? " · 주간 순번" : ""} · 길드장부)`, `
        <h3>연합 수입 항목 <span class="muted small">(끄면 기록은 남고 분배 합계에서 빠짐)</span></h3>
        <div>${cur.kinds.map((k, i) => `<div class="row"><input class="dk-name" data-i="${i}" value="${esc(k.name)}" maxlength="20" style="width:9em">
            <label class="chk"><input type="checkbox" class="dk-on" data-i="${i}" ${k.on ? "checked" : ""}> 연합장부에 넣기</label>
            <button class="dk-del" data-i="${i}">−</button></div>`).join("")}
          <button id="dk-add">+ 항목</button></div>
        <h3>연합 길드 구성 <span class="muted small">(안 고르면 서버의 모든 길드)</span></h3>
        <div class="members">${[...grps, ...cur.union_grps.filter(gone)].map((g) => `<label class="chk"><input type="checkbox" class="dg-union" value="${esc(g)}" ${cur.union_grps.includes(g) ? "checked" : ""}> ${gname(g)}</label>`).join("")}</div>
        ${useBosses ? `<h3>연합 점수 항목 <span class="muted small">(연합 출석으로 세는 보스 · 전투 — 체크한 항목 출석만 셈, 점수 값은 ⭐ 평점 설정 그대로)</span></h3>
        <div class="dv-cb">${u.bosses.map((b) => scoreCell(b, u.att_score, "du-boss", cur.union_bosses.includes(b.name), false)).join("")}</div>` : ""}
        ${f.method === "rotation" ? `<h3>주간 순번</h3>
        <div>${cur.rotation.map((g, i) => `<div class="row"><b>${i + 1}.</b> ${gname(g)}
            <button class="dr-up" data-i="${i}" ${i ? "" : "disabled"}>↑</button><button class="dr-down" data-i="${i}" ${i < cur.rotation.length - 1 ? "" : "disabled"}>↓</button>
            <button class="dr-del" data-i="${i}">−</button></div>`).join("") || `<p class="muted small">순번 없음</p>`}
          <div class="row"><select id="dr-pick">${grps.filter((g) => !cur.rotation.includes(g)).map((g) => `<option>${esc(g)}</option>`).join("")}</select><button id="dr-add">+ 순번에 넣기</button></div></div>` : ""}
        <h3>길드장부 여는 길드 <span class="muted small">(베타)</span></h3>
        <div class="members">${grps.map((g) => `<label class="chk"><input type="checkbox" class="db-grp" value="${esc(g)}" ${cur.beta_grps.includes(g) ? "checked" : ""}> ${esc(g)}</label>`).join("")}</div>
        <p class="row"><button id="du-save" class="primary">설정 저장</button><span class="muted small">${esc(msg || "")}</span></p>`)}
      ${fold("dv-urounds", `📜 지난 차수 · 연습 (${rounds.length})`, `
        <p class="ed-only"><button id="dn-prac">+ 연습 차수</button> <span class="muted small">처음이면 연습 차수로 따라 해 보세요 (진짜 장부에는 안 들어가요)</span></p>
        ${rounds.length ? `<table><tr><th>기간</th><th>방식</th><th>받는 길드</th><th>수입</th><th>상태</th><th></th></tr>
          ${rounds.map((x) => `<tr><td>${x.practice ? "" : `<b>${esc(x.no || "")}</b> · `}${esc(span(x.from_at, x.to_at))}${PR(x.practice)}</td><td>${METHOD[x.method]}</td><td>${esc(x.target_grp || "")}</td>
            <td>${won(x.income)}</td><td>${STATUS[x.status]}</td><td><button data-open="${x.id}">열기</button></td></tr>`).join("")}</table>`
          : `<p class="muted small">아직 차수가 없어요.</p>`}`)}`;
      const $ = (s) => box.querySelector(s);
      const all = (sel) => [...box.querySelectorAll(sel)];
      const toast = window.BELLA_WEB.toast;
      bindFold(box);
      // 연합장부엔 성장도 가중치 · 비교일 없음 (사용자 지적 12/09: 길드 분배 규칙)
      if (ui.rid) $("#dv-back").onclick = () => { ui.rid = null; again(); };
      // 맨 위 입력
      const split = () => { const o = {}; all(".dp-split").forEach((x) => { if (x.value !== "") o[x.dataset.g] = x.value; }); return o; };
      const form = () => ({ ...readPeriod(box), method: $("#dp-method").value,
        target_grp: $("#dp-target") ? ($("#dp-target").value || null) : null, note: $("#dp-note").value,
        ...(all(".dp-split").length ? { split: split() } : {}) });
      const ensure = async () => r ? r.id : rpc("div_round_save", { rid: null, cfg: { ...form(), practice: false } });
      if (draft && ed) {
        const keep = async () => {
          if (r) await rpc("div_round_save", { rid: r.id, cfg: form() });
          else { const x = form(); ui.blank = { ...x, target_grp: x.target_grp || "" }; }
          again();
        };
        ["#dp-from", "#dp-to", "#dp-method", "#dp-note"].forEach((s) => ($(s).onchange = keep));
        if ($("#dp-target")) $("#dp-target").onchange = keep;
        all(".dp-split").forEach((x) => (x.onchange = () => {
          if (x.value !== "" && !/^\d+$/.test(x.value)) return toast("금액은 0 이상 정수", true);
          if (!r) ui.split = split();
          keep();
        }));
        $("#di-add").onclick = async () => {
          const amt = $("#di-amt").value;
          if (amt === "" || !/^\d+$/.test(amt)) return toast("금액은 0 이상 정수", true);
          const id = await ensure();
          await rpc("div_income_add", { rid: id, kind: $("#di-kind").value, amount: Number(amt), boss: $("#di-boss").value || null, memo: $("#di-memo").value });
          again();
        };
        all("[data-idel]").forEach((b) => (b.onclick = async () => { await rpc("div_income_del", { iid: b.dataset.idel }); again(); }));
        if (d) {
          bindMissing(box, rpc, again, "union", r.id);
          $("#dp-confirm").onclick = async () => {
            if (!confirm("확정하면 이 분배가 차수로 고정돼요 (그 시점 점수도). 확정할까요?")) return;
            await rpc("div_round_save", { rid: r.id, cfg: form() }); await rpc("div_round_confirm", { rid: r.id });
            ui.rid = null; ui.blank = null; toast("확정했어요"); again();
          };
        }
      }
      if ($("#dp-cancel")) $("#dp-cancel").onclick = async () => {
        if (!confirm("이 연합 차수를 취소할까요? (초안 길드 차수도 같이 취소)")) return;
        await rpc("div_round_cancel", { rid: r.id }); ui.rid = null; toast("취소했어요"); again();
      };
      // 설정
      const sync = () => {
        all(".dk-name").forEach((x) => (cur.kinds[x.dataset.i].name = x.value));
        all(".dk-on").forEach((x) => (cur.kinds[x.dataset.i].on = x.checked));
        if (useBosses) cur.union_bosses = all(".du-boss").filter((x) => x.checked).map((x) => x.value);   // 숨겼으면 원래 값 그대로
        cur.beta_grps = all(".db-grp").filter((x) => x.checked).map((x) => x.value);
        cur.union_grps = all(".dg-union").filter((x) => x.checked).map((x) => x.value);
      };
      const redo = (fn) => () => { sync(); fn(); draw("바꾼 것이 있어요 — 「설정 저장」을 눌러야 들어가요"); };
      $("#dk-add").onclick = redo(() => cur.kinds.push({ name: "", on: true }));
      all(".dk-del").forEach((b) => (b.onclick = redo(() => cur.kinds.splice(+b.dataset.i, 1))));
      all(".dr-up").forEach((b) => (b.onclick = redo(() => { const i = +b.dataset.i; [cur.rotation[i - 1], cur.rotation[i]] = [cur.rotation[i], cur.rotation[i - 1]]; })));
      all(".dr-down").forEach((b) => (b.onclick = redo(() => { const i = +b.dataset.i; [cur.rotation[i + 1], cur.rotation[i]] = [cur.rotation[i], cur.rotation[i + 1]]; })));
      all(".dr-del").forEach((b) => (b.onclick = redo(() => cur.rotation.splice(+b.dataset.i, 1))));
      if ($("#dr-add")) $("#dr-add").onclick = redo(() => { const g = $("#dr-pick").value; if (g) cur.rotation.push(g); });
      $("#du-save").onclick = async () => { sync(); await rpc("div_union_set", { cfg: cur }); toast("연합장부 설정을 저장했어요"); again(); };
      $("#dn-prac").onclick = async () => {
        const seg = await thisWeek();
        ui.rid = await rpc("div_round_save", { rid: null, cfg: { from_at: seg.s, to_at: seg.e, method: "rotation", note: "", practice: true } }); again();
      };
      all("[data-open]").forEach((b) => (b.onclick = () => { ui.rid = b.dataset.open; again(); }));
      if (!ed) lock(box);
    };
    draw();
  }

  // ---------- 길드장부 ----------
  // 맨 위 = 지금 분배: [기간 · 점수 항목] [연합분배금 · 길드내판금 · 외판수익금] [가중치 규칙] → 바로 아래 계산 결과.
  // 연합 확정으로 생긴 초안이 있으면 그것, 없으면 금액을 넣을 때 초안이 저절로 생김. 설정 · 골든멤버 · 운영비 · 지난 차수는 접어 둠.
  async function guildView(box, rpc, again, grp) {
    formCss();
    const W = window.BELLA_WEB;
    const d = await rpc("div_guild_get", { gp: grp });
    const xid = ui.rid || (d.rounds.find((x) => x.status === "draft" && !x.practice) || {}).id || null;
    const gr = xid ? await rpc("div_g_get", { gp: grp, xid }) : null;
    const r = gr ? gr.round : null, c = gr ? gr.calc : null, draft = !r || r.status === "draft", ed = !!d.can_edit;
    if (!r && (!ui.gblank || ui.gblank.grp !== grp)) { const seg = await thisWeek(); ui.gblank = { grp, from_at: seg.s, to_at: seg.e, bosses: [], received: "", gaepan_hand: "", note: "" }; }
    // 수입 칸 셋 (설계 12/17): 연합분배금(연합 확정값이면 못 고침) | 길드내판금(분배 기록 합, 자동) | 외판수익금(계산값, 고칠 수 있음 · 비우면 계산값)
    const recvEd = draft && (!r || r.received_src !== "union");
    const f = r || ui.gblank, sel = f.bosses || [], bosses = d.bosses || [];
    const st = JSON.parse(JSON.stringify(d.settings));
    const draw = (msg) => {
      box.innerHTML = `${r && r.practice && ed ? guide(r.status === "voting" ? 6 : 5) : ""}
      <div class="card"><h2>🏰 ${esc(grp)} 길드장부 · ${r ? `${r.practice ? "연습 차수" : `${esc(r.no || "")} · ${draft ? "이번 분배" : "지난 차수"}`} · ${STATUS[r.status]}${r.status === "voting" ? ` (${APPROVE[r.approve]})` : ""}` : "이번 분배"}${PR(r && r.practice)}
          <span class="muted small">(베타${ed ? "" : " · 보기만"})</span></h2>
        ${ui.rid ? `<p><button id="dv-back">← 이번 분배로</button></p>` : ""}
        <div class="dv-g">
          <label class="dv-k"><span class="dv-n">시작</span><input type="date" id="dp-from" value="${isoDay(f.from_at)}" ${draft ? "" : "disabled"}></label>
          <label class="dv-k"><span class="dv-n">끝(포함)</span><input type="date" id="dp-to" value="${addDay(isoDay(f.to_at), -1)}" ${draft ? "" : "disabled"}></label>
        </div>
        <hr class="dv-hr">
        <h3>점수 항목 <span class="muted small">(보스 · 전투 — 아무것도 안 고르면 기간 안 출석 전부)</span>${draft ? ` <button id="gb-pull" class="small ed-only" title="웹 ⭐ 평점에서 점수가 0이 아닌 보스 · 전투를 체크해요. 받아온 뒤에도 손으로 고칠 수 있어요">⭐ 평점에서 받아오기</button>` : ""}</h3>
        <div class="dv-cb">${bosses.map((b) => scoreCell(b, d.att_score, "gb", sel.includes(b.name), !draft)).join("")}</div>
        <hr class="dv-hr">
        <h3>항목 · 금액</h3>
        <div class="dv-g">
          ${recvEd ? `<label class="dv-k"><span class="dv-n">연합분배금</span><input id="gr-recv" type="number" min="0" step="1" value="${esc(r ? r.received : f.received)}" placeholder="금액"></label>`
            : `<div class="dv-k"><span class="dv-n">연합분배금</span><div class="dv-v"><b>${won(r ? r.received : 0)}</b></div></div>`}
          <div class="dv-k"><span class="dv-n">길드내판금</span><div class="dv-v"><b>${won(r ? r.extra : 0)}</b></div></div>
          <label class="dv-k"><span class="dv-n">외판수익금</span><input id="gr-gaepan" type="number" step="1" value="${esc(r ? (r.gaepan_hand == null ? "" : r.gaepan_hand) : f.gaepan_hand)}" placeholder="${r ? esc(won(r.gaepan)) : "금액"}" ${draft ? "" : "disabled"}></label>
          <label class="dv-k dv-k2"><span class="dv-n">메모</span><input id="gr-note" value="${esc(f.note)}" maxlength="200" ${draft ? "" : "disabled"}></label>
        </div>
      </div>
      <div id="gw-box"></div>
      <div class="card"><h2>${draft ? "계산 결과 (미리 보기)" : "분배 결과"}</h2>
        ${!c ? `<p class="muted small">${ed ? "위에 금액을 넣으면 여기 바로 계산이 나와요." : "진행 중인 분배가 없어요."}</p>` : `
        <p>연합분배금 ${won(c.received)} + 길드내판금 ${won(c.extra)} + 외판수익금 ${won(c.gaepan_hand == null ? c.gaepan : c.gaepan_hand)} = <b>${won(c.base)}</b></p>
        ${(c.deductions || []).map((x) => `<div class="muted">− ${esc(x.name)} ${x.mode === "pct" ? `${num(x.value)}%` : "정액"}: ${won(x.amount)}${x.to_fund ? " (운영비 적립)" : ""}</div>`).join("")}
        <p>분배액: <b>${won(c.distributable)}</b>${Number(c.fee_total) ? ` − 세비 합 ${won(c.fee_total)} = 나눌 돈 <b>${won(Math.max(c.distributable - c.fee_total, 0))}</b>` : ""} · 버리고 남은 양: ${won(c.remainder)}</p>
        ${Number(c.short) > 0 ? `<p style="color:#b91c1c"><b>세비 합이 분배액보다 ${won(c.short)} 많아요 — 확정할 수 없어요.</b> 골든멤버 세비를 줄이거나 금액을 늘리세요.</p>` : ""}
        ${peopleTable((c.rows || []).filter((x) => Number(x.score) > 0 || Number(x.raw) > 0 || Number(x.fee) > 0 || x.missing), { amount: true, rule: c.growth })}
        ${r.status === "voting" ? `<h3>운영진 투표 (${APPROVE[r.approve]}) — 대상 ${gr.votes.voters}명</h3>
          <p>${gr.votes.list.map((x) => `${esc(x.name)}: ${x.yes ? "찬성" : "반대"}`).join(" · ") || `<span class="muted small">아직 없음</span>`}</p>
          ${gr.votes.can_vote ? `<p class="row"><button data-vote="1" class="${gr.votes.my_vote === true ? "primary" : ""}">찬성</button>
            <button data-vote="0" class="${gr.votes.my_vote === false ? "primary" : ""}">반대</button></p>` : ""}` : ""}
        <p class="row">${draft ? `<button id="gr-submit" class="primary">올리기</button>` : ""}
          ${r.status === "voting" ? `<button id="gr-back">초안으로 되돌리기</button>` : ""}
          ${draft || r.status === "voting" || (r.practice && r.status === "confirmed") ? `<button id="gr-cancel">차수 취소</button>` : ""}</p>
        ${draft ? `<p class="muted small ed-only">올리면 분배금이 고정돼요 (그 시점 성장도 · 성장률 · 가중치도). 결정 방식이 '운영진 한 명이 확정'이면 바로 확정, 아니면 운영진 투표가 시작돼요.</p>` : ""}`}
      </div>
      ${r ? missingCard(gr.missing || [], gr.members || [], draft) : ""}
      ${fold("dv-gset", "⚙️ 길드장부 설정 (길드원 공개 · 최종 결정 · 공제)", `
        <div class="dv-r"><span class="dv-l">길드원 공개</span><div class="dv-c">${d.can_open
          ? `<label class="chk"><input type="checkbox" id="dg-open" ${d.member_open ? "checked" : ""}> 켜면 ${esc(grp)} 길드원도 이 장부와 자기 분배금을 봐요</label>`
          : `<span>${d.member_open ? "켬 — 길드원도 봐요" : "끔 — 매니저 · 운영진만 봐요"}</span>
             <span class="muted small">(바꾸는 건 그 길드 매니저${d.open_by_officer ? " · 운영진" : ""})</span>`}</div></div>
        ${d.is_manager ? `<div class="dv-r"><span class="dv-l">공개 스위치</span><div class="dv-c"><label class="chk"><input type="checkbox" id="dg-open-off" ${d.open_by_officer ? "checked" : ""}>
             운영진도 길드원 공개를 켜고 끌 수 있게</label> <span class="muted small">(끄면 매니저만)</span></div></div>` : ""}
        <div class="dv-r"><span class="dv-l">최종 결정</span><div class="dv-c">${Object.entries(APPROVE).map(([k, t]) => `<label class="chk"><input type="radio" name="dg-ap" value="${k}" ${st.approve === k ? "checked" : ""}> ${t}</label>`).join("")}</div></div>
        <hr class="dv-hr">
        <h3>공제 목록 <span class="muted small">(연합분배금 + 길드내판금 + 외판수익금에서 먼저 뗌)</span></h3>
        ${st.deductions.length ? `<div class="dv-dd"><div class="dv-h">이름</div><div class="dv-h">방식</div><div class="dv-h">값</div><div class="dv-h">운영비</div><div class="dv-h"></div>
          ${st.deductions.map((x, i) => `<input class="dd-name" data-i="${i}" value="${esc(x.name)}" maxlength="20" placeholder="이름">
            <select class="dd-mode" data-i="${i}"><option value="pct" ${x.mode === "pct" ? "selected" : ""}>%</option><option value="fixed" ${x.mode === "fixed" ? "selected" : ""}>정액</option></select>
            <input class="dd-val" data-i="${i}" type="number" min="0" step="any" value="${esc(x.value)}">
            <label class="chk"><input type="checkbox" class="dd-fund" data-i="${i}" ${x.to_fund ? "checked" : ""}> 운영비로 적립</label>
            <button class="dd-del" data-i="${i}">−</button>`).join("")}</div>` : `<p class="muted small">공제 없음</p>`}
        <p><button id="dd-add">+ 공제 항목</button></p>
        <label class="chk"><input type="checkbox" id="dg-rem" ${st.remainder_to_fund ? "checked" : ""}> 분배 후 남은 양을 운영비에 넣기</label>
        <p class="row"><button id="dg-save" class="primary">설정 저장</button><span class="muted small">${esc(msg || "")}</span></p>`)}
      ${fold("dv-ggold", `⭐ 골든멤버 (${esc(grp)} 길드장부)`, goldenCard(d.golden || [], d.members || [], grp))}
      ${fold("dv-gfund", `💰 운영비 잔고: ${won(d.fund)}`,
        d.fund_log.length ? `<table>${d.fund_log.map((x) => `<tr><td>${esc((x.at || "").slice(0, 10))}</td><td>${esc(x.reason)}</td><td>${won(x.delta)}</td></tr>`).join("")}</table>` : `<p class="muted small">기록 없음</p>`)}
      ${fold("dv-grounds", `📜 지난 차수 · 연습 (${d.rounds.length})`, `
        <p class="ed-only"><button id="dg-prac">+ 연습 차수</button></p>
        ${d.rounds.length ? `<table><tr><th>기간</th><th>연합분배금</th><th>길드내판금</th><th>외판수익금</th><th>분배액</th><th>상태</th><th></th></tr>
          ${d.rounds.map((x) => `<tr><td>${x.practice ? "" : `<b>${esc(x.no || "")}</b> · `}${esc(span(x.from_at, x.to_at))}${PR(x.practice)}</td><td>${won(x.received)}</td><td>${won(x.extra)}</td><td>${won(x.gaepan || 0)}</td><td>${x.distributable == null ? "" : won(x.distributable)}</td>
            <td>${STATUS[x.status]}</td><td><button data-open="${x.id}">열기</button></td></tr>`).join("")}</table>` : `<p class="muted small">아직 차수가 없어요.</p>`}`)}`;
      const $ = (s) => box.querySelector(s);
      const all = (s) => [...box.querySelectorAll(s)];
      const toast = W.toast;
      bindFold(box);
      ui.gdays = gr && gr.growth_days; ui.attScore = d.att_score;
      ui.gdaysSave = r && draft && ed ? async (p, c) => {
        await rpc("div_g_save", { gp: grp, xid: r.id, cfg: { ...form(), g_prev: p, g_cur: c } }); toast("비교 날짜를 저장했어요"); again(); } : null;
      mountGrowth($("#gw-box"), r && !draft ? c.growth : d.growth, ed && draft,
        async (rule) => { await rpc("div_growth_set", { sc_: grp, rule }); toast("가중치 규칙을 저장했어요"); again(); });
      if (ui.rid) $("#dv-back").onclick = () => { ui.rid = null; again(); };
      // 맨 위 입력
      const form = () => {
        const rv = $("#gr-recv") ? $("#gr-recv").value : null, gh = $("#gr-gaepan").value;
        if (rv && !/^\d+$/.test(rv)) throw new Error("연합분배금은 0 이상 정수");
        if (gh !== "" && !/^-?\d+$/.test(gh)) throw new Error("외판수익금은 정수");
        return { ...readPeriod(box), bosses: all(".gb").filter((y) => y.checked).map((y) => y.value), note: $("#gr-note").value,
                 ...(rv != null ? { received: rv === "" ? 0 : Number(rv) } : {}), gaepan_hand: gh === "" ? null : Number(gh) };   // 외판수익금 비우면 계산값
      };
      if (draft && ed) {
        const keep = async () => {
          const x = form();
          if (r) await rpc("div_g_save", { gp: grp, xid: r.id, cfg: x });
          else if (($("#gr-recv") && $("#gr-recv").value !== "") || $("#gr-gaepan").value !== "") await rpc("div_g_save", { gp: grp, xid: null, cfg: { ...x, practice: false } });   // 금액을 넣으면 초안이 생김
          else ui.gblank = { grp, ...x, received: "", gaepan_hand: "" };
          again();
        };
        ["#dp-from", "#dp-to", "#gr-recv", "#gr-gaepan", "#gr-note"].forEach((s) => $(s) && ($(s).onchange = keep));
        all(".gb").forEach((x) => (x.onchange = keep));
        // ⭐ 평점에서 받아오기 (사용자 12/10): 평점이 0보다 큰 항목만 체크. 비운 칸 = 1점(평점 규칙)이라 체크됨
        if ($("#gb-pull")) $("#gb-pull").onclick = () => {
          const on = (name) => itemScore(ui.attScore, name) > 0;
          const xs = all(".gb");
          xs.forEach((x) => { x.checked = on(x.value); });
          toast(`평점에서 받아왔어요: ${xs.filter((x) => x.checked).length}개 체크 (0점 ${xs.filter((x) => !x.checked).length}개 뺌)`);
          keep();
        };
        if (r) {
          bindMissing(box, rpc, again, "guild", r.id);
          $("#gr-submit").onclick = async () => {
            if (!confirm("올리면 분배금이 고정돼요. 올릴까요?")) return;
            await rpc("div_g_save", { gp: grp, xid: r.id, cfg: form() });
            const s = await rpc("div_g_submit", { gp: grp, xid: r.id });
            if (s === "confirmed") { ui.rid = null; ui.gblank = null; }
            else ui.rid = r.id;                                     // 투표 중인 차수는 계속 보이게
            toast(s === "confirmed" ? "확정했어요" : "투표를 시작했어요"); again();
          };
        }
      }
      all("[data-vote]").forEach((b) => (b.onclick = async () => {
        const s = await rpc("div_vote", { xid: r.id, yes: b.dataset.vote === "1" });
        toast(s === "confirmed" ? "투표했어요 — 기준을 넘어 확정됐어요" : "투표했어요"); again();
      }));
      if ($("#gr-back")) $("#gr-back").onclick = async () => { await rpc("div_g_cancel", { gp: grp, xid: r.id, back_to_draft: true }); again(); };
      if ($("#gr-cancel")) $("#gr-cancel").onclick = async () => {
        if (!confirm("이 길드 차수를 취소할까요?")) return;
        await rpc("div_g_cancel", { gp: grp, xid: r.id, back_to_draft: false }); ui.rid = null; toast("취소했어요"); again();
      };
      // 설정
      const sync = () => {
        st.approve = box.querySelector("[name=dg-ap]:checked")?.value || "leader";
        st.remainder_to_fund = $("#dg-rem").checked;
        all(".dd-name").forEach((x) => (st.deductions[x.dataset.i].name = x.value));
        all(".dd-mode").forEach((x) => (st.deductions[x.dataset.i].mode = x.value));
        all(".dd-val").forEach((x) => (st.deductions[x.dataset.i].value = Number(x.value || 0)));
        all(".dd-fund").forEach((x) => (st.deductions[x.dataset.i].to_fund = x.checked));
      };
      const redo = (fn) => () => { sync(); fn(); draw("바꾼 것이 있어요 — 「설정 저장」을 눌러야 들어가요"); };
      $("#dd-add").onclick = redo(() => st.deductions.push({ name: "", mode: "pct", value: 0, to_fund: true }));
      all(".dd-del").forEach((b) => (b.onclick = redo(() => st.deductions.splice(+b.dataset.i, 1))));
      $("#dg-save").onclick = async () => { sync(); await rpc("div_guild_set", { gp: grp, cfg: st }); toast("저장했어요"); again(); };
      $("#dg-prac").onclick = async () => {
        const seg = await thisWeek();
        ui.rid = await rpc("div_g_save", { gp: grp, xid: null, cfg: { from_at: seg.s, to_at: seg.e, bosses: null, received: 1000, note: "", practice: true } }); again();
      };
      all("[data-open]").forEach((b) => (b.onclick = () => { ui.rid = b.dataset.open; again(); }));
      bindGolden(box, rpc, again, grp);
      const op = $("#dg-open");
      if (op) op.onchange = async () => {
        await rpc("div_guild_open", { gp: grp, on_: op.checked });
        toast(op.checked ? "길드원에게 공개했어요" : "길드원 공개를 껐어요"); again();
      };
      const oo = $("#dg-open-off");
      if (oo) oo.onchange = async () => {
        await rpc("div_guild_open_officer", { gp: grp, on_: oo.checked });
        toast(oo.checked ? "운영진도 공개 스위치를 바꿀 수 있어요" : "공개 스위치는 매니저만 바꿔요"); again();
      };
      if (!ed) lock(box);
    };
    draw();
  }
})();
