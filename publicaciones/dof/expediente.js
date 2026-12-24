(() => {
  const $=id=>document.getElementById(id),code=new URLSearchParams(location.search).get('codigo'),detail=$('detail'),status=$('status');
  const add=(p,t,s='',cls='')=>{const n=document.createElement(t);n.textContent=s;if(cls)n.className=cls;p.append(n);return n;};
  const panel=(id,title)=>{const s=add(detail,'section','','dof-panel');s.id=id;add(s,'h2',title);const n=add($('navigation'),'a',title);n.href='#'+id;return s;};
  const paragraph=(p,s)=>add(p,'p',s);
  const link=(p,t,url)=>{const a=add(p,'a',t,'dof-button');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;};
  const official=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(u.hostname==='gob.mx'||u.hostname.endsWith('.gob.mx')||u.hostname==='cfe.mx'||u.hostname.endsWith('.cfe.mx'));}catch{return false;}};const note=(value,recordCode)=>{if(!official(value))return false;const u=new URL(value);return (u.hostname==='sidof.segob.gob.mx'&&['/notas/'+recordCode,'/notas/docFuente/'+recordCode].includes(u.pathname))||(u.hostname==='dof.gob.mx'&&u.pathname==='/nota_detalle.php'&&u.searchParams.get('codigo')===recordCode);};
  if(!/^\d{7}$/.test(code||'')){status.textContent='Expediente no disponible. Selecciona una publicación en el catálogo.';return;}
  const metadata=import(new URL('familias.js',document.currentScript.src).href)
    .then(async m=>({m,index:await m.loadDocumentaryFamilies()})).catch(()=>null);
  let relations,recordCode,listed;
  fetch('catalogo.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(async list=>{
    if(list.schema!==2||!Array.isArray(list.expedientes))throw Error();
    listed=new Set(list.expedientes.map(d=>d.codigo_dof));
    relations=await metadata;
    recordCode=relations?relations.m.publishedActCode(relations.index,listed,code):listed.has(code)?code:null;
    if(!recordCode)throw Error('Este expediente todavía no está publicado.');
    return fetch('expediente-'+recordCode+'.json',{cache:'no-cache'});
  }).then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{
    if(d.codigo_dof!==recordCode||!note(d.url_oficial,recordCode))throw Error();document.title=d.titulo+' | fonzeka® Insights';$('title').textContent=d.titulo;const selected=relations?.index.get(code);for(const v of [d.institucion,selected?.identificador.fecha??d.fecha_dof,'DOF '+code,d.tipo])add($('meta'),'span',v,'dof-tag');status.hidden=true;
    const buttons=$('buttons'),b=add(buttons,'button','Imprimir análisis / PDF','dof-button primary');b.type='button';b.addEventListener('click',()=>window.print());link(buttons,'Consultar fuente oficial DOF',selected?.identificador.url??d.url_oficial);if(d.pdf_oficial&&official(d.pdf_oficial.url))link(buttons,d.pdf_oficial.tipo==='individual'?'PDF original / imprimir':'PDF de la edición oficial / imprimir',d.pdf_oficial.url);buttons.hidden=false;if(d.pdf_oficial?.tipo==='edicion')add(buttons,'p','El PDF contiene la edición oficial completa.'+(d.pdf_oficial.paginas?' Páginas de referencia: '+d.pdf_oficial.paginas+'.':''),'dof-no-print');$('navigation').hidden=false;
    const sources=new Map(d.fuentes.map(f=>[f.id,f]));const refs=(p,ids)=>{if(!ids?.length)return;const x=add(p,'p','Fuentes: ','dof-source');for(const id of ids){const f=sources.get(id);if(f&&official(f.url)){const a=add(x,'a',id+' · '+f.titulo);a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';add(x,'span',' · ');}}};
    if(selected){
      const family=panel('secuencia','Secuencia documental');
      paragraph(family,selected.familia.oficio+' · '+selected.familia.periodo);
      if(recordCode!==code)paragraph(family,'El análisis corresponde al mismo acto publicado con el identificador DOF '+recordCode+'.');
      const sequence=add(family,'ul');
      for(const i of relations.m.familySequence(relations.index,listed,code)){
        const item=add(sequence,'li');
        if(i.publicado_como){const a=add(item,'a','DOF '+i.codigo);a.href='expediente.html?codigo='+i.codigo;}
        else add(item,'strong','DOF '+i.codigo);
        textNode(item,' · '+i.fecha+' · '+relations.m.familyRelations[i.funcion]+(i.principal?' · Referencia oficial principal del acto':''));
        add(item,'p',i.vigencia);
        const a=add(item,'a','Fuente oficial');a.href=i.url;a.target='_blank';a.rel='noopener noreferrer';
      }
    }
    let s=panel('resumen','Resumen ejecutivo');paragraph(s,d.resumen);s=panel('contexto','Contexto y antecedentes');paragraph(s,d.contexto);s=panel('cambio','Qué cambia');paragraph(s,d.cambio);s=panel('alcance','A quién afecta');paragraph(s,d.alcance);paragraph(s,'Vigencia: '+d.vigencia);for(const a of d.actores)paragraph(s,a);
    s=panel('analisis','Análisis especializado');for(const m of d.analisis){add(s,'h3',m.titulo);paragraph(s,m.texto);refs(s,m.fuentes);}
    s=panel('acciones','Acciones por interesado');for(const a of d.acciones){const r=add(s,'article','','dof-action');add(r,'span',a.tipo,'dof-tag');add(r,'h3',a.interesado);paragraph(r,a.accion);for(const [k,v] of [['Condición',a.condicion],['Momento',a.momento],['Evidencia',a.evidencia]])if(v)paragraph(r,k+': '+v);refs(r,a.fuentes);}
    const originPrefix='Limitaciones de la fuente oficial · ';
    const originLimits=d.limites.filter(value=>value.startsWith(originPrefix)&&value.slice(originPrefix.length).trim());
    if(originLimits.length){
      s=panel('limitaciones-origen','Limitaciones de la fuente oficial');
      s.style.overflowWrap='anywhere';
      const labels=['Información no determinable: ','Alcance sustentado: ','Restricción de aplicación: '];
      for(const value of originLimits){
        const article=add(s,'article','','dof-action');
        const segments=value.slice(originPrefix.length).split(/ (Información no determinable: |Alcance sustentado: |Restricción de aplicación: )/);
        const heading=segments[0].trim();
        const citation=heading.match(/ \((F\d+) · (.+)\)\.$/);
        add(article,'h3',citation?heading.slice(0,citation.index):heading);
        for(let i=1;i<segments.length;i+=2){
          if(labels.includes(segments[i])&&segments[i+1]?.trim()){
            const p=paragraph(article,'');
            add(p,'strong',segments[i]);textNode(p,segments[i+1].trim());
          }
        }
        if(citation){
          const ids=[...new Set([citation[1],...(citation[2].match(/\bF\d+\b/g)||[])])].filter(id=>sources.has(id));
          refs(article,ids);
          add(article,'p','Localizadores: '+citation[2],'dof-source');
        }
      }
      const context=add(s,'p','');
      const a=add(context,'a','Consultar los hallazgos y las condiciones de aplicación');a.href='#analisis';
    }
    s=panel('fuentes','Evidencia y alcance');for(const f of d.fuentes){const row=add(s,'p','','dof-source');if(official(f.url)){const a=add(row,'a',f.id+' · '+f.titulo);a.href=f.url;a.target='_blank';a.rel='noopener noreferrer';}if(f.localizador)textNode(row,' · '+f.localizador);if(f.url)textNode(row,' · '+f.url);}for(const l of d.limites)if(!l.startsWith(originPrefix))paragraph(s,l);
  }).catch(e=>{status.textContent=e.message==='Este expediente todavía no está publicado.'?e.message:'No se pudo abrir el expediente. Vuelve a intentarlo desde el catálogo.';status.classList.add('dof-error');detail.replaceChildren();$('buttons').hidden=true;$('navigation').hidden=true;});
  function textNode(p,s){p.append(document.createTextNode(s));}
})();
