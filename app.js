// 버추얼 벨라 가이드페이지 (웹 관리 페이지)
// Supabase 에 직접 연결. 누가 무엇을 볼·고칠 수 있는지는 Supabase 보안 규칙이 정한다.
// 디스코드 ID(19자리)는 자바스크립트 숫자로 받으면 끝자리가 틀어지므로 항상 ::text 로 받아 문자열로 다룬다.
(() => {
  // /공지 쓰기 페이지 (12/16): 봇 버튼 주소 #notice?code=<코드> (· #notice=<코드>) → 로그인 없는 쓰기 페이지 notice-card.html
  if (/^#notice[?=/]/.test(location.hash)) { location.replace("notice-card.html" + location.hash); return; }
  const cfg = window.BOT_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 보스 순서 (보스 목록에서 끌어서 정함, boss_settings.boss_order = 이름 JSON 목록). 목록에 없는 보스는 원래 순서대로 뒤에
  const orderBosses = (list, ord) => {
    let o = []; try { o = JSON.parse(ord || "[]"); } catch {}
    const ix = new Map((Array.isArray(o) ? o : []).map((n, i) => [n, i]));
    return list.map((b, i) => [b, ix.has(b.name) ? ix.get(b.name) : 1e6 + i]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  };
  // 카드 접기 · 펼치기: 모든 카드 오른쪽 위 ▼ / ▶. 제목 줄(첫 칸)만 남기고 접음. 고른 상태는 이 브라우저에 기억 (카드 제목 기준, 숫자는 빼고)
  const foldKey = (card) => {
    const h = card.querySelector("h2, h3");
    return h ? "fold:" + (h.textContent || "").replace(/[\d()]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) : "";
  };
  const foldGet = (k) => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
  const foldSet = (k, v) => { try { v ? localStorage.setItem(k, "1") : localStorage.removeItem(k); } catch {} };
  const foldCards = () => {
    for (const card of document.querySelectorAll("#main .card")) {
      if (card.children.length < 2 || card.querySelector(":scope > .fold-btn")) continue;
      const k = foldKey(card);
      if (!k) continue;
      const b = document.createElement("button");
      b.type = "button"; b.className = "fold-btn";
      const paint = () => { const f = card.classList.contains("folded"); b.textContent = f ? "▶" : "▼"; b.title = f ? "펼치기" : "접기"; };
      b.onclick = (e) => { e.stopPropagation(); card.classList.toggle("folded"); foldSet(k, card.classList.contains("folded")); paint(); };
      card.classList.toggle("folded", foldGet(k));
      card.prepend(b); paint();
    }
  };
  new MutationObserver(() => foldCards()).observe(document.documentElement, { childList: true, subtree: true });
  const WD = "월화수목금토일";
  const state = { me: null, guilds: [], gid: null, owner: false, tab: "bosses" };

  // ---------- 공통 ----------
  function toast(msg, err = false) {
    const t = $("#toast");
    // 바꾼 안내에는 지금 서버 이름을 앞에 (예: '[아래X폭군 연합 디스코드] 트라손 레이드 Off') — 시험 서버와 헷갈리지 않게. 오류 안내는 그대로.
    const g = !err && state.gid && (state.guilds || []).find((x) => x.guild_id === state.gid);
    t.textContent = g && g.name ? `[${g.name}] ${msg}` : msg;
    t.className = "toast" + (err ? " err" : "");
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), err ? 6000 : 2500);
  }
  async function q(promise) {
    const { data, error } = await promise;
    if (error) { toast("오류: " + error.message, true); throw error; }
    return data;
  }
  // 봇과 같은 형식의 한국 시간 문자열: 2026-11-19T21:00:00+09:00
  function kstIso(d) {
    const k = new Date(d.getTime() + 9 * 3600e3);
    return k.toISOString().slice(0, 19) + "+09:00";
  }
  function kstParts(iso) {
    const d = new Date(iso);
    const k = new Date(d.getTime() + 9 * 3600e3);
    return { y: k.getUTCFullYear(), mo: k.getUTCMonth() + 1, d: k.getUTCDate(), h: k.getUTCHours(), mi: k.getUTCMinutes(), wd: (k.getUTCDay() + 6) % 7 };
  }
  const pad = (n) => String(n).padStart(2, "0");
  const fmtDate = (iso) => { const p = kstParts(iso); return `${pad(p.mo)}/${pad(p.d)}(${WD[p.wd]}) ${pad(p.h)}:${pad(p.mi)}`; };

  // ---------- 리젠·일정 (봇의 boss.py 와 같은 규칙) ----------
  function parseDuration(text) {
    const s = text.replace(/\s/g, "");
    if (!s) return null;
    const re = /(\d+(?:\.\d+)?)(일|d|시간|h|분|m)/gi;
    const unit = { "일": 1440, d: 1440, "시간": 60, h: 60, "분": 1, m: 1 };
    let total = 0, pos = 0, m;
    while ((m = re.exec(s))) {
      if (m.index !== pos) return null;
      total += parseFloat(m[1]) * unit[m[2].toLowerCase()];
      pos = re.lastIndex;
    }
    return pos === s.length && total > 0 ? Math.round(total) : null;
  }
  function parseSchedule(text) {
    const t = text.replace(/\s/g, "");
    const re = /(매일|[월화수목금토일](?:요일)?)?(\d{1,2})시(?!간)(?:(\d{1,2})분)?/g;
    const slots = new Map();
    let day = null, marked = false, m;
    while ((m = re.exec(t))) {
      if (m[1]) { marked = true; day = m[1] === "매일" ? null : WD.indexOf(m[1][0]); }
      else if (!marked) continue;
      const h = +m[2], mi = +(m[3] || 0);
      if (h > 24 || mi > 59) return null;
      slots.set(`${day ?? "*"}@${pad(h % 24)}:${pad(mi)}`, [day, h % 24, mi]);
    }
    if (!marked || !slots.size) return null;
    return [...slots.values()].sort((a, b) => ((a[0] ?? -1) - (b[0] ?? -1)) || a[1] - b[1] || a[2] - b[2]);
  }
  const encodeSchedule = (slots) => slots.map(([d, h, m]) => `${d ?? "*"}@${pad(h)}:${pad(m)}`).join(",");
  function decodeSchedule(s) {
    return (s || "").split(",").filter((p) => p.includes("@")).map((p) => {
      const [d, hm] = p.split("@"); const [h, m] = hm.split(":");
      return [d === "*" ? null : +d, +h, +m];
    });
  }
  function fmtSchedule(slots) {
    const t = (h, m) => `${h}시` + (m ? ` ${m}분` : "");
    const daily = slots.filter((s) => s[0] === null).map((s) => t(s[1], s[2]));
    const weekly = slots.filter((s) => s[0] !== null).map((s) => `${WD[s[0]]} ${t(s[1], s[2])}`);
    return [...(daily.length ? ["매일 " + daily.join(", ")] : []), ...weekly].join(", ");
  }
  function fmtDuration(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return h && m ? `${h}시간 ${m}분` : h ? `${h}시간` : `${m}분`;
  }
  const fmtRule = (b) => (b.schedule ? fmtSchedule(decodeSchedule(b.schedule)) : b.respawn_min > 0 ? fmtDuration(b.respawn_min) : "미정");
  function parseRule(text) {
    const t = text.trim();
    const slots = parseSchedule(t);
    if (slots) return { respawn_min: 0, schedule: encodeSchedule(slots) };
    if (["", "미정", "모름", "0"].includes(t)) return { respawn_min: 0, schedule: null };
    const m = parseDuration(t);
    return m ? { respawn_min: m, schedule: null } : null;
  }

  // ---------- 로그인 ----------
  async function start() {
    $("#btn-login").onclick = () => (sessionStorageSafe("want_tab", location.hash.slice(1)), sb.auth.signInWithOAuth({
      provider: "discord", options: { redirectTo: location.origin + location.pathname },
    }));
    const { data } = await sb.auth.getSession();
    // 구글 연결 페이지 [다시 연결] 하다 로그인하러 온 경우: 로그인 끝나면 그 페이지로 돌아가 이어서
    if (data && data.session) {
      let back = null;
      try { back = localStorage.getItem("google_retry"); localStorage.removeItem("google_retry"); } catch (e) {}
      if (back) { location.href = "google.html?retry=" + encodeURIComponent(back); return; }
    }
    sb.auth.onAuthStateChange((_e, session) => { if (!!session !== !!state.me) location.reload(); });
    if (!data.session) { $("#login").hidden = false; return; }
    const u = data.session.user.user_metadata || {};
    state.me = { id: String(u.provider_id || ""), name: u.custom_claims?.global_name || u.full_name || u.name || "나", avatar: u.avatar_url };
    $("#me").innerHTML = `${state.me.avatar ? `<img src="${esc(state.me.avatar)}" alt="">` : ""}<span>${esc(state.me.name)}</span>
      <span class="badge" id="my-role" hidden></span>
      <button class="ghost small" id="btn-logout">로그아웃</button>`;
    $("#btn-logout").onclick = async () => { await sb.auth.signOut(); location.reload(); };

    state.allGuilds = await q(sb.from("web_guilds").select("guild_id::text,name,icon_url,owner_id::text,owner_name,member_count,joined_at,left_at").order("name"));
    // 길드원 확인: 봇이 들어가 있는 서버마다 내가 멤버인지 봇이 디스코드에 물어봄 (1~2초)
    try {
      const rid = await q(sb.rpc("web_member_request"));
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 800));
        if ((await q(sb.rpc("web_member_status", { rid }))) === "done") break;
      }
    } catch (e) { /* 확인 실패해도 지난 확인 기록(7일)으로 진행 */ }
    // 관리자 서버(staff) + 길드원 서버(member). 지금 봇이 들어가 있는 서버만
    state.guilds = await q(sb.rpc("web_my_guilds"));
    for (const g of state.guilds) Object.assign(g, state.allGuilds.find((x) => x.guild_id === g.guild_id) || {});
    if (!state.guilds.length) { $("#noguild").hidden = false; setTimeout(() => location.reload(), 3000); return; }
    const ownerRows = await q(sb.from("web_owners").select("user_id::text"));
    state.botOwner = ownerRows.length > 0;
    $("#tab-servers").hidden = !state.botOwner;
    const sel = $("#guild");
    sel.innerHTML = state.guilds.map((g) => `<option value="${g.guild_id}">${esc(g.name)}</option>`).join("");
    const saved = localStorage.getItem("gid");
    if (saved && state.guilds.some((g) => g.guild_id === saved)) sel.value = saved;
    sel.onchange = () => { localStorage.setItem("gid", sel.value); selectGuild(sel.value); };
    $("#tabs").onclick = (e) => {
      const b = e.target.closest("button[data-tab]"); if (!b) return;
      if (state.tab === "settings" && b.dataset.tab !== "settings" && settingsDirty.size && !confirm("저장 안 한 설정이 있어요. 저장하지 않고 다른 탭으로 갈까요?")) return;
      settingsDirty = new Set();
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x === b));
      state.tab = b.dataset.tab; render();
    };
    // 바로가기(#vbella 등): 로그인하느라 주소 뒤가 지워졌으면 로그인 전에 기억해 둔 탭으로
    const want = (/^#\w+$/.test(location.hash) ? location.hash.slice(1) : "") || sessionStorageSafe("want_tab", undefined, true);
    const tb = want && document.querySelector(`#tabs button[data-tab="${want}"]:not([hidden])`);
    if (tb && TABS[want]) {
      state.tab = want;
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x === tb));
    }
    $("#main").hidden = false;
    selectGuild(sel.value);
  }
  async function selectGuild(gid) {
    state.gid = gid;
    const g = state.guilds.find((x) => x.guild_id === gid);
    document.title = `${g && g.name ? `[${g.name}] ` : ""}버추얼 벨라 가이드페이지`;   // 브라우저 탭에도 지금 서버
    // 길드원(관리자 아님): 보스 현황(읽기) · 내 출석 · 버추얼 벨라 탭만
    state.member = !!g && g.role === "member";
    const divOn = gid === "1549769873440112750";   // 💰 분배 (dividend.js, 브랜치S): 이 서버 한 곳만 · 길드원도 탭은 보임 (볼 수 있는 범위는 DB 함수가 가름)
    const MEMBER_OK = ["bosses", "attendance", "vbella", ...(divOn ? ["dividend"] : [])];
    document.querySelectorAll("#tabs button[data-tab]").forEach((b) => {
      if (b.id === "tab-servers") { b.hidden = !state.botOwner; return; }
      if (b.id === "tab-dividend") { b.hidden = !divOn; return; }
      b.hidden = state.member && !MEMBER_OK.includes(b.dataset.tab);
    });
    if (state.member && !MEMBER_OK.includes(state.tab)) {
      state.tab = "bosses";
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x.dataset.tab === "bosses"));
    }
    state.owner = state.botOwner || (g && g.owner_id === state.me.id);
    // 설정 도우미 '🔗 매칭표 확인' (브랜치6): 관리자일 때만 함수가 있음 → 없으면 메뉴 안 보임
    if (state.member) delete window.bellaMatchSummary; else window.bellaMatchSummary = matchSummary;
    // 우상단에 이 서버에서의 내 역할 표시
    let role = state.botOwner ? "👑 봇 주인" : g && g.owner_id === state.me.id ? "🏰 디스코드 서버 주인" : state.member ? "🙋 길드원" : null;
    if (!role) {
      const mine = await q(sb.from("bot_admins").select("user_id::text").eq("guild_id", gid).eq("user_id", state.me.id));
      role = mine.length ? "🛡️ 관리자" : null;
    }
    const badge = $("#my-role");
    badge.textContent = role || "";
    badge.hidden = !role;
    render();
  }
  async function render() {
    const v = $("#view");
    // 같은 탭을 다시 그릴 때(버튼 누른 뒤)는 보던 자리 그대로: 화면을 비우지 않고, 다 그린 뒤 스크롤을 되돌림 (12/10)
    const same = state.drawnTab === state.tab && state.drawnGid === state.gid && state.drawnMember === state.member, y = window.scrollY;
    if (!same) v.innerHTML = `<div class="card muted">불러오는 중…</div>`;
    else v.style.minHeight = v.offsetHeight + "px";
    try { await (state.member ? MEMBER_TABS : TABS)[state.tab](v); } catch (e) { console.error(e); v.innerHTML = `<div class="card">불러오지 못했어요: ${esc(e.message)}</div>`; }
    v.style.minHeight = "";
    state.drawnTab = state.tab; state.drawnGid = state.gid; state.drawnMember = state.member;
    if (same) window.scrollTo(0, y);
  }
  const G = () => state.gid;
  // sessionStorage 를 못 쓰는 환경에서도 안 깨지게. take=true 면 읽고 지움
  function sessionStorageSafe(key, value, take = false) {
    try {
      if (value !== undefined) { if (value) sessionStorage.setItem(key, value); return value; }
      const v = sessionStorage.getItem(key);
      if (take) sessionStorage.removeItem(key);
      return v || "";
    } catch (e) { return ""; }
  }

  // ---------- 보스 ----------
  // 보스 번들 가운데 보스 현황판 — 어떤 판인지 사용자 확인 중 (12/19), 지금은 빈 자리 (현황판으로 끌어 놓기 = 빼기는 됨)
  // 현황판 카드 그림 (site/img/board/alive · wait/<키>.webp) · 게임 현황판에서 본 레벨 (모르면 이름만)
  const BOARD_IMG = {"거인의 세번째 손": "b01", "고트시스": "b02", "라이라프스": "b03", "모르멘": "b04", "베딕스": "b05", "복수의 메데이아": "b06", "봉인된 브델레스": "b07", "봉인된 아모르포스": "b08", "아라크네": "b09", "아르고스": "b10", "아르키기가스": "b11", "아모르포스": "b12", "알라스토르": "b13", "이오칸토스": "b14", "저주의 메데이아": "b15", "케르베로스": "b16", "크리소파고스": "b17", "키니 러우리": "b18", "키메라": "b19", "트라손": "b20", "트리포크": "b21", "할케오스": "b22"};
  const BOARD_LV = { "저주의 메데이아": 45, "복수의 메데이아": 70, "케르베로스": 75, "키메라": 60, "봉인된 아모르포스": 40, "봉인된 브델레스": 45, "아라크네": 50, "아르고스": 65, "고트시스": 60, "베딕스": 60, "아모르포스": 35, "알라스토르": 55, "크리소파고스": 35, "트라손": 40, "거인의 세번째 손": 70, "이오칸토스": 45, "키니 러우리": 45, "트리포크": 65, "할케오스": 83, "라이라프스": 86, "모르멘": 90, "아르키기가스": 95 };
  async function bundleBoard(el, bosses) {
    let sp = [], mine = [];
    try { [sp, mine] = await Promise.all([q(sb.rpc("web_board", { gid: G() })), q(sb.rpc("web_my_scopes", { gid: G() }))]); } catch {}
    const at = new Map();                                              // 보스 → 시각 줄 (내 서버 · 서버 그룹 먼저)
    for (const r of [...sp].sort((a, b) => ((mine || []).includes(b.scope) ? 1 : 0) - ((mine || []).includes(a.scope) ? 1 : 0)))
      if (!at.has(r.boss)) at.set(r.boss, r);
    const now = Date.now();
    const when = (b) => {
      const r = at.get(b.name);
      if (r && r.alive) return "출현 중";
      if (decodeSchedule(b.schedule).length) return `${fmtRule(b)} 출현`;
      if (!r || !r.at) return "-";
      const m = Math.round((Date.parse(r.at) - now) / 6e4);
      return m <= 0 ? "출현 가능" : m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분 후 출현` : `${m}분 후 출현`;
    };
    el.innerHTML = `<div class="bb-grid">${bosses.map((b) => {
      const alive = !!(at.get(b.name) && at.get(b.name).alive), k = BOARD_IMG[b.name], lv = BOARD_LV[b.name];
      const nm = `${lv ? `Lv.${lv} ` : ""}${b.name}`;
      return k   // 게임 현황판 카드 그림 (12/19, 출현 중 · 대기 두 벌). 그림 없는 보스는 CSS 카드
        ? `<div class="bb-card bb-pic${alive ? " bb-alive" : ""}" data-boss="${esc(b.name)}">
            <img src="img/board/${alive ? "alive" : "wait"}/${k}.webp" alt="" loading="lazy" draggable="false">
            <div class="bb-cname">${esc(nm)}</div><div class="bb-ctime">${esc(when(b))}</div></div>`
        : `<div class="bb-card${alive ? " bb-alive" : ""}" data-boss="${esc(b.name)}">
            <div class="bb-cname">${esc(nm)}</div><div class="bb-ctime">${esc(when(b))}</div></div>`;
    }).join("")}</div>`;
  }
  async function bossesTab(v) {
    const rows = await q(sb.from("bosses").select("name,respawn_min,aliases,hidden_until,schedule,display,wait_first,kind,alert_offsets,raid_on,turn_exempt").eq("guild_id", G()).order("respawn_min").order("name"));
    const now = kstIso(new Date());
    // 알림 칸이 비면 구분(인터보스 = kind inter · 서버보스 = kind main) 기본값을 씀 → 그 값을 흐린 글씨로 보여 줌 (설정 탭 '보스 알림'과 같은 기본값)
    const st = ((await sb.from("boss_settings").select("alert_offsets,alert_inter,boss_order").eq("guild_id", G())).data || [])[0] || {};
    rows.splice(0, rows.length, ...orderBosses(rows, st.boss_order));   // 관리자가 끌어서 정한 순서 (웹에서만)
    const fmtOffs = (v) => v === "" ? "없음" : v.split(",").join(", ");
    const defOffs = { main: fmtOffs(st.alert_offsets ?? "5,1"), inter: fmtOffs(st.alert_inter ?? "20,10") };
    const offsPh = (kind) => `기본 ${defOffs[kind === "inter" ? "inter" : "main"]}`;
    v.innerHTML = `
      <div class="card">
        <h2>보스 목록 (${rows.length})</h2>
        <p class="muted small">리젠: <code>8시간</code> <code>1시간 30분</code> <code>미정</code> · 요일·시각 보스: <code>화 21시</code> <code>매일 0시, 12시, 18시</code>.
          표시 이름은 메시지에 보일 이름, 별명은 <code>/컷</code>·음성·스크린샷 인식용(쉼표로 구분).</p>
        <div class="table-wrap"><table>
          <thead><tr><th title="왼쪽 ⠿ 를 끌어서 순서를 바꿔요 (평점 칸도 같은 순서)"></th><th>보스</th><th title="서버보스: 서버마다 따로 나와요 (본토 보스 · 봉인된 브델레스). 인터보스: 서버 그룹에 한 마리 (인터 타르타로스 보스).">구분</th><th>표시 이름</th><th>리젠 / 일정</th><th title="비우면 구분 값 (설정의 인터보스 · 서버보스)">알림 (분 전)</th><th>별명</th><th title="Off: 디스코드 레이드 모집 글 · 앱 참여(출석) 칩이 안 떠요. 컷 · 현황판 · 다음 출현은 그대로. 이미 열린 레이드는 그대로예요.">레이드</th><th>상태</th><th></th></tr></thead>
          <tbody>${rows.map((b) => {
            const waiting = !!b.wait_first, hidden = !waiting && b.hidden_until && b.hidden_until > now;
            return `<tr data-name="${esc(b.name)}" class="${hidden || waiting ? "hidden-boss" : ""}">
              <td class="drag" title="끌어서 순서 바꾸기">⠿</td>
              <td><b>${esc(b.name)}</b></td>
              <td><select name="kind" class="kind-sel"><option value="main" ${b.kind === "inter" ? "" : "selected"}>서버보스</option><option value="inter" ${b.kind === "inter" ? "selected" : ""}>인터보스</option></select></td>
              <td><input name="display" value="${esc(b.display || "")}" placeholder="${esc(b.name)}"></td>
              <td><input name="rule" value="${esc(fmtRule(b))}"></td>
              <td><input name="offs" class="offs" value="${esc(b.alert_offsets == null ? "" : b.alert_offsets === "" ? "없음" : b.alert_offsets.split(",").join(", "))}" placeholder="${esc(offsPh(b.kind))}"></td>
              <td><input name="aliases" value="${esc((b.aliases || "").split(",").filter(Boolean).join(", "))}"></td>
              <td><button data-act="raid" data-on="${b.raid_on === 0 ? 0 : 1}" class="${b.raid_on === 0 ? "ghost" : "primary"}" title="누르면 바로 바뀌어요">${b.raid_on === 0 ? "Off" : "On"}</button></td>
              <td>${waiting ? `<span class="badge off" title="첫 컷이 들어오면 자동으로 켜져요">첫 컷 대기</span>` : hidden ? `<span class="badge off">제외 ~${fmtDate(b.hidden_until)}</span>` : `<span class="badge">활성</span>`}${b.turn_exempt ? ` <span class="badge" title="레이드 순번에서 이번 차례가 아닌 길드 채널에는 이 보스 레이드 글이 안 올라가요. 순번이 없으면 아무 일 없어요">순번 기준 제외</span>` : ""}</td>
              <td class="row">
                <button data-act="save" class="primary">저장</button>
                ${waiting ? `<button data-act="unhide">대기 해제</button>` : hidden ? `<button data-act="unhide">제외 해제</button>`
                  : `<button data-act="wait" title="아직 못 잡는 보스: 첫 컷 전까지 알림·시간표에서 빠져요">첫 컷 대기</button>`}
                <button data-act="turn" data-on="${b.turn_exempt ? 1 : 0}" class="${b.turn_exempt ? "primary" : ""}" title="켜면 레이드 순번에서 이번 차례가 아닌 길드 채널에는 이 보스 레이드 글이 안 올라가요. 순번이 없으면 아무 일 없어요. 알림 · 시간표는 그대로예요">${b.turn_exempt ? "순번 기준 제외 끄기" : "순번 기준 제외"}</button>
                <button data-act="delete" class="danger ghost">삭제</button>
              </td></tr>`;
          }).join("")}</tbody></table></div>
      </div>
      <div class="card" id="bb-card"></div>
      <div class="card">
        <h2>보스 추가</h2>
        <div class="grid">
          <label class="field">이름<input id="nb-name" placeholder="예: 트라손"></label>
          <label class="field">리젠 / 일정<input id="nb-rule" placeholder="8시간 · 미정 · 화 21시"></label>
          <label class="field">표시 이름 (선택)<input id="nb-display" placeholder="🔥 트라손 [고대신전]"></label>
          <label class="field">별명 (선택)<input id="nb-aliases" placeholder="트라, 트라숀"></label>
        </div>
        <p><button class="primary" id="nb-add">추가</button></p>
      </div>`;
    // 보스 번들 (12/19): 워페어 목록 · 보스 현황판 · 파머스 목록 — boss-bundle.js
    if (window.BellaBossBundle) BellaBossBundle.mount($("#bb-card"), { sb, q, G, toast, esc, FARM_DEFAULT, bosses: rows, board: bundleBoard })
      .catch((e) => { console.error(e); $("#bb-card") && ($("#bb-card").innerHTML = `<h2>보스 번들</h2><p class="muted">불러오지 못했어요: ${esc(e.message)}</p>`); });
    else $("#bb-card").remove();
    const aliasList = (t) => t.split(/[,/、]/).map((x) => x.trim()).filter(Boolean).join(",");
    // 보스 순서: ⠿ 를 끌어서 바꾸면 바로 저장 (길드 하나에 한 벌, boss_settings.boss_order)
    if (window.Sortable) Sortable.create(v.querySelector("tbody"), {
      handle: ".drag", animation: 150, delay: 150, delayOnTouchOnly: true, forceFallback: true,
      onEnd: async (e) => {
        if (e.oldIndex === e.newIndex) return;
        const order = [...v.querySelectorAll("tbody tr[data-name]")].map((tr) => tr.dataset.name);
        try { await q(sb.from("boss_settings").upsert({ guild_id: G(), boss_order: JSON.stringify(order) }, { onConflict: "guild_id" })); toast("보스 순서를 저장했어요"); }
        catch (err) { toast(`순서 저장 실패: ${err.message}`, true); }
      },
    });
    v.querySelector("tbody").onclick = async (e) => {
      const btn = e.target.closest("button[data-act]"); if (!btn) return;
      const tr = btn.closest("tr"), name = tr.dataset.name;
      const where = (qq) => qq.eq("guild_id", G()).eq("name", name);
      if (btn.dataset.act === "save") {
        const rule = parseRule(tr.querySelector("[name=rule]").value);
        if (!rule) return toast("리젠/일정을 못 알아들었어요. 예: 8시간 · 미정 · 화 21시", true);
        const ot = tr.querySelector("[name=offs]").value.trim();
        const offsets = !ot ? null : /^(없음|끄기|0)$/.test(ot) ? "" : parseMins(ot).join(",");
        if (ot && offsets === "" && !/^(없음|끄기|0)$/.test(ot)) return toast("알림 시간을 못 알아들었어요. 예: 20, 10 (분 전)", true);
        await q(where(sb.from("bosses").update({
          ...rule, kind: tr.querySelector("[name=kind]").value, alert_offsets: offsets, display: tr.querySelector("[name=display]").value.trim() || null,
          aliases: aliasList(tr.querySelector("[name=aliases]").value),
        })));
        toast(`${name} 저장했어요`);
      } else if (btn.dataset.act === "raid") {   // 레이드 On/Off: 누르는 즉시 저장 (이미 열린 레이드는 그대로, 이후 여는 것만 막음 — 봇)
        const on = btn.dataset.on === "1" ? 0 : 1;
        await q(where(sb.from("bosses").update({ raid_on: on })));
        toast(on ? `${name} 레이드 On` : `${name} 레이드 Off — 모집 글 · 참여 칩이 안 떠요 (컷은 그대로)`); render();
      } else if (btn.dataset.act === "turn") {   // 순번 기준 제외 (12/10): [30일 제외] 대신. 이미 걸린 30일 제외는 [제외 해제]로만
        const on = btn.dataset.on === "1" ? 0 : 1;
        await q(where(sb.from("bosses").update({ turn_exempt: on })));
        toast(on ? `${name} 순번 기준 제외 — 이번 차례가 아닌 길드 채널에는 레이드 글이 안 올라가요` : `${name} 순번 기준 제외 끔`); render();
      } else if (btn.dataset.act === "unhide") {
        await q(where(sb.from("bosses").update({ hidden_until: null, wait_first: 0 })));
        toast(`${name} 다시 켰어요`); render();
      } else if (btn.dataset.act === "wait") {
        await q(where(sb.from("bosses").update({ hidden_until: "9999-12-31T00:00:00+09:00", wait_first: 1 })));
        toast(`${name} 첫 컷 대기 — 첫 컷이 들어오면 자동으로 켜져요`); render();
      } else if (btn.dataset.act === "delete") {
        if (!confirm(`${name}을(를) 완전히 삭제할까요? (컷 기록은 남아요)`)) return;
        await q(where(sb.from("bosses").delete()));
        toast(`${name} 삭제했어요`); render();
      }
    };
    v.querySelector("tbody").onchange = async (e) => {   // 구분은 고르는 즉시 저장
      const sel = e.target.closest("select.kind-sel"); if (!sel) return;
      const name = sel.closest("tr").dataset.name;
      await q(sb.from("bosses").update({ kind: sel.value }).eq("guild_id", G()).eq("name", name));
      const offs = sel.closest("tr").querySelector("[name=offs]");
      if (offs) offs.placeholder = offsPh(sel.value);              // 구분이 바뀌면 기본 알림 글씨도 바꿈
      toast(`${name} → ${sel.value === "inter" ? "인터보스" : "서버보스"}`);
    };
    $("#nb-add").onclick = async () => {
      const name = $("#nb-name").value.trim();
      const rule = parseRule($("#nb-rule").value);
      if (!name || !rule) return toast("이름과 리젠/일정을 넣어 주세요", true);
      await q(sb.from("bosses").insert({ guild_id: G(), name, ...rule, display: $("#nb-display").value.trim() || null, aliases: aliasList($("#nb-aliases").value) }));
      toast(`${name} 추가했어요`); render();
    };
  }

  // ---------- 알림 시간 칩 (분 전 목록 편집) ----------
  const fmtMin = (m) => (m % 60 === 0 ? `${m / 60}시간 전` : `${m}분 전`);
  const parseMins = (t) => [...new Set((String(t || "").match(/\d+/g) || []).map(Number).filter((n) => n > 0 && n <= 1440))].sort((a, b) => b - a);
  function chipEdit(id, csv) {
    return `<div class="chip-edit" id="${id}" data-v="${esc(csv)}"><span class="chip-list"></span>
      <span class="chip-add"><input type="number" min="1" max="1440" inputmode="numeric" placeholder="분" aria-label="몇 분 전"><button type="button">＋ 추가</button></span></div>`;
  }
  function chipInit(el) {
    el._list = parseMins(el.dataset.v);
    const draw = () => {
      el.querySelector(".chip-list").innerHTML = el._list.map((m) => `<span class="chip-x">${fmtMin(m)}<button type="button" data-m="${m}" aria-label="${fmtMin(m)} 삭제">×</button></span>`).join("") || `<span class="muted small">없음</span>`;
    };
    el.onclick = (e) => {
      const b = e.target.closest("button[data-m]");
      if (b) { el._list = el._list.filter((m) => m !== +b.dataset.m); draw(); }
      else if (e.target.closest(".chip-add button")) add();
    };
    const inp = el.querySelector("input");
    const add = () => { const n = parseMins(inp.value)[0]; if (!n) return; el._list = parseMins([...el._list, n].join(",")); inp.value = ""; draw(); };
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    draw();
  }

  // ---------- 설정 ----------
  // 카드마다 저장 버튼 (그 카드 값만 저장). 고친 카드는 '바꾼 것 있음', 저장 안 한 채 탭 이동 · 페이지 닫기면 한 번 물음
  const NICK_RULES = ["{길드}/{닉}", "{닉}/{길드}", "[{길드}]{닉}", "({길드}){닉}", "{길드}*{닉}", "{길드} {닉}"];
  const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nickRuleRe = (rule, tags) => {
    if (!rule || !rule.includes("{닉}")) return null;
    const alt = tags.length ? tags.map(reEsc).join("|") : "[^\\s]+?";
    const body = rule.split(/(\{길드\}|\{닉\})/).map((x) => x === "{길드}" ? `(?:${alt})` : x === "{닉}" ? "(.+?)" : reEsc(x).replace(/ /g, "\\s*")).join("");
    try { return new RegExp(`^\\s*${body}\\s*$`); } catch { return null; }
  };
  let settingsDirty = new Set();
  window.addEventListener("beforeunload", (e) => { if (settingsDirty.size && state.tab === "settings") { e.preventDefault(); e.returnValue = ""; } });
  async function settingsTab(v) {
    settingsDirty = new Set();
    const [rows, chans] = await Promise.all([
      q(sb.from("boss_settings").select("alert_channel_id::text,raid_channel_id::text,board_channel_id::text,shot_channel_id::text,voice_channel_id::text,alert_offsets,alert_inter,alert_spawn,overdue_alert,raid_minutes,greet_channels,game,home_srv,home_srv_name,nick_rule,nick_tags,virtual_bella,vb_member_white,vb_member_note,vb_member_board,vb_member_download,vb_member_rally,raid_rule,bella_open,bella_close,cp_start,cp_days,ms_days,att_from").eq("guild_id", G())),
      q(sb.from("web_channels").select("channel_id::text,name,kind,position,bot_ok").eq("guild_id", G()).order("position")),
    ]);
    const s = rows[0] || {};
    const text = chans.filter((c) => c.kind === "text"), voice = chans.filter((c) => c.kind === "voice");
    const opts = (list, cur) => `<option value="">— 지정 안 함 —</option>` + list.map((c) => `<option value="${c.channel_id}" ${c.channel_id === cur ? "selected" : ""}>${c.kind === "voice" ? "🔊" : "#"} ${esc(c.name)}${c.bot_ok === 0 ? " ⚠️ 봇 권한 없음" : ""}</option>`).join("");
    const greet = s.greet_channels == null ? "all" : s.greet_channels === "" ? "off" : "pick";
    const greetSet = new Set((s.greet_channels || "").split(",").filter(Boolean));
    const GAMES = [["zeus", "제우스: 오만의 신"], ["odin", "오딘 (준비 중)"], ["sol", "솔: 인첸트 (준비 중)"],
      ["archeage", "아키에이지 크로니클 (준비 중)"], ["chrono", "크로노 오디세이 (준비 중)"], ["etc", "기타"]];
    const rule = s.nick_rule || "";
    const saveBtn = (k) => `<p class="card-save"><span class="muted small dirty-note"></span><button class="primary" data-save="${k}">저장</button></p>`;
    v.innerHTML = `
      <div class="card" data-card="game">
        <h2>🎮 게임</h2>
        <p class="muted small">제우스 전용 기능(일요일 길드전 · 기본 보스 목록 · 현황판 인식)은 게임을 제우스로 고른 디스코드 서버에서만 켜져요. 준비 중인 게임은 지원되면 자동으로 켜져요.</p>
        <select id="s-game"><option value="">— 미설정 —</option>${GAMES.map(([c, n]) => `<option value="${c}" ${s.game === c ? "selected" : ""}>${n}</option>`).join("")}</select>
        ${saveBtn("game")}
      </div>
      <div class="card" data-card="srv">
        <h2>🌐 연합 설정</h2>
        <h3>시즌 서버 설정</h3>
        <p class="muted small">연합 길드마다 이번 시즌 서버를 꼬리표로 넣어요 (예: 포세1). 서버보스는 그 서버 것만, 인터보스는 같은 서버 그룹 것을 봐요. 버추얼 벨라 앱이 깨진 서버 꼬리표를 맞출 때도 이 서버들을 써요. 디스코드 관리판의 시즌 서버 설정과 같은 값이에요.</p>
        <div id="union-box"><p class="muted small">불러오는 중…</p></div>
        <hr class="sec-hr">
        <h3>닉네임 규칙</h3>
        <p class="muted small">봇이 디스코드 닉에서 길드 · 게임 닉을 찾을 때 써요.</p>
        <label class="field">디스코드 닉네임 규칙 <span class="muted small">{길드} = 길드 꼬리표 · {닉} = 게임 닉</span>
          <div class="row"><select id="s-nrule-pick"><option value="">— 고르기 —</option>${NICK_RULES.map((r) => `<option ${r === rule ? "selected" : ""}>${esc(r)}</option>`).join("")}<option value="custom" ${rule && !NICK_RULES.includes(rule) ? "selected" : ""}>직접 적기</option></select>
            <input id="s-nrule" maxlength="40" placeholder="{길드}/{닉}" value="${esc(rule)}" style="flex:1"></div></label>
        <label class="field">길드 꼬리표(키워드) <span class="muted small">쉼표로 · 연합이면 여러 개 · 여기 넣은 길드가 위 시즌 서버 설정에 줄로 생겨요 (빼면 줄만 숨김, 기록은 그대로)</span><input id="s-ntags" maxlength="80" placeholder="아래, 폭군" value="${esc(s.nick_tags || "")}"></label>
        <label class="field">넣어 보기 <span class="muted small">디스코드 닉을 적으면 봇이 읽을 게임 닉이 보여요 (저장 안 됨)</span><input id="s-ntest" placeholder="아래/머리아래들킴"></label>
        <p class="muted small" id="s-nprev"></p>
        ${saveBtn("srv")}
      </div>
      <div class="card" data-card="rule">
        <h2>출석 규칙</h2>
        <p class="muted small">요일·시각 보스(케르베로스 · 메데이아 등 정해진 시각에 나오는 보스)를 어떻게 출석으로 칠지 정해요. 리젠 보스는 두 규칙 모두 컷이 들어오면 레이드 등록이 열려요.</p>
        <label><input type="radio" name="rule" value="bella" ${(s.raid_rule || "bella") === "bella" ? "checked" : ""}> <b>벨라 룰</b> (기본) — 출현 n분 전에 레이드 등록이 자동으로 열리고, 출현 m분 뒤 닫혀요. 요일·시각 보스는 컷을 받지 않아요.</label><br>
        <label><input type="radio" name="rule" value="cut" ${s.raid_rule === "cut" ? "checked" : ""}> <b>컷 룰</b> — 요일·시각 보스도 컷이 들어와야 레이드 등록이 열려요 (컷 후 아래 '참여 받는 시간' 동안).</label>
        <div class="grid" style="margin-top:8px">
          <label class="field">벨라 룰: 출현 몇 분 전에 열기<input id="s-bopen" type="number" min="1" max="120" value="${s.bella_open ?? 10}"></label>
          <label class="field">벨라 룰: 출현 몇 분 뒤 닫기<input id="s-bclose" type="number" min="1" max="120" value="${s.bella_close ?? 5}"></label>
        </div>
        ${saveBtn("rule")}
      </div>
      <div class="card" data-card="cp">
        <h2>📍 출석 구간 (체크포인트)</h2>
        <p class="muted small">기록은 지우지 않고 출석 순위를 구간으로 나눠 봐요. 시작일부터 N일마다(그날 0시) 자동으로 나뉘고, 디스코드 관리판 [📍 체크포인트]로 지금 시각을 수동으로 더 찍을 수 있어요. 시작일을 비우면 자동 주기는 꺼져요.</p>
        <div class="grid">
          <label class="field">자동 주기 시작일<input id="s-cpstart" type="date" value="${esc(s.cp_start || "")}"></label>
          <label class="field">며칠마다<input id="s-cpdays" type="number" min="1" max="366" value="${s.cp_days || 14}"></label>
          <label class="field">📍 마일스톤 알림: 구간을 며칠마다 (0 = 끔)<input id="s-msdays" type="number" min="0" max="366" value="${s.ms_days || 0}"></label>
          ${state.botOwner ? `<label class="field">🗄️ 보관 기준일 (봇 주인만 · 그날 0시 이전 기록은 숨김)<input id="s-attfrom" type="date" value="${esc((s.att_from || "").slice(0, 10))}"></label>` : ""}
        </div>
        <p class="muted small">마일스톤: 구간 시작부터 N일마다, 그리고 구간이 끝날 때 디스코드 알림 채널에 그때까지의 출석 순위(출석 보기 기준 · 전체 같이)를 올려요.
          ${s.att_from ? `<br>🗄️ ${esc(s.att_from.slice(5, 10).replace("-", "/"))} 0시 이전 기록은 보관 중이에요 — 출석 순위 · 기록 · 구간 · 구글 시트 · 디스코드 어디에도 안 보이고, 지우진 않았어요.` : ""}</p>
        ${saveBtn("cp")}
      </div>
      <div class="card" data-card="alert">
        <h2>🔔 보스 알림</h2>
        <p class="muted small">출현 몇 분 전에 알릴지. 보스마다 인터보스 · 서버보스는 보스 탭 구분에서 골라요.</p>
        <div class="alert-line"><b>인터보스</b>${chipEdit("s-inter", s.alert_inter ?? "20,10")}</div>
        <div class="alert-line"><b>서버보스</b>${chipEdit("s-main", s.alert_offsets ?? "5,1")}</div>
        <label class="switch"><input type="checkbox" id="s-spawn" ${(s.alert_spawn ?? 1) ? "checked" : ""}><span class="knob"></span> 출현 시각에도 알림</label>
        <label class="switch"><input type="checkbox" id="s-overdue" ${(s.overdue_alert ?? 1) ? "checked" : ""}><span class="knob"></span> 컷이 30분 넘게 안 올라온 보스 글</label>
        ${saveBtn("alert")}
      </div>
      <div class="card" data-card="join">
        <h2>🤝 참여</h2>
        <label class="field narrow">컷 후 참여 받는 시간 (분)<input id="s-raid" type="number" min="1" max="120" value="${s.raid_minutes ?? 5}"></label>
        ${saveBtn("join")}
      </div>
      <div class="card" data-card="chan">
        <h2>채널</h2>
        <p class="muted small">채널을 바꾼 뒤에는 디스코드 관리판 [🔄 새로고침]을 눌러 주세요. 시간표는 1분 안에 새 채널로 옮겨져요.</p>
        <div class="grid">
          <label class="field">🔔 알림<select id="c-alert">${opts(text, s.alert_channel_id)}</select></label>
          <label class="field">⚔️ 레이드·레기온 모집<select id="c-raid">${opts(text, s.raid_channel_id)}</select></label>
          <label class="field">📋 시간표<select id="c-board">${opts(text, s.board_channel_id)}</select></label>
          <label class="field">📸 스크린샷<select id="c-shot">${opts(text, s.shot_channel_id)}</select></label>
          <label class="field">🔊 상주·집결·TTS<select id="c-voice">${opts(voice, s.voice_channel_id)}</select></label>
        </div>
        ${saveBtn("chan")}
      </div>
      <div class="card" data-card="greet">
        <h2>입장 인사</h2>
        <div class="row">
          <label><input type="radio" name="greet" value="all" ${greet === "all" ? "checked" : ""}> 모든 음성 채널</label>
          <label><input type="radio" name="greet" value="pick" ${greet === "pick" ? "checked" : ""}> 고른 채널만</label>
          <label><input type="radio" name="greet" value="off" ${greet === "off" ? "checked" : ""}> 끄기</label>
        </div>
        <div class="chips" style="margin-top:10px">${voice.map((c) => `<label><input type="checkbox" class="g-ch" value="${c.channel_id}" ${greetSet.has(c.channel_id) ? "checked" : ""}> ${esc(c.name)}${c.bot_ok === 0 ? " ⚠️" : ""}</label>`).join("") || `<span class="muted small">음성 채널 정보가 아직 없어요</span>`}</div>
        ${saveBtn("greet")}
      </div>
      <div class="card" id="m-card"><h2>📣 알림 멘션</h2><p class="muted small">불러오는 중…</p></div>
      <div class="card" id="g-card"><h2>📊 구글 시트</h2><p class="muted small">불러오는 중…</p></div>
      <div class="card" id="fb-card"><h2>⭐ 관리판 보드</h2><p class="muted small">불러오는 중…</p></div>`;
    mentionCard();
    sheetCard();
    favBoardCard($("#fb-card"));
    v.querySelectorAll(".chip-edit").forEach(chipInit);
    // 닉네임 규칙: 고르면 칸에 채움 · 넣어 보기 미리보기
    const tagsOf = () => ($("#s-ntags").value || "").split(/[,、]/).map((x) => x.trim()).filter(Boolean);
    const preview = () => {
      const r = $("#s-nrule").value.trim(), tags = tagsOf(), t = $("#s-ntest").value.trim();
      const re = nickRuleRe(r, tags), out = $("#s-nprev");
      if (!r) { out.textContent = "규칙을 비우면 봇이 지금처럼 여러 사람 닉에서 꼬리표를 짐작해요."; return; }
      if (!re) { out.textContent = "⚠️ 규칙에 {닉} 이 있어야 해요."; return; }
      const ex = r.replace("{길드}", tags[0] || "아래").replace("{닉}", "머리아래들킴");
      if (!t) { out.textContent = `예: ${ex} → 머리아래들킴`; return; }
      const m = t.match(re);
      out.textContent = m ? `${t} → ${m[1].trim()}` : `${t} → 규칙과 안 맞아요 (봇이 지금처럼 짐작해요)`;
    };
    $("#s-nrule-pick").onchange = (e) => { if (e.target.value && e.target.value !== "custom") $("#s-nrule").value = e.target.value; preview(); };
    ["#s-nrule", "#s-ntags", "#s-ntest"].forEach((id) => ($(id).oninput = preview));
    preview();
    // 고친 카드 표시
    const mark = (card, on) => {
      const k = card.dataset.card; if (!k) return;
      if (on) settingsDirty.add(k); else settingsDirty.delete(k);
      const n = card.querySelector(".dirty-note"); if (n) n.textContent = on ? "바꾼 것 있음 — 저장해야 들어가요" : "";
    };
    v.querySelectorAll(".card[data-card]").forEach((card) => {
      const on = (e) => { if (e.target.id !== "s-ntest") mark(card, true); };
      card.addEventListener("input", on); card.addEventListener("change", on);
      card.addEventListener("click", (e) => { if (e.target.closest(".chip-edit button")) mark(card, true); });
    });
    const csv = (id) => $(id)._list.join(",");
    const val = (id) => $(id).value || null;
    const SAVE = {
      game: () => ({ game: $("#s-game").value || null }),
      srv: () => {
        const r = $("#s-nrule").value.trim();
        if (r && !nickRuleRe(r, tagsOf())) throw new Error("닉네임 규칙에 {닉} 이 있어야 해요. 예: {길드}/{닉}");
        return { nick_rule: r || null, nick_tags: tagsOf().join(",") || null };   // home_srv 는 안 씀 (시즌 서버 설정 guild_servers, 12/09) — 값은 지우지 않고 둠
      },
      rule: () => ({ raid_rule: v.querySelector("input[name=rule]:checked").value,
        bella_open: Math.min(120, Math.max(1, +$("#s-bopen").value || 10)), bella_close: Math.min(120, Math.max(1, +$("#s-bclose").value || 5)) }),
      cp: () => ({ cp_start: $("#s-cpstart").value || null, cp_days: $("#s-cpstart").value ? Math.min(366, Math.max(1, +$("#s-cpdays").value || 14)) : 0,
        ms_days: Math.min(366, Math.max(0, +$("#s-msdays").value || 0)),
        ...($("#s-attfrom") ? { att_from: $("#s-attfrom").value ? `${$("#s-attfrom").value}T00:00:00+09:00` : null } : {}) }),   // 보관 기준일은 봇 주인만 칸이 있음
      alert: () => ({ alert_inter: csv("#s-inter"), alert_offsets: csv("#s-main"), alert_spawn: $("#s-spawn").checked ? 1 : 0, overdue_alert: $("#s-overdue").checked ? 1 : 0 }),
      join: () => ({ raid_minutes: Math.max(1, +$("#s-raid").value || 5) }),
      chan: () => ({ alert_channel_id: val("#c-alert"), raid_channel_id: val("#c-raid"), board_channel_id: val("#c-board"), shot_channel_id: val("#c-shot"), voice_channel_id: val("#c-voice") }),
      greet: () => {
        const mode = v.querySelector("input[name=greet]:checked").value;
        const picked = [...v.querySelectorAll(".g-ch:checked")].map((x) => x.value);
        return { greet_channels: mode === "all" ? null : mode === "off" ? "" : picked.join(",") };
      },
    };
    v.querySelectorAll("button[data-save]").forEach((b) => (b.onclick = async () => {
      const k = b.dataset.save, card = b.closest(".card");
      let patch; try { patch = SAVE[k](); } catch (e) { toast(e.message, true); return; }
      await q(sb.from("boss_settings").upsert({ guild_id: G(), ...patch }, { onConflict: "guild_id" }));
      mark(card, false);
      toast(`${card.querySelector("h2").textContent.trim()} 저장했어요`);
      if (k === "srv") unionBox($("#union-box"), text).catch(() => {});   // 길드 꼬리표(키워드) = 시즌 서버 설정 길드 줄 → 바로 다시 그림
    }));
    unionBox($("#union-box"), text).catch(() => { const b = $("#union-box"); if (b) b.innerHTML = `<p class="muted small">연합 설정을 불러오지 못했어요.</p>`; });
  }

  // ---------- 🌐 연합 설정: 연합 길드 → 서버 · 서버 N개 · 서버별 채널 · 레이드 순번 (서버 규칙 12/09, docs/서버-규칙-표-약속.md) ----------
  // 표는 직접 못 봄 → web_union · web_game_servers · web_server_channels · web_raid_turns (읽기), web_guild_server_save · web_server_channel_set ·
  //   web_raid_turn_save · web_raid_turn_now · web_guild_server_confirm (쓰기). 확정은 봇 주인 · 마스터만 (state.botOwner).
  // 화면 글자: 서버 · 서버 그룹 · 길드 · 레이드 순번(순서 · 시작 시점 · 간격(일)) — 사용자 · 공식 말만.
  // 서버별 채널 · 레이드 순번 칸: 사용자 확인 중 (총괄 12/09 '멈춤', 채널이 길드마다로 바뀔 수 있음) → site/union-ch-turn.js 로 따로 뗌.
  //   index.html 에 그 파일을 안 넣으면 칸이 안 보이고 함수도 안 부름. SQL 표 · 함수는 그대로
  const localToKst = (v) => (v ? `${v}:00+09:00` : null);                       // <input type=datetime-local> 값 (한국 시간으로 봄)
  const kstToLocal = (iso) => { if (!iso) return ""; const p = kstParts(iso); return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`; };
  async function unionBox(box, textChans) {
    if (!box) return;
    const gid = G();
    const CT = window.bellaChTurn;   // 서버별 채널 · 레이드 순번 칸 (union-ch-turn.js, 따로 뗌 — 파일을 안 불러오면 칸이 없음)
    const [servers, un, chans, turns] = await Promise.all([
      q(sb.rpc("web_game_servers")), q(sb.rpc("web_union", { gid })),
      CT ? q(sb.rpc("web_server_channels", { gid })) : [], CT ? q(sb.rpc("web_raid_turns", { gid })) : [],
    ]);
    const grps = [...new Set(un.map((r) => r.grp))];
    const nowOf = (g) => un.find((r) => r.grp === g && r.now && r.server);
    // 서버 N개: 지금 서버가 있는 길드만 셈. 서버를 안 넣은 길드는 '서버 미정'
    const bySrv = {};
    grps.forEach((g) => { const c = nowOf(g); if (c) (bySrv[c.server] ||= { group: c.server_group, grps: [] }).grps.push(g); });
    const srvList = Object.keys(bySrv).sort();
    const undecided = grps.filter((g) => !nowOf(g));
    const byGroup = {};
    srvList.forEach((sv) => (byGroup[bySrv[sv].group] ||= []).push(sv));
    const srvOpts = (cur) => `<option value="">— 서버 고르기 —</option>` +
      servers.map((x) => `<option value="${esc(x.server)}" ${x.server === cur ? "selected" : ""}>${esc(x.server)}${x.official_name ? ` · ${esc(x.official_name)}` : ""}</option>`).join("");
    // 시즌 서버 설정 (12/10 사용자): 길드 줄 = 길드 꼬리표(키워드). 길드마다 '지금 서버' 한 줄 크게 · 앞날 줄은 보임 · 지난 기록은 접음 · 줄마다 [빼기]
    //   지금 · 앞날 = 서버 시각 기준 (12/10): web_union 의 now(since <= 서버 지금 중 마지막) 줄보다 뒤면 앞날. 지금 줄이 없으면 전부 앞날
    //   날짜만 (사용자 결정 12/10): 넣는 칸 = 날짜(그날 00:00 KST, 비우면 오늘 — DB가 서버 시각으로 정함), 기록 줄도 YYYY-MM-DD(요일). 옛 시각 있는 기록은 날짜로만 보여 줌
    const fmtFull = (iso) => { const p = kstParts(iso); return `${p.y}-${pad(p.mo)}-${pad(p.d)}(${WD[p.wd]})`; };
    const curOf = (g) => un.find((r) => r.grp === g && r.server && r.now);
    const ahead = (r) => { const c = curOf(r.grp); return !r.now && (!c || r.since > c.since || (r.since === c.since && +r.id > +c.id)); };
    const canDel = (r) => !r.confirmed || state.botOwner;   // 확정된 줄은 봇 주인 · 마스터만 (DB가 다시 검사)
    const recLine = (r) => `<div class="u-rec">${fmtFull(r.since)}부터 <b>${esc(r.server)}</b>${r.now ? " (지금)" : ahead(r) ? " (앞날)" : ""}
        ${r.confirmed ? `<span class="badge on">확정 ${esc(fmtFull(r.confirmed_at))}</span>` : ""}
        <span class="muted small">${esc(r.set_by_name || "")}</span>
        ${state.botOwner ? `<button class="small" data-conf="${r.id}" data-on="${r.confirmed ? 0 : 1}">${r.confirmed ? "확정 풀기" : "확정"}</button>` : ""}
        ${canDel(r) ? `<button class="small" data-del="${r.id}" data-what="${esc(`${r.grp} · ${fmtFull(r.since)}부터 ${r.server}`)}">빼기</button>` : ""}</div>`;
    // 표 한 장 (12/10 사용자): 길드 한 줄 = 길드 · 지금 서버 · 서버 기록(앞날 · 지난 기록 접음, 줄마다 확정 · 빼기) · 서버 이전 넣기
    //   .u-g 는 display:contents 라 격자 칸은 그대로 맞고, 넣기 단추의 closest(".u-g") 도 그대로 씀
    const guildBlock = (g) => {
      const recs = un.filter((r) => r.grp === g && r.server), cur = recs.find((r) => r.now);
      const fut = recs.filter((r) => !r.now && ahead(r)), past = recs.filter((r) => !r.now && !ahead(r));
      return `<div class="u-g" data-grp="${esc(g)}">
        <div class="u-c u-name">${esc(g)}</div>
        <div class="u-c">${cur ? `<b class="u-srvnow">${esc(cur.server)}</b><span class="muted small">${fmtFull(cur.since)}부터</span>` : `<span class="muted">서버 미정</span>`}</div>
        <div class="u-c u-recs">${cur ? recLine(cur) : ""}${fut.map(recLine).join("")}
          ${past.length ? `<details class="u-past"><summary class="small">지난 기록 ${past.length}개</summary>${past.map(recLine).join("")}</details>` : ""}</div>
        <div class="u-c u-add"><select class="u-srv">${srvOpts("")}</select>
          <input type="date" class="u-since" title="이 서버로 옮긴 날짜 (그날 00:00부터). 비우면 오늘, 앞날로 미리 넣어도 돼요">
          ${state.botOwner ? `<label class="small"><input type="checkbox" class="u-conf"> 확정</label>` : ""}
          <button class="primary u-save">넣기</button></div>
      </div>`;
    };
    const again = () => unionBox(box, textChans);
    const ctx = { gid, srvList, chans, turns, textChans, again };
    box.innerHTML = `
      ${servers.length ? "" : `<p class="muted small">⚠️ 서버 표가 비어 있어요. 봇 주인 · 마스터가 '디스코드 서버' 탭의 서버 표에 공지 「서버 현황 안내」의 서버를 넣으면 고를 수 있어요.</p>`}
      ${grps.length ? `<div class="u-tbl"><div class="u-h">길드</div><div class="u-h">지금 서버</div><div class="u-h">서버 기록</div><div class="u-h">서버 이전 넣기 (서버 · 날짜, 비우면 오늘)</div>
        ${grps.map(guildBlock).join("")}</div>` : `<p class="muted small">아래 닉네임 규칙의 길드 꼬리표(키워드)에 길드를 넣고 저장하면 길드마다 줄이 생겨요.</p>`}
      <p><b>연합이 배치된 서버는 총 ${srvList.length}개입니다.</b>${undecided.length ? ` · 서버 미정: ${undecided.map(esc).join(" · ")}` : ""}</p>
      ${Object.entries(byGroup).map(([grp, svs]) => `<div class="small">서버 그룹 <b>${esc(grp)}</b>: ${svs.map((sv) => `${esc(sv)} (${bySrv[sv].grps.map(esc).join(" · ")})`).join(" / ")}
        ${svs.length > 1 ? `<span class="muted"> — 인터보스를 같이 봐요</span>` : ""}</div>`).join("")}
      ${CT ? CT.html(ctx) : ""}`;
    // 이 칸의 입력은 카드 [저장](닉 규칙)과 따로 바로 저장 → 카드 '바꿈' 표시를 켜지 않게
    ["input", "change"].forEach((ev) => box.addEventListener(ev, (e) => e.stopPropagation()));
    box.querySelectorAll(".u-save").forEach((b) => (b.onclick = async () => {
      const tr = b.closest(".u-g"), g = tr.dataset.grp, srv = tr.querySelector(".u-srv").value;
      // 말없이 다른 값을 넣지 않음 (사용자 12/10, 25023 · 25051): 서버 안 고름 · 날짜 형식 틀림 = 막고 이유, 빈 날짜 = 오늘로 넣을지 먼저 물음, 넣은 값 그대로 보여 줌
      if (!srv) { toast(`${g}: 서버를 골라 주세요 — 안 넣었어요`, true); return; }
      const inp = tr.querySelector(".u-since"), conf = !!(tr.querySelector(".u-conf") || {}).checked;
      let day = inp.value;
      if (inp.validity && inp.validity.badInput) { toast(`${g}: 날짜 형식이 틀렸어요 (예: 2026-12-10) — 안 넣었어요`, true); return; }
      if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) { toast(`${g}: 날짜 형식이 틀렸어요 (예: 2026-12-10) — 안 넣었어요`, true); return; }
      if (!day) {
        const t = kstParts(new Date().toISOString()), today = `${t.y}-${pad(t.mo)}-${pad(t.d)}`;
        if (!confirm(`날짜가 비어 있어요. 오늘(${today})로 넣을까요?`)) { toast(`${g}: 안 넣었어요`); return; }
        day = today;
      }
      const since = `${day}T00:00:00+09:00`;
      await q(sb.rpc("web_guild_server_save", { gid, g, srv, since, confirm: conf }));
      toast(`넣었어요: ${g} → 서버 ${srv} · ${fmtFull(since)}부터${conf ? " · 확정" : ""}`); again();
    }));
    box.querySelectorAll("button[data-conf]").forEach((b) => (b.onclick = async () => {
      await q(sb.rpc("web_guild_server_confirm", { sid: b.dataset.conf, on_: b.dataset.on === "1" }));
      toast(b.dataset.on === "1" ? "확정했어요" : "확정을 풀었어요"); again();
    }));
    box.querySelectorAll("button[data-del]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`이 서버 기록을 뺄까요? 지우면 되돌릴 수 없어요.
${b.dataset.what}`)) return;
      await q(sb.rpc("web_guild_server_del", { sid: b.dataset.del }));
      toast("서버 기록을 뺐어요"); again();
    }));
    if (CT) CT.wire(box, ctx);
  }

  // ---------- ⭐ 관리판 보드 (디스코드 관리판에 보일 버튼 최대 10개 · 순서) ----------
  // 저장은 boss_settings.panel_board (JSON 목록, NULL = 추천). 봇 fav_board.py 의 GROUPS · RECOMMENDED · 이름과 같게 유지.
  const FB_GROUPS = [
    ["시작·운영", [["quick", "⚡ 한 번에 시작"], ["battle", "🛡️ 전투 예약"], ["sheet", "📊 구글 연결"], ["checkpoint", "📍 체크포인트"],
      ["cleanup", "🧹 게시판 청소"], ["refresh", "🔄 새로고침"], ["vbella", "✒️ 앱 · 길드원 권한"], ["vbweb", "🌐 버추얼 벨라(웹) 바로가기"]]],
    ["채널", [["chat", "💬 채팅 채널"], ["voice", "🔊 음성 채널"], ["mention", "📣 알림 멘션"]]],
    ["서버", [["admin", "🛡️ 관리자"], ["homesrv", "🌐 서버 이전 및 규칙 등록"], ["invite", "🔗 초대 링크"], ["leave", "🚪 정리하고 내보내기"]]],
    ["설정", [["game", "🎮 게임"], ["timing", "⏱️ 알림·참여"], ["bossnames", "🏷️ 보스 이름·별명"]]],
  ];
  const FB_REC = ["quick", "battle", "sheet", "refresh", "vbella", "chat", "voice", "mention", "timing", "bossnames"];
  const FB_MAX = 10;
  async function favBoardCard(box) {
    if (!box) return;
    const label = Object.fromEntries(FB_GROUPS.flatMap(([, l]) => l));
    const order = FB_GROUPS.flatMap(([, l]) => l.map(([k]) => k));
    const rows = await q(sb.from("boss_settings").select("panel_board").eq("guild_id", G()));
    let list;
    try { list = rows[0] && rows[0].panel_board ? JSON.parse(rows[0].panel_board) : FB_REC.slice(); } catch (e) { list = FB_REC.slice(); }
    const FB_MERGED = { names: "bossnames", aliases: "bossnames" };   // 예전 표시 이름 · 별명 → 보스 이름·별명 하나로
    list = [...new Set(list.map((k) => FB_MERGED[k] || k).filter((k) => label[k]))].slice(0, FB_MAX);
    const draw = () => {
      box.innerHTML = `<h2>⭐ 관리판 보드</h2>
        <p class="muted small">디스코드 관리판에 보일 버튼을 최대 ${FB_MAX}개 고르고 순서를 정해요. 디스코드 [⭐ 보드 편집]과 같은 값이라 어느 쪽에서 바꿔도 보드가 바뀌어요 (웹에서 저장하면 15초 안에).
          [⭐ 보드 편집] · [📂 전체 기능] · [🌐 웹 관리]는 항상 마지막 줄에 있어요.</p>
        <div class="grid">${FB_GROUPS.map(([g, l]) => `<div><b class="small">${g}</b><br>${l.map(([k, t]) =>
          `<label><input type="checkbox" class="fb-pick" value="${k}" ${list.includes(k) ? "checked" : ""}> ${esc(t)}</label><br>`).join("")}</div>`).join("")}</div>
        <h3 class="small" style="margin:12px 0 6px">순서 (${list.length}/${FB_MAX})</h3>
        <ol class="fb-order">${list.map((k, i) => `<li>${esc(label[k])}
          <button type="button" class="ghost small" data-up="${i}" ${i === 0 ? "disabled" : ""} aria-label="위로">↑</button>
          <button type="button" class="ghost small" data-down="${i}" ${i === list.length - 1 ? "disabled" : ""} aria-label="아래로">↓</button></li>`).join("") || `<span class="muted small">비어 있어요</span>`}</ol>
        <p><button class="primary" id="fb-save">보드 저장</button> <button class="ghost" id="fb-group">묶음 순서로</button> <button class="ghost" id="fb-rec">추천 10개로</button></p>`;
    };
    box.onchange = (e) => {
      const c = e.target.closest(".fb-pick");
      if (!c) return;
      if (c.checked) {
        if (list.length >= FB_MAX) { c.checked = false; toast(`최대 ${FB_MAX}개까지 고를 수 있어요`); return; }
        list.push(c.value);
      } else list = list.filter((k) => k !== c.value);
      draw();
    };
    box.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const swap = (i, j) => { [list[i], list[j]] = [list[j], list[i]]; draw(); };
      if (b.dataset.up) swap(+b.dataset.up, +b.dataset.up - 1);
      else if (b.dataset.down) swap(+b.dataset.down, +b.dataset.down + 1);
      else if (b.id === "fb-group") { list = order.filter((k) => list.includes(k)); draw(); }
      else if (b.id === "fb-rec") { list = FB_REC.slice(); draw(); }
      else if (b.id === "fb-save") {
        await q(sb.from("boss_settings").upsert({ guild_id: G(), panel_board: JSON.stringify(list) }, { onConflict: "guild_id" }));
        toast("관리판 보드를 저장했어요");
      }
    };
    draw();
  }

  // ---------- 매칭표 (관리자): 게임 명단 ↔ 디스코드 계정 한 번 확정 — 표 game_match(봇 엔진, 브랜치4) · SQL web_match_* ----------
  // 사람 수고 최소: 자동 확정은 개수만 접음 · 제안은 1등/2등 한 번 누르기 · 못 맞춤은 '디코 없음'으로 미리 둔 접힌 목록 · 다 하면 새로 바뀐 줄만.
  async function matchSummary() {
    const rows = await q(sb.rpc("web_match_list", { gid: G() }));
    const n = (st) => rows.filter((r) => r.status === st).length;
    return { auto: n("auto"), suggest: n("suggest"), unmatched: n("unmatched"), total: rows.filter((r) => r.status !== "stale").length };
  }
  async function matchTab(v) {
    let rows, members;
    try {
      [rows, members] = await Promise.all([q(sb.rpc("web_match_list", { gid: G() })), q(sb.rpc("web_match_members", { gid: G() }))]);
    } catch { v.innerHTML = `<div class="card"><h2>🔗 매칭표</h2><p class="muted">⚠️ 불러오지 못했어요. 새로고침해 주세요.</p></div>`; return; }
    const nick = Object.fromEntries(members.map((m) => [m.user_id, m.nick]));
    const by = (st) => rows.filter((r) => r.status === st);
    const conflict = rows.filter((r) => r.conflict_uid && r.status !== "stale");
    const [auto, sug, un, conf, none, stale] = ["auto", "suggest", "unmatched", "confirmed", "none", "stale"].map(by);
    const nm = (u) => esc(nick[u] || u || "");
    const alts = (r) => (r.evidence?.alts || []).length > 1 ? ` <span class="muted small">(부계 ${esc(r.evidence.alts.join(" · "))})</span>` : "";
    const key = (r) => `data-gg="${esc(r.game_guild)}" data-gn="${esc(r.game_nick)}"`;
    const pick = (r, def) => `<select class="m-pick" ${key(r)}><option value="">${def ? "— 디코 없음 —" : "다른 사람 고르기…"}</option>
        ${members.map((m) => `<option value="${esc(m.user_id)}" ${m.user_id === r.user_id ? "selected" : ""}>${esc(m.nick)}</option>`).join("")}</select>`;
    const line = (r, body) => `<div class="row" style="border-top:1px solid var(--line, #ddd);padding:6px 0"><b>${esc(r.game_guild)} / ${esc(r.game_nick)}</b> ${body}</div>`;
    const left = sug.length + un.length + conflict.length;
    v.innerHTML = `<div class="card">
        <h2>🔗 매칭표 <span class="muted small">(게임 명단 ↔ 디스코드 · 관리자만)</span></h2>
        <p class="muted small">처음 한 번만 확인하면 돼요. 여기서 정한 게 출석에도 쓰여요 (/닉등록이 있으면 /닉등록이 먼저). 명단이 바뀌면 바뀐 줄만 다시 떠요.</p>
        ${rows.length ? `<p>자동 확정 <b>${auto.length}</b> · 사람 확정 <b>${conf.length}</b> · 디코 없음 <b>${none.length}</b> · 확인할 줄 <b>${left}</b>${stale.length ? ` · <span class="muted">명단에서 빠짐 ${stale.length}</span>` : ""}</p>`
          : `<p class="muted">아직 매칭표가 없어요. 게임 길드 명단을 올리면 봇이 30분 안에 채워요.</p>`}
        ${rows.length && !left ? `<p>✅ 새로 확인할 줄이 없어요.</p>` : ""}
      </div>
      ${conflict.length ? `<div class="card"><h3>⚠️ 충돌 ${conflict.length}줄 <span class="muted small">(매칭표와 /닉등록이 다른 사람 — 출석은 지금 /닉등록을 따라요)</span></h3>
        ${conflict.map((r) => line(r, `매칭표 <b>${nm(r.user_id)}</b> · /닉등록 <b>${esc(r.conflict_name || r.conflict_uid)}</b>
          <button class="m-set" ${key(r)} data-uid="${esc(r.conflict_uid)}">/닉등록대로 (${esc(r.conflict_name || r.conflict_uid)})</button>
          ${r.user_id ? `<button class="ghost m-set" ${key(r)} data-uid="${esc(r.user_id)}">매칭표대로 (${nm(r.user_id)})</button>` : ""}`)).join("")}</div>` : ""}
      ${sug.length ? `<div class="card"><h3>🤔 제안 ${sug.length}줄 <span class="muted small">(맞는 사람을 한 번 누르세요)</span></h3>
        ${sug.map((r) => line(r, `${(r.evidence?.cands || []).map((c, i) => `<button class="${i ? "ghost " : ""}m-set" ${key(r)} data-uid="${esc(c.user_id)}" title="${esc(c.why || "")}">${i + 1}등 ${esc(c.name || nick[c.user_id] || c.user_id)}</button>
              <span class="muted small">${esc(c.why || "")}</span>`).join(" ")}
            ${pick(r, false)} <button class="ghost m-set" ${key(r)} data-uid="">디코 없음</button>`)).join("")}</div>` : ""}
      ${un.length ? `<div class="card"><details><summary><b>🫥 못 맞춤 ${un.length}줄</b> <span class="muted small">— '디코 없음'으로 둘게요. 아는 사람만 골라 주세요.</span></summary>
          ${un.map((r) => line(r, pick(r, true))).join("")}
        </details><p class="row"><button class="primary" id="m-none-rest">나머지 ${un.length}줄 모두 '디코 없음' 확정</button></p></div>` : ""}
      ${auto.length ? `<div class="card"><details><summary><b>🤖 자동 확정 ${auto.length}줄</b> <span class="muted small">(별명 · /닉등록으로 맞춤 — 틀린 것만 바꾸세요)</span></summary>
          ${auto.map((r) => line(r, `→ <b>${nm(r.user_id)}</b>${alts(r)} <span class="muted small">${esc(r.evidence?.why || "")}</span> ${pick(r, false)}`)).join("")}</details></div>` : ""}
      ${conf.length + none.length ? `<div class="card"><details><summary><b>✋ 사람이 정한 줄 ${conf.length + none.length}</b></summary>
          ${[...conf, ...none].map((r) => line(r, `→ <b>${r.status === "none" ? "디코 없음" : nm(r.user_id)}</b> <span class="muted small">${fmtDate(r.decided_at)}</span> ${pick(r, r.status === "none")}`)).join("")}</details></div>` : ""}`;
    const decide = async (gg, gn, uid) => {
      try {
        const st = await q(sb.rpc("web_match_decide", { gid: G(), gg, gn, uid: uid || null }));
        toast(`${gg} / ${gn}: ${st === "none" ? "디코 없음" : nick[uid] || uid}`); render();
      } catch { /* q() 가 이미 토스트 */ }
    };
    v.querySelectorAll(".m-set").forEach((b) => (b.onclick = () => decide(b.dataset.gg, b.dataset.gn, b.dataset.uid)));
    v.querySelectorAll(".m-pick").forEach((x) => (x.onchange = () => {
      const r = rows.find((y) => y.game_guild === x.dataset.gg && y.game_nick === x.dataset.gn);
      if (r && r.status === "unmatched" && !x.value) return;     // 못 맞춤에서 '디코 없음' 그대로면 아래 버튼으로 한 번에
      decide(x.dataset.gg, x.dataset.gn, x.value);
    }));
    const nr = $("#m-none-rest");
    if (nr) nr.onclick = async () => {
      if (!confirm(`못 맞춤 ${un.length}줄을 모두 '디코 없음'으로 확정할까요? (나중에 '사람이 정한 줄'에서 바꿀 수 있어요)`)) return;
      const n = await q(sb.rpc("web_match_none_rest", { gid: G() })); toast(`${n}줄 '디코 없음' 확정`); render();
    };
  }

  // ---------- 버추얼 벨라 탭: 안내 · 설정(켜기 · 길드원 권한) · 데스노트 · 화이트리스트 ----------
  async function vbellaTab(v) {
    const rows = await q(sb.from("boss_settings").select("virtual_bella,vb_member_white,vb_member_note,vb_member_board,vb_member_download_win,vb_member_download_mobile,vb_member_rally,vb_member_trade,vb_member_growth,vb_win_build,vb_mobile_build").eq("guild_id", G()));
    const s = rows[0] || {};
    const PERMS = [["white", "화이트리스트 등록 · 삭제 (본인 것만)", 1], ["note", "데스노트 등록", 1], ["board", "보스 현황판 갱신 (앱 스캔 · 스샷)", 1],
                   ["download_win", "🖥️ 윈도우 앱 받기 (웹)", 0], ["download_mobile", "📱 모바일 앱 받기 (웹)", 0], ["rally", "뿔피리 (앱 전체에 용사집결)", 0], ["trade", "거래 기록 담기 (거래소 → 시트)", 0], ["growth", "길드원 성장도 담기 (길드원 화면 → 성장도 기록)", 0]];
    v.innerHTML = `
      <div class="card">
        <h2>✒️ 버추얼 벨라 (게임 화면 위 도우미 앱)</h2>
        <p class="muted">보스 컷 · 출현 예고 · 현황판 스캔 · 참여자 확인 · 뿔피리를 게임 화면 위에서 바로 해요.</p>
        <ul class="vb-steps">
          <li><a href="vb-install.html" target="_blank" rel="noopener"><b>윈도우 설치 안내</b></a> — 폴더 준비 · 신뢰 등록 파일(bella_cert) 받기 · 백신 예외 · 되돌리기</li>
          <li><b>로그인</b> — 디스코드에서 <code>/벨라봇 인증</code> → 받은 코드를 앱 로그인 화면에 입력 · 끊기 <code>/벨라연결해제</code></li>
          <li><b>화이트리스트</b> — <code>/화이트 닉네임</code> · <code>/화이트목록</code> · <code>/화이트삭제</code> (나만 보여요)</li>
          <li><b>게임 닉네임 등록</b> — <code>/닉등록 게임닉</code> (참여자 확인 때 디스코드와 맞추는 데 써요)</li>
        </ul>
      </div>
      <div class="card">
        <h2>설정</h2>
        <p class="muted small">앱에서 오는 컷을 받아요. 리젠 보스만 받고, 요일·시각 보스는 컷을 받지 않아요.</p>
        <label><input type="checkbox" id="vb-on" ${s.virtual_bella ? "checked" : ""}> 이 디스코드 서버에서 버추얼 벨라 켜기</label>
        <h3 class="small" style="margin:14px 0 6px">길드원 권한 <span class="muted">(관리자는 항상 가능)</span></h3>
        <div class="grid">
          ${PERMS.map(([k, t, d]) => `<label><input type="checkbox" class="vb-perm" data-k="${k}" ${(s["vb_member_" + k] ?? d) ? "checked" : ""}> ${t}</label>`).join("")}
        </div>
        <p class="muted small">데스노트 삭제 · 참여자 확인은 항상 관리자만이에요.</p>
        <p><button class="primary" id="vb-save">저장</button></p>
      </div>
      <div class="card" id="vb-builds"></div>
      ${state.botOwner ? `<div class="card" id="vb-beta"></div>` : ""}
      <div class="card"><h2>⬇️ 앱 받기</h2><div id="vb-dl"></div></div>
      <div class="card"><h2>데스노트 · 화이트리스트</h2><div id="vb-lists"></div></div>
      <div class="card" id="vb-guide"></div>`;
    // 권한 맞춤 가이드 (guide.js, 12/16): 이 탭은 관리자만 → 운영진 전부. SQL 적용 전 옛 web_vb_perms 여도 staff 로 봄
    if (window.bellaGuide) q(sb.rpc("web_vb_perms", { gid: G() })).then((pm) => window.bellaGuide($("#vb-guide"), { ...(pm || {}), staff: true, owner: !!state.botOwner || !!(pm && pm.owner) })).catch(() => {});
    const adminPm = { download_win: true, download_mobile: true };     // 관리자는 늘 받을 수 있음
    vbDownload($("#vb-dl"), adminPm);
    vbBuilds($("#vb-builds"), s, () => vbDownload($("#vb-dl"), adminPm));
    if (state.botOwner) vbBeta($("#vb-beta"));
    $("#vb-save").onclick = async () => {
      await q(sb.from("boss_settings").upsert({
        guild_id: G(), virtual_bella: $("#vb-on").checked ? 1 : 0,
        ...Object.fromEntries([...v.querySelectorAll(".vb-perm")].map((c) => ["vb_member_" + c.dataset.k, c.checked ? 1 : 0])),
      }, { onConflict: "guild_id" }));
      toast("버추얼 벨라 설정을 저장했어요");
    };
    vbLists($("#vb-lists"));
  }

  // 버추얼 벨라 데스노트(서버 공용) · 화이트리스트 전체(관리자만 · 부캐 전력 노출 방지로 앱에서는 각자 자기 것만)
  async function vbLists(box) {
    if (!box) return;
    const reqs = (await sb.rpc("vb_note_reqs_list", { gid: G() })).data || [];
    const reqHtml = reqs.length ? `<div class="card-sub"><h3>🗑️ 데스노트 제외 신청 ${reqs.length}건</h3>
      <table class="tbl"><tr><th>이름</th><th>신청</th><th>등록한 사람</th><th>이유</th><th></th></tr>${reqs.map((r) => `<tr>
        <td><b>${esc(r.name)}</b></td><td>${esc(r.user_name || r.user_id)} · ${fmtDate(r.created_at)}</td>
        <td>${esc(r.added_by_name || r.added_by || "")}</td><td class="small">${esc(r.reason || "")}</td>
        <td><button class="primary small" data-ok="${r.id}">수락</button> <button class="ghost small" data-no="${r.id}">거절</button></td></tr>`).join("")}</table></div>` : "";
    const [notes, whites] = await Promise.all([sb.rpc("vb_note_all", { gid: G() }), sb.rpc("vb_white_all", { gid: G() })]);
    if (notes.error || whites.error) { box.innerHTML = `<p class="muted small">목록을 못 불러왔어요: ${esc((notes.error || whites.error).message)}</p>`; return; }
    const n = notes.data || [], w = whites.data || [];
    box.innerHTML = reqHtml + `
      <details><summary>☠️ 데스노트 ${n.length}명</summary>
        ${n.length ? `<table class="tbl"><tr><th>이름</th><th>다른 표기</th><th>등록</th><th></th></tr>${n.map((x) => `<tr>
          <td>${esc(x.name)}</td><td class="small">${esc((x.aliases || []).join(", "))}</td>
          <td class="small">${esc(x.added_by_name || x.added_by || "")} · ${esc((x.created_at || "").slice(5, 16).replace("T", " "))}</td>
          <td><button class="danger small" data-del="${esc(x.name)}">삭제</button></td></tr>`).join("")}</table>` : `<p class="muted small">비어 있어요. 앱에서 <code>\\</code> 키로 등록해요.</p>`}
      </details>
      <details><summary>📜 데스노트 기록 (누가 언제 등록 · 삭제했는지)</summary>
        <p><button class="ghost small" id="note-log-btn">최근 300건 불러오기</button></p><div id="note-log"></div>
      </details>
      <details><summary>🤍 화이트리스트 (우리 쪽 부캐) ${w.length}개</summary>
        <p class="muted small">관리자만 보는 전체 목록이에요. 등록·삭제는 각자 앱에서 해요. 여기 있는 이름은 데스노트에 있어도 적대 알림이 안 떠요.</p>
        ${w.length ? `<table class="tbl"><tr><th>부캐</th><th>주인</th><th>등록</th><th></th></tr>${w.map((x) => `<tr>
          <td>${esc(x.name)}</td><td>${esc(x.display_name || x.user_id)}</td>
          <td class="small">${esc((x.created_at || "").slice(5, 16).replace("T", " "))}</td>
          <td><button class="danger small" data-wdel="${esc(x.name)}" data-uid="${esc(x.user_id)}">삭제</button></td></tr>`).join("")}</table>` : `<p class="muted small">비어 있어요.</p>`}
      </details>`;
    const decide = (ok) => async (e) => {
      const { error } = await sb.rpc("vb_note_req_decide", { gid: G(), rid: e.target.dataset[ok ? "ok" : "no"], ok });
      if (error) return toast(error.message);
      toast(ok ? "수락했어요 — 데스노트에서 뺐어요" : "거절했어요"); vbLists(box);
    };
    box.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = decide(true)));
    box.querySelectorAll("[data-no]").forEach((b) => (b.onclick = decide(false)));
    const logBtn = box.querySelector("#note-log-btn");
    if (logBtn) logBtn.onclick = async () => {
      const rows = (await sb.rpc("vb_note_log_list", { gid: G() })).data || [];
      const label = { add: "등록", alias: "다른 표기 추가", del: "삭제", req: "제외 신청", approve: "제외 수락", reject: "제외 거절" };
      box.querySelector("#note-log").innerHTML = `<table class="tbl"><tr><th>시각</th><th>이름</th><th>무엇</th><th>누가</th><th>내용</th></tr>${rows.map((l) => `<tr>
        <td class="small">${fmtDate(l.at)}</td><td>${esc(l.name)}</td><td>${label[l.action] || esc(l.action)}</td>
        <td>${esc(l.user_name || l.user_id || "")}</td><td class="small">${esc(l.detail || "")}</td></tr>`).join("")}</table>`;
    };
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`데스노트에서 '${b.dataset.del}' 을(를) 지울까요?`)) return;
      const { error } = await sb.rpc("vb_note_staff_del", { gid: G(), nm: b.dataset.del });
      if (error) return toast(error.message);
      toast("지웠어요"); vbLists(box);
    }));
    box.querySelectorAll("[data-wdel]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`화이트리스트에서 '${b.dataset.wdel}' 을(를) 지울까요?`)) return;
      const { error } = await sb.rpc("vb_white_staff_del", { gid: G(), uid: b.dataset.uid, nm: b.dataset.wdel });
      if (error) return toast(error.message);
      toast("지웠어요"); vbLists(box);
    }));
  }

  // ---------- 알림 멘션 ----------
  // 오른쪽 팔레트(@everyone · @here · 서버 역할)를 왼쪽 알림 칸에 끌어다 놓기. 휴대폰은 칩 누르고 → 칸 누르기.
  // 저장은 boss_settings.mentions (JSON: 알림 종류 → ["everyone" | "here" | 역할 ID]). 봇의 boss.py MENTION_SLOTS 와 같은 키.
  const MENTION_SLOTS = [
    ["boss_pre", "보스 출현 n분 전", "출현 알림 (설정한 몇 분 전)"],
    ["boss_spawn", "보스 출현 시각", "출현 시각 알림 + 음성"],
    ["raid_open", "레이드 등록 알림", "출현 n분 전 알림 · /레이드등록"],
    ["war_1h", "길드전 1시간 전", "일요일 19:00"],
    ["war_5m", "길드전 5분 전 · 레기온 모집", "일요일 19:55"],
    ["reserve", "예약 전투", "아카디아 등 예약 전투 알림 · 모집"],
  ];
  async function mentionCard() {
    const card = $("#m-card"); if (!card) return;
    const gid = G();
    const [roles, rows, gs] = await Promise.all([
      q(sb.from("web_roles").select("role_id::text,name,color,position,mentionable").eq("guild_id", gid).order("position", { ascending: false })),
      q(sb.from("boss_settings").select("mentions").eq("guild_id", gid)),
      q(sb.from("web_guilds").select("can_everyone").eq("guild_id", gid)),
    ]);
    if (G() !== gid || !$("#m-card")) return;
    const canAll = !!(gs[0] && gs[0].can_everyone);
    let map = {};
    try { map = JSON.parse((rows[0] && rows[0].mentions) || "{}") || {}; } catch (e) { map = {}; }
    MENTION_SLOTS.forEach(([k]) => (map[k] = (map[k] || []).map(String)));
    const hex = (c) => (c ? "#" + Number(c).toString(16).padStart(6, "0") : "#99aab5");
    const PAL = [
      { id: "everyone", name: "@everyone", color: "#fbbf24", special: true, ok: canAll },
      { id: "here", name: "@here", color: "#fb923c", special: true, ok: canAll },
      ...roles.map((r) => ({ id: r.role_id, name: "@" + r.name, color: hex(r.color), ok: canAll || !!r.mentionable })),
    ];
    const byId = (id) => PAL.find((r) => r.id === id);
    let picked = null, dirty = false;

    card.innerHTML = `
      <h2>📣 알림 멘션</h2>
      <p class="muted small">오른쪽 칩을 왼쪽 알림 칸에 끌어다 놓으세요. 휴대폰은 칩을 누르고 → 알림 칸을 누르면 돼요. 칩에 마우스를 올리면 연결된 칸이 표시돼요.
        역할을 새로 만들었으면 디스코드 관리판 [🔄 새로고침]을 누르면 바로 보여요.</p>
      <div class="mx">
        <div class="mx-slots" id="mx-slots"></div>
        <aside class="mx-palette">
          <h3>멘션 팔레트</h3>
          <div class="chips" id="mx-pal"></div>
          <p class="legend">⚠️ = 지금은 불러도 알림이 안 울려요 (역할의 '누구나 멘션 가능'이 꺼져 있고, 봇에게 '@everyone 멘션' 권한도 없음).
            아무것도 안 놓은 알림은 🔕 조용히 올라가요.</p>
        </aside>
      </div>
      <p style="margin-top:12px"><button class="primary" id="mx-save">멘션 저장</button> <span class="muted small" id="mx-sum"></span></p>`;

    function pal() {
      $("#mx-pal").innerHTML = PAL.map((r) => `<span class="pchip ${r.special ? "special" : ""} ${picked === r.id ? "sel" : ""}" draggable="true" data-role="${esc(r.id)}" style="--rc:${r.color}">
        <span class="dot"></span>${esc(r.name)}${r.ok ? "" : ` <span class="warn" title="지금은 안 울려요">⚠️</span>`}</span>`).join("")
        || `<span class="muted small">역할 정보가 아직 없어요. 관리판 [🔄 새로고침]을 눌러 주세요.</span>`;
    }
    function slots() {
      $("#mx-slots").innerHTML = MENTION_SLOTS.map(([k, name, note]) => `
        <div class="slot" data-slot="${k}">
          <div class="slot-head"><b>${name}</b><span class="muted">${note}</span></div>
          <div class="slot-drop">${map[k].filter(byId).map((id) => { const r = byId(id); return `<span class="tag ${r.ok ? "" : "warned"}" style="--rc:${r.color}">${esc(r.name)}<button data-rm="${esc(id)}" aria-label="빼기">✕</button></span>`; }).join("")}</div>
        </div>`).join("");
      const n = MENTION_SLOTS.filter(([k]) => map[k].some(byId)).length;
      $("#mx-sum").textContent = `알림 ${MENTION_SLOTS.length}개 중 ${n}개에 멘션 연결됨` + (dirty ? " · 저장 안 됨" : "");
    }
    function add(k, id) {
      if (!map[k].includes(id)) { map[k].push(id); dirty = true; }
      const r = byId(id);
      if (r && !r.ok) toast(`${r.name}: 지금은 불러도 알림이 안 울려요 (⚠️ 설명 참고)`);
      slots();
    }
    pal(); slots();
    const S = $("#mx-slots"), P = $("#mx-pal");
    P.addEventListener("dragstart", (e) => { const c = e.target.closest("[data-role]"); if (c) e.dataTransfer.setData("text/plain", c.dataset.role); });
    S.addEventListener("dragover", (e) => { const s = e.target.closest(".slot"); if (s) { e.preventDefault(); s.classList.add("over"); } });
    S.addEventListener("dragleave", (e) => { const s = e.target.closest(".slot"); if (s && !s.contains(e.relatedTarget)) s.classList.remove("over"); });
    S.addEventListener("drop", (e) => {
      const s = e.target.closest(".slot"); if (!s) return;
      e.preventDefault(); s.classList.remove("over");
      const id = e.dataTransfer.getData("text/plain"); if (id && byId(id)) add(s.dataset.slot, id);
    });
    P.addEventListener("click", (e) => {
      const c = e.target.closest("[data-role]"); if (!c) return;
      picked = picked === c.dataset.role ? null : c.dataset.role;
      pal();
      S.querySelectorAll(".slot").forEach((s) => s.classList.toggle("pick", !!picked));
      if (picked) toast("이제 연결할 알림 칸을 누르세요");
    });
    S.addEventListener("click", (e) => {
      const rm = e.target.closest("button[data-rm]");
      if (rm) { const k = rm.closest(".slot").dataset.slot; map[k] = map[k].filter((x) => x !== rm.dataset.rm); dirty = true; slots(); return; }
      const s = e.target.closest(".slot");
      if (s && picked) { add(s.dataset.slot, picked); picked = null; pal(); S.querySelectorAll(".slot").forEach((x) => x.classList.remove("pick")); }
    });
    P.addEventListener("mouseover", (e) => {
      const c = e.target.closest("[data-role]");
      S.querySelectorAll(".slot").forEach((s) => s.classList.toggle("lit", !!c && map[s.dataset.slot].includes(c.dataset.role)));
    });
    P.addEventListener("mouseleave", () => S.querySelectorAll(".slot").forEach((s) => s.classList.remove("lit")));
    $("#mx-save").onclick = async () => {
      const clean = {};
      MENTION_SLOTS.forEach(([k]) => { const v = map[k].filter(byId); if (v.length) clean[k] = v; });
      await q(sb.from("boss_settings").upsert({ guild_id: G(), mentions: JSON.stringify(clean) }, { onConflict: "guild_id" }));
      dirty = false; slots(); toast("알림 멘션을 저장했어요");
    };
  }

  // ---------- 구글 시트 ----------
  // 연결: google_begin() 으로 state 를 받아 구글 허용 팝업 → google.html 이 코드를 넘김 → 봇이 시트를 만듦
  const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
  const googleRedirect = () => cfg.GOOGLE_REDIRECT;
  async function sheetCard() {
    const card = $("#g-card"); if (!card) return;
    const gid = G();
    const [rows, bks] = await Promise.all([
      q(sb.from("google_links").select("sheet_url,synced_at,error").eq("guild_id", gid)),
      q(sb.rpc("google_backup_info", { gid })),
    ]);
    if (G() !== gid || !$("#g-card")) return;
    const l = rows[0], bk = bks[0];
    const backup = `<h3 style="margin-top:16px">💾 백업 드라이브 ${bk ? `<span class="badge ${bk.error ? "off" : "boss"}">${bk.error ? "확인 필요" : "연결됨"}</span>` : ""}</h3>
      <p class="muted small">게시판 청소 때 첨부 파일(스샷 등)을 보관할 구글 계정이에요. 따로 연결 안 하면 구글 시트 계정 드라이브에 보관해요.</p>
      ${bk ? `${bk.error ? `<p style="color:var(--bad)">⚠️ ${esc(bk.error)}</p>` : ""}<div class="row">${bk.folder_url ? `<a href="${esc(bk.folder_url)}" target="_blank" rel="noopener"><button>백업 폴더 열기</button></a>` : ""}
        <button id="b-relink">다시 연결</button><button class="danger ghost" id="b-unlink">연결 끊기</button></div>`
        : `<button id="b-link">백업 드라이브 연결</button>`}`;
    const wireBackup = () => {
      const c = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
      c("#b-link", () => connectGoogle("backup")); c("#b-relink", () => connectGoogle("backup"));
      c("#b-unlink", async () => {
        if (!confirm("백업 드라이브 연결을 끊을까요? 이미 보관한 파일은 드라이브에 그대로 남아요.")) return;
        await q(sb.rpc("google_unlink_backup", { gid: G() }));
        toast("백업 드라이브 연결을 끊었어요"); sheetCard();
      });
    };
    const howto = `<p class="muted small">구글 계정으로 허용하면 그 계정 드라이브에 <b>'벨라꼬붕 출석 기록'</b> 시트를 만들고, 10분마다 요약 · 주간 순위 · 참여 상세 · 보스 컷 기록을 채워요.
      봇은 자기가 만든 시트만 다룰 수 있어요. 기존 시트에서 쓰려면 <code>=IMPORTRANGE("시트 주소", "주간 순위!A1:G300")</code> 로 끌어가세요.</p>`;
    if (!l) {
      card.innerHTML = `<h2>📊 구글 시트</h2>${howto}<button class="primary" id="g-link">구글 시트 연결</button>${backup}`;
      $("#g-link").onclick = () => connectGoogle("sheet");
      wireBackup();
      return;
    }
    const when = l.synced_at ? fmtDate(l.synced_at) : "아직";
    card.innerHTML = `<h2>📊 구글 시트 <span class="badge ${l.error ? "off" : "boss"}">${l.error ? "확인 필요" : "연결됨"}</span></h2>
      ${l.error ? `<p style="color:var(--bad)">⚠️ ${esc(l.error)}</p>` : `<p class="muted small">마지막 갱신: ${when} · 10분마다 갱신돼요</p>`}
      <div class="row"><a href="${esc(l.sheet_url)}" target="_blank" rel="noopener"><button class="primary">시트 열기</button></a>
      <button id="g-relink">다시 연결</button><button class="danger ghost" id="g-unlink">연결 끊기</button></div>${backup}`;
    $("#g-relink").onclick = () => connectGoogle("sheet");
    wireBackup();
    $("#g-unlink").onclick = async () => {
      if (!confirm("구글 시트 연결을 끊을까요? 시트 파일은 드라이브에 그대로 남아요.")) return;
      await q(sb.rpc("google_unlink", { gid: G() }));
      toast("연결을 끊었어요"); sheetCard();
    };
  }
  async function connectGoogle(purpose = "sheet") {
    const popup = window.open("about:blank", "google-link", "width=520,height=680");
    let st;
    try { st = await q(sb.rpc("google_begin", { gid: G(), purpose })); }
    catch (e) { popup && popup.close(); return; }
    const url = GOOGLE_AUTH + "?" + new URLSearchParams({
      client_id: cfg.GOOGLE_CLIENT_ID, redirect_uri: googleRedirect(), response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.file", access_type: "offline", prompt: "consent", state: st,
    });
    if (popup) popup.location = url; else location.href = url;
    toast("구글 창에서 허용해 주세요");
  }
  window.addEventListener("message", (e) => {
    if (e.origin === location.origin && e.data === "google-linked") { toast("구글 계정을 연결했어요"); sheetCard(); }
  });

  // ---------- 레기온 ----------
  function nextSunday() {
    const p = kstParts(new Date().toISOString());
    const add = (6 - p.wd + 7) % 7;
    const d = new Date(Date.UTC(p.y, p.mo - 1, p.d + add));
    return { key: `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`, label: `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}(일)` };
  }
  async function battlesTab(v) {
    const sun = nextSunday();
    const [choice, res] = await Promise.all([
      q(sb.from("war_choice").select("name").eq("guild_id", G()).eq("day", sun.key)),
      q(sb.from("battle_reservations").select("id::text,name,at,open_before,close_after,kind").eq("guild_id", G()).eq("canceled", 0).gte("at", kstIso(new Date())).order("at")),
    ]);
    const cur = choice[0]?.name || "엘리시움";
    v.innerHTML = `
      <div class="card">
        <h2>🛡️ ${sun.label} 20:00 길드전</h2>
        <p class="muted small">레기온 모집: 엘리시움 19:55~21:05 · 공성/요새전 19:55~20:35 · 점령전 19:55~21:05. 해당없음(이전하는 날 등)이면 모집 · 알림을 안 열어요. 고르지 않으면 엘리시움. 당일 오전 10시엔 디스코드 매뉴얼 채널에서도 물어봐요.</p>
        <div class="row">${[["엘리시움", "엘리시움"], ["공성/요새전", "공성/요새전"], ["점령전", "점령전"], ["해당없음", "해당없음 (이전·기타)"]].map(([n, t]) => `<button data-war="${n}" class="${n === cur ? "primary" : ""}">${t}</button>`).join("")}</div>
      </div>
      <div class="card">
        <h2>예약 전투</h2>
        ${res.length ? `<table><thead><tr><th>일시</th><th>이름</th><th>종류</th><th>레기온 모집</th><th></th></tr></thead><tbody>
          ${res.map((r) => `<tr><td>${fmtDate(r.at)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.kind || BATTLE_DEFAULT)}</td><td>시작 ${r.open_before}분 전 ~ 시작 후 ${r.close_after}분</td>
            <td><button class="danger ghost" data-cancel="${r.id}">취소</button></td></tr>`).join("")}</tbody></table>` : `<p class="muted">예약된 전투가 없어요.</p>`}
      </div>
      <div class="card">
        <h2>전투 예약하기</h2>
        <div class="grid">
          <label class="field">이름<input id="r-name" value="아카디아 제전"></label>
          <label class="field">종류 (출석표)<select id="r-kind">${BATTLE_TYPES.map((t) => `<option ${t === BATTLE_DEFAULT ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
          <label class="field">시작 일시 (한국 시간)<input id="r-at" type="datetime-local"></label>
          <label class="field">모집: 시작 몇 분 전<input id="r-open" type="number" min="0" value="5"></label>
          <label class="field">마감: 시작 후 몇 분<input id="r-close" type="number" min="1" value="30"></label>
        </div>
        <p><button class="primary" id="r-add">예약</button></p>
      </div>`;
    v.querySelectorAll("[data-war]").forEach((b) => (b.onclick = async () => {
      await q(sb.from("war_choice").upsert({ guild_id: G(), day: sun.key, name: b.dataset.war }, { onConflict: "guild_id,day" }));
      toast(`${sun.label} 길드전: ${b.dataset.war}`); render();
    }));
    v.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = async () => {
      if (!confirm("이 예약을 취소할까요?")) return;
      await q(sb.from("battle_reservations").update({ canceled: 1 }).eq("guild_id", G()).eq("id", b.dataset.cancel));
      toast("예약을 취소했어요"); render();
    }));
    $("#r-add").onclick = async () => {
      const at = $("#r-at").value;
      if (!at) return toast("시작 일시를 골라 주세요", true);
      await q(sb.from("battle_reservations").insert({
        guild_id: G(), name: $("#r-name").value.trim() || "전투", at: `${at.length === 16 ? at + ":00" : at}+09:00`,
        open_before: +$("#r-open").value || 0, close_after: Math.max(1, +$("#r-close").value || 30), created_by: state.me.id,
        kind: $("#r-kind").value,
      }));
      toast("예약했어요"); render();
    };
  }

  // ---------- 출석 ----------
  // 출석 구간 (체크포인트): 자동 주기(시작일 + N일마다 0시) ∪ 수동 체크포인트. 봇의 checkpoints.py 와 같은 계산
  async function segmentsOf(gid) {
    const [st, cps] = await Promise.all([
      q(sb.from("boss_settings").select("cp_start,cp_days,att_from").eq("guild_id", gid)),
      q(sb.from("checkpoints").select("at,name").eq("guild_id", gid)),
    ]);
    const segs = segmentsFrom(st[0]?.cp_start, st[0]?.cp_days, cps, st[0]?.att_from);
    segs.attFrom = st[0]?.att_from || null;
    return segs;
  }
  // 보관 기준(att_from) 이전 기록은 보관: 그 시각이 첫 경계, 그 전 구간은 안 보임
  function segmentsFrom(cpStart, cpDays, cps, attFrom) {
    const nowMs = Date.now(), b = new Map();
    const s0 = { cp_start: cpStart, cp_days: cpDays };
    if (s0.cp_start && s0.cp_days > 0) {
      let t = Date.parse(`${s0.cp_start}T00:00:00+09:00`);
      while (t <= nowMs + (s0.cp_days + 1) * 864e5) { b.set(t, ""); t += s0.cp_days * 864e5; }
    }
    for (const c of cps) b.set(Date.parse(c.at), c.name || "");
    if (attFrom) {
      const f = Date.parse(attFrom);
      for (const t of [...b.keys()]) if (t < f) b.delete(t);
      if (!b.has(f)) b.set(f, "");
    }
    const ts = [...b.keys()].sort((a, c) => a - c);
    const md = (ms) => { const p = kstParts(new Date(ms).toISOString()); return `${pad(p.mo)}/${pad(p.d)}`; };
    const out = [];
    ts.forEach((t, i) => {
      if (t > nowMs) return;
      const e = ts[i + 1];
      const name = b.get(t);
      out.push({ start: kstIso(new Date(t)), end: e ? kstIso(new Date(e)) : null,
                 label: `${name ? name + " · " : ""}${md(t)}~${e ? md(e - 6e4) : "지금"}` });
    });
    return out.reverse();
  }

  // 처치 실패 기본값 (12/10, 사용자 결정): 길드마다 그 길드 매니저 · 운영진 · 마스터가 고름. 레이드마다 디스코드 글에서 누른 값이 먼저. 고를 수 있는 길드가 없으면 칸 없음.
  //   반영: 웹 출석 · /참여통계 · 시트 · 분배 출석 (모두 att_grp_opts.fail_counts 를 읽음)
  async function attFailCard() {
    const rows = (await q(sb.rpc("web_att_fail_opts", { gid: G() }))) || [];
    const mine = rows.filter((r) => r.can);
    if (!mine.length) return { html: "", wire: () => {} };
    return {
      html: `<div class="card"><h2>처치 실패 기본값</h2>
        <p class="muted small">디스코드 레이드 글에서 [처치 실패]를 누른 레이드를 출석으로 셀지, 길드마다 기본값을 골라요. 레이드마다 디스코드 글에서 그 길드 매니저 · 운영진이 [출석인정] / [출석제외]를 누르면 그 값이 먼저예요. 컷은 그대로 남아요. 웹 출석 · /참여통계 · 시트 · 분배 출석에 같이 반영돼요.</p>
        <div class="table-wrap"><table><thead><tr><th>길드</th><th>처치 실패 기본값</th></tr></thead><tbody>
        ${mine.map((r) => `<tr><td><b>${esc(r.grp)}</b></td><td><select class="a-fail" data-grp="${esc(r.grp)}">
          <option value="1" ${r.fail_counts ? "selected" : ""}>출석인정</option><option value="0" ${r.fail_counts ? "" : "selected"}>출석제외</option></select></td></tr>`).join("")}
        </tbody></table></div></div>`,
      wire: (root) => root.querySelectorAll("select.a-fail").forEach((sel) => (sel.onchange = async () => {
        await q(sb.rpc("web_att_fail_set", { gid: G(), g: sel.dataset.grp, counts: sel.value === "1" }));
        toast(`${sel.dataset.grp}: 처치 실패 기본값 ${sel.value === "1" ? "출석인정" : "출석제외"}`); render();
      })),
    };
  }

  async function attendanceTab(v) {
    const now = kstParts(new Date().toISOString());
    const segs = await segmentsOf(G());
    // 기본: 지금 구간 (체크포인트가 없으면 이번 달)
    if (state.period === undefined) state.period = segs.length ? "seg:0" : "month";
    const month = state.month || `${now.y}-${pad(now.mo)}`;
    const [y, mo] = month.split("-").map(Number);
    let start = `${y}-${pad(mo)}-01T00:00:00+09:00`;
    let end = mo === 12 ? `${y + 1}-01-01T00:00:00+09:00` : `${y}-${pad(mo + 1)}-01T00:00:00+09:00`;
    let periodLabel = `${y}년 ${mo}월`;
    const af = segs.attFrom, afMd = af ? af.slice(5, 10).replace("-", "/") : "";
    if (state.period === "archive" && !(state.botOwner && af)) state.period = segs.length ? "seg:0" : "month";
    if (state.period.startsWith("seg:") && segs[+state.period.slice(4)]) {
      const sg = segs[+state.period.slice(4)];
      start = sg.start; end = sg.end || "2999-01-01T00:00:00+09:00"; periodLabel = sg.label;
    } else if (state.period === "archive") {      // 봇 주인만: 보관 기준 이전 기록
      start = "2000-01-01T00:00:00+09:00"; end = af; periodLabel = `🗄️ 보관 기록 (~${afMd} 전)`;
    } else if (af && start < af) {               // 월별: 보관 기준 이전은 빠짐
      if (end <= af) { start = end; periodLabel += " (보관 기간 — 기록 안 보임)"; }
      else { start = af; periodLabel += ` (${afMd}부터)`; }
    }
    const [raids, bosses, stRows, anyBattle] = await Promise.all([
      q(sb.from("raids").select("id::text,boss,killed_at,category,battle_type,kill_id::text,closed,canceled,scope,failed").eq("guild_id", G()).eq("canceled", 0).gte("killed_at", start).lt("killed_at", end).order("killed_at", { ascending: false })),
      q(sb.from("bosses").select("name,display,kind,raid_on").eq("guild_id", G()).order("name")),
      q(sb.from("boss_settings").select("att_boss_view,att_battle_view,att_farm,att_war_off,att_practice,att_cats,att_score,boss_order").eq("guild_id", G())),
      q(sb.from("raids").select("id").eq("guild_id", G()).eq("category", "battle").limit(1)),   // 출석 분류 추천: 전투 기록이 있는지
    ]);
    // 사람이 간 보스 기록 (봇 att_view.went_sql · DB att_went 와 같음): 컷 있든 없든, 대기 · 마감된 모집 포함, 아무도 없는 기록 · 취소는 빠짐
    const went = new Set(await q(sb.rpc("web_went_ids", { gid: G(), s: start, e: end })));
    // 처치 실패 (12/10): 명단(web_raid_attend)은 그대로, counted=false(셈 뷰 raid_attend_counted 에 없음 = 출석제외)는 숫자에서만 뺌
    const failCard = await attFailCard();
    v.onchange = (e) => {   // 서버 고르기 (봇 주인 · 마스터 · 수퍼바이저만 칸이 있음)
      if (!e.target.classList || !e.target.classList.contains("a-scope")) return;
      state.attScopes = { gid: G(), list: [...v.querySelectorAll(".a-scope:checked")].map((x) => x.value) };
      attendanceTab(v);
    };
    // 서버 규칙(12/09): 디스코드 서버 관리자는 DB(RLS)가 내 서버 · 내 서버 그룹 기록만 줌. 봇 주인 · 마스터 · 수퍼바이저만 서버 고르기 (기본 = 전부)
    const attCanPick = await q(sb.rpc("web_srv_can_pick", { gid: G() }));
    const attScopes = [...new Set(raids.map((r) => r.scope).filter(Boolean))].sort();
    const attPick = attCanPick && state.attScopes && state.attScopes.gid === G() ? state.attScopes.list : attScopes;
    if (attCanPick && attScopes.length > 1) raids.splice(0, raids.length, ...raids.filter((r) => !r.scope || attPick.includes(r.scope)));
    const attScopeChips = attCanPick && attScopes.length > 1
      ? `<div class="chips att-scope"><span class="muted small">서버</span> ${attScopes.map((sc) => `<label><input type="checkbox" class="a-scope" value="${esc(sc)}" ${attPick.includes(sc) ? "checked" : ""}> ${esc(sc)}</label>`).join("")}</div>` : "";
    for (const r of raids) if (went.has(r.id) && r.category === "pending") r.category = "boss";   // 화면 · 보기 계산에선 '보스'
    const isCnt = (r) => went.has(r.id) || r.category === "battle";
    const label = Object.fromEntries(bosses.map((b) => [b.name, b.display || b.name]));
    // 출석 보기 (길드 전체): 봇 att_view.py · DB att_in_view 와 같은 계산
    const av = attView(stRows[0]);
    // 레이드 Off 보스(bosses.raid_on=0): 쌓인 기록도 [출석] · [전체] 모두 안 셈 — 봇 att_view.raid_on_sql · DB att_in_view 와 같음. 기록은 목록에 '안 셈'으로 보임.
    const offB = new Set(bosses.filter((b) => b.raid_on === 0).map((b) => b.name));
    const isOff = (r) => r.category !== "battle" && r.category !== "event" && offB.has(r.boss);
    const inView0 = attFilter(av);
    const inView = (r) => !isOff(r) && inView0(r);
    const btype = (r) => r.battle_type || BATTLE_DEFAULT;
    const counted = raids.filter((r) => isCnt(r) && inView(r));
    // 기록 목록은 전부 (출석 보기에서 빠진 것도) — '출석 제외' 표시. 콘텐츠 참여는 목록에만 (순위 대상 아님)
    const shown = raids.filter((r) => isCnt(r) || r.category === "event");
    const excluded = (r) => r.category !== "event" && !isOff(r) && !inView(r);
    const KIND = { battle: ["battle", "🛡️ 전투", "전투"], event: ["event", "📋 콘텐츠", "콘텐츠"] };
    const kind = (r) => r.category === "battle" ? ["battle", `🛡️ ${btype(r)}`, `전투 · ${btype(r)}`] : KIND[r.category] || ["boss", "⚔️ 보스", "보스레이드"];
    let members = [];
    for (let i = 0; i < shown.length; i += 100) {
      const ids = shown.slice(i, i + 100).map((r) => r.id);
      members = members.concat(await q(sb.from("web_raid_attend").select("raid_id,user_id,display_name,joined_at,counted").in("raid_id", ids)));
    }
    const byRaid = {}, people = {};
    for (const m of members) {
      (byRaid[m.raid_id] ||= []).push(m);
    }
    // 순위: 시트 '주간 순위'와 같은 두 블록 — [출석] = 출석 보기 기준, [전체] = 빠진 보스 · 전투까지. 블록 안 순서 = 합계 · 보스 · 전투 · 종류별 · 보류분
    const types = av.battle_view === "practice" ? BATTLE_TYPES.filter((t) => av.practice.includes(t)) : BATTLE_TYPES;
    const inT = (t) => types.includes(t);
    const blk = () => ({ total: 0, boss: 0, battle: 0, t: {} });
    for (const r of raids.filter((x) => isCnt(x) && !isOff(x))) {
      for (const m of byRaid[r.id] || []) {
        if (m.counted === false) continue;   // 처치 실패 · 출석제외 (셈 뷰 기준)
        const p = (people[m.user_id] ||= { id: m.user_id, name: m.display_name, sel: blk(), all: blk() });
        p.name = m.display_name;
        for (const b of inView(r) ? [p.sel, p.all] : [p.all]) {
          b.total++;
          if (r.category === "battle") { b.battle++; b.t[btype(r)] = (b.t[btype(r)] || 0) + 1; } else b.boss++;
        }
      }
    }
    const rank = Object.values(people).sort((a, b) => b.sel.total - a.sel.total || b.all.total - a.all.total || a.name.localeCompare(b.name));
    // 출석 보류분: 공격대 스샷에서 디스코드와 못 맞춘 게임 닉 (순위 번호 없이 맨 아래). [출석] · [전체] 따로. 맞춰지면 자동으로 사라지고 위로 올라감.
    const pending = await q(sb.rpc("web_pending_attend", { gid: G(), s: start, e: end })).catch(() => []);
    const gone = await q(sb.rpc("web_raid_canceled", { gid: G(), s: start, e: end })).catch(() => []);   // 웹에서 뺀 기록 (되살리기)
    const pendingAll = await q(sb.rpc("web_pending_attend_all", { gid: G(), s: start, e: end })).catch(() => pending);
    const pSel = Object.fromEntries(pending.map((x) => [x.nick, x.cnt]));
    const pNicks = pendingAll.map((x) => ({ nick: x.nick, all: x.cnt, sel: pSel[x.nick] || 0 })).sort((a, b) => b.sel - a.sel || b.all - a.all);
    const nb = counted.filter((r) => r.category !== "battle").length;
    const nt = (t) => counted.filter((r) => r.category === "battle" && btype(r) === t).length;
    const ranked = rank.filter((p) => p.sel.total);
    const cells = (b, pend, sel) => [b.total, b.boss, b.battle, ...BATTLE_TYPES.map((t) => (sel && !inT(t) ? "-" : b.t[t] || 0)), pend];
    const HEAD = ["합계", "보스", "전투", ...BATTLE_TYPES, "기타누락"];
    const ncol = 3 + HEAD.length * 2;
    const chk = (cls, val, on) => `<label class="chk"><input type="checkbox" class="${cls}" value="${esc(val)}" ${on ? "checked" : ""}> ${esc(label[val] || val)}</label>`;
    v.innerHTML = `${attScopeChips}${failCard.html}
      <div class="card">
        <h2>👁️ 출석 보기 <span class="muted small">(길드 전체 적용)</span></h2>
        <p class="muted small">여기서 고른 대로 웹 출석 · 디스코드 /참여통계 · /내참여 · 구글 시트가 모두 같이 바뀌어요. 기록은 그대로 있고, 세는 범위만 바뀌어요.</p>
        <div class="row"><b>보스</b>
          ${Object.entries(BOSS_VIEWS).map(([k, t]) => `<button data-bview="${k}" class="${av.boss_view === k ? "primary" : ""}">${t}</button>`).join("")}
          <b style="margin-left:16px">전투</b>
          ${Object.entries(BATTLE_VIEWS).map(([k, t]) => `<button data-tview="${k}" class="${av.battle_view === k ? "primary" : ""}">${t}</button>`).join("")}</div>
        ${av.battle_view === "practice"
          ? `<details open><summary><b>🎯 프랙티스에 넣을 전투</b> <span class="muted small">${types.length}/${BATTLE_TYPES.length}종</span></summary>
              <div class="members">${BATTLE_TYPES.map((t) => chk("prac-t", t, av.practice.includes(t))).join("")}</div></details>`
          : `<p class="muted small">🛡️ 베이직: 전투 ${BATTLE_TYPES.join(" · ")} 전부 들어가요.</p>`}
      </div>
      <div class="card" id="cats-box"></div>
      <div class="card" id="score-box"></div>
      <div class="card">
        <div class="row"><h2 style="margin:0">출석 <span class="muted small">${BOSS_VIEWS[av.boss_view]} + ${BATTLE_VIEWS[av.battle_view]}</span></h2>
          <select id="a-period"><option value="month" ${state.period === "month" ? "selected" : ""}>월별</option>
            ${segs.map((sg, i) => `<option value="seg:${i}" ${state.period === `seg:${i}` ? "selected" : ""}>📍 ${esc(sg.label)}</option>`).join("")}
            ${state.botOwner && af ? `<option value="archive" ${state.period === "archive" ? "selected" : ""}>🗄️ 보관 기록 (${esc(afMd)} 전 · 봇 주인만)</option>` : ""}</select>
          <input type="month" id="a-month" value="${month}" ${state.period === "month" ? "" : "hidden"}>
          <button id="a-csv1">명단 CSV</button><button id="a-csv2">순위 CSV</button></div>
        <p class="muted">${esc(periodLabel)} · ⚔️ 보스레이드 ${nb}회${types.map((t) => ` · 🛡️ ${esc(t)} ${nt(t)}회`).join("")} · 참여한 사람 ${rank.length}명${pNicks.length ? ` · 기타누락자 ${pNicks.length}명` : ""}${shown.filter(excluded).length ? ` · 출석 제외 ${shown.filter(excluded).length}회` : ""}${shown.some(isOff) ? ` · 레이드 Off 보스 ${shown.filter(isOff).length}회 (안 셈)` : ""}${shown.some((r) => r.category === "event") ? ` · 📋 콘텐츠 참여 ${shown.filter((r) => r.category === "event").length}회 (순위엔 안 넣음)` : ""}</p>
        <p class="muted small">시트 '주간 순위'와 같은 순서예요. <b class="blk-sel">[출석]</b> = 위 출석 보기로 센 출석(순위 기준, '-' = 이 보기에서 안 세는 종류) · <b class="blk-all">[전체]</b> = 빠진 보스 · 전투까지 다 센 참여. 기타누락 = 공격대 사진에 있었는데 디스코드와 못 맞춘 횟수 (기타누락자는 순위 · 평점에 안 들어가고, 디스코드에서 맞춰지면 그때 소급돼요).</p>
        <div class="table-wrap"><table class="rank two-blk"><thead>
          <tr><th rowspan="2">#</th><th rowspan="2">이름</th><th colspan="${HEAD.length}" class="blk-sel">[출석]</th><th colspan="${HEAD.length}" class="blk-all">[전체]</th><th rowspan="2">디스코드</th></tr>
          <tr>${HEAD.map((h) => `<th class="blk-sel">${esc(h)}</th>`).join("")}${HEAD.map((h) => `<th class="blk-all">${esc(h)}</th>`).join("")}</tr></thead><tbody>
          ${rank.map((p) => `<tr><td>${p.sel.total ? ranked.indexOf(p) + 1 : ""}</td><td>${esc(p.name)}</td>${cells(p.sel, 0, true).map((c, j) => `<td class="blk-sel">${j === 0 ? `<b>${c}</b>` : c}</td>`).join("")}${cells(p.all, 0, false).map((c) => `<td class="blk-all">${c}</td>`).join("")}<td>${esc(p.name)}</td></tr>`).join("") || (pNicks.length ? "" : `<tr><td colspan="${ncol}" class="muted">기록 없음</td></tr>`)}
          ${pNicks.map((p) => `<tr class="pending-row"><td></td><td>${esc(p.nick)}</td>${cells(blk(), p.sel, true).map((c) => `<td class="blk-sel">${c}</td>`).join("")}${cells(blk(), p.all, false).map((c) => `<td class="blk-all">${c}</td>`).join("")}<td class="muted">(기타누락자)</td></tr>`).join("")}
        </tbody></table></div>
      </div>
      <div class="card">
        <h2>레이드·전투·콘텐츠 기록</h2>
        <p class="muted small">기록은 전부 보여요. '출석 제외'는 지금 출석 보기에서 빠져 순위에 안 세는 기록이에요. 이름 옆 ×로 명단에서 빼고, 아래 칸에서 이번 달 참여자 중 골라 넣을 수 있어요. 전투는 종류(출석표)를 바꿀 수 있어요. 디스코드 메시지의 명단은 다음에 그 메시지가 갱신될 때 맞춰져요.</p>
        ${shown.map((r) => {
          const ms = byRaid[r.id] || [];
          return `<details data-raid="${r.id}"><summary>
              <span class="badge ${kind(r)[0]}">${esc(kind(r)[1])}</span>
              <b>${esc(label[r.boss] || r.boss)}</b> <span class="muted">${fmtDate(r.killed_at)} · ${ms.length}명</span>${excluded(r) ? ` <span class="badge off" title="지금 출석 보기에서 빠진 기록 — 순위에 안 셈">출석 제외</span>` : ""}${isOff(r) ? ` <span class="badge off" title="보스 목록에서 레이드 Off — [출석] · [전체] 모두 안 셈. On 으로 바꾸면 다시 셈">안 셈 · 레이드 Off</span>` : ""}${r.failed ? ` <span class="badge off" title="디스코드 레이드 글의 [처치 실패]. 컷은 남아요. 출석으로 셀지는 레이드 글에서 누른 값, 없으면 길드마다의 처치 실패 기본값">처치 실패</span>` : ""}</summary>
            ${r.category === "battle" ? `<div class="row" style="padding-left:22px">종류 <select class="set-type">${BATTLE_TYPES.map((t) => `<option ${t === btype(r) ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div>` : ""}
            <div class="members">${ms.map((m) => `<span class="member${m.counted === false ? " off" : ""}" ${m.counted === false ? `title="처치 실패 · 출석제외 — 명단엔 있고 출석엔 안 셈"` : ""}>${esc(m.display_name)}${m.counted === false ? ` <span class="badge off">출석제외</span>` : ""}<button title="빼기" data-rm="${m.user_id}">×</button></span>`).join("")}</div>
            <div class="row" style="padding-left:22px"><select class="add-who"><option value="">+ 추가할 사람</option>
              ${rank.filter((p) => !ms.some((m) => m.user_id === p.id)).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select>
              <button class="ghost r-off" style="margin-left:auto">이 기록 빼기</button></div>
          </details>`;
        }).join("") || `<p class="muted">기록 없음</p>`}
        ${gone.length ? `<details><summary><b>🗑️ 뺀 기록 ${gone.length}</b> <span class="muted small">(출석 · 시트 · 평점 · 다음 출현에서 빠짐 — 데이터는 남아 있어요)</span></summary>
            ${gone.map((g) => `<div class="row" style="padding-left:22px">${esc(label[g.boss] || g.boss)} <span class="muted">${fmtDate(g.killed_at)} · ${esc(g.by_name || g.by_user || "")} ${fmtDate(g.at)} 뺌${g.msg === "wait" ? " · 디스코드 글은 봇이 곧 지워요" : ""}</span>
              <button class="r-on" data-rid="${g.raid_id}" data-gone="${g.msg === "done" ? 1 : ""}">되살리기</button></div>`).join("")}</details>` : ""}
      </div>`;
    // 출석 보기 저장 (boss_settings, 길드 전체)
    const saveView = async (patch, msg) => {
      await q(sb.from("boss_settings").upsert({ guild_id: G(), ...patch }, { onConflict: "guild_id" }));
      toast(msg); render();
    };
    v.querySelectorAll("[data-bview]").forEach((b) => (b.onclick = () => saveView({ att_boss_view: b.dataset.bview }, `보스: ${BOSS_VIEWS[b.dataset.bview]}`)));
    v.querySelectorAll("[data-tview]").forEach((b) => (b.onclick = () => saveView({ att_battle_view: b.dataset.tview }, `전투: ${BATTLE_VIEWS[b.dataset.tview]}`)));
    const picked = (cls) => [...v.querySelectorAll(`.${cls}`)].filter((x) => x.checked).map((x) => x.value);
    v.querySelectorAll(".prac-t").forEach((x) => (x.onchange = () => saveView({ att_practice: JSON.stringify(picked("prac-t")) }, "프랙티스 전투를 바꿨어요")));
    catsEditor($("#cats-box"), bosses, stRows[0], label, saveView, anyBattle.length > 0);
    scoreEditor($("#score-box"), bosses, stRows[0], label);
    $("#a-month").onchange = (e) => { state.month = e.target.value; render(); };
    $("#a-period").onchange = (e) => { state.period = e.target.value; render(); };
    v.querySelectorAll("details[data-raid]").forEach((d) => {
      const rid = d.dataset.raid;
      const st = d.querySelector(".set-type");
      if (st) st.onchange = async () => {
        await q(sb.rpc("web_set_battle_type", { rid, t: st.value }));
        toast(`종류: ${st.value}`); render();
      };
      d.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => {
        await q(sb.from("raid_members").delete().eq("raid_id", rid).eq("user_id", b.dataset.rm));
        toast("명단에서 뺐어요"); render();
      }));
      d.querySelector(".r-off").onclick = async () => {
        const r = shown.find((x) => x.id === rid);
        if (!confirm(`${label[r.boss] || r.boss} ${fmtDate(r.killed_at)} 기록을 뺄까요?
출석 · 시트 · 평점에서 빠지고${r.kill_id ? ", 그 컷도 빠져 다음 출현은 그 전 컷 기준으로 돌아가요" : ""}. 디스코드 글은 봇이 지워요.
데이터는 남아서 '뺀 기록'에서 되살릴 수 있어요.`)) return;
        await q(sb.rpc("web_raid_cancel", { rid, off: true }));
        toast("기록을 뺐어요"); render();
      };
      d.querySelector(".add-who").onchange = async (e) => {
        const p = people[e.target.value]; if (!p) return;
        await q(sb.from("raid_members").insert({ raid_id: rid, user_id: p.id, display_name: p.name, joined_at: kstIso(new Date()), added_by: state.me.id }));
        toast(`${p.name} 추가했어요`); render();
      };
    });
    v.querySelectorAll(".r-on").forEach((b) => (b.onclick = async () => {
      await q(sb.rpc("web_raid_cancel", { rid: b.dataset.rid, off: false }));
      toast(b.dataset.gone ? "기록을 되살렸어요 (지워진 디스코드 글은 다시 안 올라가요)" : "기록을 되살렸어요"); render();
    }));
    const download = (name, rows) => {
      const csv = "﻿" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = name; a.click();
    };
    const fname = (what) => `${what}_${periodLabel.replace(/[^0-9가-힣a-zA-Z~]+/g, "_")}.csv`;
    failCard.wire(v);
    $("#a-csv1").onclick = () => download(fname("출석명단"), [["날짜", "종류", "보스·전투", "인원", "참여자", "출석 포함"],
      ...shown.map((r) => [fmtDate(r.killed_at), kind(r)[2], label[r.boss] || r.boss,
        (byRaid[r.id] || []).length, (byRaid[r.id] || []).map((m) => m.display_name).join(", "),
        r.category === "event" ? "-" : excluded(r) || isOff(r) ? "X" : "O"])]);
    // 순위 CSV: 시트 '주간 순위'와 같은 열 (월 · 디스코드 ID 대신 순위 · 이름부터)
    const csvHead = ["순위", "이름", ...HEAD.map((h) => `[출석] ${h}`), ...HEAD.map((h) => `[전체] ${h}`), "디스코드"];
    $("#a-csv2").onclick = () => download(fname("출석순위"), [csvHead,
      ...rank.map((p) => [p.sel.total ? ranked.indexOf(p) + 1 : "", p.name, ...cells(p.sel, 0, true), ...cells(p.all, 0, false), p.name]),
      ...pNicks.map((p) => ["", p.nick, ...cells(blk(), p.sel, true), ...cells(blk(), p.all, false), "(기타누락자)"])]);
  }

  // 출석 분류 (봇 att_view.py 의 suggest_cats · clean_cats 와 같은 값) — 구글 시트 '요약' 보기 칸 · '주간 순위' 기준
  // 관리자가 입력 · 편집. 비어 있으면 분류 없음 (시트엔 보스 · 전투 출석만). 추천은 [추천 적용] 해야 들어감.
  const CAT_SCOPES = { boss: "보스", battle: "전투", any: "전부" };
  const GUILD_WAR = ["공성/요새전", "점령전", "엘리시움", "길드레이드"];
  const CAT_MAX = 12;
  const CAT_RESERVED = ["합계", "보스", "전투", "합계 출석", "보스 출석", "전투 출석"];
  const KIND_LABEL = { inter: "인터보스", main: "서버보스" };
  const catLabel = (n) => (n.endsWith("출석") ? n : `${n} 출석`);
  const isRest = (c) => c.scope === "any" && !c.kinds.length && !c.bosses.length && !c.types.length;
  function suggestCats(bosses, hasBattle) {
    const out = [], kinds = new Set(bosses.map((b) => b.kind || "main"));
    if (kinds.has("inter")) out.push({ name: "인터보스", scope: "boss", kinds: ["inter"], bosses: [], types: [] });
    if ([...kinds].some((k) => k !== "inter")) out.push({ name: "서버보스", scope: "boss", kinds: [], bosses: [], types: [] });
    if (hasBattle) out.push({ name: "길드전투", scope: "battle", kinds: [], bosses: [], types: [...GUILD_WAR] });
    out.push({ name: "기타", scope: "any", kinds: [], bosses: [], types: [] });
    return out;
  }
  function cleanCats(v) {
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
    if (!Array.isArray(v)) return null;
    const out = [], seen = new Set();
    const strs = (x) => (Array.isArray(x) ? x.map((y) => String(y).slice(0, 60)).slice(0, 200) : []);
    for (const c of v.slice(0, CAT_MAX)) {
      if (!c || typeof c !== "object") continue;
      const name = String(c.name || "").replace(/\s+/g, " ").trim().replace(/^[=+\-@']+/, "").trim().slice(0, 20);
      if (!name || seen.has(name) || CAT_RESERVED.includes(name) || CAT_RESERVED.includes(catLabel(name))) continue;
      seen.add(name);
      out.push({ name, scope: CAT_SCOPES[c.scope] ? c.scope : "any", kinds: strs(c.kinds), bosses: strs(c.bosses), types: strs(c.types) });
    }
    return out;
  }
  function catsEditor(box, bosses, st, label, saveView, hasBattle) {
    const saved = cleanCats(st?.att_cats) || [];
    // 편집용: 보통 분류 목록 + 맨 끝 '나머지 전부' 칸(켜고 끔)
    let cats, rest;
    const split = (list) => {
      const l = JSON.parse(JSON.stringify(list));
      const last = l[l.length - 1];
      rest = last && isRest(last) ? { on: true, name: l.pop().name } : { on: false, name: "기타" };
      cats = l;
    };
    split(saved);
    const kinds = [...new Set(bosses.map((b) => b.kind || "main"))];
    const ck = (cls, i, val, on, text) => `<label class="chk"><input type="checkbox" class="${cls}" data-i="${i}" value="${esc(val)}" ${on ? "checked" : ""}> ${esc(text)}</label>`;
    const restOf = { boss: "나머지 보스 전부", battle: "나머지 전투 전부", any: "나머지 전부 (보스 · 전투)" };
    const open = new Set();
    let dirty = false;
    const draw = (msg) => {
      const sug = suggestCats(bosses, hasBattle);
      box.innerHTML = `
        <h2>🗂️ 출석 분류 <span class="muted small">(구글 시트 '요약' 보기 칸 · '주간 순위' 기준 · 길드 전체)</span></h2>
        <p class="muted small">출석 보기로 센 기록을 <b>위에서부터</b> 보고 처음 맞는 분류 하나에만 넣어요 (두 번 안 셈). 규칙을 하나도 안 고른 분류 = 앞 분류에 안 든 나머지(그 범위 전부).
          ${saved.length ? "" : "<b>지금은 분류가 없어요</b> — 시트엔 보스 · 전투 출석만 나와요."}</p>
        <p class="muted small">추천: ${sug.map((c) => esc(c.name)).join(" · ")} <button id="cat-suggest">추천 적용</button> <span class="muted small">(채워 넣기만 — 고친 뒤 저장)</span></p>
        ${cats.map((c, i) => `<div class="cat-row" style="border-top:1px solid var(--line, #ddd);padding:8px 0">
          <div class="row"><b>${i + 1}.</b> <input class="cat-name" data-i="${i}" value="${esc(c.name)}" maxlength="20" style="width:9em">
            <select class="cat-scope" data-i="${i}">${Object.entries(CAT_SCOPES).map(([k, t]) => `<option value="${k}" ${c.scope === k ? "selected" : ""}>${t}</option>`).join("")}</select>
            <button class="cat-up" data-i="${i}" ${i ? "" : "disabled"}>↑</button><button class="cat-down" data-i="${i}" ${i < cats.length - 1 ? "" : "disabled"}>↓</button>
            <button class="cat-del" data-i="${i}">빼기</button>
            <span class="muted small">시트 칸: ${esc(catLabel(c.name || "?"))}${c.kinds.length || c.bosses.length || c.types.length ? "" : ` · <b>${restOf[c.scope]}</b>`}</span></div>
          <details data-i="${i}" ${open.has(i) ? "open" : ""}><summary class="muted small">규칙 고르기 (보스 구분 · 보스 · 전투 종류 중 하나라도 맞으면)</summary>
            ${c.scope !== "battle" ? `<div class="members"><span class="muted small">보스 구분</span> ${kinds.map((k) => ck("cat-kind", i, k, c.kinds.includes(k), KIND_LABEL[k] || k)).join("")}</div>
              <div class="members"><span class="muted small">보스</span> ${bosses.map((b) => ck("cat-boss", i, b.name, c.bosses.includes(b.name), label[b.name] || b.name)).join("")}</div>` : ""}
            ${c.scope !== "boss" ? `<div class="members"><span class="muted small">전투 종류</span> ${BATTLE_TYPES.map((t) => ck("cat-type", i, t, c.types.includes(t), t)).join("")}</div>` : ""}
          </details></div>`).join("") || `<p class="muted small">분류 없음</p>`}
        <div class="row" style="border-top:1px solid var(--line, #ddd);padding:8px 0">
          <label class="chk"><input type="checkbox" id="cat-rest" ${rest.on ? "checked" : ""}> 맨 끝에 <b>나머지 전부</b> 칸 넣기</label>
          <input id="cat-rest-name" value="${esc(rest.name)}" maxlength="20" style="width:7em" ${rest.on ? "" : "disabled"}>
          <span class="muted small">위 분류 어디에도 안 든 보스 · 전투</span></div>
        <p class="row">${cats.length + (rest.on ? 1 : 0) < CAT_MAX ? `<button id="cat-add">+ 분류 추가</button>` : ""}<button id="cat-save" class="primary">저장</button>
          ${saved.length ? `<button id="cat-clear">분류 없애기</button>` : ""}
          <span class="muted small">${esc(msg || (dirty ? "바꾼 것이 있어요 — 저장해야 들어가요" : ""))}</span></p>`;
      const I = (e) => +e.target.dataset.i;
      const ch = (fn) => (e) => { fn(e); dirty = true; draw(); };
      box.querySelectorAll("details[data-i]").forEach((d) => (d.ontoggle = () => (d.open ? open.add(+d.dataset.i) : open.delete(+d.dataset.i))));
      box.querySelectorAll(".cat-name").forEach((x) => { x.oninput = (e) => { cats[I(e)].name = e.target.value; dirty = true; }; x.onchange = () => draw(); });
      box.querySelectorAll(".cat-scope").forEach((x) => (x.onchange = ch((e) => {
        const c = cats[I(e)]; c.scope = e.target.value;
        if (c.scope === "boss") c.types = [];
        if (c.scope === "battle") { c.kinds = []; c.bosses = []; }
      })));
      const tog = (cls, key) => box.querySelectorAll(`.${cls}`).forEach((x) => (x.onchange = ch((e) => {
        const c = cats[I(e)], v = e.target.value;
        c[key] = e.target.checked ? [...new Set([...c[key], v])] : c[key].filter((y) => y !== v);
      })));
      tog("cat-kind", "kinds"); tog("cat-boss", "bosses"); tog("cat-type", "types");
      box.querySelectorAll(".cat-up").forEach((x) => (x.onclick = ch((e) => { const i = I(e); [cats[i - 1], cats[i]] = [cats[i], cats[i - 1]]; open.clear(); })));
      box.querySelectorAll(".cat-down").forEach((x) => (x.onclick = ch((e) => { const i = I(e); [cats[i + 1], cats[i]] = [cats[i], cats[i + 1]]; open.clear(); })));
      box.querySelectorAll(".cat-del").forEach((x) => (x.onclick = ch((e) => { cats.splice(I(e), 1); open.clear(); })));
      const add = box.querySelector("#cat-add");
      if (add) add.onclick = ch(() => { cats.push({ name: `분류${cats.length + 1}`, scope: "boss", kinds: [], bosses: [], types: [] }); open.add(cats.length - 1); });
      box.querySelector("#cat-rest").onchange = ch((e) => { rest.on = e.target.checked; });
      box.querySelector("#cat-rest-name").oninput = (e) => { rest.name = e.target.value; dirty = true; };
      box.querySelector("#cat-suggest").onclick = () => { split(sug); open.clear(); dirty = true; draw("추천을 채웠어요 — 고친 뒤 저장하세요"); };
      const clr = box.querySelector("#cat-clear");
      if (clr) clr.onclick = () => { if (confirm("출석 분류를 모두 없앨까요? (시트엔 보스 · 전투 출석만 남아요)")) saveView({ att_cats: "[]" }, "출석 분류를 없앴어요"); };
      box.querySelector("#cat-save").onclick = () => {
        const all = [...cats, ...(rest.on ? [{ name: rest.name, scope: "any", kinds: [], bosses: [], types: [] }] : [])];
        const names = all.map((c) => String(c.name || "").trim());
        const bad = names.find((n, i) => !n || names.indexOf(n) !== i || CAT_RESERVED.includes(n) || CAT_RESERVED.includes(catLabel(n)));
        if (bad !== undefined) return draw(bad ? `'${bad}' 은(는) 쓸 수 없어요 (이름이 겹치거나 시트 기본 칸 이름)` : "이름이 빈 분류가 있어요");
        const rule = cats.find((c) => isRest(c));
        if (rule) return draw(`'${rule.name}' 은(는) 범위 '전부' · 규칙 없음이라 나머지 전부와 같아요 — 아래 '나머지 전부' 칸을 쓰거나 규칙을 고르세요`);
        saveView({ att_cats: JSON.stringify(cleanCats(all)) }, "출석 분류를 저장했어요 — 시트는 다음 갱신(최대 10분) 때 바뀌어요");
      };
    };
    draw();
  }

  // 평점 (봇 att_view.clean_score · score_of 와 같은 규칙) — 구글 시트 '주간 순위' 평점. 저장은 SQL web_set_att_score(서버에서 숫자 범위 검사)
  //   mode 'cat' = 분류마다 점수 (분류 없으면 '보스' · '전투') · 'item' = 보스 · 전투 종류마다 점수. 비운 칸 = 1점 → 처음엔 출석 합과 같음
  const SCORE_MIN = 0, SCORE_MAX = 100;
  function cleanScore(v) {
    if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = null; } }
    v = v && typeof v === "object" && !Array.isArray(v) ? v : {};
    const nums = (d) => Object.fromEntries(Object.entries(d && typeof d === "object" ? d : {})
      .filter(([k, x]) => typeof x === "number" && x >= SCORE_MIN && x <= SCORE_MAX && String(k).length <= 60)
      .map(([k, x]) => [String(k), Math.round(x * 100) / 100]).slice(0, 300));
    return { mode: v.mode === "item" ? "item" : "cat", cat: nums(v.cat), boss: nums(v.boss), battle: nums(v.battle) };
  }
  // 다른 화면(설정 도우미 등)에서도 부르는 저장 함수: cfg = {mode, cat, boss, battle} → 정리된 값 (실패하면 throw)
  async function saveAttScore(cfg) {
    return await q(sb.rpc("web_set_att_score", { gid: G(), cfg }));
  }
  window.bellaSaveAttScore = saveAttScore;
  // 설정 도우미 '📨 문의하기': /건의하기 와 같은 표 (SQL web_suggest — 길드원만 · 1~1500자 · 1분 1번 · 하루 10번). 새 건의 id, 실패하면 throw(한글 메시지)
  window.bellaSendSuggestion = ({ kind, body }) => q(sb.rpc("web_suggest", { gid: G(), kind, body }));
  function scoreEditor(box, bosses, st, label) {
    bosses = orderBosses(bosses, st?.boss_order);   // 보스 목록에서 끌어서 정한 순서
    const saved = cleanScore(st?.att_score);
    const cur = JSON.parse(JSON.stringify(saved));
    const cats = cleanCats(st?.att_cats) || [];
    const boxes = cats.length ? cats.map((c) => c.name) : ["보스", "전투"];
    const inp = (part, key) => `<label class="chk" style="min-width:12em">${esc(part === "boss" ? (label[key] || key) : key)}
        <input type="number" class="sc-in" data-part="${part}" data-key="${esc(key)}" min="${SCORE_MIN}" max="${SCORE_MAX}" step="0.5"
          placeholder="1" value="${cur[part][key] ?? ""}" style="width:5em"> 점</label>`;
    const draw = (msg) => {
      box.innerHTML = `<h2>⭐ 평점 <span class="muted small">(구글 시트 '주간 순위' 평점 · 길드 전체)</span></h2>
        <p class="muted small">평점 = 주간 순위에서 체크한 칸의 <b>출석 × 점수</b> 합. 비운 칸은 1점이라, 다 비우면 출석 횟수 합과 같아요. 점수는 0~100 숫자만.</p>
        <div class="row"><b>점수 방식</b>
          <button data-mode="cat" class="${cur.mode === "cat" ? "primary" : ""}">분류별</button>
          <button data-mode="item" class="${cur.mode === "item" ? "primary" : ""}">보스 · 전투 종류별</button></div>
        ${cur.mode === "cat"
          ? `<p class="muted small">${cats.length ? "출석 분류마다 한 출석의 점수." : "출석 분류가 없어서 보스 · 전투 두 칸이에요."}</p>
             <div class="members">${boxes.map((n) => inp("cat", n)).join("")}</div>`
          : `<p class="muted small">기록 한 줄(보스 한 번 · 전투 한 번)마다 점수. 분류는 주간 순위 체크박스로 고른 칸만 더해요.</p>
             <div class="members"><span class="muted small">보스</span> ${bosses.map((b) => inp("boss", b.name)).join("")}</div>
             <div class="members"><span class="muted small">전투</span> ${BATTLE_TYPES.map((t) => inp("battle", t)).join("")}</div>`}
        <p class="row"><button id="sc-save" class="primary">저장</button><button id="sc-reset">전부 1점으로</button>
          <span class="muted small">${esc(msg || "")}</span></p>`;
      box.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { cur.mode = b.dataset.mode; draw("바꾼 것이 있어요 — 저장해야 들어가요"); }));
      box.querySelectorAll(".sc-in").forEach((x) => (x.onchange = () => {
        const v = x.value.trim(), part = x.dataset.part, key = x.dataset.key;
        if (v === "") delete cur[part][key]; else cur[part][key] = Number(v);
      }));
      box.querySelector("#sc-reset").onclick = async () => {
        if (!confirm("평점을 전부 1점으로 되돌릴까요?")) return;
        try { await saveAttScore({ mode: cur.mode, cat: {}, boss: {}, battle: {} }); toast("평점: 전부 1점"); render(); }
        catch (e) { draw(`저장 못 했어요: ${e.message || e}`); }
      };
      box.querySelector("#sc-save").onclick = async () => {
        const bad = ["cat", "boss", "battle"].flatMap((p) => Object.entries(cur[p])).find(([, x]) => !Number.isFinite(x) || x < SCORE_MIN || x > SCORE_MAX);
        if (bad) return draw(`'${bad[0]}' 점수는 ${SCORE_MIN}~${SCORE_MAX} 숫자만`);
        try { await saveAttScore(cur); toast("평점을 저장했어요 — 시트는 다음 갱신(최대 10분) 때 바뀌어요"); render(); }
        catch (e) { draw(`저장 못 했어요: ${e.message || e}`); }
      };
    };
    draw();
  }

  // 출석 보기 (봇 att_view.py 와 같은 값 · 같은 계산)
  const BATTLE_TYPES = ["공성/요새전", "점령전", "엘리시움", "길드레이드", "소집"];
  const BATTLE_DEFAULT = "소집";
  const FARM_DEFAULT = ["저주의 메데이아", "키메라", "복수의 메데이아", "케르베로스", "봉인된 아모르포스"];
  const BOSS_VIEWS = { farmers: "🌾 파머스", warfare: "⚔️ 워페어" };
  const BATTLE_VIEWS = { basic: "🛡️ 베이직", practice: "🎯 프랙티스" };
  function attView(s) {
    const list = (t) => { if (t == null) return null; try { const v = JSON.parse(t); return Array.isArray(v) ? v.map(String) : null; } catch { return null; } };
    s = s || {};
    return {
      boss_view: s.att_boss_view === "farmers" ? "farmers" : "warfare",
      battle_view: s.att_battle_view === "practice" ? "practice" : "basic",
      farm: list(s.att_farm) ?? FARM_DEFAULT,
      war_off: list(s.att_war_off) ?? [],
      practice: list(s.att_practice) ?? BATTLE_TYPES,
    };
  }
  function attFilter(av) {
    return (r) => {
      const c = r.category || "boss";
      if (c === "boss") return av.boss_view === "farmers" ? av.farm.includes(r.boss) : !av.war_off.includes(r.boss);
      if (c === "battle") return av.battle_view !== "practice" || av.practice.includes(r.battle_type || BATTLE_DEFAULT);
      return true;
    };
  }

  // ---------- 관리자 ----------
  async function adminsTab(v) {
    const [admins, users] = await Promise.all([
      q(sb.from("bot_admins").select("user_id::text").eq("guild_id", G())),
      q(sb.from("web_users").select("user_id::text,display_name").eq("guild_id", G())),
    ]);
    const name = Object.fromEntries(users.map((u) => [u.user_id, u.display_name]));
    const g = state.guilds.find((x) => x.guild_id === G());
    v.innerHTML = `
      <div class="card">
        <h2>관리자</h2>
        <p class="muted small">봇 주인 · 디스코드 서버 주인은 항상 관리자예요. 디스코드 서버 주인: <b>${esc(name[g.owner_id] || g.owner_id)}</b>
          ${state.owner ? "" : "<br>관리자 지정·해제는 봇 주인 · 디스코드 서버 주인만 할 수 있어요."}</p>
        <table><tbody>${admins.map((a) => `<tr><td>${esc(name[a.user_id] || "(이름 갱신 대기)")}</td><td class="muted small">${a.user_id}</td>
          <td>${state.owner ? `<button class="danger ghost" data-rm="${a.user_id}">해제</button>` : ""}</td></tr>`).join("") || `<tr><td class="muted">지정된 관리자가 없어요</td></tr>`}</tbody></table>
      </div>
      ${state.owner ? `<div class="card"><h2>관리자 지정</h2>
        <p class="muted small">디스코드 개발자 모드에서 사람을 우클릭 → <b>사용자 ID 복사</b>. 이름은 10분 안에 표시돼요.</p>
        <div class="row"><input id="ad-id" placeholder="디스코드 사용자 ID (숫자)" inputmode="numeric"><button class="primary" id="ad-add">지정</button></div></div>` : ""}`;
    v.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = async () => {
      if (!confirm("관리자에서 해제할까요?")) return;
      await q(sb.from("bot_admins").delete().eq("guild_id", G()).eq("user_id", b.dataset.rm));
      toast("해제했어요"); render();
    }));
    const add = $("#ad-add");
    if (add) add.onclick = async () => {
      const id = $("#ad-id").value.trim();
      if (!/^\d{15,21}$/.test(id)) return toast("디스코드 사용자 ID(숫자 17~20자리)를 넣어 주세요", true);
      await q(sb.from("bot_admins").insert({ guild_id: G(), user_id: id }));
      toast("관리자로 지정했어요"); render();
    };
  }

  // ---------- 서버 (봇 주인 전용): 봇이 들어갔던 서버 목록 · 차단 ----------
  async function serversTab(v) {
    if (!state.botOwner) { v.innerHTML = `<div class="card muted">봇 주인만 볼 수 있어요.</div>`; return; }
    const [guilds, blocks] = await Promise.all([
      q(sb.from("web_guilds").select("guild_id::text,name,owner_id::text,owner_name,member_count,joined_at,left_at").order("left_at", { nullsFirst: true }).order("name")),
      q(sb.from("bot_blocklist").select("kind,target_id::text,note,created_at").order("created_at", { ascending: false })),
    ]);
    const blocked = new Set(blocks.map((b) => `${b.kind}:${b.target_id}`));
    const knownGuild = Object.fromEntries(guilds.map((g) => [g.guild_id, g.name]));
    const knownOwner = Object.fromEntries(guilds.map((g) => [g.owner_id, g.owner_name || g.owner_id]));
    v.innerHTML = `
      <div class="card">
        <h2>봇이 들어갔던 디스코드 서버 (${guilds.length})</h2>
        <p class="muted small">차단하면 봇이 1분 안에 그 디스코드 서버에서 나가고, 다시 초대돼도 바로 나가요. <b>주인 차단</b>은 그 사람이 주인인 디스코드 서버라면 어디든 막아요.</p>
        <div class="table-wrap"><table><thead><tr><th>디스코드 서버</th><th>디스코드 서버 주인</th><th>인원</th><th>들어간 날</th><th>상태</th><th></th></tr></thead><tbody>
          ${guilds.map((g) => {
            const gb = blocked.has(`guild:${g.guild_id}`), ob = blocked.has(`owner:${g.owner_id}`);
            return `<tr>
              <td><b>${esc(g.name)}</b><div class="muted small">${g.guild_id}</div></td>
              <td>${esc(g.owner_name || "-")}<div class="muted small">${g.owner_id || ""}</div></td>
              <td>${g.member_count ?? "-"}</td>
              <td>${g.joined_at ? fmtDate(g.joined_at) : "-"}</td>
              <td>${g.left_at ? `<span class="badge off">나감 ${fmtDate(g.left_at)}</span>` : `<span class="badge">사용 중</span>`}
                  ${gb ? `<span class="badge off">디스코드 서버 차단</span>` : ""}${ob ? `<span class="badge off">주인 차단</span>` : ""}</td>
              <td class="row">
                ${gb ? "" : `<button class="danger" data-block="guild" data-id="${g.guild_id}">디스코드 서버 차단</button>`}
                ${ob || !g.owner_id ? "" : `<button class="danger ghost" data-block="owner" data-id="${g.owner_id}">주인 차단</button>`}
              </td></tr>`;
          }).join("")}
        </tbody></table></div>
      </div>
      <div class="card">
        <h2>차단 목록 (${blocks.length})</h2>
        ${blocks.length ? `<table><tbody>${blocks.map((b) => `<tr>
            <td><span class="badge off">${b.kind === "guild" ? "디스코드 서버" : "디스코드 서버 주인"}</span></td>
            <td><b>${esc(b.kind === "guild" ? (knownGuild[b.target_id] || b.target_id) : (knownOwner[b.target_id] || b.target_id))}</b>
              <div class="muted small">${b.target_id}${b.note ? " · " + esc(b.note) : ""}</div></td>
            <td class="muted small">${fmtDate(b.created_at)}</td>
            <td><button data-unblock="${b.kind}" data-id="${b.target_id}">차단 해제</button></td></tr>`).join("")}</tbody></table>`
          : `<p class="muted">차단한 곳이 없어요.</p>`}
        <div class="row" style="margin-top:12px">
          <select id="bl-kind"><option value="guild">디스코드 서버 ID</option><option value="owner">디스코드 서버 주인 ID</option></select>
          <input id="bl-id" placeholder="디스코드 ID (숫자)" inputmode="numeric">
          <input id="bl-note" placeholder="메모 (선택)">
          <button class="danger" id="bl-add">ID로 차단</button>
        </div>
      </div>`;
    const block = async (kind, id, note) => {
      await q(sb.from("bot_blocklist").insert({ kind, target_id: id, note: note || null, created_at: kstIso(new Date()), created_by: state.me.id }));
      toast("차단했어요. 봇이 1분 안에 나가요."); render();
    };
    v.querySelectorAll("[data-block]").forEach((b) => (b.onclick = async () => {
      const what = b.dataset.block === "guild" ? "이 디스코드 서버" : "이 사람이 주인인 모든 디스코드 서버";
      const note = prompt(`${what}를 차단할까요? 메모(선택)를 남길 수 있어요.`);
      if (note === null) return;
      await block(b.dataset.block, b.dataset.id, note.trim());
    }));
    v.querySelectorAll("[data-unblock]").forEach((b) => (b.onclick = async () => {
      if (!confirm("차단을 해제할까요? (봇을 다시 초대해야 들어가요)")) return;
      await q(sb.from("bot_blocklist").delete().eq("kind", b.dataset.unblock).eq("target_id", b.dataset.id));
      toast("차단을 해제했어요"); render();
    }));
    $("#bl-add").onclick = async () => {
      const id = $("#bl-id").value.trim();
      if (!/^\d{15,21}$/.test(id)) return toast("디스코드 ID(숫자 17~20자리)를 넣어 주세요", true);
      if (!confirm("이 ID를 차단할까요?")) return;
      await block($("#bl-kind").value, id, $("#bl-note").value.trim());
    };
    srvTableCards(v.insertAdjacentElement("afterbegin", document.createElement("div")));
    noticeThemeCard(v.appendChild(document.createElement("div")));
  }

  // ---------- /공지 카드 기본 테마 (봇 주인 · 마스터, 12/16 사용자 "디폴트만 시즌에 맞춰서 내가 정해주면") ----------
  //   테마 목록 = notice_card_themes (그림 있는 것만 고를 수 있음). 쓸 사람 · 기간(notice_card_users)은 DB 값 — 여기선 안 바꿈
  async function noticeThemeCard(box) {
    let rows;
    const r0 = await sb.rpc("web_notice_themes");            // q() 안 씀: SQL 적용 전이면 오류 알림 없이 칸만 없음
    if (r0.error || !Array.isArray(r0.data)) { box.innerHTML = ""; return; }
    rows = r0.data;
    box.className = "card";
    box.innerHTML = `<h2>공지 카드 기본 테마 <span class="muted small">(봇 주인 · 마스터)</span></h2>
      <p class="muted small">/공지 쓰기 페이지에서 처음 골라져 있는 테마예요. 쓰는 사람은 다른 테마도 고를 수 있어요. 그림이 없는 테마는 고를 수 없어요.</p>
      <div class="row">${rows.map((t) => `<label class="chk"><input type="radio" name="nt-def" value="${t.id}" ${t.is_default ? "checked" : ""} ${t.has_art ? "" : "disabled"}> ${esc(t.name)}${t.has_art ? "" : " <span class=\"muted small\">(그림 없음)</span>"}</label>`).join("")}</div>`;
    box.querySelectorAll("[name=nt-def]").forEach((r) => (r.onchange = async () => {
      await q(sb.rpc("web_notice_default_set", { tid: +r.value }));
      toast(`공지 카드 기본 테마: ${rows.find((t) => String(t.id) === r.value).name}`); noticeThemeCard(box);
    }));
  }

  // ---------- 서버 표 · 이전 그룹 (봇 주인 · 마스터, 공지 「서버 현황 안내」 · 「서버 이전 안내」, 서버 규칙 12/09) ----------
  // 서버 표 = 연합 설정에서 길드 서버를 고르는 목록. 이전 그룹은 '어디로 옮길 수 있나'를 보여 줄 때만 (보스 키에 안 씀).
  async function srvTableCards(box) {
    const [servers, tgs] = await Promise.all([q(sb.rpc("web_game_servers")), q(sb.rpc("web_transfer_groups"))]);
    const byGroup = {}, offG = {};
    servers.forEach((x) => { (byGroup[x.server_group] ||= []).push(x.server); if (x.official_group) offG[x.server_group] = x.official_group; });
    // 표 정리 (12/10 사용자 "알아보겠냐"): 열 = 서버 그룹 · 공식 서버 그룹 · 번호 · 서버 · 공식 이름, 넣는 칸도 같은 열 아래에. 그룹 사이 굵은 선
    const rows = Object.entries(byGroup).flatMap(([g, l]) => l.map((sv, i) => {
      const x = servers.find((y) => y.server === sv) || {};
      return `<tr${i === 0 ? ' class="grp-first"' : ""}><td>${i === 0 ? `<b>${esc(g)}</b>` : ""}</td><td>${i === 0 ? esc(offG[g] || "") : ""}</td>
        <td>${x.server_no == null ? "" : esc(x.server_no)}</td><td><b>${esc(sv)}</b></td><td>${esc(x.official_name || "")}</td><td></td></tr>`;
    })).join("");
    box.innerHTML = `
      <div class="card">
        <h2>서버 표 <span class="muted small">(봇 주인 · 마스터)</span></h2>
        <p class="muted small">공지 「서버 현황 안내」의 서버를 넣어요. 연합 설정의 시즌 서버 설정은 이 표에서 서버를 골라요.</p>
        <p class="muted small"><b>서버 그룹</b> = 인터보스를 같이 보는 묶음 꼬리표(포세) · <b>서버</b> = 인터에서 머리 위에 붙는 꼬리표(포세1) · <b>공식 이름</b> = 공지 이름(포세이돈1). 같은 서버 꼬리표로 넣으면 고쳐요.</p>
        <div class="table-wrap"><table class="srv-tbl"><colgroup><col style="width:16%"><col style="width:18%"><col style="width:10%"><col style="width:16%"><col><col style="width:72px"></colgroup>
          <thead><tr><th>서버 그룹</th><th>공식 서버 그룹</th><th>번호</th><th>서버</th><th>공식 이름</th><th></th></tr></thead>
          <tbody>${rows || `<tr><td colspan="6" class="muted">아직 없어요.</td></tr>`}</tbody>
          <tfoot><tr><td><input id="gs-grp" placeholder="포세" maxlength="8"></td><td><input id="gs-og" placeholder="포세이돈" maxlength="10"></td>
            <td><input id="gs-no" type="number" min="1" max="99" placeholder="1"></td><td><input id="gs-srv" placeholder="포세1" maxlength="10"></td>
            <td><input id="gs-on" placeholder="포세이돈1" maxlength="12"></td><td><button class="primary" id="gs-add">넣기</button></td></tr></tfoot>
        </table></div>
      </div>
      <div class="card">
        <h2>이전 그룹 <span class="muted small">(봇 주인 · 마스터)</span></h2>
        <p class="muted small">공지 「서버 이전 안내」의 이전 기간과 이전 그룹이에요. 확정하면 디엠 [확정]과 같은 값이 돼요 (나중에 한 것이 남아요). 서버를 옮길 수 있는 곳을 보여 줄 때만 쓰고, 보스 기록에는 안 써요.</p>
        <div class="table-wrap"><table class="srv-tbl"><colgroup><col style="width:30%"><col style="width:20%"><col><col style="width:170px"></colgroup>
          <thead><tr><th>이전 기간</th><th>이전 그룹</th><th>공식 서버 그룹</th><th></th></tr></thead><tbody>
          ${tgs.map((t) => `<tr><td>${esc(t.starts_on)} ~ ${esc(t.ends_on)}</td><td><b>${esc(t.name)}</b></td><td>${esc(t.server_groups.split(",").join(" · "))}</td>
            <td>${t.confirmed ? `<span class="badge on">확정 ${esc(fmtDate(t.confirmed_at))}</span>` : `<button data-tgconf="${t.id}">확정</button>`}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">아직 없어요.</td></tr>`}
          </tbody>
          <tfoot><tr><td><div class="srv-dates"><input id="tg-s" type="date"><span>~</span><input id="tg-e" type="date"></div></td>
            <td><input id="tg-n" placeholder="일반 A" maxlength="30"></td><td><input id="tg-g" placeholder="헤르메스, 포세이돈, 헤라"></td>
            <td class="row"><label class="small"><input type="checkbox" id="tg-c"> 확정</label><button class="primary" id="tg-add">넣기</button></td></tr></tfoot>
        </table></div>
      </div>`;
    $("#gs-add", box).onclick = async () => {
      await q(sb.rpc("web_game_server_save", { srv: $("#gs-srv", box).value, sgroup: $("#gs-grp", box).value, sno: +$("#gs-no", box).value || null,
        oname: $("#gs-on", box).value || null, ogroup: $("#gs-og", box).value || null }));
      toast(`서버 표: ${$("#gs-srv", box).value} 넣음`); srvTableCards(box);
    };
    $("#tg-add", box).onclick = async () => {
      await q(sb.rpc("web_transfer_group_save", { tid: null, s_on: $("#tg-s", box).value, e_on: $("#tg-e", box).value,
        nm: $("#tg-n", box).value, sgroups: $("#tg-g", box).value, confirm: $("#tg-c", box).checked }));
      toast("이전 그룹 넣음"); srvTableCards(box);
    };
    box.querySelectorAll("[data-tgconf]").forEach((b) => (b.onclick = async () => {
      const t = tgs.find((x) => x.id === b.dataset.tgconf);
      await q(sb.rpc("web_transfer_group_save", { tid: t.id, s_on: t.starts_on, e_on: t.ends_on, nm: t.name, sgroups: t.server_groups, confirm: true }));
      toast("이전 그룹 확정"); srvTableCards(box);
    }));
  }

  // ---------- 길드원 화면 ----------
  async function memberBoardTab(v) {
    // 서버 규칙(12/09): 서버보스는 서버('포세1')마다, 인터보스는 서버 그룹('포세')마다. 기본 = 내 서버 · 내 서버 그룹
    //   서버 고르기 칸 = 봇 주인 · 마스터 · 수퍼바이저만 (web_srv_can_pick). 나머지는 DB가 내 서버 · 내 서버 그룹만 줌
    const [all, mine, canPick] = await Promise.all([q(sb.rpc("web_board", { gid: G() })), q(sb.rpc("web_my_scopes", { gid: G() })),
      q(sb.rpc("web_srv_can_pick", { gid: G() }))]);
    const scopes = [...new Set(all.map((r) => r.scope).filter(Boolean))].sort();
    const pick = !canPick ? scopes : state.boardScopes && state.boardScopes.gid === G() ? state.boardScopes.list
      : (mine || []).filter((x) => scopes.includes(x)).length ? mine : scopes;
    const rows = all.filter((r) => !r.scope || pick.includes(r.scope));
    const nowMs = Date.now();
    const when = (at) => {
      const p = kstParts(at), t = kstParts(new Date().toISOString());
      const day = p.y === t.y && p.mo === t.mo && p.d === t.d ? "" : `${pad(p.mo)}/${pad(p.d)} `;
      return `${day}${pad(p.h)}:${pad(p.mi)}`;
    };
    const left = (at) => {
      const m = Math.round((Date.parse(at) - nowMs) / 6e4);
      if (m <= 0) return "";
      return m >= 60 ? ` (${Math.floor(m / 60)}시간 ${m % 60}분 후)` : ` (${m}분 후)`;
    };
    const line = (r) => r.alive ? `🟢 <b>${esc(r.label)}</b> — 출현 중`
      : !r.at ? `⚪ <b>${esc(r.label)}</b> — 시간 모름`
      : Date.parse(r.at) <= nowMs ? `🔴 <b>${esc(r.label)}</b> — 출현 가능 (${when(r.at)}부터)`
      : `${r.kind === "schedule" ? "🗓️" : "⏳"} <b>${esc(r.label)}</b> — <b>${when(r.at)}</b> 출현${left(r.at)}`;
    v.innerHTML = `<div class="card"><h2>⚔️ 보스 현황</h2>
      <p class="muted small">읽기 전용이에요. 컷 · 보스 설정은 디스코드에서 해요. 30초마다 갱신돼요.</p>
      ${canPick && scopes.length > 1 ? `<div class="chips">${scopes.map((sc) => `<label><input type="checkbox" class="b-scope" value="${esc(sc)}" ${pick.includes(sc) ? "checked" : ""}> ${esc(sc)}${(mine || []).includes(sc) ? " (내 서버)" : ""}</label>`).join("")}</div>` : ""}
      ${(scopes.length > 1 ? scopes.filter((sc) => pick.includes(sc)) : [null]).map((sc) => {
        const list = rows.filter((r) => sc === null || r.scope === sc);
        return `${sc ? `<h3>${esc(sc)}</h3>` : ""}<div class="board-list">${list.map((r) => `<div>${line(r)}</div>`).join("") || `<p class="muted">아직 시각이 없어요 (첫 컷 대기).</p>`}</div>`;
      }).join("") || `<p class="muted">등록된 보스가 없어요.</p>`}</div>`;
    v.querySelectorAll(".b-scope").forEach((c) => (c.onchange = () => {
      state.boardScopes = { gid: G(), list: [...v.querySelectorAll(".b-scope:checked")].map((x) => x.value) };
      memberBoardTab(v);
    }));
  }

  async function memberAttendanceTab(v) {
    const cp = (await q(sb.rpc("web_cp", { gid: G() }))) || {};
    const segs = segmentsFrom(cp.cp_start, cp.cp_days, cp.checkpoints || [], cp.att_from);
    const now = kstParts(new Date().toISOString());
    if (state.period === undefined) state.period = segs.length ? "seg:0" : "month";
    const month = state.month || `${now.y}-${pad(now.mo)}`;
    const [y, mo] = month.split("-").map(Number);
    let start = `${y}-${pad(mo)}-01T00:00:00+09:00`;
    let end = mo === 12 ? `${y + 1}-01-01T00:00:00+09:00` : `${y}-${pad(mo + 1)}-01T00:00:00+09:00`;
    let label = `${y}년 ${mo}월`;
    if (state.period === "archive") state.period = segs.length ? "seg:0" : "month";   // 보관 보기는 관리자 탭(봇 주인)만
    if (state.period.startsWith("seg:") && segs[+state.period.slice(4)]) {
      const sg = segs[+state.period.slice(4)];
      start = sg.start; end = sg.end || "2999-01-01T00:00:00+09:00"; label = sg.label;
    } else if (cp.att_from && start < cp.att_from) {   // 월별: 보관 기준 이전은 서버가 안 줌 — 제목만 맞춤
      const md = cp.att_from.slice(5, 10).replace("-", "/");
      label += end <= cp.att_from ? " (보관 기간 — 기록 안 보임)" : ` (${md}부터)`;
    }
    // 기록은 전부, counted = 서버 출석 보기(관리자가 정함: 파머스/워페어 + 베이직/프랙티스)에 드는지 — 시트 · 봇과 같게 출석 / 전체 둘 다
    const rows = await q(sb.rpc("web_my_attendance", { gid: G(), s: start, e: end }));
    const all = rows.filter((r) => r.category !== "event" && !r.off && !r.fail_off);     // 레이드 Off 보스 · 처치 실패(내 길드가 안 셈)는 전체에서도 안 셈 (목록엔 '안 셈')
    const failCard = await attFailCard();
    const counted = all.filter((r) => r.counted !== false);
    const nb = counted.filter((r) => r.category === "battle").length;
    const icon = { battle: "🛡️", event: "📋" };
    v.innerHTML = `<div class="card">
      <div class="row"><h2 style="margin:0">내 출석</h2>
        <select id="a-period"><option value="month" ${state.period === "month" ? "selected" : ""}>월별</option>
          ${segs.map((sg, i) => `<option value="seg:${i}" ${state.period === `seg:${i}` ? "selected" : ""}>📍 ${esc(sg.label)}</option>`).join("")}</select>
        <input type="month" id="a-month" value="${month}" ${state.period === "month" ? "" : "hidden"}></div>
      <p class="muted">${esc(label)} · 출석 <b>${counted.length}회</b> (⚔️ 보스레이드 ${counted.length - nb} · 🛡️ 전투 ${nb}) · 전체 ${all.length}회${rows.some((r) => r.category === "event") ? ` · 📋 콘텐츠 ${rows.filter((r) => r.category === "event").length}회` : ""}${rows.some((r) => r.off) ? ` · 안 셈(레이드 Off 보스) ${rows.filter((r) => r.off).length}회` : ""}${rows.some((r) => r.fail_off && !r.off) ? ` · 안 셈(처치 실패) ${rows.filter((r) => r.fail_off && !r.off).length}회` : ""}</p>
      <p class="muted small">출석 = 디스코드 서버 출석 보기에 든 것 · 전체 = 빠진 보스 · 전투까지. '출석 제외'는 기록은 있지만 출석에는 안 세는 거예요.</p>
      <div class="board-list">${rows.map((r) => `<div><span class="muted">${fmtDate(r.at)}</span> ${icon[r.category] || "⚔️"} ${esc(r.label)}${r.failed ? ` <span class="badge off">처치 실패</span>` : ""}${r.off || r.fail_off ? ` <span class="badge off">안 셈</span>` : r.category !== "event" && r.counted === false ? ` <span class="badge off">출석 제외</span>` : ""}</div>`).join("") || `<p class="muted">기록 없음</p>`}</div></div>${failCard.html}`;
    failCard.wire(v);
    $("#a-month").onchange = (e) => { state.month = e.target.value; render(); };
    $("#a-period").onchange = (e) => { state.period = e.target.value; render(); };
  }

  async function memberVbellaTab(v) {
    const pm = (await q(sb.rpc("web_vb_perms", { gid: G() }))) || {};
    const whites = pm.white ? await q(sb.rpc("web_white_list", { gid: G() })) : [];
    v.innerHTML = `
      <div class="card">
        <h2>✒️ 버추얼 벨라 (게임 화면 위 도우미 앱)</h2>
        ${pm.on ? "" : `<p style="color:var(--warn)">이 디스코드 서버는 아직 버추얼 벨라를 켜지 않았어요. 관리자에게 물어보세요.</p>`}
        <ul class="vb-steps">
          <li><a href="vb-install.html" target="_blank" rel="noopener"><b>윈도우 설치 안내</b></a> — 폴더 준비 · 신뢰 등록 파일(bella_cert) · 백신 예외 · 되돌리기</li>
          <li><b>로그인</b> — 디스코드에서 <code>/벨라봇 인증</code> → 받은 코드를 앱 로그인 화면에 입력</li>
          <li><b>게임 닉네임 등록</b> — 디스코드에서 <code>/닉등록 게임닉</code></li>
        </ul>
        <div id="vb-dl"><p class="muted small">받기 파일 확인 중…</p></div>
      </div>
      <div class="card"><h2>☠️ 내가 등록한 데스노트</h2>
        <p class="muted small">잘못 등록한 이름은 [제외 신청]을 누르면 운영진이 확인하고 빼 줘요.</p>
        <div id="my-notes" class="board-list"><span class="muted small">불러오는 중…</span></div>
      </div>
      <div class="card"><h2>🤍 내 화이트리스트 (우리 쪽 부캐)</h2>
        ${pm.white ? `<p class="muted small">여기 넣은 닉네임은 데스노트에 있어도 적대 알림이 안 떠요. 나만 보여요.</p>
          <div class="members">${whites.map((w) => `<span class="member">${esc(w.name)}<button title="빼기" data-wdel="${esc(w.name)}">×</button></span>`).join("") || `<span class="muted small">비어 있어요</span>`}</div>
          <div class="row"><input id="w-new" placeholder="게임 닉네임"><button id="w-add">넣기</button></div>`
          : `<p class="muted small">🔒 이 디스코드 서버는 관리자만 화이트리스트를 등록할 수 있어요.</p>`}
      </div>
      <div class="card" id="vb-guide"></div>`;
    if (window.bellaGuide) window.bellaGuide($("#vb-guide"), pm);   // 권한 맞춤 가이드: 열린 기능만
    vbDownload($("#vb-dl"), pm);
    myNotes($("#my-notes"));
    const add = $("#w-add");
    if (add) add.onclick = async () => {
      const nm = $("#w-new").value.trim(); if (!nm) return;
      await q(sb.rpc("web_white_add", { gid: G(), nm })); toast(`${nm} 넣었어요`); render();
    };
    v.querySelectorAll("[data-wdel]").forEach((b) => (b.onclick = async () => {
      await q(sb.rpc("web_white_del", { gid: G(), nm: b.dataset.wdel })); toast("뺐어요"); render();
    }));
  }

  // ---------- 베타 테스터 (봇 주인만): 표 vb_beta (RLS = 봇 주인만 읽기 · 쓰기). 앱은 vb_me.beta 로 자기 것만 앎 ----------
  async function vbBeta(box) {
    if (!box) return;
    const [rows, users] = await Promise.all([
      q(sb.from("vb_beta").select("user_id::text,added_at").order("added_at")).catch(() => null),
      q(sb.from("web_users").select("user_id::text,display_name").eq("guild_id", G()).order("display_name")).catch(() => []),
    ]);
    const nm = Object.fromEntries(users.map((u) => [u.user_id, u.display_name]));
    if (rows === null) { box.innerHTML = `<h2>🧪 베타 테스터</h2><p class="muted small">⚠️ 명단을 불러오지 못했어요. 새로고침해 주세요.</p>`; return; }
    const have = new Set(rows.map((r) => r.user_id));
    box.innerHTML = `<h2>🧪 베타 테스터 <span class="muted small">(봇 주인만 · 모든 디스코드 서버 공통)</span></h2>
      <p class="muted small">베타 = 앱이 찰칵마다 사진을 PC · 폰에 남겨요. 베타가 아니면 끝까지 전송 못 한 사진만 남아요. 디스코드 서버 관리자는 바꿀 수 없어요.</p>
      <div class="members">${rows.map((r) => `<span class="member">${esc(nm[r.user_id] || r.user_id)} <span class="muted small">${esc(r.user_id)}</span><button title="빼기" data-bdel="${esc(r.user_id)}">×</button></span>`).join("") || `<span class="muted small">아무도 없어요</span>`}</div>
      <div class="row"><select id="vb-beta-pick"><option value="">+ 이 디스코드 서버 멤버에서 고르기</option>
          ${users.filter((u) => !have.has(u.user_id)).map((u) => `<option value="${esc(u.user_id)}">${esc(u.display_name)}</option>`).join("")}</select>
        <input id="vb-beta-id" placeholder="또는 디스코드 ID (숫자)" inputmode="numeric" style="width:14em"><button id="vb-beta-add">넣기</button></div>`;
    const add = async (id) => {
      if (!/^\d{15,20}$/.test(id)) return toast("디스코드 ID 는 숫자 15~20자리예요", true);
      if (have.has(id)) return toast("이미 베타예요");
      await q(sb.from("vb_beta").insert({ user_id: id, added_at: kstIso(new Date()), added_by: state.me.id }));
      toast(`베타: ${nm[id] || id} 넣었어요`); vbBeta(box);
    };
    box.querySelector("#vb-beta-pick").onchange = (e) => { if (e.target.value) add(e.target.value); };
    box.querySelector("#vb-beta-add").onclick = () => add(box.querySelector("#vb-beta-id").value.trim());
    box.querySelectorAll("[data-bdel]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`${nm[b.dataset.bdel] || b.dataset.bdel} 을(를) 베타에서 뺄까요?`)) return;
      await q(sb.from("vb_beta").delete().eq("user_id", b.dataset.bdel));
      toast("베타에서 뺐어요"); vbBeta(box);
    }));
  }

  // ---------- 버추얼 벨라 앱 받기 (윈도우 · 모바일) ----------
  // 파일은 Supabase Storage 비공개 버킷 'vb-builds' (공개 주소 없음). 받기 = 로그인 + 권한 → 2분짜리 서명 주소로 바로 내려받음.
  const VB_BUCKET = "vb-builds";
  const PLAT = { win: ["🖥️", "윈도우 앱", "Windows 10 · 11 (zip)"], mobile: ["📱", "모바일 앱", "안드로이드 10 이상 (apk)"] };
  const buildTag = (path) => (path.match(/-((?:test-)?[am]\d+)(?:-x86)?\./) || [])[1] || path.split("/").pop();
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
  // 64 · 32비트 받기 버튼 (32비트 짝이 있을 때만 둘): 이 PC 에 맞는 쪽을 크게(primary), 다른 쪽은 작게
  function bitButtons(r, label, bits, big) {
    const btn = (cls, path, bit) => `<button${cls ? ` class="${cls}"` : ""} data-get="${esc(path)}">${label} ${bit}비트 (${esc(buildTag(path))})</button>`;
    const mainCls = big ? "primary" : "";
    if (!r.path32) return btn(mainCls, r.path, 64);                        // 32비트 짝이 없는 판 = 64비트만
    const [m, o] = bits === 32 ? [[r.path32, 32], [r.path, 64]] : [[r.path, 64], [r.path32, 32]];
    return `${btn(mainCls, m[0], m[1])} ${btn("ghost small", o[0], o[1])}`;
  }

  const mb = (n) => `${(n / 1048576).toFixed(1)}MB`;
  async function vbFetch(path) {
    const name = path.split("/").pop();
    const { data, error } = await sb.storage.from(VB_BUCKET).createSignedUrl(path, 120, { download: name });
    if (error || !data?.signedUrl) { toast(`받기 실패: ${error?.message || "권한이 없어요"}`, "red"); return; }
    location.href = data.signedUrl;
  }
  // 플랫폼마다 한 줄: 🔒 권한 없음 / 아직 안 내보냄 / 받기 버튼 (한쪽만 될 때도 다른 쪽 상태가 보이게). pm = 내 받기 권한
  async function vbDownload(box, pm) {
    if (!box) return;
    let rows;
    try { rows = await q(sb.rpc("web_vb_download", { gid: G() })); }
    catch { box.innerHTML = `<p class="muted small">⚠️ 앱 받기 정보를 불러오지 못했어요. 새로고침해 주세요.</p>`; return; }
    const by = Object.fromEntries((rows || []).map((r) => [r.platform, r])), bits = await osBits();
    const guide = { win: `<a href="vb-install.html" target="_blank" rel="noopener">윈도우 설치 안내</a>`,
                    mobile: `<a href="vb-install-mobile.html" target="_blank" rel="noopener">모바일 설치 안내</a>` };
    box.innerHTML = Object.entries(PLAT).map(([k, [ic, nm, os]]) => {
      const r = by[k];
      if (!pm?.["download_" + k]) return `<div class="row" style="margin:8px 0"><b>${ic} ${nm}</b>
          <span class="muted small">🔒 받기 권한이 없어요 — 관리자에게 받기 권한을 켜 달라고 해 주세요.</span></div>`;
      if (!r) return `<div class="row" style="margin:8px 0"><b>${ic} ${nm}</b>
          <span class="muted small">아직 이 디스코드 서버에 내보낸 ${nm}이 없어요.</span></div>`;
      return `<div class="row" style="margin:8px 0">${k === "win" ? bitButtons(r, `${ic} ${nm} 받기`, bits, true) : `<button class="primary" data-get="${esc(r.path)}">${ic} ${nm} 받기 (${esc(buildTag(r.path))})</button>`}
          <span class="muted small">${os} · ${mb(r.size)} · 올린 날 ${fmtDate(r.uploaded_at)} · ${guide[k]}</span></div>
        ${k === "win" ? `<p class="muted small">받은 zip 을 풀어 윈도우 설치 안내대로 해 주세요.</p>`
          : `<p class="muted small">폰에서 받아 열어요. '출처를 알 수 없는 앱'은 설치할 때만 허용하고 끝나면 다시 꺼 주세요. 막히면 모바일 설치 안내를 봐 주세요. 로그인은 디스코드 <code>/벨라봇 인증</code> 코드로 해요 (PC 하나 · 폰 하나까지).</p>`}`;
    }).join("") + (rows && rows.length ? `<p class="muted small">받기 주소는 2분 동안만 열려요. 파일은 남에게 넘기지 마세요.</p>` : "");
    // PC 어드밴스판(베타용, 모바일은 Lite 하나): 베타 테스터(+ 봇 주인)에게만, 봇 주인이 올린 가장 최근 것 (SQL web_vb_adv)
    const adv = await q(sb.rpc("web_vb_adv")).catch(() => []);
    if (adv && adv.length) box.insertAdjacentHTML("beforeend", `<p class="muted small" style="margin-top:12px">🧪 베타 테스터 전용</p>` +
      adv.map((r) => `<div class="row" style="margin:8px 0">${bitButtons(r, "🧪 PC 어드밴스판 받기", bits, false)}
          <span class="muted small">${mb(r.size)} · 올린 날 ${fmtDate(r.uploaded_at)} · 시험 기능이 들어 있어요</span></div>`).join(""));
    box.querySelectorAll("[data-get]").forEach((b) => (b.onclick = () => vbFetch(b.dataset.get)));
  }
  // 관리자: 길드원에게 내보낼 빌드를 윈도우 · 모바일 따로 고름. 봇 주인: 빌드 올리기 · 지우기
  async function vbBuilds(box, st, after) {
    if (!box) return;
    const list = await q(sb.rpc("web_vb_builds", { gid: G() })).catch(() => []);
    const of = (k) => list.filter((b) => b.path.startsWith(k + "/") && !/-x86\.[A-Za-z0-9]+$/.test(b.path));   // 32비트 짝(-x86)은 고르지 않음 — 64비트를 고르면 같이 따라감
    const cur = { win: st.vb_win_build || "", mobile: st.vb_mobile_build || "" };
    box.innerHTML = `<h2>📦 길드원에게 내보낼 앱</h2>
      <p class="muted small">고른 빌드만 길드원에게 보여요 (위 길드원 권한에서 윈도우 · 모바일 받기를 켠 경우). 관리자는 권한과 상관없이 받을 수 있어요.</p>
      ${Object.entries(PLAT).map(([k, [ic, nm]]) => `<div class="row"><b>${ic} ${nm}</b>
        <select class="vb-pick" data-k="${k}"><option value="">내보내지 않음</option>
          ${of(k).map((b) => `<option value="${esc(b.path)}" ${b.path === cur[k] ? "selected" : ""}>${esc(buildTag(b.path))} · ${mb(b.size)} · ${fmtDate(b.uploaded_at)}</option>`).join("")}
          ${cur[k] && !of(k).some((b) => b.path === cur[k]) ? `<option value="${esc(cur[k])}" selected>${esc(buildTag(cur[k]))} (파일 없음)</option>` : ""}</select>
        ${cur[k] ? `<button class="ghost small" data-try="${esc(cur[k])}">받아 보기</button>` : ""}</div>`).join("")}
      ${state.botOwner ? `<details><summary><b>⬆️ 빌드 올리기 · 지우기</b> <span class="muted small">(봇 주인만 · 파일 50MB까지)</span></summary>
        <div class="row"><select id="vb-up-k"><option value="win">🖥️ 윈도우 배포판 (VirtualBella-aNN.zip)</option><option value="mobile">📱 모바일 배포판 (VBLite-mNN.apk)</option>
            <option value="win-adv">🧪 PC 어드밴스판 (베타만)</option><option value="grp">💰 Bella-GRP (Bella-GRP-aNN.zip)</option></select>
          <input type="file" id="vb-up-f" accept=".zip,.apk"><button id="vb-up">올리기</button></div>
        <div class="board-list">${list.map((b) => `<div>${esc(b.path)} <span class="muted small">${mb(b.size)} · ${fmtDate(b.uploaded_at)}</span>
          <button class="ghost small" data-del="${esc(b.path)}">지우기</button></div>`).join("") || `<p class="muted small">올린 빌드 없음</p>`}</div></details>
      <details id="vb-upd"><summary><b>⟳ 자동 업데이트</b> <span class="muted small">(봇 주인만)</span></summary>
        <div class="row"><select id="vb-upd-app"><option value="pc">PC</option><option value="pc-adv">PC 어드밴스판</option><option value="grp">Bella-GRP</option><option value="a2b">Ask2Bella</option></select>
          <select id="vb-upd-tg"><option value="windows-x86_64">windows-x86_64</option><option value="windows-i686">windows-i686</option></select>
          <label class="small">설치 파일 <input type="file" id="vb-upd-f" accept=".exe"></label>
          <label class="small">.sig <input type="file" id="vb-upd-sig" accept=".sig"></label></div>
        <div class="row"><input id="vb-upd-ver" placeholder="버전" size="22"><input id="vb-upd-notes" placeholder="메모" style="flex:1"><button id="vb-upd-go">올리기</button></div>
        <div class="board-list" id="vb-upd-list"></div>
        <h3 class="small">업데이트 실패 기록</h3><div class="board-list" id="vb-upd-logs"></div></details>` : ""}`;
    box.querySelectorAll(".vb-pick").forEach((x) => (x.onchange = async () => {
      await q(sb.from("boss_settings").upsert({ guild_id: G(), [x.dataset.k === "win" ? "vb_win_build" : "vb_mobile_build"]: x.value || null }, { onConflict: "guild_id" }));
      st[x.dataset.k === "win" ? "vb_win_build" : "vb_mobile_build"] = x.value || null;
      toast(`${PLAT[x.dataset.k][1]}: ${x.value ? buildTag(x.value) : "내보내지 않음"}`); vbBuilds(box, st, after); after();
    }));
    box.querySelectorAll("[data-try]").forEach((b) => (b.onclick = () => vbFetch(b.dataset.try)));
    const up = box.querySelector("#vb-up");
    if (up) up.onclick = async () => {
      const k = box.querySelector("#vb-up-k").value, f = box.querySelector("#vb-up-f").files[0];
      if (!f) return toast("파일을 골라 주세요", "red");
      const isWin = k !== "mobile", ext = isWin ? ".zip" : ".apk";   // grp = Bella-GRP 도 윈도우 zip (분배 탭 받기, SQL div_grp_build)
      if (!f.name.toLowerCase().endsWith(ext)) return toast(`${k === "grp" ? "Bella-GRP" : isWin ? "윈도우" : "모바일"}은(는) ${ext} 파일이에요`, "red");
      if (!/^[\w.\-]+$/.test(f.name)) return toast("파일 이름은 영문 · 숫자 · - . _ 만 (예: VBLite-m15.apk)", "red");
      up.disabled = true; up.textContent = "올리는 중…";
      const { error } = await sb.storage.from(VB_BUCKET).upload(`${k}/${f.name}`, f,
        { upsert: false, contentType: isWin ? "application/zip" : "application/vnd.android.package-archive" });
      if (error) { up.disabled = false; up.textContent = "올리기"; return toast(`올리기 실패: ${error.message}`, "red"); }
      toast(k.endsWith("-adv") ? `${f.name} 올렸어요 — 베타 테스터에게 가장 최근 어드밴스판으로 바로 보여요`
        : k === "grp" ? `${f.name} 올렸어요 — 분배 탭에 가장 최근 Bella-GRP 로 바로 보여요` : `${f.name} 올렸어요 — 위에서 골라야 길드원에게 보여요`);
      vbBuilds(box, st, after); after();
    };
    if (state.botOwner) vbUpdates(box);
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`${b.dataset.del} 을(를) 지울까요? 이 빌드를 고른 디스코드 서버는 받기가 안 보여요.`)) return;
      const { error } = await sb.storage.from(VB_BUCKET).remove([b.dataset.del]);
      if (error) return toast(`지우기 실패: ${error.message}`, "red");
      toast("지웠어요"); vbBuilds(box, st, after); after();
    }));
  }

  // 자동 업데이트 판 (봇 주인, 12/17 총괄): NSIS 설치 파일 → Storage upd/<app>/ · .sig 내용 · 버전(빌드 태그 전체, v 없이) · 메모 → web_vb_release_add
  //   앱은 Edge Function vb-update 로 켜진(enabled) 판 중 가장 최근 것을 받음 (SQL app_update.sql). 올린 판은 꺼진 채로 — [다시 켜기] 는 사용자 허락 뒤 (12/17 "업로드는 하고 배포만 아니라고")
  async function vbUpdates(box) {
    const list = box.querySelector("#vb-upd-list"), logs = box.querySelector("#vb-upd-logs");
    if (!list) return;
    const APP = { pc: "PC", "pc-adv": "PC 어드밴스판", grp: "Bella-GRP", a2b: "Ask2Bella" };   // 색 이모지 없이 (사용자 규칙)
    const draw = async () => {
      const rows = await q(sb.rpc("web_vb_releases")).catch(() => []);
      list.innerHTML = rows.map((r) => `<div>${APP[r.app] || esc(r.app)} <b>${esc(r.version)}</b> <span class="muted small">${esc(r.target)}</span> <span class="muted small">${fmtDate(r.pub_date)}${r.notes ? ` · ${esc(r.notes)}` : ""}</span>
          ${r.enabled ? `<button class="ghost small" data-rel-off="${r.id}">내리기</button>` : `<span class="badge off">내림</span> <button class="ghost small" data-rel-on="${r.id}">다시 켜기</button>`}
          ${r.force ? `<span class="badge">강제</span> <button class="ghost small" data-force-off="${r.id}">강제 끄기</button>` : `<button class="ghost small" data-force-on="${r.id}">강제 켜기</button>`}</div>`).join("")
        || `<p class="muted small">올린 판 없음</p>`;
      list.querySelectorAll("[data-rel-off],[data-rel-on]").forEach((b) => (b.onclick = async () => {
        const off = !!b.dataset.relOff;
        if (!confirm(off ? "이 판을 내릴까요? 앱은 그 전 판을 최신으로 봐요." : "이 판을 켤까요? 받기 권한이 있는 앱에 자동으로 깔려요.")) return;
        await q(sb.rpc("web_vb_release_enable", { rid: +(b.dataset.relOff || b.dataset.relOn), on_: !off }));
        toast(off ? "내렸어요" : "다시 켰어요"); draw();
      }));
      // 강제 (12/17 사용자 "서버가 옛 판을 못 받는 경우만 [나중에] 없이 강제")
      list.querySelectorAll("[data-force-on],[data-force-off]").forEach((b) => (b.onclick = async () => {
        const on = !!b.dataset.forceOn;
        if (!confirm(on ? "이 판을 강제로 할까요? 앱이 [나중에] 없이 바로 깔아요." : "강제를 끌까요?")) return;
        await q(sb.rpc("web_vb_release_force", { rid: +(b.dataset.forceOn || b.dataset.forceOff), on_: on }));
        toast(on ? "강제로 했어요" : "강제를 껐어요"); draw();
      }));
      const lg = await q(sb.rpc("web_vb_update_logs", { lim: 50 })).catch(() => []);
      logs.innerHTML = lg.map((l) => `<div class="small">${fmtDate(l.at)} · ${APP[l.app] || esc(l.app || "")} · ${esc(l.from_ver || "")} → ${esc(l.to_ver || "")} · ${esc(l.stage)} · ${esc(l.user_id)}
          <span class="muted">${esc(l.error || "")}</span></div>`).join("") || `<p class="muted small">기록 없음</p>`;
    };
    draw();
    const go = box.querySelector("#vb-upd-go");
    go.onclick = async () => {
      const app = box.querySelector("#vb-upd-app").value, tg = box.querySelector("#vb-upd-tg").value, f = box.querySelector("#vb-upd-f").files[0], sf = box.querySelector("#vb-upd-sig").files[0];
      const ver = box.querySelector("#vb-upd-ver").value.trim().replace(/^v/i, ""), notes = box.querySelector("#vb-upd-notes").value.trim();
      if (!f || !sf) return toast("설치 파일과 .sig 를 골라 주세요", "red");
      if (!f.name.toLowerCase().endsWith(".exe")) return toast("설치 파일은 .exe 예요", "red");
      if (!/^[\w.\-]+$/.test(f.name)) return toast("파일 이름은 영문 · 숫자 · - . _ 만", "red");
      if (!/^[0-9A-Za-z][0-9A-Za-z.+\-]{0,63}$/.test(ver)) return toast("버전을 넣어 주세요 (빌드 태그 전체, v 없이)", "red");
      const sig = (await sf.text()).trim();
      if (!sig) return toast(".sig 가 비었어요", "red");
      const path = `upd/${app}/${tg}/${f.name}`;   // 64 · 32비트 설치 파일 이름이 같아도 겹치지 않게
      go.disabled = true; go.textContent = "올리는 중…";
      const done = () => { go.disabled = false; go.textContent = "올리기"; };
      const { error } = await sb.storage.from(VB_BUCKET).upload(path, f, { upsert: false, contentType: "application/vnd.microsoft.portable-executable" });
      if (error) { done(); return toast(`올리기 실패: ${error.message}`, "red"); }
      try { await q(sb.rpc("web_vb_release_add", { app_: app, version_: ver, path_: path, sig, notes_: notes, target_: tg })); }
      catch (e) { await sb.storage.from(VB_BUCKET).remove([path]); done(); return; }   // 판 정보가 안 들어가면 파일도 지움 (q 가 오류를 띄움)
      done(); toast(`${APP[app]} ${ver} ${tg} 올렸어요 (꺼진 채로)`);
      ["#vb-upd-f", "#vb-upd-sig", "#vb-upd-ver", "#vb-upd-notes"].forEach((id) => (box.querySelector(id).value = ""));
      draw();
    };
  }

  async function myNotes(box) {
    if (!box) return;
    const rows = await q(sb.rpc("web_my_notes", { gid: G() }));
    box.innerHTML = rows.map((n) => `<div><b>${esc(n.name)}</b>
        <span class="muted small">${esc((n.aliases || "").split("\n").filter(Boolean).join(", "))} · ${fmtDate(n.created_at)}</span>
        ${n.pending ? `<span class="badge off">제외 신청 중</span>` : `<button class="ghost small" data-req="${esc(n.name)}">제외 신청</button>`}</div>`).join("")
      || `<span class="muted small">내가 등록한 이름이 없어요.</span>`;
    box.querySelectorAll("[data-req]").forEach((b) => (b.onclick = async () => {
      const why = prompt(`'${b.dataset.req}' 제외 신청 — 이유를 적어 주세요 (예: 잘못 찍음, 우리 쪽 사람)`, "");
      if (why === null) return;
      await q(sb.rpc("web_note_request", { gid: G(), nm: b.dataset.req, reason: why }));
      toast("제외 신청했어요. 운영진이 확인하면 빠져요"); myNotes(box);
    }));
  }

  const MEMBER_TABS = { bosses: memberBoardTab, attendance: memberAttendanceTab, vbella: memberVbellaTab, dividend: (v) => window.bellaDividend(v) };

  const TABS = { bosses: bossesTab, settings: settingsTab, battles: battlesTab, attendance: attendanceTab, match: matchTab, admins: adminsTab, servers: serversTab, vbella: vbellaTab, dividend: (v) => window.bellaDividend(v) };
  // 설정 도우미(setup-helper.js)가 각 카드와 같은 함수 · 상수로 읽고 저장하게 빌려줌
  window.BELLA_WEB = { sb, q, G, state, toast, render, segmentsOf, kstParts, fmtDate, suggestCats, cleanCats, unionBox, srvTableCards, esc, pad, localToKst, kstToLocal, BATTLE_TYPES, FARM_DEFAULT, FB_GROUPS, FB_REC, FB_MAX, buildTag, mb };
  start();
})();
