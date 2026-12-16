// /공지 벨라 테마 공지 카드 — 쓰기 페이지 (notice-card.html, 파일 이름: notice.js 는 총괄의 안내 팝업) + 카드 그리기 (12/16 사용자, 설계 docs/reports/notice-card-design-2026-12-16.md)
// 미리보기와 올리는 PNG 는 같은 draw() — 어긋날 일 없음. 봇은 받은 PNG 를 올리기만.
// 열기: 봇 /공지 버튼 주소 #notice?code=<1회용 코드> (index.html 이 이리로 넘김) · notice-card.html#<코드> 도 됨 → notice_open → 페이지 세션 (sessionStorage, 연 뒤엔 시간 제한 없음 · 쓸 사람 기한만)
// 본문 표시: **굵게** · __밑줄__ · ~~취소선~~ · [금]금빛[/금] · [라]라벤더[/라] · 줄 앞 '• ' = 목록 · 한 줄 '---' = 구분선
//   · 줄 앞 [가운데] · [오른쪽] = 그 줄 정렬 (없으면 왼쪽, 제목 칸도 같음). 글꼴 · 크기 · 그림 넣기는 없음 (사용자 결정)
//   12/16 사용자 "정렬이랑 볼드, 밑줄, 취소선을 넣고 일시를 빼는게 낫겠는데." → 날짜 · 시각 넣기 뺌, 밑줄 · 취소선 선 색 = 글자색
(function () {
  const N = {};
  // ---------- 판 크기 · 자리 (가로 1600 고정, 세로는 글 길이) ----------
  N.W = 1600;
  N.BELLA_H = 900;                 // 벨라 전신 그리는 높이 = 카드 최소 높이 (발끝 = 카드 왼쪽 아래, 머리는 테두리 위로 살짝)
  N.FRAME = { out: 24, top: 46 };  // 테두리 안쪽 여백 (위는 벨라 머리 · 장식이 걸치게 조금 더)
  N.PAD = { top: 120, bottom: 90, right: 96, gap: 56 };   // 글 칸 여백 (위 = 우상단 장식 자리)
  N.FONT = "'Pretendard','Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";
  N.SIZE = { title: 76, body: 44, lh: 1.5, min: 0.6 };
  const DEF = { bg: ["#1b1f44", "#0c0f26"], text: "#f3f0ff", gold: "#e6c36a", lav: "#c4b5fd", frameGold: "#d9b25f", frameLav: "#a78bfa", glow: "rgba(167,139,250,.75)" };
  N.colors = (style) => Object.assign({}, DEF, style || {});

  // ---------- 본문 읽기: 블록(p · li · hr · gap, 정렬) + 글 조각(굵게 · 밑줄 · 취소선 · 색) ----------
  N.parseInline = function (s) {
    const runs = []; let b = false, u = false, x = false, c = null, buf = "";
    const push = () => { if (buf) { runs.push({ t: buf, b, c, u, s: x }); buf = ""; } };
    for (let i = 0; i < s.length;) {
      const rest = s.slice(i);
      if (rest.startsWith("**")) { push(); b = !b; i += 2; continue; }
      if (rest.startsWith("__")) { push(); u = !u; i += 2; continue; }
      if (rest.startsWith("~~")) { push(); x = !x; i += 2; continue; }
      const m = rest.match(/^\[(\/?)(금|라)\]/);
      if (m) { push(); c = m[1] ? null : (m[2] === "금" ? "gold" : "lav"); i += m[0].length; continue; }
      buf += s[i]; i++;
    }
    push();
    return runs;
  };
  const ALIGN = { 왼쪽: "left", 가운데: "center", 오른쪽: "right" };
  N.splitAlign = function (line) {   // '[가운데] 글' → ['center', '글']
    const m = String(line || "").match(/^\s*\[(왼쪽|가운데|오른쪽)\]\s?/);
    return m ? [ALIGN[m[1]], line.slice(m[0].length)] : ["left", String(line || "")];
  };
  N.parseBody = function (text) {
    return String(text || "").replace(/\r/g, "").split("\n").map((raw) => {
      const [align, line] = N.splitAlign(raw);
      if (/^\s*-{3,}\s*$/.test(line)) return { type: "hr" };
      if (!line.trim()) return { type: "gap" };
      const li = line.match(/^\s*[•·]\s?(.*)$/);
      return li ? { type: "li", align, runs: N.parseInline(li[1]) } : { type: "p", align, runs: N.parseInline(line) };
    });
  };

  // ---------- 줄 나누기 · 자리 계산 (measure(font, 글) → 너비. 화면 없이 시험 가능) ----------
  const font = (px, bold) => `${bold ? "700" : "400"} ${Math.round(px)}px ${N.FONT}`;
  function wrapRuns(runs, maxW, px, measure, indent) {
    // 글자 단위로 쪼개 공백에서 끊고, 공백이 없으면 글자에서 끊음
    const toks = [];
    runs.forEach((r) => (r.t.match(/\s+|[^\s]/g) || []).forEach((ch) => toks.push({ t: ch, b: r.b, c: r.c, u: r.u, s: r.s })));
    const lines = []; let cur = [], w = indent, lastSp = -1;
    const wOf = (k) => measure(font(px, k.b), k.t);
    for (const k of toks) {
      const kw = wOf(k);
      if (w + kw > maxW && cur.length) {
        if (/\s/.test(k.t)) { lines.push(cur); cur = []; w = indent; lastSp = -1; continue; }
        if (lastSp > 0) { const keep = cur.slice(0, lastSp), carry = cur.slice(lastSp + 1); lines.push(keep); cur = carry; w = indent + carry.reduce((a, x) => a + wOf(x), 0); }
        else { lines.push(cur); cur = []; w = indent; }
        lastSp = -1;
      }
      if (/\s/.test(k.t)) { if (!cur.length) continue; lastSp = cur.length; }
      cur.push(k); w += kw;
    }
    if (cur.length) lines.push(cur);
    // 같은 모양 글자 묶기
    return lines.map((ln) => ln.reduce((a, k) => { const p = a[a.length - 1]; if (p && p.b === k.b && p.c === k.c && p.u === k.u && p.s === k.s) p.t += k.t; else a.push({ ...k }); return a; }, []));
  }
  N.layout = function (doc, measure, bellaW) {
    const x0 = N.FRAME.out + Math.round(bellaW) + N.PAD.gap, x1 = N.W - N.FRAME.out - N.PAD.right, maxW = x1 - x0;
    const blocks = N.parseBody(doc.body);
    // 한 줄의 너비 → 정렬 자리 (왼쪽 = x0+들여쓰기, 가운데 · 오른쪽 = 글 칸 안에서)
    const lineW = (ln, px) => ln.reduce((a, k) => a + measure(font(px, k.b), k.t), 0);
    const place = (align, w, ind) => align === "center" ? x0 + ind + Math.max(0, (maxW - ind - w) / 2) : align === "right" ? x0 + Math.max(ind, maxW - w) : x0 + ind;
    const [tAlign, tText] = N.splitAlign((doc.title || "").trim());
    const tRuns = N.parseInline(tText.trim()).map((r) => ({ ...r, b: true, c: r.c || "gold" }));   // 제목 = 굵게 · 금빛 (색 · 밑줄 · 취소선은 고른 대로)
    const run = (s) => {
      const tp = N.SIZE.title * s, bp = N.SIZE.body * s, lh = bp * N.SIZE.lh, items = [];
      let y = 0;
      if (tRuns.length) {
        wrapRuns(tRuns, maxW, tp, measure, 0).forEach((ln) => { items.push({ y: y + tp, x: place(tAlign, lineW(ln, tp), 0), px: tp, runs: ln }); y += tp * 1.3; });
        y += bp * 0.5;
      }
      const bullet = measure(font(bp, false), "•  ");
      blocks.forEach((bk) => {
        if (bk.type === "gap") { y += lh * 0.6; return; }
        if (bk.type === "hr") { items.push({ hr: true, y: y + lh * 0.45, x: x0, w: maxW }); y += lh * 0.9; return; }
        const ind = bk.type === "li" ? bullet : 0;
        wrapRuns(bk.runs, maxW, bp, measure, ind).forEach((ln, i) => {
          const x = place(bk.align, lineW(ln, bp), ind);
          items.push({ y: y + bp, x, px: bp, runs: ln, dot: bk.type === "li" && i === 0 ? x - ind : null });
          y += lh;
        });
      });
      return { items, textH: y, scale: s };
    };
    const limit = N.BELLA_H * 2 - N.PAD.top - N.PAD.bottom;   // 벨라 키 2배 넘으면 글자 줄임
    let s = 1, L = run(s);
    while (L.textH > limit && s > N.SIZE.min + 1e-9) { s = Math.max(N.SIZE.min, +(s - 0.05).toFixed(2)); L = run(s); }
    const H = Math.max(N.BELLA_H, Math.ceil(L.textH + N.PAD.top + N.PAD.bottom));
    // 글이 짧으면 세로 가운데 쯤 (위 장식 자리는 비움)
    const free = H - N.PAD.top - N.PAD.bottom - L.textH, dy = N.PAD.top + Math.max(0, free * 0.42);
    L.items.forEach((it) => (it.y += dy));
    return { items: L.items, H, scale: s, tooLong: L.textH > limit, x0, x1 };
  };

  // ---------- 그리기 ----------
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // imgs = { bella: Image|null, deco: Image|null }. 돌려줌 = layout (tooLong 이면 그리긴 하되 올리기 막음)
  N.draw = function (canvas, theme, imgs, doc) {
    const ctx = canvas.getContext("2d"), C = N.colors(theme && theme.style);
    const bella = imgs && imgs.bella, deco = imgs && imgs.deco;
    const bellaW = bella ? N.BELLA_H * bella.naturalWidth / bella.naturalHeight : 520;
    const L = N.layout(doc, (f, t) => { ctx.font = f; return ctx.measureText(t).width; }, bellaW);
    canvas.width = N.W; canvas.height = L.H;
    const o = N.FRAME.out, top = N.FRAME.top, fw = N.W - o * 2, fh = L.H - top - o;
    ctx.clearRect(0, 0, N.W, L.H);
    // 바탕
    const g = ctx.createLinearGradient(0, top, 0, L.H);
    g.addColorStop(0, C.bg[0]); g.addColorStop(1, C.bg[1] || C.bg[0]);
    rr(ctx, o, top, fw, fh, 26); ctx.fillStyle = g; ctx.fill();
    // 테두리: 금 바깥선 + 라벤더 안쪽선 + 라벤더 빛 번짐 + 모서리 금 장식
    ctx.save(); ctx.shadowColor = C.glow; ctx.shadowBlur = 34;
    rr(ctx, o + 14, top + 14, fw - 28, fh - 28, 18); ctx.strokeStyle = C.frameLav; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    rr(ctx, o, top, fw, fh, 26); ctx.strokeStyle = C.frameGold; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = C.frameGold;
    [[o, top], [o + fw, top], [o, top + fh], [o + fw, top + fh]].forEach(([x, y]) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore();
    });
    // 글
    L.items.forEach((it) => {
      if (it.hr) {
        const lg = ctx.createLinearGradient(it.x, 0, it.x + it.w, 0);
        lg.addColorStop(0, "rgba(0,0,0,0)"); lg.addColorStop(0.15, C.gold); lg.addColorStop(0.85, C.gold); lg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = lg; ctx.fillRect(it.x, it.y, it.w, 2); return;
      }
      ctx.textBaseline = "alphabetic";
      if (it.dot != null) { ctx.font = font(it.px, true); ctx.fillStyle = C.gold; ctx.fillText("•", it.dot, it.y); }
      let x = it.x;
      it.runs.forEach((r) => {
        ctx.font = font(it.px, r.b); ctx.fillStyle = r.c === "gold" ? C.gold : r.c === "lav" ? C.lav : C.text;
        ctx.fillText(r.t, x, it.y);
        const w = ctx.measureText(r.t).width, th = Math.max(2, Math.round(it.px * 0.06));
        if (r.u) ctx.fillRect(x, it.y + Math.round(it.px * 0.12), w, th);    // 밑줄 · 취소선 = 글자색 그대로
        if (r.s) ctx.fillRect(x, it.y - Math.round(it.px * 0.32), w, th);
        x += w;
      });
    });
    // 우상단 장식 (테두리 모서리에 걸침)
    if (deco) { const dh = 260, dw = dh * deco.naturalWidth / deco.naturalHeight; ctx.drawImage(deco, N.W - o - dw + 40, top - 40, dw, dh); }
    // 벨라: 발끝 = 카드 왼쪽 아래, 맨 위에 그림 (머리는 테두리 위로)
    if (bella) ctx.drawImage(bella, o + 6, L.H - N.BELLA_H, bellaW, N.BELLA_H);
    return L;
  };

  window.BellaNotice = N;
  if (typeof document === "undefined" || !document.getElementById("nt-app")) return;   // 시험(node)이나 다른 페이지에선 그리기 함수만

  // ---------- 쓰기 페이지 ----------
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cfg = window.BOT_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  const say = (msg, bad) => { const t = $("#nt-msg"); t.textContent = msg || ""; t.className = bad ? "bad" : ""; };
  const ART = "notice/themes/";
  const S = { sess: "", info: null, theme: null, imgs: {}, L: null };
  const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = ART + src; });

  async function start() {
    const h = (location.hash || "").replace(/^#/, ""), qm = h.match(/(?:^|[?&])code=([^&]+)/);
    const code = decodeURIComponent(qm ? qm[1] : h.replace(/^notice[=/]?/, "")).trim();
    let sess = "";
    try { sess = sessionStorage.getItem("notice_sess") || ""; } catch (e) {}
    if (code) {
      try { sess = await rpc("notice_open", { code_: code }); try { sessionStorage.setItem("notice_sess", sess); } catch (e) {} }
      catch (e) { if (!sess) return fail(e.message); }       // 이미 연 코드 + 이 탭에 세션이 있으면 (새로고침) 그대로
      history.replaceState(null, "", location.pathname);    // 주소에서 코드 지움
    }
    if (!sess) return fail("디스코드에서 /공지 를 눌러 받은 [공지 쓰기] 버튼으로 열어 주세요.");
    S.sess = sess;
    try { S.info = await rpc("notice_info", { sess }); } catch (e) { return fail(e.message); }
    // 테마: 그림이 실제로 뜨는 것만
    const th = [];
    for (const t of S.info.themes || []) { const b = await loadImg(t.bella); if (b) th.push({ ...t, img: b, decoImg: await loadImg(t.deco) }); }
    if (!th.length) return fail("아직 쓸 수 있는 테마 그림이 없어요.");
    S.themes = th;
    S.theme = th.find((t) => t.id === S.info.default_theme) || th[0];
    $("#nt-app").hidden = false;
    $("#nt-who").textContent = `${S.info.name || ""}${S.info.until ? ` · ${S.info.until.slice(5, 10).replace("-", "/")} ${S.info.until.slice(11, 16)}까지` : ""}`;
    drawChannels(); drawThemes(); restore(); wire(); paint();
  }
  function fail(msg) { $("#nt-app").hidden = true; $("#nt-stop").hidden = false; $("#nt-stop-msg").textContent = msg; }

  // 올릴 곳: 봇이 넘긴 공지 후보만 (웹은 디스코드 채널을 직접 못 봄). 없으면 봇이 '공지사항' 채널을 새로 만듦 (사용자 12/16)
  function drawChannels() {
    const L = S.info.channels || [], sel = $("#nt-ch");
    sel.hidden = !L.length; $("#nt-ch-none").hidden = !!L.length;
    sel.innerHTML = L.map((c) => `<option value="${esc(c.id)}" ${c.is_default ? "selected" : ""}>#${esc(c.name)}</option>`).join("");
  }
  function drawThemes() {
    $("#nt-themes").innerHTML = S.themes.map((t) => `<button type="button" class="nt-th ${t === S.theme ? "on" : ""}" data-id="${t.id}">
      <img src="${esc(ART + t.bella)}" alt=""><span>${esc(t.name)}${t.id === S.info.default_theme ? " (기본)" : ""}</span></button>`).join("");
    document.querySelectorAll(".nt-th").forEach((b) => (b.onclick = () => { S.theme = S.themes.find((t) => String(t.id) === b.dataset.id); drawThemes(); paint(); }));
  }
  const doc = () => ({ title: $("#nt-title").value, body: $("#nt-body").value });
  function paint() {
    S.L = N.draw($("#nt-canvas"), S.theme, { bella: S.theme.img, deco: S.theme.decoImg }, doc());
    $("#nt-long").hidden = !S.L.tooLong;
    $("#nt-send").disabled = S.L.tooLong;
    try { sessionStorage.setItem("notice_draft", JSON.stringify({ ...doc(), message: $("#nt-message").value, theme: S.theme.id })); } catch (e) {}
  }
  function restore() {
    try {
      const d = JSON.parse(sessionStorage.getItem("notice_draft") || "null");
      if (!d) return;
      $("#nt-title").value = d.title || ""; $("#nt-body").value = d.body || ""; $("#nt-message").value = d.message || "";
      const t = S.themes.find((x) => x.id === d.theme); if (t) { S.theme = t; drawThemes(); }
    } catch (e) {}
  }
  // 고른 글자 감싸기 · 줄 앞에 넣기
  function wrapSel(a, z) {
    const ta = $(S.field || "#nt-body"), s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;   // 마지막으로 누른 칸 (제목 · 본문)
    if (s === e) return say("먼저 제목이나 본문에서 글자를 고르세요", true);
    ta.value = v.slice(0, s) + a + v.slice(s, e) + z + v.slice(e);
    ta.focus(); ta.setSelectionRange(s + a.length, e + a.length); say(""); paint();
  }
  function insertLine(txt) {
    const ta = $("#nt-body"), s = ta.selectionStart, v = ta.value, ls = v.lastIndexOf("\n", s - 1) + 1;
    if (txt === "• ") { ta.value = v.slice(0, ls) + (v.slice(ls).startsWith("• ") ? v.slice(ls + 2) : "• " + v.slice(ls)); ta.setSelectionRange(s + 2, s + 2); }
    else { const pre = s > 0 && v[s - 1] !== "\n" ? "\n" : ""; ta.value = v.slice(0, s) + pre + txt + "\n" + v.slice(s); const p = s + pre.length + txt.length + 1; ta.setSelectionRange(p, p); }
    ta.focus(); paint();
  }
  // 정렬: 줄마다 — 커서가 있는(고른) 줄 앞의 [가운데] · [오른쪽] 을 바꿈. 마지막으로 누른 칸(제목 · 본문)에
  function setAlign(al) {
    const ta = $(S.field || "#nt-body"), v = ta.value, tag = al === "left" ? "" : `[${al === "center" ? "가운데" : "오른쪽"}] `;
    const s0 = ta.selectionStart, e0 = ta.selectionEnd;
    const ls = v.lastIndexOf("\n", s0 - 1) + 1, le = (() => { const k = v.indexOf("\n", Math.max(e0 - (e0 > s0 && v[e0 - 1] === "\n" ? 1 : 0), s0)); return k < 0 ? v.length : k; })();
    const out = v.slice(ls, le).split("\n").map((ln) => tag + N.splitAlign(ln)[1]).join("\n");
    ta.value = v.slice(0, ls) + out + v.slice(le);
    ta.focus(); ta.setSelectionRange(ls, ls + out.length); say(""); paint();
  }
  function wire() {
    ["#nt-title", "#nt-body", "#nt-message"].forEach((id) => ($(id).oninput = paint));
    $("#nt-bold").onclick = () => wrapSel("**", "**");
    $("#nt-gold").onclick = () => wrapSel("[금]", "[/금]");
    $("#nt-lav").onclick = () => wrapSel("[라]", "[/라]");
    $("#nt-li").onclick = () => insertLine("• ");
    $("#nt-hr").onclick = () => insertLine("---");
    $("#nt-under").onclick = () => wrapSel("__", "__");
    $("#nt-strike").onclick = () => wrapSel("~~", "~~");
    document.querySelectorAll("[data-align]").forEach((b) => (b.onclick = () => setAlign(b.dataset.align)));
    ["#nt-title", "#nt-body"].forEach((id) => $(id).addEventListener("focus", () => (S.field = id)));
    $("#nt-send").onclick = send;
  }
  async function send() {
    const d = doc();
    if (!d.title.trim() && !d.body.trim()) return say("제목이나 본문을 넣어 주세요", true);
    if (S.L && S.L.tooLong) return say("글이 너무 길어요", true);
    const L = S.info.channels || [], ch = L.length ? $("#nt-ch").value : "";
    if (L.length && !ch) return say("올릴 곳을 골라 주세요", true);
    const where = L.length ? `#${(L.find((c) => c.id === ch) || {}).name || ""}` : "새로 만드는 공지사항 채널";
    if (!confirm(`이 카드를 올릴까요?\n올릴 곳: ${where}\n테마: ${S.theme.name}${$("#nt-message").value.trim() ? "\n함께 보낼 글도 같이 올라가요" : ""}`)) return;
    const b = $("#nt-send"); b.disabled = true; say("올리는 중…");
    try {
      const url = $("#nt-canvas").toDataURL("image/png"), b64 = url.slice(url.indexOf(",") + 1);
      if (b64.length > 8 * 1024 * 1024 * 4 / 3) throw new Error("그림이 너무 커요 (8MB 까지)");
      const id = await rpc("notice_post", { sess: S.sess, theme: S.theme.id, title_: d.title, body_: d.body, message_: $("#nt-message").value, png_b64: b64, ch });
      say(`보냈어요 (${id}번) — 봇이 곧 디스코드에 올려요.`);
      showPosts();
    } catch (e) { say(e.message, true); }
    b.disabled = !!(S.L && S.L.tooLong);
  }
  async function showPosts() {
    try {
      const rows = await rpc("notice_my_posts", { sess: S.sess });
      $("#nt-posts").innerHTML = rows.map((r) => `<div>${esc(r.id)}번 · ${esc((r.created_at || "").slice(5, 16).replace("T", " "))} 보냄 · ${r.status === "done" ? `디스코드에 올림${r.posted_at ? ` ${esc(r.posted_at.slice(11, 16))}` : ""}` : r.status === "fail" ? `못 올림${r.error ? `: ${esc(r.error)}` : ""}` : "올리는 중"}</div>`).join("")
        + (rows.length ? `<button type="button" id="nt-posts-re" class="ghost small">⟳ 다시 보기</button>` : "");
      const re = $("#nt-posts-re"); if (re) re.onclick = showPosts;
    } catch (e) { /* 상태 보기만 실패 — 올리기는 이미 됨 */ }
  }
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(start);
})();
