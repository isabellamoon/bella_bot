// /공지 벨라 테마 공지 카드 — 쓰기 페이지 (notice-card.html, 파일 이름: notice.js 는 총괄의 안내 팝업) + 카드 그리기 (12/16 사용자, 설계 docs/reports/notice-card-design-2026-12-16.md)
// 미리보기와 올리는 PNG 는 같은 draw() — 어긋날 일 없음. 봇은 받은 PNG 를 올리기만.
// 열기: 봇 /공지 버튼 주소 #notice?code=<1회용 코드> (index.html 이 이리로 넘김) · notice-card.html#<코드> 도 됨 → notice_open → 페이지 세션
//   (sessionStorage, 연 뒤엔 시간 제한 없음 · 쓸 사람 기한만)
// 편집 칸 = 보이는 대로 쓰는 칸 (contenteditable, 12/16 사용자 "굳이 [금] 이거 넣어야돼? 안보여도 되지 않아?"): 굵게 · 밑줄 · 취소선 · 색 · 줄 정렬이
//   칸에서 바로 보임. 붙여넣기는 글자만. 칸 → 내부 형식(model) → 캔버스.
// 내부 형식 (notice_card_posts.body 에 JSON 글자로 저장, title 칸은 글자만):
//   { v: 2, title: { align, runs }, blocks: [ { type: 'p' | 'li' | 'hr' | 'gap', align: 'left' | 'center' | 'right', runs: [ { t, b, u, s, c } ] } ] }
//   run: t 글자 · b 굵게 · u 밑줄 · s 취소선 · c 색 '#rrggbb' (null = 기본 글자색, 제목은 금빛)
// 색 (12/16 사용자 "색상은 팔레트 줘도 되는거 아냐?"): 맨 앞 테마 색 + 8색 + [＋] 자유 색(색 고르기 · 헥스). 바탕에 묻히는 색이면 안내만 (막지 않음)
// 날짜 · 시각 넣기는 뺌 (12/16 사용자 "정렬이랑 볼드, 밑줄, 취소선을 넣고 일시를 빼는게 낫겠는데.")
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
  // 팔레트 8색 (남색 바탕에서 읽히는 밝기)
  N.PALETTE = [["금", "#e6c36a"], ["라벤더", "#c4b5fd"], ["흰색", "#ffffff"], ["빨강", "#ff6b6b"], ["초록", "#6ee7a0"], ["하늘", "#7dd3fc"], ["분홍", "#f9a8d4"], ["회색", "#b8b8c8"]];
  // 테마 색 (맨 앞 칸). DB notice_card_themes.style.accent 가 있으면 그것
  N.THEME_ACCENT = { "크리스마스": "#ff5a5f", "신년인사": "#ff9e6d", "전투의 함성": "#ff7a45", "5월의 신부": "#ffc6dd", "침묵의 미덕": "#a9b8ff", "집결나팔": "#ffbf5a", "독립투사": "#ff7eb6" };
  N.accentOf = (theme) => (theme && theme.style && theme.style.accent) || (theme && N.THEME_ACCENT[theme.name]) || DEF.gold;

  // ---------- 색 · 바탕 대비 (WCAG 상대 휘도) ----------
  N.hex = function (v) {
    const s = String(v || "").trim(), m = s.match(/^#?([0-9a-f]{6})$/i) || s.match(/^#?([0-9a-f]{3})$/i);
    if (m) return "#" + (m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1]).toLowerCase();
    const r = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return r ? "#" + [r[1], r[2], r[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, "0")).join("") : null;
  };
  const lum = (h) => { const n = parseInt(h.slice(1), 16), f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); };
  N.contrast = (a, b) => { const x = lum(N.hex(a)), y = lum(N.hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  N.lowColor = (c, style) => !!c && !!N.hex(c) && N.contrast(c, N.colors(style).bg[0]) < 3;   // 바탕에 잘 안 보임

  // ---------- 편집 칸(DOM) → 내부 형식. node 시험용으로 nodeType · nodeName · childNodes · style · getAttribute 만 씀 ----------
  const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|SECTION)$/;
  const styleOf = (el) => (el && el.style) || {};
  N.readEditor = function (root) {
    const lines = []; let cur = null;
    const start = (align) => { cur = { align: align || "left", runs: [] }; lines.push(cur); };
    const endLine = () => { cur = null; };
    function alignOf(el) {
      const a = (styleOf(el).textAlign || (el.getAttribute && el.getAttribute("align")) || "").toLowerCase();
      return a === "center" ? "center" : a === "right" || a === "end" ? "right" : a ? "left" : null;
    }
    function walk(node, f, align) {
      if (node.nodeType === 3) {
        const t = (node.nodeValue || "").replace(/ /g, " ").replace(/[\r\n]+/g, "");
        if (!t) return;
        if (!cur) start(align);
        cur.runs.push({ t, b: !!f.b, u: !!f.u, s: !!f.s, c: f.c || null });
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = String(node.nodeName || "").toUpperCase();
      if (tag === "BR") { if (!cur) start(align); endLine(); return; }
      if (tag === "HR") { endLine(); lines.push({ hr: true }); return; }
      const st = styleOf(node), g = { ...f };
      if (tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(String(st.fontWeight || ""))) g.b = true;
      if (String(st.fontWeight || "") === "normal") g.b = false;
      if (tag === "U" || tag === "INS") g.u = true;
      if (tag === "S" || tag === "STRIKE" || tag === "DEL") g.s = true;
      const deco = String(st.textDecorationLine || st.textDecoration || "");
      if (/underline/.test(deco)) g.u = true;
      if (/line-through/.test(deco)) g.s = true;
      const col = (tag === "FONT" && node.getAttribute && node.getAttribute("color")) || st.color;
      if (col && N.hex(col)) g.c = N.hex(col);
      const isBlock = BLOCK.test(tag);
      const al = alignOf(node) || align;
      if (isBlock) endLine();
      (node.childNodes || []).forEach((ch) => walk(ch, g, al));
      if (isBlock) { if (!cur && !(node.childNodes || []).length) start(al); endLine(); }
    }
    (root.childNodes || []).forEach((ch) => walk(ch, {}, alignOf(root) || "left"));
    // 줄 → 블록: 빈 줄 = gap, '• ' 로 시작 = 목록, <hr> = 구분선. 같은 모양 이웃 조각은 묶음
    const merge = (runs) => runs.reduce((a, k) => { const p = a[a.length - 1]; if (p && p.b === k.b && p.u === k.u && p.s === k.s && p.c === k.c) p.t += k.t; else a.push({ ...k }); return a; }, []);
    return lines.map((ln) => {
      if (ln.hr) return { type: "hr" };
      const runs = merge(ln.runs);
      const text = runs.map((r) => r.t).join("");
      if (!text.trim()) return { type: "gap" };
      if (/^\s*[•·]\s?/.test(text)) {
        let cut = text.match(/^\s*[•·]\s?/)[0].length;
        const rest = [];
        runs.forEach((r) => { if (cut >= r.t.length) { cut -= r.t.length; return; } rest.push({ ...r, t: r.t.slice(cut) }); cut = 0; });
        return { type: "li", align: ln.align, runs: rest };
      }
      return { type: "p", align: ln.align, runs };
    });
  };
  // 제목 칸: 한 줄 (여러 줄이면 이어 붙임)
  N.readTitle = function (root) {
    const bl = N.readEditor(root).filter((b) => b.runs && b.runs.length);
    if (!bl.length) return { align: "left", runs: [] };
    const runs = []; bl.forEach((b, i) => { if (i) runs.push({ t: " ", b: false, u: false, s: false, c: null }); runs.push(...b.runs); });
    return { align: bl[0].align || "left", runs };
  };
  // 내부 형식 → 편집 칸 HTML (임시 저장 되살리기)
  const escH = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const runHtml = (r) => {
    let h = escH(r.t);
    if (r.c && N.hex(r.c)) h = `<span style="color:${N.hex(r.c)}">${h}</span>`;
    if (r.s) h = `<s>${h}</s>`; if (r.u) h = `<u>${h}</u>`; if (r.b) h = `<b>${h}</b>`;
    return h;
  };
  N.toHtml = (blocks) => (blocks || []).map((b) => b.type === "hr" ? "<hr>" : b.type === "gap" ? "<div><br></div>"
    : `<div${b.align && b.align !== "left" ? ` style="text-align:${b.align}"` : ""}>${b.type === "li" ? "• " : ""}${b.runs.map(runHtml).join("")}</div>`).join("");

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
    return lines.map((ln) => ln.reduce((a, k) => { const p = a[a.length - 1]; if (p && p.b === k.b && p.c === k.c && p.u === k.u && p.s === k.s) p.t += k.t; else a.push({ ...k }); return a; }, []));
  }
  // doc = 내부 형식 { title: {align, runs}, blocks: [...] }
  N.layout = function (doc, measure, bellaW) {
    const x0 = N.FRAME.out + Math.round(bellaW) + N.PAD.gap, x1 = N.W - N.FRAME.out - N.PAD.right, maxW = x1 - x0;
    const blocks = (doc && doc.blocks) || [], title = (doc && doc.title) || { runs: [] };
    const lineW = (ln, px) => ln.reduce((a, k) => a + measure(font(px, k.b), k.t), 0);
    const place = (align, w, ind) => align === "center" ? x0 + ind + Math.max(0, (maxW - ind - w) / 2) : align === "right" ? x0 + Math.max(ind, maxW - w) : x0 + ind;
    const tRuns = (title.runs || []).filter((r) => r.t).map((r) => ({ ...r, b: true }));   // 제목 = 굵게, 색은 고른 대로 (없으면 금빛)
    const run = (s) => {
      const tp = N.SIZE.title * s, bp = N.SIZE.body * s, lh = bp * N.SIZE.lh, items = [];
      let y = 0;
      if (tRuns.map((r) => r.t).join("").trim()) {
        wrapRuns(tRuns, maxW, tp, measure, 0).forEach((ln) => { items.push({ y: y + tp, x: place(title.align, lineW(ln, tp), 0), px: tp, runs: ln, title: true }); y += tp * 1.3; });
        y += bp * 0.5;
      }
      const bullet = measure(font(bp, false), "•  ");
      blocks.forEach((bk) => {
        if (bk.type === "gap") { y += lh * 0.6; return; }
        if (bk.type === "hr") { items.push({ hr: true, y: y + lh * 0.45, x: x0, w: maxW }); y += lh * 0.9; return; }
        const ind = bk.type === "li" ? bullet : 0;
        wrapRuns(bk.runs || [], maxW, bp, measure, ind).forEach((ln, i) => {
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
    const free = H - N.PAD.top - N.PAD.bottom - L.textH, dy = N.PAD.top + Math.max(0, free * 0.42);
    L.items.forEach((it) => (it.y += dy));
    return { items: L.items, H, scale: s, tooLong: L.textH > limit, x0, x1 };
  };
  // 쓴 색 중 바탕에 묻히는 것
  N.lowColors = (doc, style) => [...new Set([...(doc.title ? doc.title.runs : []), ...(doc.blocks || []).flatMap((b) => b.runs || [])].map((r) => r.c).filter((c) => N.lowColor(c, style)))];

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
        ctx.font = font(it.px, r.b); ctx.fillStyle = (r.c && N.hex(r.c)) || (it.title ? C.gold : C.text);
        ctx.fillText(r.t, x, it.y);
        const w = ctx.measureText(r.t).width, th = Math.max(2, Math.round(it.px * 0.06));
        if (r.u) ctx.fillRect(x, it.y + Math.round(it.px * 0.12), w, th);    // 밑줄 · 취소선 = 글자색 그대로
        if (r.s) ctx.fillRect(x, it.y - Math.round(it.px * 0.32), w, th);
        x += w;
      });
    });
    // 우상단 장식 (테두리 모서리에 걸침, 없으면 비움)
    if (deco) { const dh = 260, dw = dh * deco.naturalWidth / deco.naturalHeight; ctx.drawImage(deco, N.W - o - dw + 40, top - 40, dw, dh); }
    // 벨라: 발끝 = 카드 왼쪽 아래, 맨 위에 그림 (머리는 테두리 위로)
    if (bella) ctx.drawImage(bella, o + 6, L.H - N.BELLA_H, bellaW, N.BELLA_H);
    return L;
  };

  window.BellaNotice = N;
  if (typeof document === "undefined" || !document.getElementById || !document.getElementById("nt-app")) return;   // 시험(node)이나 다른 페이지에선 그리기 함수만

  // ---------- 쓰기 페이지 ----------
  const $ = (s) => document.querySelector(s);
  const esc = escH;
  const cfg = window.BOT_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  const say = (msg, bad) => { const t = $("#nt-msg"); t.textContent = msg || ""; t.className = bad ? "bad" : ""; };
  const ART = "notice/themes/";
  const S = { sess: "", info: null, theme: null, L: null, field: null, range: null, free: "#ff6b6b" };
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
    try { document.execCommand("styleWithCSS", false, false); } catch (e) {}
    drawChannels(); drawThemes(); drawPalette(); restore(); wire(); paint();
  }
  function fail(msg) { $("#nt-app").hidden = true; $("#nt-stop").hidden = false; $("#nt-stop-msg").textContent = msg; }

  // 올릴 곳: 봇이 넘긴 공지 후보만 (웹은 디스코드 채널을 직접 못 봄). 없으면 봇이 '공지사항' 채널에 (사용자 12/16)
  function drawChannels() {
    const L = S.info.channels || [], sel = $("#nt-ch");
    sel.hidden = !L.length; $("#nt-ch-none").hidden = !!L.length;
    sel.innerHTML = L.map((c) => `<option value="${esc(c.id)}" ${c.is_default ? "selected" : ""}>#${esc(c.name)}</option>`).join("");
  }
  function drawThemes() {
    $("#nt-themes").innerHTML = S.themes.map((t) => `<button type="button" class="nt-th ${t === S.theme ? "on" : ""}" data-id="${t.id}">
      <img src="${esc(ART + t.bella)}" alt=""><span>${esc(t.name)}${t.id === S.info.default_theme ? " (기본)" : ""}</span></button>`).join("");
    document.querySelectorAll(".nt-th").forEach((b) => (b.onclick = () => { S.theme = S.themes.find((t) => String(t.id) === b.dataset.id); drawThemes(); drawPalette(); paint(); }));
  }
  // 색 칸: 테마 색 · 8색 · [＋] 자유 색
  function drawPalette() {
    const acc = N.accentOf(S.theme);
    const sw = (c, name) => `<button type="button" class="nt-sw" data-c="${esc(c)}" title="${esc(name)} ${esc(c)}" style="background:${esc(c)}"></button>`;
    $("#nt-pal").innerHTML = sw(acc, `테마 색 (${S.theme.name})`) + `<span class="nt-sep"></span>` + N.PALETTE.map(([n, c]) => sw(c, n)).join("")
      + `<button type="button" class="nt-sw nt-plus" id="nt-free-btn" title="자유 색">＋</button>
         <span id="nt-free" hidden><input type="color" id="nt-free-pick" value="${esc(S.free)}"><input type="text" id="nt-free-hex" value="${esc(S.free)}" maxlength="7" placeholder="#RRGGBB" spellcheck="false"><button type="button" id="nt-free-ok">칠하기</button></span>
         <button type="button" class="nt-sw nt-reset" data-c="" title="기본 글자색">기본</button>`;
    keepSel($("#nt-pal"));
    document.querySelectorAll(".nt-sw[data-c]").forEach((b) => (b.onclick = () => color(b.dataset.c)));
    $("#nt-free-btn").onclick = () => { const f = $("#nt-free"); f.hidden = !f.hidden; };
    $("#nt-free-pick").oninput = (e) => { S.free = e.target.value; $("#nt-free-hex").value = S.free; };
    $("#nt-free-hex").oninput = (e) => { const h = N.hex(e.target.value); if (h) { S.free = h; $("#nt-free-pick").value = h; } };
    $("#nt-free-ok").onclick = () => { const h = N.hex($("#nt-free-hex").value); if (!h) return say("색은 #RRGGBB 처럼 넣어 주세요", true); S.free = h; color(h); };
  }

  // 편집 칸 · 고른 글자 기억 (도구를 눌러도 고른 곳이 안 풀리게)
  const eds = () => [$("#nt-title"), $("#nt-body")];
  function saveSel() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const r = sel.getRangeAt(0), ed = eds().find((e) => e.contains(r.commonAncestorContainer));
    if (ed) { S.range = r.cloneRange(); S.field = ed; }
  }
  function useSel() {
    const ed = S.field || $("#nt-body");
    ed.focus();
    if (S.range) { const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(S.range); }
    return ed;
  }
  const keepSel = (box) => box.querySelectorAll("button").forEach((b) => b.addEventListener("mousedown", (e) => e.preventDefault()));
  function cmd(name, val) { useSel(); try { document.execCommand(name, false, val); } catch (e) {} saveSel(); paint(); }
  function color(c) {
    useSel();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) { say("먼저 칠할 글자를 고르세요", true); return; }
    try { document.execCommand("foreColor", false, c || "#f3f0ff"); } catch (e) {}
    if (!c) {   // 기본 글자색: 고른 곳의 색 표시를 걷어냄 (제목은 금빛으로 돌아감)
      (S.field || $("#nt-body")).querySelectorAll("font[color], span[style]").forEach((el) => {
        if (sel.containsNode(el, true)) { if (el.nodeName === "FONT") el.removeAttribute("color"); else el.style.color = ""; }
      });
    }
    say(""); saveSel(); paint();
  }
  // 목록: 커서가 있는 줄 앞에 '• ' 넣기 · 빼기
  function toggleList() {
    const ed = useSel(), sel = window.getSelection();
    if (!sel.rangeCount) return;
    let n = sel.getRangeAt(0).startContainer;
    while (n && n.parentNode !== ed && n !== ed) n = n.parentNode;
    const line = n && n !== ed ? n : ed;
    const walker = document.createTreeWalker(line.nodeType === 3 ? line.parentNode : line, NodeFilter.SHOW_TEXT);
    let first = line.nodeType === 3 ? line : walker.nextNode();
    if (first && /^\s*[•·]\s?/.test(first.nodeValue)) first.nodeValue = first.nodeValue.replace(/^\s*[•·]\s?/, "");
    else if (first) first.nodeValue = "• " + first.nodeValue;
    else document.execCommand("insertText", false, "• ");
    saveSel(); paint();
  }
  const model = () => ({ v: 2, title: N.readTitle($("#nt-title")), blocks: N.readEditor($("#nt-body")) });
  const plain = (m) => [m.title.runs.map((r) => r.t).join(""), ...m.blocks.map((b) => b.type === "hr" ? "---" : b.type === "gap" ? "" : (b.type === "li" ? "• " : "") + b.runs.map((r) => r.t).join(""))];
  function paint() {
    const m = model();
    S.L = N.draw($("#nt-canvas"), S.theme, { bella: S.theme.img, deco: S.theme.decoImg }, m);
    $("#nt-long").hidden = !S.L.tooLong;
    $("#nt-send").disabled = S.L.tooLong;
    const low = N.lowColors(m, S.theme.style);
    $("#nt-low").hidden = !low.length;
    try { sessionStorage.setItem("notice_draft", JSON.stringify({ model: m, message: $("#nt-message").value, theme: S.theme.id })); } catch (e) {}
  }
  function restore() {
    try {
      const d = JSON.parse(sessionStorage.getItem("notice_draft") || "null");
      if (!d || !d.model) return;
      $("#nt-title").innerHTML = N.toHtml([{ type: "p", align: d.model.title.align, runs: d.model.title.runs }]);
      $("#nt-body").innerHTML = N.toHtml(d.model.blocks);
      $("#nt-message").value = d.message || "";
      const t = S.themes.find((x) => x.id === d.theme); if (t) { S.theme = t; drawThemes(); drawPalette(); }
    } catch (e) {}
  }
  function wire() {
    eds().forEach((ed) => {
      ed.addEventListener("input", paint);
      ed.addEventListener("focus", () => (S.field = ed));
      // 붙여넣기 · 끌어 놓기 = 글자만
      ed.addEventListener("paste", (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData("text/plain") || ""; document.execCommand("insertText", false, ed.id === "nt-title" ? t.replace(/\s*\n\s*/g, " ") : t); });
      ed.addEventListener("drop", (e) => e.preventDefault());
    });
    $("#nt-title").addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });   // 제목은 한 줄
    document.addEventListener("selectionchange", saveSel);
    $("#nt-message").oninput = paint;
    keepSel($("#nt-tools"));
    $("#nt-bold").onclick = () => cmd("bold");
    $("#nt-under").onclick = () => cmd("underline");
    $("#nt-strike").onclick = () => cmd("strikeThrough");
    $("#nt-li").onclick = toggleList;
    $("#nt-hr").onclick = () => { S.field = $("#nt-body"); cmd("insertHorizontalRule"); };
    document.querySelectorAll("[data-align]").forEach((b) => (b.onclick = () => cmd({ left: "justifyLeft", center: "justifyCenter", right: "justifyRight" }[b.dataset.align])));
    $("#nt-send").onclick = send;
  }
  async function send() {
    const m = model(), txt = plain(m);
    if (!txt.join("").trim()) return say("제목이나 본문을 넣어 주세요", true);
    if (S.L && S.L.tooLong) return say("글이 너무 길어요", true);
    const L = S.info.channels || [], ch = L.length ? $("#nt-ch").value : "";
    if (L.length && !ch) return say("올릴 곳을 골라 주세요", true);
    const where = L.length ? `#${(L.find((c) => c.id === ch) || {}).name || ""}` : "공지사항 채널 (없으면 새로 만듦)";
    if (!confirm(`이 카드를 올릴까요?\n올릴 곳: ${where}\n테마: ${S.theme.name}${$("#nt-message").value.trim() ? "\n함께 보낼 글도 같이 올라가요" : ""}`)) return;
    const b = $("#nt-send"); b.disabled = true; say("올리는 중…");
    try {
      const url = $("#nt-canvas").toDataURL("image/png"), b64 = url.slice(url.indexOf(",") + 1);
      if (b64.length > 8 * 1024 * 1024 * 4 / 3) throw new Error("그림이 너무 커요 (8MB 까지)");
      const id = await rpc("notice_post", { sess: S.sess, theme: S.theme.id, title_: txt[0], body_: JSON.stringify(m), message_: $("#nt-message").value, png_b64: b64, ch });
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
