const {chromium}=require('playwright');
const url='file://'+__dirname+'/prototipo-dischi.html';
const out=__dirname+'/galleria/img/';
const G={
 peso:[['oggi',{g:'oggi',d:'none'}],['v1',{g:'v1',d:'none'}],['v2',{g:'v2',d:'none'}],['v2cambiato',{g:'v2',d:'none',p:95}]],
 dischi:[['senza',{g:'v2',d:'none'}],['a',{g:'v2',d:'a'}],['b',{g:'v2',d:'b'}],['c',{g:'v2',d:'c'}]],
 manca:[['a',{g:'v2',d:'a',p:101}],['b',{g:'v2',d:'b',p:101}]],
 recupero:[['oggi',{s:'recupero',d:'none'}],['azione',{s:'recupero',d:'a',r:'azione'}],['ar',{s:'recupero',d:'a',r:'ar'}],['ris',{s:'recupero',d:'a',r:'ris'}],['ardisegno',{s:'recupero',d:'b',r:'ar'}]],
 nuove:[['d-100',{g:'v2',d:'d'}],['d-95',{g:'v2',d:'d',p:95}],['d-101',{g:'v2',d:'d',p:101}],['d-finestra',{s:'dischi',g:'v2',d:'d'}],['e-100',{g:'v2',d:'e'}],['e-101',{g:'v2',d:'e',p:101}],['f-serie1',{g:'v2',d:'f'}],['f-serie2',{g:'v2',d:'f',n:2}],['f-serie2-95',{g:'v2',d:'f',n:2,p:95}],['g-100',{g:'v2',d:'g'}],['g-101',{g:'v2',d:'g',p:101}]],
 finestra:[['100',{s:'dischi',g:'v2',d:'a'}],['101',{s:'dischi',g:'v2',d:'a',p:101}],['recupero',{s:'dischi',u:'recupero',g:'v2',d:'a',r:'ar'}]]
};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});const p=await ctx.newPage();let n=0;
 for(const [g,vs] of Object.entries(G))for(const [v,c] of vs)for(const t of ['chiaro','scuro']){
  const h=Object.entries({s:'serie',t,g:'oggi',d:'a',r:'azione',k:'accesa',w:390,...c}).map(([k,x])=>k+'='+x).join('&');
  await p.goto(url+'#'+h);await p.reload();await p.waitForTimeout(80);
  // gruppi vecchi: nascondi i controlli nuovi, così il pannello ha l'altezza di prima e le immagini restano identiche; gruppo nuovo: niente pannello
  await p.addStyleTag({content:g==='nuove'?'.panel{display:none}':'.g-n,.seg[data-k=d][data-v=d],.seg[data-k=d][data-v=e],.seg[data-k=d][data-v=f],.seg[data-k=d][data-v=g]{display:none}'});await p.waitForTimeout(30);
  await p.locator('#frame').screenshot({path:`${out}${g}-${v}-${t}.png`});n++;}
 console.log(n);await b.close();})();
