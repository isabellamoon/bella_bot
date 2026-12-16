// 권한 맞춤 가이드 (12/16 사용자: "권한 오픈에 따라서 보여주는 맞춤형 가이드", 운영진은 버추얼 벨라 · Bella-GRP 전부)
// 카드 = docs/guide/{pc,mobile,discord,web,grp}.md (양식 docs/guide/TEMPLATE.md) → tools/guide_sync.py 가 site/guide/ 로 복사.
// 보이는 사람: all = 누구나 · perm:<키> = 그 권한이 열린 사람(+운영진) · staff = 운영진 · owner = 봇 주인. 열린 것만 보여 줌 (꺼진 기능은 숨김, 총괄 12/16)
// 화면 = 기능별 탭 (12/16 사용자 "기능별 탭으로 하는게 낫지 않냐"): 탭 · 카드 짝은 docs/guide/tabs.md (브랜치5). 짝 없는 카드는 안 보임.
//   탭 안은 PC · 모바일 · 디스코드 · 웹 · Bella-GRP 작은 머리글. 걸러서 카드가 없는 탭은 숨김
// 권한 = web_vb_perms (cut · white · note · board · rally · trade · growth · download_* · party · note_del · staff · owner)
(function () {
  const AREAS = [["pc", "PC"], ["mobile", "모바일"], ["discord", "디스코드"], ["web", "웹"], ["grp", "Bella-GRP"]];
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

  // tabs.md: '## 탭 이름' 아래 '- 카드 id'. → [{ name, ids: [...] }]
  function parseTabs(md) {
    const tabs = [];
    for (const raw of md.split(/\r?\n/)) {
      const h = raw.match(/^##\s+(.+?)\s*$/);
      if (h) { tabs.push({ name: h[1], ids: [] }); continue; }
      const it = raw.match(/^-\s+([a-z0-9][\w-]*)\s*(?:#.*)?$/i);
      if (it && tabs.length) tabs[tabs.length - 1].ids.push(it[1]);
    }
    return tabs;
  }

  const cache = {};
  async function text(name) {
    if (name in cache) return cache[name];
    try {
      const r = await fetch(`guide/${name}${V ? `?v=${V}` : ""}`, { cache: "no-cache" });
      cache[name] = r.ok ? await r.text() : "";
    } catch (e) { cache[name] = ""; }
    return cache[name];
  }

  // 카드 · 탭 묶기 (화면 없이 시험할 수 있게 따로): areas = { pc: [cards] … }, tabs = parseTabs 결과
  //   → [{ name, groups: [[영역 이름, cards]] }] (걸러서 빈 탭 · 빈 영역 뺌), unmapped = 짝 없는 카드 id
  function build(areas, tabs, pm) {
    const byId = {}, area = {};
    AREAS.forEach(([k]) => (areas[k] || []).forEach((c) => { byId[c.id] = c; area[c.id] = k; }));
    const mapped = new Set(tabs.flatMap((t) => t.ids));
    const unmapped = Object.keys(byId).filter((id) => !mapped.has(id));
    const out = tabs.map((t) => {
      const cards = t.ids.map((id) => byId[id]).filter((c) => c && visible(c.who, pm));
      const groups = AREAS.map(([k, label]) => [label, cards.filter((c) => area[c.id] === k)]).filter(([, l]) => l.length);
      return { name: t.name, groups };
    }).filter((t) => t.groups.length);
    return { tabs: out, unmapped };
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
    st.textContent = ".gd-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}.gd-tabs button.active{background:var(--accent,#a78bfa);color:#fff;border-color:transparent}"
      + ".gd-grp{font-size:12px;color:var(--muted);margin:14px 0 2px;padding-bottom:2px;border-bottom:1px solid var(--line)}"
      + ".gd-card{border-top:1px solid var(--line);padding:10px 0}.gd-grp+.gd-card{border-top:0}.gd-card h3{margin:0 0 6px}.gd-card ol{margin:6px 0 6px 1.2em;padding:0}"
      + ".gd-img{display:block;max-width:100%;height:auto;margin-top:8px;border:1px solid var(--line);border-radius:6px}";
    document.head.appendChild(st);
  }

  let curTab = null;   // 고른 탭 이름 (다시 그려도 그대로)
  // box 에 그림. pm = web_vb_perms 결과
  window.bellaGuide = async function (box, pm) {
    if (!box) return;
    css();
    pm = pm || {};
    const [tabsMd, ...mds] = await Promise.all([text("tabs.md"), ...AREAS.map(([k]) => text(`${k}.md`))]);
    const areas = Object.fromEntries(AREAS.map(([k], i) => [k, parse(mds[i])]));
    const { tabs, unmapped } = build(areas, parseTabs(tabsMd), pm);
    if (unmapped.length) console.warn("가이드: tabs.md 에 짝 없는 카드 (안 보임)", unmapped);
    const who = pm.owner ? "봇 주인 · 마스터 — 전부" : pm.staff ? "운영진 — 전부" : "내 권한으로 쓸 수 있는 것만";
    if (!tabs.length) { box.innerHTML = `<h2>가이드</h2><p class="muted small">아직 가이드 카드가 없어요.</p>`; return; }
    if (!tabs.some((t) => t.name === curTab)) curTab = tabs[0].name;
    const draw = () => {
      const t = tabs.find((x) => x.name === curTab);
      box.innerHTML = `<h2>가이드 <span class="muted small">(${who})</span></h2>
        <div class="gd-tabs">${tabs.map((x) => `<button type="button" data-gt="${esc(x.name)}" class="${x.name === curTab ? "active" : ""}">${esc(x.name)}</button>`).join("")}</div>
        ${t.groups.map(([label, l]) => `<div class="gd-grp">${esc(label)}</div>${l.map(cardHtml).join("")}`).join("")}`;
      box.querySelectorAll("[data-gt]").forEach((b) => (b.onclick = () => { curTab = b.dataset.gt; draw(); }));
    };
    draw();
  };
  window.bellaGuide.parse = parse;      // 시험용
  window.bellaGuide.visible = visible;
  window.bellaGuide.parseTabs = parseTabs;
  window.bellaGuide.build = build;
})();
