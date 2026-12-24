(() => {
  const root=document.documentElement;
  let fr=false;
  try { fr=localStorage.getItem('bacLang')==='fr'; } catch {}
  const t=(ar,frText)=>fr?frText:ar;
  window.bacLang={t,get fr(){return fr}};
  function direction(){
    root.lang=t('ar','fr');
    root.dir=t('rtl','ltr');
  }
  direction();
  document.addEventListener('DOMContentLoaded',()=>{
    const button=document.getElementById('language');
    const labels=Array.from(document.querySelectorAll('[data-fr]')).map(el=>[el,el.textContent]);
    const attrs=Array.from(document.querySelectorAll('[data-label]')).map(el=>[el,el.getAttribute('aria-label')]);
    const meta=document.querySelector('meta[name="description"]');
    function apply(){
      direction();
      for(const [el,ar] of labels)el.textContent=t(ar,el.dataset.fr);
      for(const [el,ar] of attrs)el.setAttribute('aria-label',t(ar,el.dataset.label));
      meta.content=document.querySelector('.lead p').textContent;
      button.textContent=t('FR','AR');
      button.title=t('Français','العربية');
      button.setAttribute('aria-label',button.title);
      button.lang=t('fr','ar');
      document.dispatchEvent(new Event('baclanguage'));
    }
    button.onclick=()=>{
      fr=!fr;
      try{localStorage.setItem('bacLang',t('ar','fr'))}catch{}
      apply();
    };
    apply();
  });
})();
