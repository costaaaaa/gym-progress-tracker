const {chromium}=require('playwright');
const url='file://'+__dirname+'/prototipo-dischi.html';
const out=__dirname+'/shots/';
const C=[['d-100',{d:'d'}],['d-95',{d:'d',p:95}],['e-100',{d:'e'}],['g-100',{d:'g'}]];
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:320,height:844},deviceScaleFactor:2});const p=await ctx.newPage();
 for(const [v,c] of C){const h=Object.entries({s:'serie',t:'chiaro',g:'v2',d:'a',r:'azione',k:'accesa',w:320,...c}).map(([k,x])=>k+'='+x).join('&');
  await p.goto(url+'#'+h);await p.reload();await p.waitForTimeout(80);await p.addStyleTag({content:'.panel{display:none}'});await p.waitForTimeout(30);
  await p.locator('#frame').screenshot({path:`${out}nuove320-${v}.png`});
  console.log(v,await p.evaluate(()=>{const f=document.getElementById('frame');const q=s=>{const e=f.querySelector(s);return e?Math.round(e.getBoundingClientRect().height):null};return JSON.stringify({lines:q('#lines'),slot:q('#slot'),scrollW:f.querySelector('.scroll').scrollWidth,clientW:f.querySelector('.scroll').clientWidth})}));}
 await b.close();})();
