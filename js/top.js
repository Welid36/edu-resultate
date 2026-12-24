/* ============================================================
   قائمة الأوائل — نتائج البكالوريا 2026
   يحمّل data/results.json نفسه (بدون تعديل)، ويحسب في المتصفح
   أفضل 3 طلاب وطنيًا في كل شعبة من بين الناجحين ("Admis").
   عند رفع نتائج سنة جديدة (results.xlsx -> results.json) هذه
   الصفحة تُحدَّث تلقائيًا دون أي تعديل على الكود.
   ============================================================ */

(function () {
  "use strict";

  const {t}=bacLang;
  const DATA_URL = "data/results.json";
  const MEDALS = ["🥇", "🥈", "🥉"];

  const els = {
    status: document.getElementById("status-line"),
    board: document.getElementById("top-board"),
  };

  function setStatus(text, kind) {
    els.status.textContent = text || "";
    els.status.classList.remove("is-loading", "is-error");
    if (kind) els.status.classList.add(kind);
  }

  function fmtMoy(v) {
    const n = Number(v);
    if (Number.isNaN(n)) return String(v);
    return n.toFixed(2).replace(".", t("٫",","));
  }

  function escapeHtml(s) {
    return String(s || "").replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));
  }

  function podiumItemHTML(r, c, dicts, place) {
    const etab = dicts.etab[r[c.etab]];
    const wilaya = dicts.wilaya[r[c.wilaya]];
    const nomAr = escapeHtml(t(r[c.nomAr],r[c.nomFr])||r[c.nomAr]||r[c.nomFr]);
    const nomFr = escapeHtml(t(r[c.nomFr],r[c.nomAr]));
    const etabLabel = escapeHtml(etab ? (t(etab[1],etab[0]) || etab[1] || etab[0]) : "");
    const wilayaLabel = escapeHtml(wilaya ? t(wilaya[1],wilaya[0]) : "");
    return `
      <div class="podium-item rank-${place}">
        <span class="medal" aria-hidden="true">${MEDALS[place - 1]}</span>
        <span class="podium-name">${nomAr || "—"}${nomFr ? `<span class="fr">${nomFr}</span>` : ""}</span>
        <span class="podium-meta">${etabLabel}${wilayaLabel ? ` · ${wilayaLabel}` : ""}</span>
        <span class="podium-moy">${fmtMoy(r[c.moy])} / 20</span>
      </div>`;
  }

  function serieBlockHTML(serieIdx, list, c, dicts) {
    const meta = dicts.serie[serieIdx]; // [code, fr, ar]
    const items = list
      .map((r, i) => podiumItemHTML(r, c, dicts, i + 1))
      .join("");
    return `
      <div class="serie-block">
        <h2 class="serie-block-title">${escapeHtml(t(meta[2],meta[1]))} <span class="fr">${escapeHtml(t(meta[1],meta[2]))}</span></h2>
        <div class="podium">${items}</div>
      </div>`;
  }

  let update=()=>setStatus(t("جارٍ تحميل قائمة الأوائل…","Chargement du palmarès…"),"is-loading");
  document.addEventListener("baclanguage",()=>update());
  async function run() {
    update();
    try {
      const res = await fetch(DATA_URL);
      if (!res.ok) throw new Error("network");
      const payload = await res.json();

      const dicts = payload.dicts;
      const rows = payload.rows;
      const c = {};
      payload.cols.forEach((name, i) => (c[name] = i));

      const admisIdx = dicts.decision.indexOf("Admis");
      if (admisIdx === -1) {
        setStatus("");
        update=()=>{els.board.textContent=t("لا توجد بيانات نجاح متاحة لعرض الأوائل.","Aucun résultat disponible.")};update();
        return;
      }

      // تجميع الناجحين حسب الشعبة
      const bySerie = new Map();
      rows.forEach((r) => {
        if (r[c.decision] !== admisIdx) return;
        const s = r[c.serie];
        if (!bySerie.has(s)) bySerie.set(s, []);
        bySerie.get(s).push(r);
      });

      // ترتيب الشعب بنفس ترتيب ظهورها في قاموس البيانات
      const serieIdxs = Array.from(bySerie.keys()).sort((a, b) => a - b);

      const groups = serieIdxs
        .map((sIdx) => {
          const top3 = bySerie
            .get(sIdx)
            .slice()
            .sort((a, b) => b[c.moy] - a[c.moy])
            .slice(0, 3);
          return [sIdx,top3];
        })
        ;
      update=()=>{
        els.board.innerHTML=groups.map(([idx,list])=>serieBlockHTML(idx,list,c,dicts)).join("")||
          t("لا توجد بيانات كافية لعرض الأوائل.","Aucun résultat disponible.");
      };
      update();
      setStatus("");
    } catch (err) {
      update=()=>setStatus(t("تعذّر تحميل بيانات الأوائل. تحقّق من الاتصال وأعد المحاولة.","Impossible de charger le palmarès. Vérifiez la connexion et réessayez."),"is-error");
      update();
    }
  }
  run();
})();
