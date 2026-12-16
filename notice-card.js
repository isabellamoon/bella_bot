// /공지 벨라 테마 공지 카드 — 쓰기 페이지 (notice-card.html, 파일 이름: notice.js 는 총괄의 안내 팝업) + 카드 그리기 (12/16 사용자, 설계 docs/reports/notice-card-design-2026-12-16.md)
// 화면 (12/16 사용자 "왼쪽을 두줄 메뉴, 오른쪽을 입력칸 겸 미리보기로"): 오른쪽 = 카드 그 자체. 카드 바탕(종이 · 테두리 · 벨라 · 장식)은 캔버스,
//   그 위 글 자리에 같은 글꼴 · 같은 너비의 보이는 대로 쓰는 칸(contenteditable)을 겹침 → [올리기] 때 바탕 + 칸 글자(브라우저가 놓은 자리 그대로)를
//   한 장 PNG 로. 화면 줄바꿈 = 올라가는 줄바꿈. 판은 가로 1600 (화면에선 줄여 보임), 글이 길면 위로 늘고 벨라 좌하단 고정.
// 종이 4종 (12/16 사용자 "기본테마, 양피지테마, 편지지테마, 노트테마" → "ㅇㅇ 만들어봐"): 그림 파일 없이 코드로 (drawPaper 하나 — 닥벨 그림으로 바꾸기 쉽게).
//   테두리 골드+라벤더 · 벨라 · 장식은 종이와 상관없이 그대로. 밝은 종이는 팔레트를 진한 쪽으로.
// 열기: 봇 /공지 버튼 주소 #notice?code=<1회용 코드> (index.html 이 이리로 넘김) · notice-card.html#<코드> 도 됨 → notice_open → 페이지 세션
// 기록 (notice_card_posts): title = 제목 글자 · body = 내부 형식 JSON { v:2, title:{align,runs}, blocks:[{type,align,runs:[{t,b,u,s,c}]}] } · paper = 종이
(function () {
  const N = {};
  // ---------- 판 크기 · 자리 ----------
  N.W = 1600;
  // 배치 (12/16 사용자 "벨라 너무 커졌는데? 전체의 3분의 1을 쳐먹으면 좀 곤란한데" · "이미지 자체가 보드 밖에 있어서 전체 이미지 크기는
  //   보드보다 더 넓어져야" — 스케치 _gamedata/art/notice_frame_sketch.png): 그림 전체 = 보드(테두리 상자) + 바깥 여백(투명).
  //   벨라 = 보드 왼쪽 테두리에 걸쳐 섬 (몸 절반쯤 밖, 보드 안으로는 보드 폭 20% 까지, 발끝 = 보드 아래 선, 머리는 보드 위 선보다 위)
  //   장식 = 보드 우상단 모서리에 걸쳐 절반쯤 밖. 보드가 위로 늘어도 벨라는 왼쪽 아래 · 장식은 우상단 모서리를 따라감. 종이는 보드 안만
  N.BELLA_H = 720;                 // 벨라 전신 높이 (바깥 여백이 모자라면 줄임)
  N.MARGIN = { l: 260, t: 140, r: 150, b: 34 };   // 보드 바깥 여백 (벨라 · 장식이 나가는 자리)
  N.PAD = { top: 100, bottom: 70, right: 70, gap: 40 };   // 보드 안 글 자리 여백 (위 = 장식이 걸치는 자리)
  N.HEAD = 70;                     // 보드가 가장 낮을 때 벨라 머리가 보드 위 선 위로 나오는 만큼
  N.DECO_H = 250;
  // 글꼴 (12/16 사용자 "프리텐다드, 산스, 맑은고딕을 순서대로 … 굳이 선택하게 넣지는 말고"): 웹폰트는 notice-card.html 이 불러옴
  N.FONT = "'Pretendard Variable','Pretendard','Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";
  N.SIZE = { title: 76, body: 44, lh: 1.5, tlh: 1.3, min: 0.6 };
  N.FRAMECOL = { gold: "#d9b25f", lav: "#a78bfa", glow: "rgba(167,139,250,.75)", line: "#e6c36a" };
  // 자동 글자 줄이기 없음 (12/16 사용자 "글이 길어서 자동으로 줄일 일이 있냐?") — 글이 길면 보드만 위로 늘어남.
  //   그림 높이가 브라우저 캔버스 한계를 넘을 때만 너무 긺 (N.MAX_H)
  N.MAX_H = 16000;
  N.limit = () => N.MAX_H - N.MARGIN.t - N.MARGIN.b - N.PAD.top - N.PAD.bottom;
  // 이어 쓰기 쪽 (12/16 사용자 "1280까진 늘어나되, 1280 초과하면 이어 쓰는 페이지가 바로 열리면 되잖아" · "따로 한장씩"):
  //   쪽마다 글 칸 1280 까지. 넘치면 다음 쪽 (같은 테마 · 같은 배경 · 같은 보드 너비, 벨라 · 장식 없이 글 칸만). 10쪽까지 (디스코드 한 메시지 10장)
  N.PAGE_H = 1280;
  // 글 칸 좌우 고정 (12/16 사용자 "벨라 크기 좌우 안맞춰서 매번 제목이랑 본문 얼라인 위치 달라지는거도"): 보드 왼쪽 + 보드 폭 20% + 40 ~ 보드 오른쪽 − 70.
  //   7테마 · 배경 4종 · 쪽마다 모두 같은 자리 → 테마를 바꾸거나 쪽을 넘겨도 줄 시작 · 줄바꿈이 그대로. 벨라가 보드 안으로 들어오는 폭은 보드 폭 20% 까지라 이 선을 안 넘음
  N.textX0 = (board) => Math.round(board.x + board.w * 0.2 + N.PAD.gap);
  N.PAGES = 10;
  N.CONT = { t: 34, top: 70, left: 70, min: 240 };   // 이어 쓰기 쪽: 위 여백 · 보드 안 위 여백 · 왼쪽 여백 · 보드 최소 높이
  // 자리 계산 하나: bellaAsp = 벨라 그림 가로/세로 (없으면 0.55) · decoAsp · contentH = 글 칸 높이 · cont = 이어 쓰기 쪽
  N.geom = function (bellaAsp, contentH, decoAsp, cont) {
    const M = N.MARGIN, P = N.PAD, W = N.W;
    if (cont) {   // 이어 쓰기 쪽: 보드 자리 · 너비는 1쪽과 같게, 벨라 · 장식 없음
      const C = N.CONT, ch = contentH || 0;
      const board = { x: M.l, y: C.t, w: W - M.l - M.r, h: Math.max(C.min, Math.ceil(ch + C.top + P.bottom)) };
      const text = { x0: N.textX0(board), x1: board.x + board.w - P.right, top: board.y + C.top };   // 1쪽과 같은 글 칸 좌우
      text.w = text.x1 - text.x0;
      return { W, H: C.t + board.h + M.b, board, bella: null, deco: null, text, inner: 0, cont: true, tooLong: ch > N.limit() };
    }
    const board = { x: M.l, y: M.t, w: W - M.l - M.r, h: 0 };
    const asp = bellaAsp > 0 ? bellaAsp : 0.55;
    let bh = N.BELLA_H, bw = bh * asp, inn = Math.min(bw * 0.5, board.w * 0.2);
    while (bw - inn > M.l - 8 && bh > 300) { bh -= 10; bw = bh * asp; inn = Math.min(bw * 0.5, board.w * 0.2); }   // 바깥 여백 안에 들게
    const text = { x0: N.textX0(board), x1: board.x + board.w - P.right };   // 글 칸 좌우 = 테마와 상관없이 한 자리 (벨라 안쪽 끝은 이 선을 안 넘음)
    text.w = text.x1 - text.x0;
    const ch = contentH || 0, minH = bh - N.HEAD;
    board.h = Math.max(minH, Math.ceil(ch + P.top + P.bottom));
    const H = M.t + board.h + M.b;
    text.top = Math.round(board.y + P.top + Math.max(0, (board.h - P.top - P.bottom - ch) * 0.42));
    const bella = { x: Math.round(board.x + inn - bw), y: Math.round(board.y + board.h + 12 - bh), w: bw, h: bh };
    const dh = N.DECO_H, dw = dh * (decoAsp > 0 ? decoAsp : 1);
    const deco = { x: Math.round(board.x + board.w - dw / 2), y: Math.round(board.y - dh / 2), w: dw, h: dh };
    return { W, H, board, bella, deco, text, inner: inn, tooLong: ch > N.limit() };
  };

  // ---------- 색 ----------
  N.hex = function (v) {
    const s = String(v || "").trim(), m = s.match(/^#?([0-9a-f]{6})$/i) || s.match(/^#?([0-9a-f]{3})$/i);
    if (m) return "#" + (m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1]).toLowerCase();
    const r = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return r ? "#" + [r[1], r[2], r[3]].map((x) => Math.min(255, +x).toString(16).padStart(2, "0")).join("") : null;
  };
  const lum = (h) => { const n = parseInt(h.slice(1), 16), f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); };
  N.contrast = (a, b) => { const x = lum(N.hex(a)), y = lum(N.hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  N.mix = (a, b, t) => { const p = parseInt(N.hex(a).slice(1), 16), q = parseInt(N.hex(b).slice(1), 16);
    return "#" + [16, 8, 0].map((s) => Math.round((p >> s & 255) * (1 - t) + (q >> s & 255) * t).toString(16).padStart(2, "0")).join(""); };

  // ---------- 종이 4종 (bg = 글 바탕 대표색 · 대비 기준) ----------
  N.PAPERS = {
    basic:     { name: "기본",   light: false, bg: "#1b1f44", text: "#f3f0ff", title: "#e6c36a" },
    parchment: { name: "양피지", light: true,  bg: "#e9d6a8", text: "#3b2a18", title: "#7a2e1a" },
    letter:    { name: "편지지", light: true,  bg: "#fbf6ea", text: "#1e2350", title: "#6d4fc8" },
    note:      { name: "노트",   light: true,  bg: "#ffffff", text: "#111111", title: "#1e2a6e" },
  };
  N.paper = (k) => N.PAPERS[k] || N.PAPERS.basic;
  // 팔레트 8색 (어두운 종이용 · 밝은 종이용 — 금이 흐려 안 보이지 않게 진한 쪽)
  N.PALETTE_DARK = [["금", "#e6c36a"], ["라벤더", "#c4b5fd"], ["흰색", "#ffffff"], ["빨강", "#ff6b6b"], ["초록", "#6ee7a0"], ["하늘", "#7dd3fc"], ["분홍", "#f9a8d4"], ["회색", "#b8b8c8"]];
  N.PALETTE_LIGHT = [["금", "#8a5d00"], ["라벤더", "#5b3fb5"], ["검정", "#111111"], ["빨강", "#c62828"], ["초록", "#2e7d32"], ["하늘", "#0369a1"], ["분홍", "#be185d"], ["회색", "#555555"]];
  N.paletteFor = (paperKey) => (N.paper(paperKey).light ? N.PALETTE_LIGHT : N.PALETTE_DARK);   // 8색 (12/16 사용자: 맨 앞 테마 색 칸 뺌)
  // 기호 (12/16 사용자 "목록 아니고 기호로 하고 머릿기호나 번호종류 각 3개정도씩"): 머리기호 • ◦ ▪ · 번호 1. ① 가. (줄마다 자동으로 늘어남)
  N.MARKS = ["•", "◦", "▪", "1.", "①", "가."];
  const GA = "가나다라마바사아자차카타파하";
  N.marker = (kind, i) => kind === "1." ? `${i + 1}.` : kind === "①" ? (i < 20 ? String.fromCharCode(0x2460 + i) : `${i + 1}.`) : kind === "가." ? (i < GA.length ? `${GA[i]}.` : `${i + 1}.`) : kind;
  // 줄 앞 기호 읽기 → { kind, i, len(기호 + 띄어쓰기 길이) } 또는 null
  N.parseMarker = function (text) {
    const t = String(text || ""); let m;
    if ((m = t.match(/^([•◦▪])\s/))) return { kind: m[1], i: 0, len: m[0].length };
    if ((m = t.match(/^(\d{1,3})\.\s/))) return { kind: "1.", i: +m[1] - 1, len: m[0].length };
    if ((m = t.match(/^([\u2460-\u2473])\s/))) return { kind: "①", i: m[1].charCodeAt(0) - 0x2460, len: m[0].length };
    if ((m = t.match(/^([가-하])\.\s/)) && GA.includes(m[1])) return { kind: "가.", i: GA.indexOf(m[1]), len: m[0].length };
    return null;
  };
  N.lowColor = (c, paperKey) => !!c && !!N.hex(c) && N.contrast(c, N.paper(paperKey).bg) < 3;   // 바탕에 잘 안 보임 (안내만)

  // ---------- 종이 그리기 (rect 안). 같은 seed = 같은 무늬 → 미리보기 = 올리는 그림 ----------
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  N.drawPaper = function (ctx, key, x, y, w, h, opt) {
    const o = opt || {}, R = rng(o.seed || 1216);
    const grad = (a, b) => { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    if (key === "parchment") {
      ctx.fillStyle = grad("#efdeb2", "#e0c690"); ctx.fillRect(x, y, w, h);
      for (let i = 0; i < 26; i++) {   // 얼룩
        const cx = x + R() * w, cy = y + R() * h, r = 40 + R() * 160, g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(150,105,40,${0.05 + R() * 0.07})`); g.addColorStop(1, "rgba(150,105,40,0)");
        ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      const e = Math.min(w, h) * 0.18;   // 가장자리 그을림
      [[x, y, x + e, y, "h"], [x + w, y, x + w - e, y, "h"], [x, y, x, y + e, "v"], [x, y + h, x, y + h - e, "v"]].forEach(([ax, ay, bx, by]) => {
        const g = ctx.createLinearGradient(ax, ay, bx, by); g.addColorStop(0, "rgba(90,50,15,.45)"); g.addColorStop(1, "rgba(90,50,15,0)");
        ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      });
    } else if (key === "letter") {
      ctx.fillStyle = grad("#fdf9ef", "#f6eedb"); ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "rgba(120,100,60,.05)";   // 옅은 종이결
      for (let i = 0; i < 900; i++) ctx.fillRect(x + R() * w, y + R() * h, 1 + R() * 3, 1);
      ctx.fillStyle = "#b9a6e6";   // 위아래 가는 테두리 줄
      [y + 36, y + 44, y + h - 46, y + h - 38].forEach((ly, i) => ctx.fillRect(x + 40, ly, w - 80, i % 3 === 0 ? 2 : 1));
    } else if (key === "note") {
      ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, w, h);
      const lh = o.lh || N.SIZE.body * N.SIZE.lh, top = o.bodyTop || y + N.PAD.top;   // (bodyTop = 본문 첫 줄 위)
      ctx.fillStyle = "#c9dcf2";   // 글 줄 간격과 맞춘 가로줄 (줄 아래)
      for (let ly = top + lh - 4; ly < y + h - 20; ly += lh) ctx.fillRect(x + 20, Math.round(ly), w - 40, 2);
      for (let ly = top - 4; ly > y + 20; ly -= lh) ctx.fillRect(x + 20, Math.round(ly), w - 40, 2);
      ctx.fillStyle = "#e57373";   // 왼쪽 빨간 세로줄 (글 자리 바로 왼쪽)
      ctx.fillRect(Math.round((o.textX || x + 120) - 22), y + 10, 2, h - 20);
    } else {
      ctx.fillStyle = grad("#1b1f44", "#0c0f26"); ctx.fillRect(x, y, w, h);
      const g = ctx.createRadialGradient(x + w * 0.62, y + h * 0.35, 0, x + w * 0.62, y + h * 0.35, Math.max(w, h) * 0.6);   // 은은한 빛
      g.addColorStop(0, "rgba(167,139,250,.16)"); g.addColorStop(1, "rgba(167,139,250,0)"); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    }
  };
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // 카드 바탕: 바깥 여백은 투명 · 보드 안 종이 · 테두리 · 장식 · 벨라. o = { g: geom, paper, imgs:{bella,deco}, bodyTop, lh }
  N.drawBase = function (ctx, o) {
    const g = o.g, B = g.board, F = N.FRAMECOL;
    ctx.clearRect(0, 0, g.W, g.H);
    ctx.save(); rr(ctx, B.x, B.y, B.w, B.h, 26); ctx.clip();
    N.drawPaper(ctx, o.paper, B.x, B.y, B.w, B.h, { bodyTop: o.bodyTop, lh: o.lh, textX: g.text.x0 });
    ctx.restore();
    ctx.save(); ctx.shadowColor = F.glow; ctx.shadowBlur = 34;
    rr(ctx, B.x + 14, B.y + 14, B.w - 28, B.h - 28, 18); ctx.strokeStyle = F.lav; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    rr(ctx, B.x, B.y, B.w, B.h, 26); ctx.strokeStyle = F.gold; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = F.gold;
    [[B.x, B.y], [B.x + B.w, B.y], [B.x, B.y + B.h], [B.x + B.w, B.y + B.h]].forEach(([x, y]) => { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore(); });
    const deco = o.imgs && o.imgs.deco, bella = o.imgs && o.imgs.bella;
    if (deco && g.deco) ctx.drawImage(deco, g.deco.x, g.deco.y, g.deco.w, g.deco.h);
    if (bella && g.bella) ctx.drawImage(bella, g.bella.x, g.bella.y, g.bella.w, g.bella.h);
  };
  // 글 조각 하나 그리기 (화면 칸에서 잰 자리 그대로). seg = { t, x, top, height, font, color, size, u, s }
  N.drawSeg = function (ctx, g) {
    ctx.font = g.font; ctx.fillStyle = g.color; ctx.textBaseline = "alphabetic";
    const m = ctx.measureText(g.t), asc = m.fontBoundingBoxAscent || g.size * 0.88, desc = m.fontBoundingBoxDescent || g.size * 0.24;
    const base = g.top + (g.height - (asc + desc)) / 2 + asc;
    ctx.fillText(g.t, g.x, base);
    const w = g.w || m.width, th = Math.max(2, Math.round(g.size * 0.06));
    if (g.u) ctx.fillRect(g.x, base + Math.round(g.size * 0.12), w, th);    // 밑줄 · 취소선 = 글자색 그대로
    if (g.s) ctx.fillRect(g.x, base - Math.round(g.size * 0.32), w, th);
    return base;
  };

  // ---------- 편집 칸(DOM) → 내부 형식 (기록용). node 시험용으로 nodeType · nodeName · childNodes · style · getAttribute 만 씀 ----------
  const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|SECTION)$/;
  const styleOf = (el) => (el && el.style) || {};
  // 글자 크기 단계 (12/16 사용자 "2" = 가- · 가+ 한 단계씩): 기본(1) 의 배수. 칸에는 <span data-z="배수" style="font-size:calc(var(--bp|--tp) * 배수)">
  N.ZSTEPS = [0.6, 0.75, 0.88, 1, 1.15, 1.3, 1.5, 1.75, 2];
  N.zStep = (z, dir) => {
    const L = N.ZSTEPS; let i = 0;
    L.forEach((v, k) => { if (Math.abs(v - (z || 1)) < Math.abs(L[i] - (z || 1))) i = k; });
    return L[Math.max(0, Math.min(L.length - 1, i + dir))];
  };
  N.fmtOf = function (node, f) {   // 요소 하나가 더하는 모양
    const tag = String(node.nodeName || "").toUpperCase(), st = styleOf(node), g = { ...f };
    const z = node.getAttribute && parseFloat(node.getAttribute("data-z"));
    if (z > 0) g.z = z;
    if (tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(String(st.fontWeight || ""))) g.b = true;
    if (String(st.fontWeight || "") === "normal") g.b = false;
    if (tag === "U" || tag === "INS") g.u = true;
    if (tag === "S" || tag === "STRIKE" || tag === "DEL") g.s = true;
    const deco = String(st.textDecorationLine || st.textDecoration || "");
    if (/underline/.test(deco)) g.u = true;
    if (/line-through/.test(deco)) g.s = true;
    const col = (tag === "FONT" && node.getAttribute && node.getAttribute("color")) || st.color;
    if (col && N.hex(col)) g.c = N.hex(col);
    return g;
  };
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
        cur.runs.push({ t, b: !!f.b, u: !!f.u, s: !!f.s, c: f.c || null, ...(f.z && f.z !== 1 ? { z: f.z } : {}) });
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = String(node.nodeName || "").toUpperCase();
      if (tag === "BR") { if (!cur) start(align); endLine(); return; }
      if (tag === "HR") { endLine(); lines.push({ hr: true }); return; }
      const g = N.fmtOf(node, f), isBlock = BLOCK.test(tag), al = alignOf(node) || align;
      if (isBlock) endLine();
      (node.childNodes || []).forEach((ch) => walk(ch, g, al));
      if (isBlock) { if (!cur && !(node.childNodes || []).length) start(al); endLine(); }
    }
    (root.childNodes || []).forEach((ch) => walk(ch, {}, alignOf(root) || "left"));
    const merge = (runs) => runs.reduce((a, k) => { const p = a[a.length - 1]; if (p && p.b === k.b && p.u === k.u && p.s === k.s && p.c === k.c && (p.z || 1) === (k.z || 1)) p.t += k.t; else a.push({ ...k }); return a; }, []);
    return lines.map((ln) => {
      if (ln.hr) return { type: "hr" };
      const runs = merge(ln.runs), text = runs.map((r) => r.t).join("");
      if (!text.trim()) return { type: "gap" };
      if (/^\s*[•◦▪·]\s?/.test(text)) {
        let cut = text.match(/^\s*[•◦▪·]\s?/)[0].length;
        const rest = [];
        runs.forEach((r) => { if (cut >= r.t.length) { cut -= r.t.length; return; } rest.push({ ...r, t: r.t.slice(cut) }); cut = 0; });
        return { type: "li", align: ln.align, runs: rest };
      }
      return { type: "p", align: ln.align, runs };
    });
  };
  N.readTitle = function (root) {
    const bl = N.readEditor(root).filter((b) => b.runs && b.runs.length);
    if (!bl.length) return { align: "left", runs: [] };
    const runs = []; bl.forEach((b, i) => { if (i) runs.push({ t: " ", b: false, u: false, s: false, c: null }); runs.push(...b.runs); });
    return { align: bl[0].align || "left", runs };
  };
  N.colorsUsed = (m) => [...new Set([...(m.title ? m.title.runs : []), ...(m.blocks || []).flatMap((b) => b.runs || [])].map((r) => r.c).filter(Boolean))];
  const escH = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const runHtml = (r, v) => {
    let h = escH(r.t);
    if (r.z && r.z !== 1) h = `<span data-z="${+r.z}" style="font-size:calc(var(${v || "--bp"}) * ${+r.z})">${h}</span>`;
    if (r.c && N.hex(r.c)) h = `<font color="${N.hex(r.c)}">${h}</font>`;
    if (r.s) h = `<strike>${h}</strike>`; if (r.u) h = `<u>${h}</u>`; if (r.b) h = `<b>${h}</b>`;
    return h;
  };
  N.toHtml = (blocks) => (blocks || []).map((b) => b.type === "hr" ? "<hr>" : b.type === "gap" ? "<div><br></div>"
    : `<div${b.align && b.align !== "left" ? ` style="text-align:${b.align}"` : ""}>${b.type === "li" ? "• " : ""}${b.runs.map((r) => runHtml(r, b.v)).join("")}</div>`).join("");

  window.BellaNotice = N;
  if (typeof document === "undefined" || !document.getElementById || !document.getElementById("nt-app")) return;   // 시험(node)에선 위 함수만

  // ---------- 쓰기 페이지 ----------
  const $ = (s) => document.querySelector(s);
  const esc = escH;
  const cfg = window.BOT_CONFIG;
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw new Error(error.message); return data; };
  const say = (msg, bad) => { const t = $("#nt-msg"); t.textContent = msg || ""; t.className = bad ? "bad" : ""; };
  const ART = "notice/themes/";
  const S = { sess: "", info: null, theme: null, paper: "basic", field: null, range: null, free: "#ff6b6b", tooLong: false, pages: [] };
  const loadImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = ART + src; });
  const asp = (img) => img && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
  const geomOf = (pg, h) => N.geom(asp(S.theme && S.theme.img), h, asp(S.theme && S.theme.decoImg), pg.i > 0);

  async function start() {
    const h = (location.hash || "").replace(/^#/, ""), qm = h.match(/(?:^|[?&])code=([^&]+)/);
    const code = decodeURIComponent(qm ? qm[1] : h.replace(/^notice[=/]?/, "")).trim();
    let sess = "";
    try { sess = sessionStorage.getItem("notice_sess") || ""; } catch (e) {}
    if (code) {
      try { sess = await rpc("notice_open", { code_: code }); try { sessionStorage.setItem("notice_sess", sess); } catch (e) {} }
      catch (e) { if (!sess) return fail(e.message); }       // 이미 연 코드 + 이 탭에 세션이 있으면 (새로고침) 그대로
      history.replaceState(null, "", location.pathname);
    }
    if (!sess) return fail("디스코드에서 /공지 를 눌러 받은 [공지 쓰기] 버튼으로 열어 주세요.");
    S.sess = sess;
    try { S.info = await rpc("notice_info", { sess }); } catch (e) { return fail(e.message); }
    const th = [];
    for (const t of S.info.themes || []) { const b = await loadImg(t.bella); if (b) th.push({ ...t, img: b, decoImg: await loadImg(t.deco) }); }
    if (!th.length) return fail("아직 쓸 수 있는 테마 그림이 없어요.");
    S.themes = th;
    S.theme = th.find((t) => t.id === S.info.default_theme) || th[0];
    $("#nt-app").hidden = false;
    $("#nt-who").textContent = `${S.info.name || ""}${S.info.until ? ` · ${S.info.until.slice(5, 10).replace("-", "/")} ${S.info.until.slice(11, 16)}까지` : ""}`;
    try { document.execCommand("styleWithCSS", false, false); } catch (e) {}
    addPage();
    drawMenus(); restore(); wire(); relayout();
    new ResizeObserver(fitAll).observe($("#nt-pages"));
  }
  function fail(msg) { $("#nt-app").hidden = true; $("#nt-stop").hidden = false; $("#nt-stop-msg").textContent = msg; }

  // ---------- 쪽: 1쪽 = 제목 + 본문 (벨라 · 장식), 2쪽부터 = 본문만 ----------
  // pg = { i, card, stage, cv, box, title(1쪽만), body, auto(넘쳐서 저절로 생긴 쪽), g }
  function addPage(auto) {
    if (S.pages.length >= N.PAGES) return null;
    const i = S.pages.length, card = document.createElement("div");
    card.className = "nt-card";
    card.innerHTML = `<div class="nt-stage"><canvas class="nt-bg" width="1600" height="900"></canvas><div class="nt-textbox">
        ${i === 0 ? `<div class="nt-tl" id="nt-title" contenteditable="true" spellcheck="false" data-ph="제목"></div>` : ""}
        <div class="nt-bd"${i === 0 ? ` id="nt-body"` : ""} contenteditable="true" spellcheck="false"${i === 0 ? ` data-ph="본문 입력"` : ""}></div></div></div>
      ${i > 0 ? `<button type="button" class="nt-del" hidden>×</button>` : ""}
      <button type="button" class="nt-copy"${canCopy() ? "" : " hidden"}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>`;
    $("#nt-pages").appendChild(card);
    const pg = { i, card, stage: card.querySelector(".nt-stage"), cv: card.querySelector(".nt-bg"), box: card.querySelector(".nt-textbox"),
                 title: card.querySelector(".nt-tl"), body: card.querySelector(".nt-bd"), auto: !!auto, g: null };
    S.pages.push(pg);
    wireEd(pg.body); if (pg.title) wireEd(pg.title);
    const del = card.querySelector(".nt-del");
    if (del) del.onclick = () => removePage(pg);
    card.querySelector(".nt-copy").onclick = () => copyPng(pg);
    $("#nt-add").hidden = S.pages.length >= N.PAGES;
    return pg;
  }
  function removePage(pg) {
    if (pg.i === 0) return;
    pg.card.remove();
    S.pages.splice(pg.i, 1);
    S.pages.forEach((p, k) => (p.i = k));
    if (S.field && !document.contains(S.field)) { S.field = null; S.range = null; }
    $("#nt-add").hidden = S.pages.length >= N.PAGES;
    relayout();
  }
  // 복사 (12/16 사용자 "네모 두개 겹친 버튼으로 각 그림 우하단에 트랜스퍼런트 오버레이 버튼"): 쪽마다 보드 우하단 · 화면에만 (그림엔 안 들어감)
  const canCopy = () => !!(navigator.clipboard && window.ClipboardItem);
  const pageOf = (el) => S.pages.find((p) => p.card.contains(el)) || S.pages[0];
  const hasText = (pg) => !!((pg.title ? pg.title.textContent : "") + pg.body.textContent).trim() || !!pg.body.querySelector("hr");
  const contentH = (pg) => pg.box.offsetHeight;

  // ---------- 메뉴 ----------
  function drawMenus() {
    $("#nt-theme").innerHTML = S.themes.map((t) => `<option value="${t.id}" ${t === S.theme ? "selected" : ""}>${esc(t.name)}${t.id === S.info.default_theme ? " (기본)" : ""}</option>`).join("");
    $("#nt-paper").innerHTML = Object.entries(N.PAPERS).map(([k, p]) => `<option value="${k}" ${k === S.paper ? "selected" : ""}>${esc(p.name)}</option>`).join("");
    // 배포 채널: 봇이 넘긴 공지 후보. 없으면 공지사항 채널 (봇이 있으면 그것, 없으면 만듦)
    const L = S.info.channels || [];
    $("#nt-ch").innerHTML = L.length ? L.map((c) => `<option value="${esc(c.id)}" ${c.is_default ? "selected" : ""}>#${esc(c.name)}</option>`).join("") : `<option value="">#공지사항</option>`;
    // 멘션 (12/16 사용자 "함께 보낼 글은 … 필요 없어 … 그냥 차라리 멘션 대상 입력. 메뉴로 고정"): 없음 · @everyone · @here · 봇이 넘긴 역할
    $("#nt-mention").innerHTML = `<option value="">없음</option><option>@everyone</option><option>@here</option>`
      + (S.info.roles || []).map((r) => `<option value="&lt;@&amp;${esc(r.id)}&gt;">@${esc(r.name)}</option>`).join("");
    drawPalette();
  }
  function drawPalette() {
    const sw = ([n, c]) => `<button type="button" class="nt-sw" data-c="${esc(c)}" title="${esc(n)}" style="background:${esc(c)}"></button>`;
    // 맨 앞 = 기본색 (12/16 사용자 "맨 앞 테마색을 지우고 그걸 기본색으로"): 지금 배경의 기본 글자색, 누르면 기본 글자색으로 되돌림. 순서 = 기본색 · 8색 · [＋]
    const P = N.paper(S.paper);
    $("#nt-pal").innerHTML = `<button type="button" class="nt-sw" data-c="" title="기본색" style="background:${esc(P.text)}"></button><span class="nt-sep"></span>`
      + N.paletteFor(S.paper).map(sw).join("")
      + `<span class="nt-free"><button type="button" class="nt-sw nt-plus" id="nt-free-btn"${S.freeUsed ? ` style="background:${esc(S.free)}"` : ""}>＋</button><input type="color" id="nt-free-pick" value="${esc(S.free)}" tabindex="-1" aria-hidden="true"></span>`;
    keepSel($("#nt-pal"));
    document.querySelectorAll(".nt-sw[data-c]").forEach((b) => (b.onclick = () => color(b.dataset.c)));
    // 자유 색 (12/16 사용자 "+버튼 대신에 걍 선택한 색상으로 바꿔서 띄워주되 원 안에 + 그대로 … 헥스는 우리만 알면 되지"):
    //   [＋] 원을 누를 때마다 색 고르기 창 (지난번 색이 골라진 채로) → 고르면 바로 고른 글자에 적용 + 원 바탕이 그 색. 헥스 칸 · [적용] 없음
    $("#nt-free-btn").onclick = () => { const k = $("#nt-free-pick"); k.value = S.free; k.click(); };
    $("#nt-free-pick").onchange = (e) => {
      const h = N.hex(e.target.value); if (!h) return;
      S.free = h; S.freeUsed = true; $("#nt-free-btn").style.background = h;
      color(h);
    };
  }

  // ---------- 고른 글자 기억 · 꾸미기 ----------
  const eds = () => S.pages.flatMap((p) => (p.title ? [p.title, p.body] : [p.body]));
  const bodyOf = (ed) => (ed && ed.classList.contains("nt-bd") ? ed : pageOf(ed || S.pages[0].body).body);
  function saveSel() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const r = sel.getRangeAt(0), ed = eds().find((e) => e.contains(r.commonAncestorContainer));
    if (ed) { S.range = r.cloneRange(); S.field = ed; }
  }
  function useSel() {
    const ed = S.field && document.contains(S.field) ? S.field : S.pages[0].body;
    ed.focus();
    if (S.range) { const sel = window.getSelection(); sel.removeAllRanges(); try { sel.addRange(S.range); } catch (e) {} }
    return ed;
  }
  const keepSel = (box) => box.querySelectorAll("button").forEach((b) => b.addEventListener("mousedown", (e) => e.preventDefault()));
  function cmd(name, val) { useSel(); try { document.execCommand(name, false, val); } catch (e) {} saveSel(); relayout(); }
  function color(c, quiet) {
    const ed = useSel();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) { if (!quiet) say("글자를 먼저 고르세요", true); return; }
    try { document.execCommand("foreColor", false, c || "#000001"); } catch (e) {}
    if (!c) {   // 기본 글자색 = 종이 색 따름: 고른 곳의 색 표시를 걷어냄
      ed.querySelectorAll("font[color], span[style]").forEach((el) => {
        if (sel.containsNode(el, true)) { if (el.nodeName === "FONT") el.removeAttribute("color"); else el.style.color = ""; }
      });
    }
    say(""); saveSel(); relayout();
  }
  // 가- · 가+ : 고른 글자만 한 단계씩. 섞여 있으면 고른 곳 첫 글자 크기 기준
  function resize(dir) {
    const ed = useSel(), sel = window.getSelection();
    if (!sel || sel.isCollapsed) { say("글자를 먼저 고르세요", true); return; }
    let a = sel.getRangeAt(0).startContainer; if (a.nodeType === 3) a = a.parentElement;
    const zEl = a.closest("[data-z]"), cur = zEl && ed.contains(zEl) ? parseFloat(zEl.dataset.z) : 1, z = N.zStep(cur, dir);
    const v = ed.classList.contains("nt-tl") ? "--tp" : "--bp";
    try { document.execCommand("fontSize", false, "7"); } catch (e) { return; }
    const made = [];
    ed.querySelectorAll('font[size="7"]').forEach((f) => {
      f.querySelectorAll("[data-z]").forEach((x) => { while (x.firstChild) x.parentNode.insertBefore(x.firstChild, x); x.remove(); });   // 안쪽 크기 표시 걷어냄 (겹침 없게)
      const sp = document.createElement("span");
      if (f.getAttribute("color")) sp.style.color = f.getAttribute("color");
      if (z !== 1) { sp.dataset.z = String(z); sp.style.fontSize = `calc(var(${v}) * ${z})`; }
      while (f.firstChild) sp.appendChild(f.firstChild);
      f.replaceWith(sp); made.push(sp);
    });
    // 크기 1(기본) 로 돌아온 조각은 바깥 크기 표시에서도 빼냄
    made.forEach((sp) => { const o = sp.parentElement && sp.parentElement.closest("[data-z]"); if (o && ed.contains(o) && z === 1) { sp.dataset.z = "1"; sp.style.fontSize = `var(${v})`; } });
    if (made.length) { const r = document.createRange(); r.setStartBefore(made[0]); r.setEndAfter(made[made.length - 1]); sel.removeAllRanges(); sel.addRange(r); }
    say(""); saveSel(); relayout();
  }

  // ---------- 기호: 줄 = 본문 칸의 맨 위 블록 (맨 위 글자는 <div> 로 싸서 줄로 만듦) ----------
  function lines(ed) {
    let run = [];
    const wrap = () => { if (!run.length) return; const d = document.createElement("div"); ed.insertBefore(d, run[0]); run.forEach((n) => d.appendChild(n)); run = []; };
    [...ed.childNodes].forEach((n) => { if (n.nodeType === 3 || (n.nodeType === 1 && !/^(DIV|P|HR|UL|OL|H[1-6]|BLOCKQUOTE)$/.test(n.nodeName))) run.push(n); else wrap(); });
    wrap();
    return [...ed.children];
  }
  const firstText = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); return w.nextNode(); };
  const lineText = (el) => (el.textContent || "").replace(/\u00a0/g, " ");
  function setMark(el, mk) {   // 줄 앞 기호 바꾸기 (mk = '' 면 빼기)
    const t = firstText(el), pm = N.parseMarker(lineText(el));
    if (t) {
      let v = t.nodeValue.replace(/\u00a0/g, " ");
      if (pm && v.length >= pm.len) v = v.slice(pm.len);
      t.nodeValue = (mk ? mk + " " : "") + v;
    } else if (mk) el.insertBefore(document.createTextNode(mk + " "), el.firstChild);
  }
  function applyMark(kind) {
    $("#nt-marks").hidden = true;
    const ed = bodyOf(S.field); S.field = ed; useSel();
    const sel = window.getSelection(), L = lines(ed).filter((x) => x.nodeName !== "HR");
    if (!L.length) { ed.innerHTML = "<div><br></div>"; return applyMark(kind); }
    const rg = sel.rangeCount ? sel.getRangeAt(0) : null;
    let pick = rg ? L.filter((x) => rg.intersectsNode(x)) : [];
    if (!pick.length) pick = [L[L.length - 1]];
    const all = pick.every((x) => { const m = N.parseMarker(lineText(x)); return m && m.kind === kind; });
    const prev = pick[0].previousElementSibling, pm = prev ? N.parseMarker(lineText(prev)) : null;
    let i = pm && pm.kind === kind ? pm.i + 1 : 0;        // 위 줄이 같은 번호면 이어서
    pick.forEach((x) => setMark(x, all ? "" : N.marker(kind, i++)));
    renumber();
    saveSel(); relayout();
  }
  // 번호 다시 매기기: 같은 번호 종류가 이어진 줄은 1, 2, 3 … (쪽을 넘어가도 이어짐)
  function renumber() {
    let run = null, i = 0;
    S.pages.forEach((pg) => lines(pg.body).forEach((x) => {
      const m = x.nodeName === "HR" ? null : N.parseMarker(lineText(x));
      if (!m || !["1.", "①", "가."].includes(m.kind)) { run = null; return; }
      i = run === m.kind ? i + 1 : 0; run = m.kind;
      if (m.i !== i) setMark(x, N.marker(m.kind, i));
    }));
  }
  // Enter: 기호 줄에서 누르면 다음 줄에 다음 기호 · 빈 기호 줄에서 누르면 기호 끝
  function onEnter(e) {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    const ed = e.currentTarget, sel = window.getSelection();
    if (!sel.rangeCount) return;
    let n = sel.getRangeAt(0).startContainer;
    while (n && n.parentNode !== ed && n !== ed) n = n.parentNode;
    if (!n || n === ed) return;
    const m = N.parseMarker(lineText(n));
    if (!m) return;
    if (!lineText(n).slice(m.len).trim()) { e.preventDefault(); setMark(n, ""); relayout(); return; }   // 빈 기호 줄 → 기호 끝
    setTimeout(() => {
      let c = window.getSelection().getRangeAt(0).startContainer;
      while (c && c.parentNode !== ed && c !== ed) c = c.parentNode;
      if (!c || c === ed || N.parseMarker(lineText(c))) return;
      setMark(c, N.marker(m.kind, m.i + 1));
      const t = firstText(c), r = document.createRange();
      r.setStart(t, Math.min(t.nodeValue.length, N.marker(m.kind, m.i + 1).length + 1)); r.collapse(true);
      const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(r);
      renumber(); saveSel(); relayout();
    }, 0);
  }

  // ---------- 넘치면 다음 쪽 (쓰는 중 자동): 쪽마다 글 칸 1280 까지, 넘친 줄은 다음 쪽 앞으로 · 자리가 나면 다시 당겨옴 ----------
  function flow() {
    const sel = window.getSelection(), keep = sel && sel.rangeCount ? { n: sel.anchorNode, o: sel.anchorOffset } : null;
    let over = false;
    for (let k = 0; k < S.pages.length; k++) {
      const pg = S.pages[k];
      lines(pg.body);
      // 넘치면 맨 아래 줄부터 다음 쪽 앞으로 (줄이 하나뿐이면 그대로 — 그 줄이 1280 보다 큰 경우)
      while (contentH(pg) > N.PAGE_H && pg.body.children.length > 1) {
        let nx = S.pages[k + 1];
        if (!nx) { nx = addPage(true); if (!nx) { over = true; break; } layoutPage(nx); }
        nx.body.insertBefore(pg.body.lastElementChild, nx.body.firstChild);
      }
      // 자리가 나면 다음 쪽 첫 줄을 당겨옴
      const nx = S.pages[k + 1];
      while (nx && nx.body.firstElementChild && contentH(pg) <= N.PAGE_H) {
        const ln = nx.body.firstElementChild;
        pg.body.appendChild(ln);
        if (contentH(pg) > N.PAGE_H) { nx.body.insertBefore(ln, nx.body.firstChild); break; }
      }
    }
    // 저절로 생긴 뒤쪽 빈 쪽은 지움 (손으로 연 쪽은 × 로)
    for (let k = S.pages.length - 1; k > 0; k--) { const pg = S.pages[k]; if (pg.auto && !hasText(pg) && pg.body.children.length <= 1) { pg.card.remove(); S.pages.splice(k, 1); } else break; }
    S.pages.forEach((p, k) => (p.i = k));
    $("#nt-add").hidden = S.pages.length >= N.PAGES;
    if (keep && keep.n && document.contains(keep.n)) {   // 커서가 다른 쪽으로 넘어간 줄에 있으면 그 쪽에서 계속
      try { const r = document.createRange(); r.setStart(keep.n, Math.min(keep.o, (keep.n.nodeValue || keep.n.childNodes || "").length)); r.collapse(true);
        const ed = eds().find((e) => e.contains(keep.n)); if (ed && document.activeElement !== ed) ed.focus();
        sel.removeAllRanges(); sel.addRange(r); } catch (e) {}
    }
    return over;   // 10쪽이 다 차서 더 못 넘김
  }

  // ---------- 쪽 자리 잡기 · 그리기 ----------
  function layoutPage(pg) {
    const P = N.paper(S.paper);
    pg.stage.style.setProperty("--ink", P.text); pg.stage.style.setProperty("--ink-title", P.title);
    pg.stage.style.setProperty("--tp", `${N.SIZE.title}px`); pg.stage.style.setProperty("--bp", `${N.SIZE.body}px`);
    const box = geomOf(pg, 0).text;
    pg.box.style.left = box.x0 + "px"; pg.box.style.width = box.w + "px";
  }
  function paintPage(pg) {
    const L = geomOf(pg, contentH(pg));
    pg.g = L;
    pg.box.style.top = L.text.top + "px";
    pg.stage.style.height = L.H + "px";
    pg.cv.width = N.W; pg.cv.height = L.H;
    N.drawBase(pg.cv.getContext("2d"), baseOpt(pg));
    const del = pg.card.querySelector(".nt-del"); if (del) del.hidden = hasText(pg);   // 빈 쪽만 지울 수 있게
    fit(pg);
    return L.tooLong;
  }
  function relayout() {
    S.pages.forEach(layoutPage);
    const over = flow();
    S.pages.forEach(layoutPage);
    let long = over;
    S.pages.forEach((pg) => { if (paintPage(pg)) long = true; });
    S.tooLong = long;
    $("#nt-long").hidden = !long;
    $("#nt-send").disabled = long; $("#nt-save").disabled = long;
    const m = model(), low = N.colorsUsed(m).filter((c) => N.lowColor(c, S.paper));
    $("#nt-low").hidden = !low.length;
    try { sessionStorage.setItem("notice_draft", JSON.stringify({ model: m, mention: $("#nt-mention").value, theme: S.theme.id, paper: S.paper })); } catch (e) {}
  }
  function baseOpt(pg) {
    return { g: pg.g, paper: S.paper, imgs: pg.i === 0 ? { bella: S.theme.img, deco: S.theme.decoImg } : {},
             bodyTop: pg.g.text.top + pg.body.offsetTop, lh: N.SIZE.body * N.SIZE.lh };
  }
  // 판(1600)을 화면 너비에 맞춰 줄여 보임 — 글 자리 · 줄바꿈은 1600 기준 그대로
  function fit(pg) {
    const k = Math.min(1, pg.card.clientWidth / N.W);
    pg.stage.style.transform = `scale(${k})`;
    pg.card.style.height = Math.ceil((pg.g ? pg.g.H : 900) * k) + "px";
    const cp = pg.card.querySelector(".nt-copy");   // 복사 아이콘 = 보드 우하단 안쪽
    if (cp && pg.g) { const B = pg.g.board; cp.style.right = ((N.W - B.x - B.w + 18) * k) + "px"; cp.style.top = ((B.y + B.h - 18) * k - 38) + "px"; }
    const add = $("#nt-add"), g = S.pages[0].g;   // [＋] = 보드 너비
    if (g) { add.style.marginLeft = (g.board.x / N.W * 100) + "%"; add.style.width = (g.board.w / N.W * 100) + "%"; }
  }
  const fitAll = () => S.pages.forEach(fit);

  // ---------- 올리는 그림 (쪽마다 한 장): 바탕 + 칸 글자(브라우저가 놓은 자리 그대로) ----------
  function render(pg) {
    const cv = document.createElement("canvas"); cv.width = N.W; cv.height = pg.g.H;
    const ctx = cv.getContext("2d");
    N.drawBase(ctx, baseOpt(pg));
    const sr = pg.stage.getBoundingClientRect(), k = sr.width / N.W;
    const X = (v) => (v - sr.left) / k, Y = (v) => (v - sr.top) / k;
    (pg.title ? [pg.title, pg.body] : [pg.body]).forEach((ed) => {
      ed.querySelectorAll("hr").forEach((hr) => {   // 구분선
        const r = hr.getBoundingClientRect(), x = X(r.left), w = r.width / k, y = Y(r.top + r.height / 2);
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.15, N.FRAMECOL.line); g.addColorStop(0.85, N.FRAMECOL.line); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(x, y - 1, w, 2);
      });
      const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);   // 글자: 글 조각마다 줄 단위로 묶어 그림
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        const txt = n.nodeValue || ""; if (!txt) continue;
        const el = n.parentElement, cs = getComputedStyle(el);
        let f = {}; for (let a = el; a && a !== ed.parentElement; a = a.parentElement) { const g = N.fmtOf(a, {}); f.u = f.u || g.u; f.s = f.s || g.s; if (a === ed) break; }
        const size = parseFloat(cs.fontSize), font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, color = cs.color;
        let seg = null;
        const flush = () => { if (seg && seg.t.trim()) N.drawSeg(ctx, seg); seg = null; };
        const rg = document.createRange();
        for (let i = 0; i < txt.length; i++) {
          rg.setStart(n, i); rg.setEnd(n, i + 1);
          const rs = rg.getClientRects(); if (!rs.length) continue;
          const r = rs[rs.length - 1], top = Y(r.top), x = X(r.left), h = r.height / k, ch = txt[i] === "\u00a0" ? " " : txt[i];
          if (seg && Math.abs(top - seg.top) < h * 0.5) { seg.t += ch; seg.w = X(r.right) - seg.x; continue; }
          flush();
          seg = { t: ch, x, top, height: h, font, color, size, u: f.u, s: f.s, w: r.width / k };
        }
        flush();
      }
    });
    return cv;
  }
  const sendPages = () => S.pages.filter((p) => p.i === 0 || hasText(p));   // 빈 이어 쓰기 쪽은 그림에서 뺌
  const toB64 = (cv) => { const u = cv.toDataURL("image/png"); return u.slice(u.indexOf(",") + 1); };
  const toBlob = (cv) => new Promise((ok) => cv.toBlob(ok, "image/png"));

  // 기록: title · pages(쪽마다 블록) · blocks(전부 이어서)
  function model() {
    const pages = S.pages.map((p) => N.readEditor(p.body));
    return { v: 3, title: N.readTitle(S.pages[0].title), pages, blocks: pages.flat() };
  }
  function restore() {
    try {
      const d = JSON.parse(sessionStorage.getItem("notice_draft") || "null");
      if (!d || !d.model) return;
      S.pages[0].title.innerHTML = N.toHtml([{ type: "p", align: d.model.title.align, runs: d.model.title.runs, v: "--tp" }]);
      const pages = d.model.pages || [d.model.blocks || []];
      pages.forEach((bl, k) => { const pg = S.pages[k] || addPage(); if (pg) pg.body.innerHTML = N.toHtml(bl); });
      S.mention = d.mention || "";
      const t = S.themes.find((x) => x.id === d.theme); if (t) S.theme = t;
      if (N.PAPERS[d.paper]) S.paper = d.paper;
      drawMenus();
      if ([...$("#nt-mention").options].some((o) => o.value === S.mention)) $("#nt-mention").value = S.mention;
    } catch (e) {}
  }
  function wireEd(ed) {
    ed.addEventListener("input", relayout);
    ed.addEventListener("focus", () => (S.field = ed));
    ed.addEventListener("paste", (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData("text/plain") || ""; document.execCommand("insertText", false, ed.classList.contains("nt-tl") ? t.replace(/\s*\n\s*/g, " ") : t); });
    ed.addEventListener("drop", (e) => e.preventDefault());
    if (ed.classList.contains("nt-tl")) ed.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); S.pages[0].body.focus(); } });   // 제목은 한 칸
    else ed.addEventListener("keydown", onEnter);
  }
  function wire() {
    document.addEventListener("selectionchange", saveSel);
    $("#nt-mention").onchange = relayout;
    keepSel($("#nt-menu"));
    $("#nt-theme").onchange = (e) => { S.theme = S.themes.find((t) => String(t.id) === e.target.value); drawPalette(); relayout(); };
    $("#nt-paper").onchange = (e) => { S.paper = e.target.value; drawPalette(); relayout(); };
    $("#nt-bold").onclick = () => cmd("bold");
    $("#nt-under").onclick = () => cmd("underline");
    $("#nt-strike").onclick = () => cmd("strikeThrough");
    $("#nt-smaller").onclick = () => resize(-1);
    $("#nt-bigger").onclick = () => resize(1);
    $("#nt-marks").innerHTML = N.MARKS.map((k) => `<button type="button" data-mark="${esc(k)}">${esc(k)}</button>`).join("");
    keepSel($("#nt-marks"));
    $("#nt-mark").onclick = () => { const p = $("#nt-marks"); p.hidden = !p.hidden; };
    document.querySelectorAll("[data-mark]").forEach((b) => (b.onclick = () => applyMark(b.dataset.mark)));
    document.addEventListener("mousedown", (e) => { if (!e.target.closest(".nt-dd")) $("#nt-marks").hidden = true; });
    $("#nt-hr").onclick = () => { S.field = bodyOf(S.field); cmd("insertHorizontalRule"); };
    document.querySelectorAll("[data-align]").forEach((b) => (b.onclick = () => cmd({ left: "justifyLeft", center: "justifyCenter", right: "justifyRight" }[b.dataset.align])));
    $("#nt-add").onclick = () => { const pg = addPage(false); if (!pg) return; relayout(); pg.body.focus(); S.field = pg.body; };
    $("#nt-send").onclick = send;
    $("#nt-save").onclick = savePng;

  }
  function ready() {
    const m = model();
    if (!m.title.runs.map((r) => r.t).join("").trim() && !m.blocks.some((b) => b.type === "p" || b.type === "li")) { say("제목이나 본문을 넣어 주세요", true); return false; }
    if (S.tooLong) { say("글이 너무 길어요", true); return false; }
    window.getSelection().removeAllRanges();
    return true;
  }
  // 전송 = 쪽마다 한 장, 디스코드 한 메시지에 여러 장 (12/16 사용자 "디코엔 한방에 가도 되고")
  async function send() {
    if (!ready()) return;
    const m = model(), title = m.title.runs.map((r) => r.t).join("").trim();
    const L = S.info.channels || [], ch = L.length ? $("#nt-ch").value : "", mention = $("#nt-mention").value;
    if (L.length && !ch) return say("배포 채널을 골라 주세요", true);
    const opt = (id) => { const o = $(id).selectedOptions[0]; return o ? o.textContent : ""; };
    const pgs = sendPages();
    if (!confirm(`전송할까요?\n${opt("#nt-ch")}${mention ? ` · ${opt("#nt-mention")}` : ""}${pgs.length > 1 ? ` · ${pgs.length}장` : ""}`)) return;
    const b = $("#nt-send"); b.disabled = true; say("전송 중…");
    try {
      const all = pgs.map((p) => toB64(render(p)));
      if (all.some((x) => x.length > 8 * 1024 * 1024 * 4 / 3)) throw new Error("그림이 너무 커요 (한 장 8MB 까지)");
      const id = await rpc("notice_post", { sess: S.sess, theme: S.theme.id, title_: title, body_: JSON.stringify(m), message_: mention, png_b64: all[0], ch, paper_: S.paper, more_b64: all.slice(1) });
      say("보냈어요");
      showPosts();
    } catch (e) { say(e.message, true); }
    b.disabled = S.tooLong;
  }
  // 내보내기 (12/16 사용자 "완성된 공지카드 내보내기 버튼도 … 카톡방에도"): 쪽마다 PNG (공지카드-날짜-시각-1.png …)
  const fileName = (k, n) => { const d = new Date(Date.now() + 9 * 3600e3).toISOString(); return `공지카드-${d.slice(0, 10).replace(/-/g, "")}-${d.slice(11, 16).replace(":", "")}-${k + 1}.png`; };   // 12/16 사용자 "한번에 내보내기해서 이름 뒤에 -1, -2, -3 붙여주면" — 한 쪽이어도 -1
  async function savePng() {
    if (!ready()) return;
    const pgs = sendPages();
    for (let k = 0; k < pgs.length; k++) {
      const b = await toBlob(render(pgs[k]));
      if (!b) return say("그림을 만들지 못했어요", true);
      const a = document.createElement("a"), url = URL.createObjectURL(b);
      a.href = url; a.download = fileName(k, pgs.length); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (k < pgs.length - 1) await new Promise((ok) => setTimeout(ok, 350));   // 여러 장을 브라우저가 막지 않게 조금씩
    }
    say("내려받았어요");
  }
  // 복사 = 그 쪽 한 장 (쪽마다 우하단 아이콘)
  async function copyPng(pg) {
    if (!ready()) return;
    try {
      const b = await toBlob(render(pg));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
      say(S.pages.length > 1 ? `${pg.i + 1}쪽 복사했어요` : "복사했어요");
    } catch (e) { say("복사가 안 돼요", true); }
  }
  async function showPosts() {
    try {
      const rows = await rpc("notice_my_posts", { sess: S.sess });
      $("#nt-posts").innerHTML = rows.map((r) => `<div>${esc(r.id)}번 · ${esc((r.created_at || "").slice(5, 16).replace("T", " "))} 보냄 · ${r.status === "done" ? `디스코드에 올림${r.posted_at ? ` ${esc(r.posted_at.slice(11, 16))}` : ""}` : r.status === "fail" ? `못 올림${r.error ? `: ${esc(r.error)}` : ""}` : "올리는 중"}</div>`).join("")
        + (rows.length ? `<button type="button" id="nt-posts-re" class="ghost small">⟳ 다시 보기</button>` : "");
      const re = $("#nt-posts-re"); if (re) re.onclick = showPosts;
    } catch (e) { /* 상태 보기만 실패 — 전송은 이미 됨 */ }
  }
  // Pretendard 를 받은 뒤 시작 (최대 4초 기다림 — 못 받으면 다음 글꼴로 그대로 시작)
  const fontsIn = document.fonts && document.fonts.load
    ? Promise.race([Promise.all(["400 44px 'Pretendard Variable'", "700 76px 'Pretendard Variable'"].map((f) => document.fonts.load(f, "가나다ABC123"))), new Promise((ok) => setTimeout(ok, 4000))]).catch(() => {})
    : Promise.resolve();
  fontsIn.then(() => (document.fonts && document.fonts.ready) || null).then(start);
})();
