// 권한 맞춤 가이드 (12/16 사용자: "권한 오픈에 따라서 보여주는 맞춤형 가이드", 운영진은 버추얼 벨라 · Bella-GRP 전부)
// 카드 = docs/guide/{pc,mobile,discord,web,grp}.md (양식 docs/guide/TEMPLATE.md) → tools/guide_sync.py 가 site/guide/ 로 복사.
// 보이는 사람: all = 누구나 · perm:<키> = 그 권한이 열린 사람(+운영진) · staff = 운영진 · owner = 봇 주인. 열린 것만 보여 줌 (꺼진 기능은 숨김, 총괄 12/16)
// 권한 = web_vb_perms (cut · white · note · board · rally · trade · growth · download_* · party · note_del · staff · owner)
(function () {
  const AREAS = [["pc", "버추얼 벨라 PC"], ["mobile", "모바일 벨라"], ["discord", "디스코드"], ["web", "웹 가이드페이지"], ["grp", "Bella-GRP"]];
  const V = (document.querySelector('script[src^="guide.js"]') || {}).src?.split("?v=")[1] || "";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 글 안 꾸밈: **굵게** · `코드` 만 (나머지는 그대로 글자)
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");

  // 마크다운 카드 읽기: '### 제목' 다음 '- 키: 값', '- 순서:' 아래 '  1. …'
  function parse(md) {
    const cards = [];
    let c = null, inSteps = false;
    for (const raw of md.split(/\r?\n/)) {
      const h = raw.match(/^###\s+(.+?)\s*$/);
      if (h) { c = { title: h[1], steps: [] }; cards.push(c); inSteps = false; continue; }
      if (!c) continue;
      const st = raw.match(/^\s{2,}\d+\.\s+(.+)$/);
      if (inSteps && st) { c.steps.push(st[1]); continue; }
      const kv = raw.match(/^-\s+([^:]+):\s*(.*)$/);
      if (kv) {
        const k = kv[1].trim(), val = kv[2].trim();
        inSteps = k === "순서";
        if (k === "id") c.id = val;
        else if (k === "보이는 사람") c.who = val;
        else if (k === "어디서") c.where = val;
        else if (k === "한 줄") c.line = val;
        else if (k === "알아 둘 것") c.note = val;
        else if (k === "그림") { const m = val.match(/^(\S+\.png)\s*(?:[—-]\s*(.*))?$/); if (m) { c.img = m[1]; c.alt = m[2] || ""; } }
        continue;
      }
      if (!raw.trim()) continue;
      if (/^\s{2,}\S/.test(raw) && !inSteps && c.note) c.note += " " + raw.trim();   // 알아 둘 것 이어지는 줄
    }
    return cards.filter((x) => x.id);
  }

  // 보이는가: 운영진(staff)은 owner 빼고 전부, 봇 주인은 전부
  function visible(who, pm) {
    const w = String(who || "").trim();
    if (pm.owner) return true;
    if (w === "owner") return false;
    if (pm.staff) return true;
    if (w === "all") return true;
    if (w === "staff") return false;
    const m = w.match(/^perm:(.+)$/);
    return !!m && m[1].split(/[,\s]+/).filter(Boolean).some((k) => pm[k] === true);
  }

  const cache = {};
  async function load(area) {
    if (area in cache) return cache[area];
    try {
      const r = await fetch(`guide/${area}.md${V ? `?v=${V}` : ""}`, { cache: "no-cache" });
      cache[area] = r.ok ? parse(await r.text()) : [];
    } catch (e) { cache[area] = []; }
    return cache[area];
  }

  function cardHtml(c) {
    return `<div class="gd-card" id="gd-${esc(c.id)}">
      <h3>${inl(c.title)}${c.where ? ` <span class="badge">${esc(c.where)}</span>` : ""}</h3>
      ${c.line ? `<p>${inl(c.line)}</p>` : ""}
      ${c.steps.length ? `<ol>${c.steps.map((s) => `<li>${inl(s)}</li>`).join("")}</ol>` : ""}
      ${c.note ? `<p class="muted small">${inl(c.note)}</p>` : ""}
      ${c.img ? `<img class="gd-img" loading="lazy" src="guide/${esc(c.img)}${V ? `?v=${V}` : ""}" alt="${esc(c.alt)}" onerror="this.remove()">` : ""}
    </div>`;
  }

  function css() {
    if (document.getElementById("gd-css")) return;
    const st = document.createElement("style");
    st.id = "gd-css";
    st.textContent = ".gd-area{margin:10px 0}.gd-area>summary{cursor:pointer;font-weight:700;padding:6px 0}"
      + ".gd-card{border-top:1px solid var(--line);padding:10px 0}.gd-card h3{margin:0 0 6px}.gd-card ol{margin:6px 0 6px 1.2em;padding:0}"
      + ".gd-img{display:block;max-width:100%;height:auto;margin-top:8px;border:1px solid var(--line);border-radius:6px}";
    document.head.appendChild(st);
  }

  // box 에 그림. pm = web_vb_perms 결과
  window.bellaGuide = async function (box, pm) {
    if (!box) return;
    css();
    pm = pm || {};
    const all = await Promise.all(AREAS.map(async ([k, t]) => [k, t, (await load(k)).filter((c) => visible(c.who, pm))]));
    const has = all.filter(([, , l]) => l.length);
    const who = pm.owner ? "봇 주인 · 마스터 — 전부" : pm.staff ? "운영진 — 전부" : "내 권한으로 쓸 수 있는 것만";
    box.innerHTML = `<h2>가이드 <span class="muted small">(${who})</span></h2>
      ${has.length ? has.map(([k, t, l], i) => `<details class="gd-area" data-area="${k}" ${i === 0 ? "open" : ""}><summary>${esc(t)} (${l.length})</summary>${l.map(cardHtml).join("")}</details>`).join("")
        : `<p class="muted small">아직 가이드 카드가 없어요.</p>`}`;
  };
  window.bellaGuide.parse = parse;      // 시험용
  window.bellaGuide.visible = visible;
})();
