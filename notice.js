// 웹 안내 팝업 (총괄, 사용자 12/16). 문구는 사용자 글자 그대로. 닫으면 이 탭(세션) 동안은 다시 안 뜸.
(function () {
  const KEY = "bella-notice-20261216";
  const TEXT = "버추얼벨라 및 GRP 개선 작업 중입니다. 현재 버전의 기능은 버추얼벨라 하단의 가이드에서 찾아보실 수 있고, 다음 버전부터는 자동 업데이트를 지원할 예정입니다.";
  function show() {
    try { if (sessionStorage.getItem(KEY)) return; } catch (e) {}
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);padding:16px";
    const box = document.createElement("div");
    box.className = "card";
    box.style.cssText = "max-width:440px;width:100%;margin:0;border-color:var(--accent);box-shadow:0 0 24px rgba(167,139,250,.35)";
    const p = document.createElement("p");
    p.style.cssText = "margin:0 0 14px;line-height:1.6";
    p.textContent = TEXT;
    const row = document.createElement("div");
    row.style.cssText = "text-align:right";
    const b = document.createElement("button");
    b.textContent = "닫기";
    b.onclick = () => { try { sessionStorage.setItem(KEY, "1"); } catch (e) {} wrap.remove(); };
    row.appendChild(b);
    box.append(p, row);
    wrap.appendChild(box);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) b.onclick(); });
    document.body.appendChild(wrap);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", show); else show();
})();
