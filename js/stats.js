(() => {
  const {t}=bacLang,$=id=>document.getElementById(id);
  const esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const norm=s=>String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065fـ]/g,'').replace(/ة/g,'ه').replace(/ى/g,'ي');
  const percent=(a,b)=>b?(100*a/b).toFixed(2).replace('.',t('.',','))+'%':'—';
  const num=x=>x.toLocaleString(bacLang.fr?'fr-FR':'en-US');
  let cycle=new URLSearchParams(location.search).get('cycle')==='session'?'session':'regular';
  let axis='wilaya',series='',region='',query='',min=1,limit=15,request=0,db=null,error=false,schools=false;
  let ranked=[],reference=0;
  const title=(k,i)=>{
    const pair=db.dicts[k][i].slice(-2);
    return t(pair[1],pair[0])||pair[0]||pair[1]||'—';
  };
  function options(k){
    return db.dicts[k].map((p,i)=>[i,title(k,i)]).sort((a,b)=>a[1].localeCompare(b[1],document.documentElement.lang))
      .map(([i,s])=>`<option value="${i}">${esc(s)}</option>`).join('');
  }
  function render(){
    const labels={wilaya:t('الولايات','Wilayas'),etab:t('المؤسسات','Établissements'),serie:t('الشعب','Séries')};
    $('dashboard').innerHTML=`<div class="dash-filters">
      <label>${t('الدورة','Session')}<select id="cycle"><option value="regular">${t('العادية','Normale')}</option><option value="session">${t('التكميلية','Rattrapage')}</option></select></label>
      ${db?`<label>${t('الشعبة','Série')}<select id="series"><option value="">${t('كل الشعب','Toutes les séries')}</option>${options('serie')}</select></label>
      <label>${t('الولاية','Wilaya')}<select id="region"><option value="">${t('كل الولايات','Toutes les wilayas')}</option>${options('wilaya')}</select></label>`:''}
      </div>`;
    $('cycle').value=cycle;
    $('cycle').onchange=e=>{cycle=e.target.value;axis='wilaya';region=series=query='';min=1;limit=15;load()};
    $('feedback').textContent=error?t('تعذّر تحميل البيانات. أعد المحاولة.','Chargement impossible. Réessayez.'):db?'':t('جارٍ حساب الإحصائيات…','Calcul en cours…');
    if(!db){$('charts').innerHTML='';return}
    $('series').value=series;$('region').value=region;
    $('series').onchange=$('region').onchange=()=>{series=$('series').value;region=$('region').value;limit=15;query='';render()};
    const group=new Map(),c=db.c,admis=db.dicts.decision.indexOf('Admis');
    let total=0,pass=0;
    for(const row of db.rows){
      if(series!==''&&row[c.serie]!==+series||region!==''&&row[c.wilaya]!==+region)continue;
      const ok=row[c.decision]===admis;
      total++;if(ok)pass++;
      const i=row[c[axis]];
      if(!db.dicts[axis][i].some(Boolean))continue;
      if(!group.has(i))group.set(i,{i,n:0,p:0});
      const g=group.get(i);g.n++;if(ok)g.p++;
    }
    reference=total?100*pass/total:0;
    ranked=Array.from(group.values()).sort((a,b)=>b.p*a.n-a.p*b.n||b.n-a.n||a.i-b.i);
    let rank=0;
    ranked.forEach((g,i)=>{
      if(!i||g.p*ranked[i-1].n!==ranked[i-1].p*g.n)rank=i+1;
      g.rank=rank;g.name=title(axis,g.i);g.key=norm(db.dicts[axis][g.i].join(' '));
    });
    $('charts').innerHTML=`<div class="summaries">
      <article><div class="donut" style="--rate:${reference}%"><b dir="ltr">${percent(pass,total)}</b></div>
        <div><strong>${t('نسبة النجاح','Taux de réussite')}</strong><small>${t('ضمن الاختيار الحالي','Sélection actuelle')}</small></div></article>
      <article><div><strong>${num(pass)}</strong><small>${t('عدد الناجحين','Admis')}</small></div></article>
      <article><div><strong>${num(total)}</strong><small>${t('إجمالي المسجلين','Inscrits')}</small></div></article>
      </div>
      <section class="panel ranking"><h2>${t('الترتيب حسب نسبة النجاح','Classement par taux de réussite')}</h2>
      <div class="axes">${Object.keys(labels).filter(k=>k!=='etab'||schools).map(k=>`<button type="button" data-axis="${k}" aria-pressed="${k===axis}">${labels[k]}</button>`).join('')}</div>
      ${schools?'':`<p class="note">${t('ترتيب المؤسسات غير متاح لغياب أسمائها في ملف هذه الدورة.','Les établissements ne sont pas renseignés pour cette session.')}</p>`}
      <div class="rank-tools"><label>${t('بحث في الترتيب','Rechercher dans le classement')}<input type="search" id="find-group" maxlength="100" value="${esc(query)}" placeholder="${labels[axis]}"></label>
      <label>${t('الحد الأدنى للمسجلين','Minimum d’inscrits')}<select id="minimum">${[1,10,25,50,100].map(n=>`<option>${n}</option>`).join('')}</select></label></div>
      <p class="note">${t('النسبة = الناجحون ÷ جميع المسجلين، بمن فيهم الغائبون. اضغط على أي صف لمقارنته بنسبة الاختيار الحالي.','Taux = admis ÷ inscrits, absents compris. Touchez une ligne pour la comparer au taux de la sélection.')}</p>
      <div id="ranking-list"></div></section>`;
    document.querySelectorAll('[data-axis]').forEach(b=>b.onclick=()=>{axis=b.dataset.axis;query='';limit=15;min=1;render()});
    $('minimum').value=min;
    $('minimum').onchange=e=>{min=+e.target.value;limit=15;draw()};
    $('find-group').oninput=e=>{query=e.target.value;limit=15;draw()};
    draw();
  }
  function draw(){
    const filtered=ranked.filter(g=>g.n>=min&&g.key.includes(norm(query.trim())));
    $('ranking-list').innerHTML=`<small role="status">${t('عدد المجموعات','Groupes')} · ${filtered.length}</small>`+
    filtered.slice(0,limit).map(g=>{
      const pct=100*g.p/g.n,diff=pct-reference;
      const delta=(diff>0?'+':'')+diff.toFixed(2).replace('.',t('.',','));
      return `<details class="rank-line"><summary>
        <span class="position">${g.rank}</span><span class="group-info"><b>${esc(g.name)}</b>
        <small><bdi dir="ltr">${num(g.p)} / ${num(g.n)}</bdi> · ${t('ناجحون / مسجلون','Admis / inscrits')}</small>
        <span class="track"><i style="width:${pct}%"></i></span></span><strong dir="ltr">${percent(g.p,g.n)}</strong></summary>
        <p>${t('الفارق عن النسبة الإجمالية للاختيار الحالي','Écart avec le taux de la sélection')} <bdi dir="ltr">${delta}</bdi> ${t('نقطة مئوية','points de pourcentage')}</p></details>`;
    }).join('')+(filtered.length>limit?`<button id="expand">${t('عرض المزيد','Afficher plus')}</button>`:'');
    if($('expand'))$('expand').onclick=()=>{limit+=30;draw()};
  }
  async function load(){
    const ticket=++request;error=false;db=null;render();
    try{
      const response=await fetch(cycle==='session'?'data/output.json':'data/results.json');
      if(!response.ok)throw Error();
      const data=await response.json();
      if(ticket!==request)return;
      data.c=Object.fromEntries(data.cols.map((v,i)=>[v,i]));
      schools=data.dicts.etab.some(p=>p.some(Boolean));db=data;
    }catch(e){if(ticket!==request)return;error=true}
    render();
  }
  document.addEventListener('baclanguage',render);
  load();
})();
