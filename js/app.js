(function () {
  "use strict";

  const {t}=bacLang;
  const DATA_URL = document.currentScript.dataset.source;
  let redraw=null, statusKey="", statusKind="";
  const messages={
    "طلبات كثيرة. أعد المحاولة بعد دقيقة.":"Trop de demandes. Réessayez dans une minute.",
    "جارٍ تحميل قاعدة النتائج…":"Chargement des résultats…",
    "تعذّر تحميل ملف النتائج. تحقّق من الاتصال وأعد المحاولة.":"Chargement impossible. Vérifiez votre connexion et réessayez.",
    "أدخل رقمًا أو اسمًا أو اختر فلترًا واحدًا على الأقل.":"Saisissez un numéro, un nom ou choisissez au moins un filtre.",
    "أدخل رقم البكالوريا من خانة إلى خمس خانات.":"Saisissez un numéro de 1 à 5 chiffres.",
    "لا توجد نتائج مطابقة. تحقّق من البحث أو غيّر الفلاتر.":"Aucun résultat. Vérifiez la saisie ou modifiez les filtres."
  };

  const els = {
    form: document.getElementById("search-form"),
    input: document.getElementById("search-input"),
    hint: document.getElementById("field-hint"),
    status: document.getElementById("status-line"),
    tabs: Array.from(document.querySelectorAll(".tab")),
    resultZone: document.getElementById("result-zone"),
    resultCard: document.getElementById("result-card"),
  };

  let mode = "numbac"; // or "name"
  let ready = false;
  let dicts, rows, summary, colIndex = {}, ticket = 0;

  /* ---------------- audio & confetti helper ---------------- */

  function triggerSuccess() {
    // 1. تشغيل صوت النجاح
    const successAudio = new Audio('https://assets.mixkit.co/active_storage/sfx/2000/2000-preview.mp3');
    successAudio.play().catch((error) => {
      console.warn("لم يتم تشغيل الصوت تلقائياً بسبب إعدادات المتصفح:", error);
    });

    // 2. إطلاق القصاصات الملونة (إذا كانت مكتبة confetti محمّلة)
    if (typeof confetti === "function") {
      confetti({
        particleCount: 60,
        angle: 60,
        spread: 55,
        origin: { x: 0, y: 0.7 }
      });
      confetti({
        particleCount: 60,
        angle: 120,
        spread: 55,
        origin: { x: 1, y: 0.7 }
      });
    }
  }

  /* ---------------- data loading ---------------- */

  function setStatus(text, kind) {
    statusKey=text;statusKind=kind;
    els.status.textContent = t(text,messages[text]||text) || "";
    els.status.classList.remove("is-loading", "is-error");
    if (kind) els.status.classList.add(kind);
  }

  async function loadData() {
    setStatus("جارٍ تحميل قاعدة النتائج…", "is-loading");
    try {
      const res = await fetch(DATA_URL);
      if (!res.ok) throw new Error("network");
      const payload = await res.json();

      dicts = payload.dicts;
      rows = payload.rows;
      payload.cols.forEach((name, i) => (colIndex[name] = i));

      summary = payload;
      renderStats();

      ready = true;
      refresh();
      setStatus("");
    } catch (err) {
      setStatus("تعذّر تحميل ملف النتائج. تحقّق من الاتصال وأعد المحاولة.", "is-error");
    }
  }

  /* ---------------- header statistics strip ---------------- */

  function fmtInt(n) {
    if(bacLang.fr)return n.toLocaleString("fr-FR");
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function renderStats() {
    const {total, passed:admisCount, best:topMoy} = summary;
    const successRate = total ? ((admisCount / total) * 100).toFixed(2) : 0;
    const wilayaCount = dicts.wilaya.length;

    setText("stat-total", fmtInt(total));
    setText("stat-success", String(successRate).replace(".",t(".",",")) + t("%"," %"));
    setText("stat-wilayas", fmtInt(wilayaCount));
    setText("stat-top", topMoy !== null ? fmtMoy(topMoy) + " / 20" : "—");
  }

  function rec(r) {
    const c = colIndex;
    const wilaya = dicts.wilaya[r[c.wilaya]];
    const centre = dicts.centre[r[c.centre]];
    const etab = dicts.etab[r[c.etab]];
    const serie = dicts.serie[r[c.serie]];

    const decision = dicts.decision[r[c.decision]];
    return {

      wilayaFr: wilaya[0], wilayaAr: wilaya[1],
      centreFr: centre[0], centreAr: centre[1],
      etabFr: etab[0], etabAr: etab[1],
      numbac: r[c.numbac],
      serieCode: serie[0], serieFr: serie[1], serieAr: serie[2],
      nomFr: r[c.nomFr], nomAr: r[c.nomAr],

      moy: r[c.moy],
      decision: decision,
      rankNat: r[summary.cols.length+0] || null,
      rankWil: r[summary.cols.length+1] || null,
      rankCen: r[summary.cols.length+2] || null,
      rankEta: r[summary.cols.length+3] || null,
    };
  }

  /* ---------------- search ---------------- */

  /* ---------------- rendering ---------------- */

  const DECISION_META = {
    "Absent": {word:"غائب",cls:"status-annule"},
    "Examen-Annulé-Téléphone": {word:"ملغى بسبب الهاتف",cls:"status-annule"},
    "Admis": { word: "ناجح", cls: "status-admis" },
    "Ajourné": { word: "غير ناجح", cls: "status-ajourne" },
    "Sessionnaire": { word: "دورة استدراكية", cls: "status-sessionnaire" },
    "Annulation de l’examen": { word: "ملغى", cls: "status-annule" },
    "Annulation de l'examen": { word: "ملغى", cls: "status-annule" },
  };

  function decisionMeta(decision) {
    return (
      DECISION_META[decision] || {
        word: decision || "—",
        cls: "status-sessionnaire",
      }
    );
  }

  function fmtMoy(v) {
    const n = Number(v);
    if (Number.isNaN(n)) return String(v);
    return n.toFixed(2).replace(".", t("٫",","));
  }

  function fieldHTML(label, valueAr, valueFr) {
    if(bacLang.fr&&valueFr)[valueAr,valueFr]=[valueFr,valueAr];
    return `
      <div class="rc-field">
        <span class="rc-field-label">${label}</span>
        <span class="rc-field-value">${valueAr || "—"}${
      valueFr ? `<span class="fr">${valueFr}</span>` : ""
    }</span>
      </div>`;
  }

  function rankBadgeHTML(label, rankObj) {
    if (!rankObj) return "";
    return `
      <div class="rank-badge">
        <span class="rank-badge-label">${label}</span>
        <span class="rank-badge-value">${rankObj.rank}<span class="of"> ${t('من','sur')} ${rankObj.total}</span></span>
      </div>`;
  }

  function ranksHTML(r) {
    if (!r.rankNat) return "";
    return `
      <div class="rc-ranks">
        ${rankBadgeHTML(t("الترتيب الوطني","Rang national"), r.rankNat)}
        ${rankBadgeHTML(t("ترتيب الولاية","Rang dans la wilaya"), r.rankWil)}
        ${rankBadgeHTML(t("ترتيب المركز","Rang dans le centre"), r.rankCen)}
        ${rankBadgeHTML(t("ترتيب المؤسسة","Rang dans l’établissement"), r.rankEta)}
      </div>`;
  }

  function renderRecord(row,backTo=null,repeat=false) {
    redraw=()=>renderRecord(row,backTo,true);
    const r = rec(row);
    for (const key of Object.keys(r)) if (typeof r[key]==="string") r[key]=safe(r[key]);
    if(!r.etabAr&&!r.etabFr)r.rankEta=null;
    const meta = decisionMeta(r.decision);
    if(bacLang.fr&&r.nomFr)[r.nomAr,r.nomFr]=[r.nomFr,r.nomAr];

    els.resultCard.innerHTML = `
      <div class="rc-top">
        <div class="rc-names">
          <span class="rc-name-ar">${r.nomAr || ""}</span>
          <span class="rc-name-fr">${r.nomFr || ""}</span>
          <span class="rc-numbac">${t('رقم البكالوريا','Numéro du bac')} · ${numberKey(r.numbac)}</span>
        </div>
        <div class="rc-stamp ${meta.cls}">
          <span class="rc-stamp-word">${t(meta.word,r.decision)}</span>
        </div>
      </div>
      <div class="rc-body">
        <div class="rc-grid">
          ${fieldHTML(t("الشعبة","Série"), r.serieAr, r.serieFr)}
          ${fieldHTML(t("الولاية","Wilaya"), r.wilayaAr, r.wilayaFr)}
          ${fieldHTML(t("مركز الامتحان","Centre d’examen"), r.centreAr, r.centreFr)}
          ${r.etabAr||r.etabFr ? fieldHTML(t("المؤسسة","Établissement"), r.etabAr, r.etabFr) : ""}
        
          <div class="rc-moy">
            <span class="rc-moy-label">${t('المعدل العام','Moyenne générale')}</span>
            <span class="rc-moy-value">${fmtMoy(r.moy)} / 20</span>
          </div>
        </div>
        ${ranksHTML(r)}
      </div>`;
      
    addResultActions(els.resultCard);
    els.resultZone.hidden = false;
    if(backTo){
      const back=document.createElement("button");
      back.type="button";back.className="back-list";back.textContent=t("العودة إلى النتائج","Retour aux résultats");
      back.onclick=backTo;
      els.resultCard.prepend(back);
    }
    if(!repeat)els.resultZone.scrollIntoView({ behavior: "smooth", block: "start" });

    // تشغيل تفاعل الصوت والاحتفال عند النجاح فقط (Admis)
    if (!repeat && r.decision === "Admis") {
      triggerSuccess();
    }
  }

  /* ---------------- events ---------------- */

  function setMode(next) {
    mode = next;
    clearDisplay();
    labelMode();
    els.input.value="";els.input.focus();
  }
  function labelMode(){
    els.input.maxLength=mode==="numbac"?5:100;
    els.input.setAttribute("aria-label",mode==="numbac"?t("رقم البكالوريا","Numéro du bac"):t("الاسم الكامل","Nom complet"));
    els.tabs.forEach((t) => {
      const active = t.dataset.mode === mode;
      t.classList.toggle("active", active);
      t.setAttribute("aria-pressed", String(active));
    });
    if (mode === "numbac") {
      els.input.setAttribute("inputmode", "numeric");
      els.input.placeholder = t("أدخل رقم البكالوريا","Saisissez le numéro du bac");
      els.hint.textContent = t("أدخل الرقم أو اختر فلاتر البحث المتقدم ثم اضغط بحث.","Saisissez un numéro ou choisissez des filtres, puis cliquez sur Rechercher.");
    } else {
      els.input.setAttribute("inputmode", "text");
      els.input.placeholder = t("مثال: أحمد سالم أحمد","Ex. Ahmed Salem");
      els.hint.textContent = t("اكتب الاسم أو جزءًا منه بالعربية أو الفرنسية، أو استخدم الفلاتر فقط.","Saisissez tout ou partie du nom en arabe ou en français, ou utilisez uniquement les filtres.");
    }

  }

  els.tabs.forEach((t) => {
    t.addEventListener("click", () => setMode(t.dataset.mode));
  });

  // Filter the original rows without modifying the source data or rank groups.
  const byId = id => document.getElementById(id);
  const axes = ["wilaya","serie","etab"];
  const names = {wilaya:"الولاية",serie:"الشعبة",etab:"المؤسسة"};
  const all = {wilaya:"كل الولايات",serie:"كل الشعب",etab:"كل المؤسسات"};
  const controls = {};
  const safe = value => String(value == null ? "" : value)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const details = document.createElement("details");
  details.className = "advanced";
  details.innerHTML = `
    <summary><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 6h6m4 0h10M2 18h12m4 0h4"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="18" r="2"/></svg>
      <span id="filter-title">البحث المتقدم</span> <span id="active-count"></span></summary>
    <div class="filter-grid">${axes.map(k=>`<label>${names[k]}<select disabled id="filter-${k}"><option value="">${all[k]}</option></select></label>`).join("")}</div>
    <div class="filter-tools"><span id="filter-count" aria-live="polite"></span>
    <button type="button" id="clear-filters">مسح الفلاتر</button></div>`;
  els.form.querySelector(".field-row").before(details);
  els.input.required=false;
  els.input.maxLength=5;
  els.hint.textContent=t("أدخل الرقم أو اختر فلاتر البحث المتقدم ثم اضغط بحث.","Saisissez un numéro ou choisissez des filtres, puis cliquez sur Rechercher.");
  const numberKey = value => String(value).replace(/[٠-٩۰-۹]/g,c=>c.charCodeAt(0)&15).padStart(5,"0");
  const title = (k,i) => {
    const p=dicts[k][i];
    if(bacLang.fr && p[k==="serie"?1:0])return p[k==="serie"?1:0].trim();
    return (k==="serie" ? p[2]||p[1]||p[0] : p[1]||p[0]||"").trim();
  };
  const active = () => axes.filter(k=>controls[k].value!=="");
  function clearDisplay(){
    ticket++;
    redraw=null;
    els.resultZone.hidden=true;
    els.resultCard.innerHTML="";
    if(ready)setStatus("");
  }
  function refresh(start=0,retain=false){
    if(!ready)return;
    let pool=rows;
    axes.forEach((k,i)=>{
      const select=controls[k];
      if(i>=start){
        const old=select.value;
        const options=[...new Set(pool.map(r=>r[colIndex[k]]))].filter(v=>title(k,v));
        options.sort((a,b)=>title(k,a).localeCompare(title(k,b),document.documentElement.lang));
        select.options.length=1;
        for(const v of options)select.add(new Option(title(k,v),String(v)));
        select.value=options.some(v=>String(v)===old)?old:"";
        select.disabled=!options.length;
        select.parentElement.hidden=select.disabled;
      }
      if(select.value!=="")pool=pool.filter(r=>r[colIndex[k]]===Number(select.value));
    });
    const n=active().length;
    byId("active-count").textContent=n?String(n):"";
    byId("filter-count").textContent=n?fmtInt(pool.reduce((n,r)=>n+r[3],0))+t(" مترشحًا ضمن الفلاتر"," candidats après filtrage"):t("يمكن الجمع بين الفلاتر أو استخدام أحدها.","Vous pouvez combiner les filtres.");
    byId("clear-filters").disabled=!n;
    if(!retain)clearDisplay();
  }
  axes.forEach((k,i)=>{
    controls[k]=byId("filter-"+k);
    controls[k].onchange=()=>refresh(i+1);
  });
  byId("clear-filters").onclick=()=>{
    for(const k of axes)controls[k].value="";
    refresh();
  };
  els.input.addEventListener("input",clearDisplay);
  async function search(params,page=0,back=null){
    const id=++ticket;
    setStatus("جارٍ تحميل قاعدة النتائج…","is-loading");
    try {
      const response=await fetch(DATA_URL,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...params,page})
      });
      if(response.status===429){
        if(id===ticket)setStatus("طلبات كثيرة. أعد المحاولة بعد دقيقة.","is-error");
        return;
      }
      if(!response.ok)throw Error();
      const {rows:list,total}=await response.json();
      if(id!==ticket)return;
      setStatus("");
      if(!list.length)setStatus("لا توجد نتائج مطابقة. تحقّق من البحث أو غيّر الفلاتر.","is-error");
      else if(total===1)renderRecord(list[0],back);
      else showPage(list,page,total,params);
    }catch(error){
      if(id===ticket)setStatus("تعذّر تحميل ملف النتائج. تحقّق من الاتصال وأعد المحاولة.","is-error");
    }
  }
  function showPage(list,page,total,params,repeat=false){
    redraw=()=>showPage(list,page,total,params,true);
    const size=15,from=page*size,end=from+list.length;
    els.resultCard.innerHTML=`<div class="matches">
      <div class="pager"><strong>${t("النتائج المطابقة","Résultats")} · ${fmtInt(total)}</strong>
      <span>${from+1} – ${end}</span></div>
      <div class="match-list">${list.map((row,i)=>{
        const c=colIndex;
        const context=axes.map(k=>title(k,row[c[k]])).filter(Boolean).map(safe).join(" · ");
        return `<button type="button" class="rc-pick" data-index="${i}">
        <span class="rc-pick-name">${safe(t(row[c.nomAr]||row[c.nomFr],row[c.nomFr]||row[c.nomAr]))}<small>${context}</small></span>
        <b dir="ltr">${safe(numberKey(row[c.numbac]))}</b></button>`;
      }).join("")}</div>
      <div class="pager"><button type="button" id="prev" ${page?"":"disabled"}>${t("السابق","Précédent")}</button>
      <span>${page+1} / ${Math.ceil(total/size)}</span>
      <button type="button" id="next" ${end===total?"disabled":""}>${t("التالي","Suivant")}</button></div></div>`;
    byId("prev").onclick=()=>search(params,page-1);
    byId("next").onclick=()=>search(params,page+1);
    els.resultCard.querySelectorAll(".rc-pick").forEach(btn=>btn.onclick=()=>{
      const q=numberKey(list[Number(btn.dataset.index)][colIndex.numbac]);
      search({q,mode:"numbac",filters:{}},0,()=>showPage(list,page,total,params));
    });
    els.resultZone.hidden=false;
    if(!repeat)els.resultZone.scrollIntoView({block:"start"});
  }
  els.form.addEventListener("submit",e=>{
    e.preventDefault();
    if(!ready)return;
    clearDisplay();
    const q=els.input.value.trim(), filters=Object.fromEntries(active().map(k=>[k,Number(controls[k].value)]));
    if(!q&&!active().length){
      setStatus("أدخل رقمًا أو اسمًا أو اختر فلترًا واحدًا على الأقل.","is-error");
      return;
    }

    if(q && mode==="numbac"){
      if(!/^[0-9٠-٩۰-۹]{1,5}$/.test(q)){
        setStatus("أدخل رقم البكالوريا من خانة إلى خمس خانات.","is-error");return;
      }
    }
    search({q,mode,filters});
  });
  document.addEventListener("baclanguage",()=>{
    labelMode();
    byId("filter-title").textContent=t("البحث المتقدم","Recherche avancée");
    byId("clear-filters").textContent=t("مسح الفلاتر","Réinitialiser");
    axes.forEach((k,i)=>{
      const select=controls[k];
      select.parentNode.firstChild.nodeValue=t(names[k],["Wilaya","Série","Établissement"][i]);
      select.options[0].textContent=t(all[k],["Toutes les wilayas","Toutes les séries","Tous les établissements"][i]);
    });
    if(ready){refresh(0,true);renderStats();}
    setStatus(statusKey,statusKind);
    if(redraw)redraw();
  });
  loadData();
})();
