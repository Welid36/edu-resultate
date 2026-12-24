(() => {
  // A JPEG card on an A4 page. Count offsets in bytes, including the binary image.
  function makePDF(canvas) {
    const binary=atob(canvas.toDataURL('image/jpeg',.96).split(',')[1]);
    const image=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
    const pieces=[],offsets=[0];
    let size=0;
    function write(value){pieces.push(value);size+=value.length}
    function object(n,body){offsets[n]=size;write(n+' 0 obj\n'+body+'\nendobj\n')}
    write('%PDF-1.4\n');
    object(1,'<< /Type /Catalog /Pages 2 0 R >>');
    object(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
    object(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Card 4 0 R >> >> /Contents 5 0 R >>');
    offsets[4]=size;
    write('4 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.length+' >>\nstream\n');
    write(image);write('\nendstream\nendobj\n');
    const h=547*canvas.height/canvas.width;
    const ops='q\n547 0 0 '+h+' 24 '+(842-h)/2+' cm\n/Card Do\nQ\n';
    object(5,'<< /Length '+ops.length+' >>\nstream\n'+ops+'endstream');
    const xref=size;
    write('xref\n0 6\n0000000000 65535 f \n');
    offsets.slice(1).forEach(x=>write(String(x).padStart(10,'0')+' 00000 n \n'));
    write('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
    return new Blob(pieces,{type:'application/pdf'});
  }

  function renderSheet(model) {
    const canvas=document.createElement('canvas');
    canvas.width=1680;canvas.height=2280;
    const g=canvas.getContext('2d');
    g.scale(2,2);
    const {fr,title,session,name,number,decision,mark,fields,ranks}=model;
    const green='#00594e',ink='#103f39',mute='#496a65';
    function block(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
    function text(value,x,y,width,size,color=ink,bold=false,center=false,ltr=fr){
      value=String(value);
      g.fillStyle=color;g.textBaseline='middle';g.textAlign=center?'center':ltr?'left':'right';
      g.direction=ltr?'ltr':'rtl';
      do{g.font=(bold?'700 ':'400 ')+size--+'px Arial,Kufi,sans-serif'}while(g.measureText(value).width>width&&size>15);
      g.fillText(value,x+(center?width/2:ltr?0:width),y,width);
    }
    block(0,0,840,1140,'#ffffff');block(0,0,840,176,green);block(0,176,840,6,'#e9b85a');
    text(title,42,68,756,39,'white',true);
    text(session,42,128,756,23,'#ffe1a1',true);
    text(name,42,238,756,32,ink,true);
    text(number,42,290,756,21,mute);
    block(42,330,756,95,'#e4f6f0');
    text(decision,fr?62:372,378,406,26,green,true);
    text(mark,fr?488:62,378,290,34,green,true,true,true);
    fields.forEach(([label,value],i)=>{
      const y=472+i*80;
      text(label,fr?42:594,y,204,18,mute);
      text(value,fr?264:42,y,534,22,ink,true);
      block(42,y+39,756,1,'#d6e5df');
    });
    if(ranks.length){
      text(fr?'Classement dans la série':'الترتيب بين ناجحي الشعبة',42,822,756,21,green,true);
      const step=768/ranks.length;
      ranks.forEach(([label,value],i)=>{
        const x=42+(fr?i:ranks.length-1-i)*step;
        block(x,860,step-12,117,'#f2f7f6');
        text(label,x+5,897,step-22,16,mute,false,true);
        text(value,x+5,940,step-22,20,ink,true,true);
      });
    }
    block(42,1022,756,2,'#e9b85a');
    text(fr?'Document non officiel • Mauritanie':'وثيقة غير رسمية • موريتانيا',42,1074,756,20,mute,false,true);
    return canvas;
  }

  window.addResultActions=function(card){
    const {t,fr}=bacLang;
    const read=(selector,el=card)=>el.querySelector(selector).textContent.trim();
    const model={
      fr,title:document.querySelector('h1').textContent,session:document.querySelector('.tag').textContent,
      name:read('.rc-name-ar'),number:read('.rc-numbac'),decision:read('.rc-stamp-word'),mark:read('.rc-moy-value'),
      fields:Array.from(card.querySelectorAll('.rc-field'),el=>[read('.rc-field-label',el),el.querySelector('.rc-field-value').firstChild.textContent.trim()]),
      ranks:Array.from(card.querySelectorAll('.rank-badge'),el=>[read('.rank-badge-label',el),read('.rank-badge-value',el)])
    };
    const node=document.createElement('div');
    node.className='download';
    node.innerHTML=`<div class="file-buttons">
    <button type="button" id="pdf">↓ ${t('تحميل PDF','Télécharger le PDF')}</button>
    <button type="button" id="png">↓ ${t('صورة PNG','Image PNG')}</button>
    <button type="button" id="wa" aria-expanded="false" aria-controls="share-box">${t('مشاركة عبر واتساب','Partager sur WhatsApp')}</button></div>
    <div id="share-box" hidden><label>${t('راجع الرسالة قبل فتح واتساب','Vérifiez le message avant d’ouvrir WhatsApp')}<textarea maxlength="600" rows="4" dir="auto"></textarea></label>
    <a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${t('فتح واتساب','Ouvrir WhatsApp')}</a></div><div role="status"></div>`;
    card.appendChild(node);
    const share=node.querySelector('#share-box'),btn=node.querySelector('#wa'),message=share.querySelector('textarea'),link=share.querySelector('a');
    message.value=[model.title,model.session,model.decision+' · '+model.mark,t('نتيجة غير رسمية','Résultat non officiel')].join('\n');
    const update=()=>{if(message.value.trim())link.href='https://wa.me/?text='+encodeURIComponent(message.value.trim());else link.removeAttribute('href')};
    message.oninput=update;
    btn.onclick=()=>{share.hidden=!share.hidden;btn.setAttribute('aria-expanded',String(!share.hidden));if(!share.hidden)update()};
    for(const ext of ['png','pdf']){
      const button=node.querySelector('#'+ext),status=node.querySelector('[role=status]');
      button.onclick=async()=>{
        button.disabled=true;status.textContent=t('جارٍ إعداد الملف…','Préparation du fichier…');
        try{
          await document.fonts.ready;
          const canvas=renderSheet(model);
          const blob=ext==='pdf'?makePDF(canvas):await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          const url=URL.createObjectURL(blob),a=document.createElement('a');
          a.href=url;a.download='Bac2026-'+(location.pathname.includes('session')?'session':'regular')+'.'+ext;
          document.body.appendChild(a);a.click();a.remove();
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          status.textContent='';
        }catch(e){status.textContent=t('تعذّر إنشاء الملف. أعد المحاولة.','Création impossible. Réessayez.')}
        finally{button.disabled=false}
      };
    }
  };
})();
