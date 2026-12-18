"""Standalone, read-only reviewer experience for an explicitly shared snapshot."""
import json


def render_reviewer_page(token: str) -> str:
    # json.dumps prevents a token from breaking out of the JavaScript string.
    encoded = json.dumps(token).replace("<", "\\u003c").replace(">", "\\u003e")
    return r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Financial passport review · KANAKKU</title>
<style>
:root{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#14304b;background:#f2f7fc}*{box-sizing:border-box}
body{margin:0}.bar{background:#0d4174;color:white;padding:16px max(20px,calc((100vw - 1100px)/2));display:flex;align-items:center;gap:12px}
.mark{background:#d9efff;color:#0d4174;border-radius:10px;padding:8px 10px;font-weight:900}.bar strong{font-size:20px;letter-spacing:.3px}
.bar small{display:block;color:#d0e6f9;font-size:12px}.wrap{max-width:1100px;margin:30px auto;padding:0 20px}
h1{font-size:clamp(26px,4vw,38px);margin:0 0 8px}h2{font-size:19px;margin:0 0 12px}p{line-height:1.55}
.intro{color:#4d657b;margin:0 0 24px}.status{padding:13px 16px;background:#e5f3ff;border-left:4px solid #2676bd;border-radius:6px;margin-bottom:20px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}.card{background:white;border:1px solid #dce8f2;border-radius:14px;padding:20px;box-shadow:0 3px 14px #133d6410;min-width:0}
.card.wide{grid-column:1/-1}.rows{margin:0}.row{display:flex;justify-content:space-between;gap:18px;padding:10px 0;border-bottom:1px solid #e6edf3}.row:last-child{border:0}
dt{color:#52697d}dd{margin:0;text-align:right;font-weight:650;overflow-wrap:anywhere}.note{font-size:13px;color:#5a6f80}
textarea{width:100%;min-height:98px;border:1px solid #a8bfd3;border-radius:9px;padding:12px;font:inherit;resize:vertical}
button{background:#125d9a;border:0;color:white;padding:11px 18px;border-radius:9px;font:inherit;font-weight:700;cursor:pointer;margin-top:10px}
button:disabled{opacity:.55;cursor:default}.exchange{border-top:1px solid #e3ebf2;padding:13px 0}.exchange:first-child{border:0}
.tag{font-size:12px;font-weight:700;color:#075789;background:#e8f5ff;border-radius:99px;padding:4px 8px}.empty{color:#64798a}
.denied{max-width:650px;margin:65px auto;padding:28px;background:white;border-radius:14px;border:1px solid #dce8f2}
@media(max-width:600px){.wrap{margin:22px auto}.card{padding:16px}.row{display:block}dd{text-align:left;margin-top:3px}}
</style></head><body><header class="bar"><span class="mark">K</span><div><strong>KANAKKU</strong><small>Shared financial passport</small></div></header>
<main class="wrap"><div id="main"><h1>Opening financial passport…</h1></div></main>
<script>const token=TOKEN;const endpoint='/api/v1/stage4/review/'+encodeURIComponent(token);
const root=document.getElementById('main');
function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x}
function label(k){return String(k).replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())}
function fmt(v){if(v===null||v===undefined)return 'Not recorded';if(typeof v==='boolean')return v?'Yes':'No';if(Array.isArray(v))return v.length?v.map(fmt).join(', '):'None recorded';if(typeof v==='object')return JSON.stringify(v);return String(v)}
function section(name,value){const c=el('section','card');c.append(el('h2','',label(name)));if(Array.isArray(value)&&value.every(x=>Array.isArray(x))){const d=el('dl','rows');for(const x of value){const row=el('div','row');row.append(el('dt','',fmt(x[0])),el('dd','',x.slice(1).map(fmt).join(' · ')));d.append(row)}c.append(d)}else if(value&&typeof value==='object'&&!Array.isArray(value)){const d=el('dl','rows');for(const [k,v] of Object.entries(value)){const row=el('div','row');row.append(el('dt','',label(k)),el('dd','',fmt(v)));d.append(row)}c.append(d)}else c.append(el('p','',fmt(value)));return c}
function denied(){root.replaceChildren();const d=el('div','denied');d.append(el('h1','','Access is no longer available'),el('p','','This share may have expired or been revoked. Ask the worker for a new authorization if needed.'));root.append(d)}
async function req(path,options){const r=await fetch(path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',...options});if(!r.ok)throw Error(String(r.status));return r.json()}
async function load(){let data;try{data=await req(endpoint+'/data')}catch{denied();return}root.replaceChildren();root.append(el('h1','','Financial passport'),el('p','intro','Information selected and shared by the worker for this review. This is not a bank statement, salary slip, government certificate or lending decision.'));
const box=el('div','status');box.textContent='Read-only access · '+(data.recipient||'Named recipient')+' · '+(data.purpose||'Worker-authorized review');root.append(box);
const snapshot=data.snapshot||data;const grid=el('div','grid');if(snapshot.period)grid.append(section('Reporting period',snapshot.period));if(snapshot.generated_at)grid.append(section('Snapshot generated',snapshot.generated_at));if(snapshot.source_snapshot_version)grid.append(section('Snapshot version',snapshot.source_snapshot_version));for(const s of snapshot.sections||[])grid.append(section(s.title||s.key,s.rows||[]));if(snapshot.data_coverage)grid.append(section('Data coverage',snapshot.data_coverage));if(snapshot.limitations?.length)grid.append(section('Limitations',snapshot.limitations));root.append(grid);
const c=el('section','card wide');c.style.marginTop='18px';c.append(el('h2','','Request clarification'),el('p','note','Your question goes to the worker. You cannot change the financial record.'));
const textarea=el('textarea');textarea.maxLength=1000;textarea.setAttribute('aria-label','Clarification question');textarea.placeholder='Ask about an item in this passport';const button=el('button','','Send request');const message=el('p','note');button.onclick=async()=>{button.disabled=true;try{await req(endpoint+'/clarifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:textarea.value})});textarea.value='';message.textContent='Request sent to the worker.';await loadExchange()}catch{message.textContent='Could not send request. Check access and try again.'}finally{button.disabled=false}};c.append(textarea,button,message);const history=el('div');history.id='exchange';c.append(history);root.append(c);await loadExchange()}
async function loadExchange(){const h=document.getElementById('exchange');if(!h)return;try{const data=await req(endpoint+'/clarifications');const items=Array.isArray(data)?data:(data.items||data.clarifications||[]);h.replaceChildren();for(const x of items){const e=el('div','exchange');e.append(el('span','tag',x.status),el('p','',x.question));if(x.status==='ANSWERED')e.append(el('p','',x.response));if(x.status==='DECLINED')e.append(el('p','note','The worker declined to respond.'));h.append(e)}if(!items.length)h.append(el('p','empty','No clarification requests yet.'))}catch{h.replaceChildren(el('p','note','Clarifications unavailable.'))}}
load();setInterval(load,30000);
</script></body></html>""".replace("TOKEN", encoded)
