// 보스 탭 '보스 번들' (12/19 사용자 결정): 왼쪽 워페어 목록 · 가운데 보스 현황판(웹 현황판을 줄인 것) · 오른쪽 파머스 목록.
// 현황판 카드를 끌어 목록에 넣고, 목록 보스를 현황판으로 끌거나 ✕ 로 뺌. 목록 안 보스 위에 보스를 놓으면 세트(대표 + └ 아래 보스).
// 저장: 워페어 = boss_settings.att_war_off(뺄 보스), 파머스 = att_farm(넣을 보스), 세트 = boss_sets — RPC web_boss_bundle · web_boss_bundle_save (web/boss_sets.sql)
(() => {
  // ---------- 순수 로직 (node 시험용으로 밖에 내보냄) ----------
  // st = { names: [목록 보스, 순서대로], sets: [{lead, members:[..]}] }
  const clone = (st) => ({ names: st.names.slice(), sets: st.sets.map((s) => ({ lead: s.lead, members: s.members.slice() })) });
  const setOf = (st, n) => st.sets.find((s) => s.lead === n || s.members.includes(n)) || null;
  // 세트에서만 떼어 냄 (목록엔 남김). 대표면 다음 보스가 대표, 한 마리 남으면 세트 풀림
  function detach(st, n) {
    const s = setOf(st, n);
    if (!s) return st;
    if (s.lead === n) { s.lead = s.members.shift(); }
    else s.members = s.members.filter((m) => m !== n);
    if (!s.members.length) st.sets = st.sets.filter((x) => x !== s);
    return st;
  }
  // 세트 정리: 목록에 없는 보스 · 겹친 보스 빼고, 아래 보스 없는 세트는 풂
  function normalize(st) {
    const inList = new Set(st.names), used = new Set();
    st.names = [...new Set(st.names)];
    st.sets = st.sets.map((s) => {
      const all = [s.lead, ...s.members].filter((n) => inList.has(n) && !used.has(n));
      const uniq = [...new Set(all)];
      uniq.forEach((n) => used.add(n));
      return { lead: uniq[0], members: uniq.slice(1) };
    }).filter((s) => s.lead && s.members.length);
    return st;
  }
  // 목록에 넣기 (현황판 → 목록 빈 곳). order 가 있으면 그 순서 자리에 (워페어 = 보스 목록 순서)
  function add(st0, n, order) {
    const st = clone(st0);
    if (!st.names.includes(n)) {
      st.names.push(n);
      if (order) { const ix = new Map(order.map((x, i) => [x, i])); st.names.sort((a, b) => (ix.has(a) ? ix.get(a) : 1e6) - (ix.has(b) ? ix.get(b) : 1e6)); }
    }
    return st;
  }
  // 목록에서 빼기 (✕ · 현황판으로 끌어 놓기)
  function remove(st0, n) {
    const st = detach(clone(st0), n);
    st.names = st.names.filter((x) => x !== n);
    return st;
  }
  // 목록 안 보스(target) 위에 보스(n)를 놓음 → target 의 세트에 더함 (target 이 혼자면 target 이 대표인 새 세트)
  function dropOn(st0, target, n, order) {
    if (!target || !n || target === n) return st0;
    const s0 = setOf(st0, target);
    if (s0 && (s0.lead === n || s0.members.includes(n))) return st0;   // 이미 같은 세트
    let st = detach(clone(st0), n);
    if (!st.names.includes(n)) st = add(st, n, order);
    let s = setOf(st, target);
    if (!s) { s = { lead: target, members: [] }; st.sets.push(s); }
    s.members.push(n);
    return st;
  }
  // 화면 줄: [{name, kind: 'one' | 'lead' | 'member'}] — 세트는 대표 자리에 모아서
  function rows(st) {
    const out = [];
    for (const n of st.names) {
      const s = setOf(st, n);
      if (!s) out.push({ name: n, kind: "one" });
      else if (s.lead === n) { out.push({ name: n, kind: "lead" }); s.members.forEach((m) => out.push({ name: m, kind: "member", lead: n })); }
    }
    return out;
  }
  // 저장 값: 워페어 = 전체 보스 중 목록에 없는 것 / 파머스 = 목록 그대로
  const toList = (mode, st, all) => mode === "warfare" ? all.filter((n) => !st.names.includes(n)) : st.names.slice();
  const fromSaved = (mode, list, all, sets, farmDefault) => {
    const names = mode === "warfare" ? all.filter((n) => !(list || []).includes(n)) : (list || farmDefault).slice();
    return normalize({ names, sets: sets.filter((s) => s.mode === mode).map((s) => ({ lead: s.lead, members: (s.members || []).slice() })) });
  };
  const API = { setOf, detach, normalize, add, remove, dropOn, rows, toList, fromSaved };
  if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }

  // ---------- 화면 ----------
  // ctx = { sb, q, G, toast, esc, FARM_DEFAULT, bosses: [{name, display, ...}] (보스 목록 순서), board: (el) => 현황판 그리기 }
  async function mount(box, ctx) {
    const { sb, q, G, toast, esc } = ctx;
    const all = ctx.bosses.map((b) => b.name);
    let data;
    try { data = await q(sb.rpc("web_boss_bundle", { gid: G() })); }
    catch (e) { box.remove(); return; }                               // 관리자 · 매니저가 아니면 카드 없음
    const parse = (t) => { if (t == null) return null; try { const v = JSON.parse(t); return Array.isArray(v) ? v.map(String) : null; } catch { return null; } };
    const M = {
      warfare: fromSaved("warfare", parse(data.war_off) || [], all, data.sets || [], ctx.FARM_DEFAULT),
      farmers: fromSaved("farmers", parse(data.farm), all, data.sets || [], ctx.FARM_DEFAULT),
    };
    const order = { warfare: all, farmers: null };
    const TITLE = { warfare: "⚔️ 워페어", farmers: "🌾 파머스" };
    box.innerHTML = `<h2>보스 번들</h2>
      <div class="bb-wrap">
        <div class="bb-list" data-mode="warfare"></div>
        <div class="bb-board" data-zone="board"></div>
        <div class="bb-list" data-mode="farmers"></div>
      </div>`;
    const board = box.querySelector(".bb-board");
    await ctx.board(board, ctx.bosses);
    board.querySelectorAll("[data-boss]").forEach((c) => { c.draggable = true; });
    const paint = (mode) => {
      const el = box.querySelector(`.bb-list[data-mode="${mode}"]`), st = M[mode];
      el.innerHTML = `<h3>${TITLE[mode]} <span class="muted small">${st.names.length}</span></h3>
        <div class="bb-rows">${rows(st).map((r) => `<div class="bb-row bb-${r.kind}" draggable="true" data-name="${esc(r.name)}">
            <span>${r.kind === "member" ? "└ " : ""}${esc(r.name)}${r.kind === "lead" ? " 세트" : ""}</span>
            <button type="button" class="ghost small bb-x" data-x="${esc(r.name)}" aria-label="빼기">✕</button></div>`).join("")}</div>`;
    };
    const save = async (mode, next, msg) => {
      const prev = M[mode];
      M[mode] = normalize(next); paint(mode);
      try {
        await q(sb.rpc("web_boss_bundle_save", { gid: G(), mode_: mode, list_: toList(mode, M[mode], all),
          sets_: M[mode].sets.map((s) => ({ lead: s.lead, members: s.members })) }));
        if (msg) toast(msg);
      } catch (e) { M[mode] = prev; paint(mode); toast(`저장 실패: ${e.message}`, true); }
    };
    paint("warfare"); paint("farmers");

    // 끌기: from = 'board' | 모드, name = 보스
    let drag = null;
    box.addEventListener("dragstart", (e) => {
      const card = e.target.closest && e.target.closest("[data-boss], .bb-row");
      if (!card) return;
      const list = card.closest(".bb-list");
      drag = { from: list ? list.dataset.mode : "board", name: card.dataset.boss || card.dataset.name };
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", drag.name); } catch {}
    });
    box.addEventListener("dragend", () => { drag = null; box.querySelectorAll(".bb-over").forEach((x) => x.classList.remove("bb-over")); });
    const zoneOf = (t) => t.closest && (t.closest(".bb-row") || t.closest(".bb-list") || t.closest(".bb-board"));
    box.addEventListener("dragover", (e) => {
      if (!drag) return;
      const z = zoneOf(e.target);
      if (!z) return;
      e.preventDefault();
      box.querySelectorAll(".bb-over").forEach((x) => x !== z && x.classList.remove("bb-over"));
      z.classList.add("bb-over");
    });
    box.addEventListener("drop", (e) => {
      if (!drag) return;
      const z = zoneOf(e.target);
      if (!z) return;
      e.preventDefault();
      const d = drag; drag = null;
      box.querySelectorAll(".bb-over").forEach((x) => x.classList.remove("bb-over"));
      if (z.classList.contains("bb-board")) {                         // 현황판에 놓음 = 그 목록에서 빼기
        if (d.from !== "board") save(d.from, remove(M[d.from], d.name), `${TITLE[d.from]}: ${d.name} 뺌`);
        return;
      }
      const mode = z.closest(".bb-list").dataset.mode;
      if (z.classList.contains("bb-row")) {                           // 보스 위 = 세트
        const target = z.dataset.name;
        if (target === d.name) return;
        const st = M[mode];                                           // 다른 목록에서 끌어오면 이쪽에 더함 (저쪽은 그대로)
        const next = dropOn(st, target, d.name, order[mode]);
        if (next !== st) save(mode, next, `${TITLE[mode]}: ${(setOf(next, target) || {}).lead || target} 세트에 ${d.name}`);
        return;
      }
      if (d.from === mode) {                                         // 같은 목록 빈 곳 = 세트에서만 떼어 냄
        if (setOf(M[mode], d.name)) save(mode, detach(clone(M[mode]), d.name), `${TITLE[mode]}: ${d.name} 세트에서 뺌`);
        return;
      }
      if (!M[mode].names.includes(d.name)) save(mode, add(M[mode], d.name, order[mode]), `${TITLE[mode]}: ${d.name} 넣음`);
    });
    box.addEventListener("click", (e) => {
      const b = e.target.closest(".bb-x");
      if (!b) return;
      const mode = b.closest(".bb-list").dataset.mode, n = b.dataset.x;
      save(mode, remove(M[mode], n), `${TITLE[mode]}: ${n} 뺌`);
    });
  }
  window.BellaBossBundle = Object.assign({ mount }, API);
})();
