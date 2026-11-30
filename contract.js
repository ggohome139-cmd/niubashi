/* 牛巴士合同识别：拖文件 → 本机解析 → 核对 → 回填。文件不出本机。 */
const CONTRACT_BRIDGE='http://127.0.0.1:8765';
const IS_ONLINE=location.protocol==='https:';
const BRIDGE_HINT=IS_ONLINE
  ? '当前打开的是线上版（github.io），浏览器安全策略不允许网页访问你电脑上的文件服务。做合同识别请双击桌面「牛巴士.command」，用打开的本地版（本机地址 127.0.0.1:8000）——功能完全一样。'
  : '请先双击桌面「牛巴士.command」启动本机服务，再重试。';
const CONTRACT_FIELDS={
  heads:'采购数量（头）',liveWt:'头均出栏活重（kg）',livePrice:'活牛收购价（元/kg）',agentFee:'中介费（元/头）',
  freight:'单头运费（元/头）',shrink:'运输失重率（%）',escortFee:'押运/换证费（元/头）',transIns:'运输保险（%）',deathRes:'死亡准备（%）',unloadFee:'过磅卸车（元/头）',
  slaughterFee:'屠宰代宰费（元/头）',slaughterQua:'屠宰检疫（元/头）',chillFee:'排酸费（元/头）',cutPack:'分割包装（元/头）',cutLoss:'分割损耗（%）',
  coldFreight:'冷链运费（元/kg肉）',stallFee:'进场摊位费（元/头）',commission:'代销佣金（%）',dUnload:'分销装卸（元/头）',whFee:'暂存仓储（元/头）',
  platform:'平台扣点（%）',delivery:'终端配送（元/头）',saleLoss:'损耗滞销（%）',bonus:'销售提成（%）',mkt:'营销费（%）',tax:'综合税费（%）',
  finRatio:'融资比例（%）',finDays:'资金占用（天）',finRate:'融资年利率（%）',guarRate:'担保费率（%）',scfRate:'供应链服务费（%）',billRatio:'票据占比（%）',billRate:'贴现年利率（%）',billDays:'贴现账期（天）',badDebt:'坏账准备（%）',
  gatePrice:'到场活牛售价（元/kg）',dressRate:'屠宰率（%）',meatRate:'净肉率（%）',offalSetPrice:'整套下水（元/头）',hidePrice:'牛皮（元/张）',
  bonePrice:'牛骨回收价（元/kg）',otherBy:'其他副产品（元/头）',
  s1price:'高端出货价（元/kg）',s2price:'中端出货价（元/kg）',s3price:'普通出货价（元/kg）'
};
const CONTRACT_HINT='拖入合同文件即刻识别；识别不准时再点「交给 DSH 深度识别」。';
let contractRequestId='',contractPending=null,contractPoll=null;

/* 合同里我是哪一方：seller=乙方供肉方（合同价=我的出货价）；buyer=甲方买肉方（合同价=我的进货价） */
let contractParty='seller';
try{contractParty=localStorage.getItem('niubashi_party')||'seller';}catch(e){}
const PRICE_KEYS=['s1price','s2price','s3price'];
function setParty(p){
  contractParty=(p==='buyer')?'buyer':'seller';
  try{localStorage.setItem('niubashi_party',contractParty);}catch(e){}
  paintParty();
  if(contractPending) showContractReview(contractPending);
}
function paintParty(){
  const b=document.getElementById('partyBuyer'), sel=document.getElementById('partySeller');
  if(b) b.classList.toggle('on',contractParty==='buyer');
  if(sel) sel.classList.toggle('on',contractParty==='seller');
}
/* 运费谁承担：只有在"不是你承担"时才填 0；你自己承担就是成本，保留实际值 */
function resolveFreight(fields,borneBy){
  const out=Object.assign({},fields); let note='';
  if(borneBy==='seller'){
    if(contractParty==='buyer'){ out.freight=0; note='合同约定运费由乙方承担——你是买方，运费成本按 0 计。'; }
    else note='合同约定运费由你（乙方）承担——运费是你的成本，这里不会填 0，请按实际单车运费填（当前保留原值）。';
  }else if(borneBy==='buyer'){
    if(contractParty==='seller') out.freight=0;
    else note='合同约定运费由甲方承担，你的运费成本按 0 计。';
  }
  return {fields:out,note};
}

/* 用合同部位单价反推：折合活牛多少元/kg（出成：净肉36%、排骨6.5%、碎腩4%） */
function liveEquivalent(f){
  const v=(Number(f.s1price)||0)*0.36+(Number(f.s2price)||0)*0.065+(Number(f.s3price)||0)*0.04;
  return v>0?Math.round(v*10)/10:null;
}

/* ---------------------------------------------------------------- 窗口 */
function openContract(){
  document.getElementById('contractModal').classList.add('open');
  try{contractRequestId=localStorage.getItem('niubashi_contract_request')||'';}catch(e){}
  if(contractRequestId&&!contractPending) pollContract();
  checkBridge(); paintParty();
}
async function checkBridge(){
  const box=document.getElementById('contractBridgeWarn'); if(!box) return;
  let ok=false;
  try{ const r=await fetch(CONTRACT_BRIDGE+'/status',{cache:'no-store'}); ok=r.ok; }catch(e){ ok=false; }
  if(ok){ box.style.display='none'; return; }
  box.style.display='';
  box.innerHTML=IS_ONLINE
    ? '⚠️ <b>线上版读不了本机文件</b>：浏览器安全策略禁止网页访问你电脑上的文件。请双击桌面「<b>牛巴士.command</b>」，用打开的本地版做合同识别（功能完全一样）。<br>若浏览器弹出「允许访问本地网络」，选择允许后可继续在本页使用。'
    : '⚠️ <b>没连上本机合同服务</b>：请先双击桌面「<b>牛巴士.command</b>」启动，再点这里重试。';
}
function closeContract(){document.getElementById('contractModal').classList.remove('open');}
function resetContract(){
  contractPending=null; contractRequestId='';
  try{localStorage.removeItem('niubashi_contract_request');}catch(e){}
  if(contractPoll){clearInterval(contractPoll);contractPoll=null;}
  document.getElementById('contractInputView').style.display='';
  document.getElementById('contractReview').style.display='none';
  document.getElementById('contractFileInfo').textContent='';
  setContractStatus(CONTRACT_HINT);
}
function setContractStatus(msg){document.getElementById('contractStatus').textContent=msg;}
function togglePaste(){
  const w=document.getElementById('contractPasteWrap');
  w.style.display=w.style.display==='none'?'':'none';
  if(w.style.display==='') document.getElementById('contractText').focus();
}

/* ---------------------------------------------------------------- 读文件 */
function pickContractFile(){document.getElementById('contractFile').click();}
function onContractFilePick(input){
  const f=input.files&&input.files[0]; input.value='';
  if(f) handleContractFile(f);
}
function initContractDrop(){
  const dz=document.getElementById('contractDrop'); if(!dz||dz.dataset.ready) return;
  dz.dataset.ready='1';
  ['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();e.stopPropagation();dz.classList.add('drag');}));
  ['dragleave','drop'].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();e.stopPropagation();dz.classList.remove('drag');}));
  dz.addEventListener('drop',e=>{
    const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
    if(f) handleContractFile(f);
  });
}
function fileToB64(file){
  return new Promise((resolve,reject)=>{
    const fr=new FileReader();
    fr.onload=()=>{const s=String(fr.result||'');resolve(s.slice(s.indexOf(',')+1));};
    fr.onerror=()=>reject(new Error('读取文件失败'));
    fr.readAsDataURL(file);
  });
}
function utf8ToB64(str){
  const bytes=new TextEncoder().encode(str); let out='';
  for(let i=0;i<bytes.length;i+=0x8000) out+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
  return btoa(out);
}

async function handleContractFile(file){
  if(file.size>20*1024*1024){setContractStatus('文件超过 20MB，请先另存或压缩后再试。');return;}
  setContractStatus('正在本机解析《'+file.name+'》…');
  const btn=document.getElementById('contractAuto'); btn.disabled=true;
  try{
    const b64=await fileToB64(file);
    const data=await postExtract(file.name,b64);
    document.getElementById('contractText').value=data.text||'';
    document.getElementById('contractFileInfo').textContent='已读取《'+file.name+'》 · '+(data.chars||0)+' 字 · '+String(data.kind||'').toUpperCase();
    const n=data.fields?Object.keys(data.fields).length:0;
    if(n) showContractReview(data);
    else{
      document.getElementById('contractPasteWrap').style.display='';
      setContractStatus('文件已读取（'+(data.chars||0)+' 字），但本机规则没有识别到明确数值。可核对下方原文，或点「交给 DSH 深度识别」。');
    }
  }catch(e){
    setContractStatus(e.offline ? (e.message+'。'+BRIDGE_HINT) : ('解析失败：'+(e.message||e)));
  }finally{btn.disabled=false;}
}

async function postExtract(filename,b64){
  let res;
  try{
    res=await fetch(CONTRACT_BRIDGE+'/extract',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename,data:b64})});
  }catch(e){
    const err=new Error('没连上本机合同服务'); err.offline=true; throw err;
  }
  let data={}; try{data=await res.json();}catch(e){}
  if(!res.ok||data.error) throw new Error(data.error||('HTTP '+res.status));
  return data;
}

/* 粘贴文本走同一条解析路径 */
async function autoFillFromText(){
  const text=document.getElementById('contractText').value.trim();
  if(text.length<10){alert('请先拖入合同文件，或点「粘贴文本」把合同正文粘进来。');return;}
  setContractStatus('正在本机识别…');
  const btn=document.getElementById('contractAuto'); btn.disabled=true;
  try{
    const data=await postExtract('pasted.txt',utf8ToB64(text));
    const n=data.fields?Object.keys(data.fields).length:0;
    if(n) showContractReview(data);
    else setContractStatus('没有识别到明确数值。可以点「交给 DSH 深度识别」。');
  }catch(e){
    setContractStatus(e.offline ? (e.message+'。'+BRIDGE_HINT) : ('识别失败：'+(e.message||e)));
  }finally{btn.disabled=false;}
}

/* ---------------------------------------------------------------- DSH 兜底 */
function contractText(){return (document.getElementById('contractText')||{}).value.trim();}
async function submitContract(){
  const text=contractText();
  if(text.length<10){alert('请先拖入合同文件，或点「粘贴文本」把合同正文粘进来。');return;}
  const btn=document.getElementById('contractSubmit'); if(btn) btn.disabled=true;
  setContractStatus('正在连接本机 DSH 合同桥…');
  try{
    const res=await fetch(CONTRACT_BRIDGE+'/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json(); contractRequestId=data.requestId;
    localStorage.setItem('niubashi_contract_request',contractRequestId);
    setContractStatus('合同已暂存在本机。现在请在 DSH 对话中发送：识别牛巴士合同。此窗口会自动接收结果，请勿关闭。');
    pollContract();
  }catch(e){
    setContractStatus('没连上本机合同服务。'+BRIDGE_HINT);
  }finally{if(btn) btn.disabled=false;}
}
function pollContract(){
  if(!contractRequestId) return;
  if(contractPoll) clearInterval(contractPoll);
  const check=async()=>{
    try{
      const res=await fetch(CONTRACT_BRIDGE+'/result?requestId='+encodeURIComponent(contractRequestId));
      if(!res.ok) return;
      const data=await res.json();
      if(data.result){clearInterval(contractPoll);contractPoll=null;showContractReview(data.result);}
    }catch(e){}
  };
  check(); contractPoll=setInterval(check,1500);
}

/* ---------------------------------------------------------------- 核对与回填 */
function normalizeContract(raw){
  if(!raw||typeof raw!=='object'||!raw.fields||typeof raw.fields!=='object') throw new Error('缺少 fields');
  const fields={},evidence=raw.evidence&&typeof raw.evidence==='object'?raw.evidence:{};
  Object.entries(raw.fields).forEach(([key,value])=>{
    if(!Object.prototype.hasOwnProperty.call(CONTRACT_FIELDS,key)) return;
    const n=Number(value); if(!Number.isFinite(n)||n<0) return;
    fields[key]=n;
  });
  const checks=Array.isArray(raw.checks)?raw.checks.filter(c=>c&&typeof c==='object').map(c=>({
    key:String(c.key||''),label:String(c.label||c.key||''),value:Number(c.value),
    range:Array.isArray(c.range)?c.range.map(Number):[null,null],unit:String(c.unit||''),ok:c.ok!==false
  })).slice(0,20):[];
  const borne=(raw.freightBorneBy==='seller'||raw.freightBorneBy==='buyer')?raw.freightBorneBy:null;
  return {fields,evidence,summary:String(raw.summary||''),risks:Array.isArray(raw.risks)?raw.risks.slice(0,8).map(String):[],checks,
          freightBorneBy:borne,freightEvidence:String(raw.freightEvidence||'')};
}
function showContractReview(raw){
  let data; try{data=normalizeContract(raw);}catch(e){alert('识别结果不完整：'+e.message);return;}
  contractPending=data;
  document.getElementById('contractInputView').style.display='none';
  document.getElementById('contractReview').style.display='';
  const body=document.getElementById('contractReviewBody'); body.innerHTML='';
  const isBuyer=contractParty==='buyer';
  const rf=resolveFreight(data.fields,data.freightBorneBy); const f=rf.fields;
  const keys=Object.keys(f).filter(k=>!(isBuyer&&PRICE_KEYS.includes(k)));
  if(!keys.length){body.innerHTML='<tr><td colspan="3">没有识别到可填入的明确数值，当前参数不会修改。</td></tr>';}
  keys.forEach(key=>{
    const input=document.querySelector('[name="'+key+'"]'),old=input?input.value:'';
    const tr=document.createElement('tr'); tr.className=String(old)!==String(f[key])?'changed':'';
    [CONTRACT_FIELDS[key],old||'0',String(f[key])].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.appendChild(td);});
    if(data.evidence[key]){const small=document.createElement('div');small.className='contract-evidence';small.textContent='依据：'+data.evidence[key];tr.firstChild.appendChild(small);}
    body.appendChild(tr);
  });
  const notes=[];
  if(isBuyer) notes.push('你的身份：甲方 · 买肉方。合同里的部位单价是你的进货价，不会填进「出货价」——填进去利润会虚高。其它字段（活重、运费、账期）照填。');
  if(data.summary) notes.push(data.summary);
  if(data.checks&&data.checks.length){
    const bad=data.checks.filter(c=>!c.ok);
    notes.push(bad.length
      ? '⚠ 口径核对：'+bad.map(c=>c.label+' '+c.value+c.unit+'（行业常见 '+c.range[0]+'–'+c.range[1]+'）').join('；')+' —— 超出区间，请确认单位或口径。'
      : '✓ 口径核对：'+data.checks.length+' 项数值均在行业常见区间内。');
  }
  if(rf.note) notes.push(rf.note);
  const eq=liveEquivalent(f);
  if(eq) notes.push('按这份合同的部位单价折合活牛约 '+eq+' 元/kg（2025 年主产省活牛均价 26–28 元/kg，可据此判断这单贵不贵）。');
  if(data.risks.length) notes.push('条款提示：'+data.risks.join('；'));
  const enabled=new Set(); keys.forEach(key=>{ if(f[key]>0) Object.entries(MODULE_DEFS).forEach(([module,def])=>{if(def.fields.includes(key)&&V.modules[module]===false) enabled.add(MODULE_DEFS[module].label);}); });
  if(enabled.size) notes.push('确认后将重新启用：'+[...enabled].join('、')+'。');
  if((V.saleMode||'blend')!=='blend'&&keys.some(k=>PRICE_KEYS.includes(k))){
    notes.push('注意：当前是「'+CUT_MODE_LABELS[V.saleMode]+'」计价，三档出货价不参与计算。合同里的部位单价请到「出肉率与产品结构」卡逐项填到对应部位，不要指望它自动换算。');
  }
  notes.push('未列出的字段保持原值；利润由牛巴士公式重新计算。');
  document.getElementById('contractSummary').textContent=notes.join('\n');
}
function applyContract(){
  if(!contractPending) return;
  const enabled=new Set();
  const f=resolveFreight(contractPending.fields,contractPending.freightBorneBy).fields;
  Object.entries(f).forEach(([key,value])=>{
    if(contractParty==='buyer'&&PRICE_KEYS.includes(key)) return;
    const input=document.querySelector('[name="'+key+'"]'); if(!input) return;
    input.value=value;
    // 只为正数重新启用环节：合同写"不计价"填 0 时，不动你手动关掉的开关
    if(value>0) Object.entries(MODULE_DEFS).forEach(([module,def])=>{if(def.fields.includes(key)&&V.modules[module]===false) enabled.add(module);});
  });
  enabled.forEach(module=>setModule(module,true));
  save(); render(); closeContract();
  const cutNote=(V.saleMode||'blend')!=='blend'&&Object.keys(f).some(k=>PRICE_KEYS.includes(k))
    ? '\n（三档出货价已填，但当前是'+CUT_MODE_LABELS[V.saleMode]+'计价，这部分不影响利润。）' : '';
  alert('合同数据已填入，利润与经营结论已重新计算。'+cutNote);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape') closeContract();});
document.addEventListener('DOMContentLoaded',()=>{initContractDrop();paintParty();});
if(document.readyState!=='loading'){initContractDrop();paintParty();}

/* 线上版：改掉首页说明，避免误导用户去拖文件 */
if(IS_ONLINE){
  const n=document.getElementById('contractNotice');
  if(n) n.innerHTML='📄 <b>合同识别</b>：当前是<b>线上版</b>，浏览器安全策略不允许网页读取你电脑上的文件。做合同识别请双击桌面「<b>牛巴士.command</b>」，用打开的本地版——能直接把 <b>Word / PDF 合同拖进去</b>，识别后先列对照表让你核对，确认才改测算。';
}
