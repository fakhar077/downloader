'use strict';
// Theme
(function(){var t=localStorage.getItem('dw-theme');if(t)document.documentElement.dataset.theme=t;
var b=document.getElementById('theme-toggle');if(b)b.addEventListener('click',function(){
var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
document.documentElement.dataset.theme=next;localStorage.setItem('dw-theme',next);});})();
// FAQ
document.querySelectorAll('.faq-btn').forEach(function(btn){btn.addEventListener('click',function(){
var panel=document.getElementById(btn.getAttribute('aria-controls'));
var open=btn.getAttribute('aria-expanded')==='true';
btn.setAttribute('aria-expanded',String(!open));panel.hidden=open;});});
// Tool
(function(){var form=document.getElementById('tool-form');if(!form)return;
var status=document.getElementById('tool-status'),result=document.getElementById('tool-result'),
title=document.getElementById('media-title'),thumb=document.getElementById('media-thumb'),
select=document.getElementById('format-select'),audio=document.getElementById('audio-only'),
dl=document.getElementById('download-btn'),input=document.getElementById('url-input'),fetchBtn=document.getElementById('fetch-btn');
function setStatus(msg,isError){status.textContent=msg;status.className=isError?'error':'';}
form.addEventListener('submit',async function(e){e.preventDefault();result.hidden=true;
setStatus('Fetching media info…');fetchBtn.disabled=true;
try{var r=await fetch('/api/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:input.value.trim()})});
var data=await r.json();if(!r.ok)throw new Error(data.error||'Something went wrong.');
title.textContent=data.title||'Media';
if(data.thumbnail){thumb.src=data.thumbnail;thumb.hidden=false;}else thumb.hidden=true;
select.innerHTML='';
var best=document.createElement('option');best.value='';best.textContent='Best available';select.appendChild(best);
(data.formats||[]).filter(function(f){return f.hasVideo;}).forEach(function(f){
var o=document.createElement('option');o.value=f.format_id;
o.textContent=[f.height?f.height+'p':null,f.ext,f.note,f.filesize?Math.round(f.filesize/1048576)+' MB':null].filter(Boolean).join(' · ');
select.appendChild(o);});
result.hidden=false;setStatus('Choose a format, then Download.');
}catch(err){setStatus(err.message,true);}finally{fetchBtn.disabled=false;}});
dl.addEventListener('click',async function(){setStatus('Preparing your download…');dl.disabled=true;
try{var r=await fetch('/api/download',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({url:input.value.trim(),format_id:select.value||undefined,audioOnly:audio.checked})});
if(!r.ok){var data=await r.json().catch(function(){return{};});throw new Error(data.error||'Download failed.');}
var blob=await r.blob();var a=document.createElement('a');
var cd=r.headers.get('Content-Disposition')||'';var m=cd.match(/filename="([^"]+)"/);
a.href=URL.createObjectURL(blob);a.download=m?m[1]:'downloader-world.mp4';
document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},4000);
setStatus('Download started.');
}catch(err){setStatus(err.message,true);}finally{dl.disabled=false;}});})();
// Contact
(function(){var form=document.getElementById('contact-form');if(!form)return;
var status=document.getElementById('contact-status');
form.addEventListener('submit',async function(e){e.preventDefault();status.textContent='Sending…';
var fd=new FormData(form);
try{var r=await fetch('/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({name:fd.get('name'),email:fd.get('email'),message:fd.get('message')})});
var data=await r.json();status.textContent=r.ok?'Thanks — your message was received.':(data.error||'Could not send.');
if(r.ok)form.reset();}catch(err){status.textContent='Could not send. Please try again.';}});})();
