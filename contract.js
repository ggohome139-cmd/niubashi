/* 牛巴士合同识别：本地桥接 + 用户确认回填。 */
const CONTRACT_BRIDGE='http://127.0.0.1:8765';
const CONTRACT_FIELDS={
  heads:'采购数量（头）',liveWt:'头均出栏活重（kg）',livePrice:'活牛收购价（元/kg）',agentFee:'中介费（元/头）',
  freight:'单头运费（元/头）',shrink:'运输失重率（%）',escortFee:'押运/换证费（元/头）',transIns:'运输保险（%）',deathRes:'死亡准备（%）',unloadFee:'过磅卸车（元/头）',
  slaughterFee:'屠宰代宰费（元/头）',slaughterQua:'屠宰检疫（元/头）',chillFee:'排酸费（元/头）',cutPack:'分割包装（元/头）',cutLoss:'分割损耗（%）',
  coldFreight:'冷链运费（元/kg肉）',stallFee:'进场摊位费（元/头）',commission:'代销佣金（%）',dUnload:'分销装卸（元/头）',whFee:'暂存仓储（元/头）',
  platform:'平台扣点（%）',delivery:'终端配送（元/头）',saleLoss:'损耗滞销（%）',bonus:'销售提成（%）',mkt:'营销费（%）',tax:'综合税费（%）',
  finRatio:'融资比例（%）',finDays:'资金占用（天）',finRate:'融资年利率（%）',guarRate:'担保费率（%）',scfRate:'供应链服务费（%）',billRatio:'票据占比（%）',billRate:'贴现年利率（%）',billDays:'贴现账期（天）',badDebt:'坏账准备（%）',
  gatePrice:'到场活牛售价（元/kg）',dressRate:'屠宰率（%）',meatRate:'净肉率（%）',offalSetPrice:'整套下水（元/头）',hidePrice:'牛皮（元/张）'
};
let contractRequestId='',contractPending=null,contractPoll=null;

function openContract(){
  document.getElementById('contractModal').classList.add('open');
  try{contractRequestId=localStorage.getItem('niubashi_contract_request')||'';}catch(e){}
  if(contractRequestId&&!contractPending) pollContract();
}
function closeContract(){document.getElementById('contractModal').classList.remove('open');}
function resetContract(){
  contractPending=null; contractRequestId='';
  try{localStorage.removeItem('niubashi_contract_request');}catch(e){}
  if(contractPoll) clearInterval(contractPoll);
  document.getElementById('contractInputView').style.display='';
  document.getElementById('contractJsonView').style.display='none';
  document.getElementById('contractReview').style.display='none';
  document.getElementById('contractStatus').textContent='提交后，在 DSH 对话中发送“分析牛巴士合同”。分析完成后，本窗口会显示识别结果供你确认。';
}
function contractText(){return document.getElementById('contractText').value.trim();}
async function submitContract(){
  const text=contractText();
  if(text.length<10){alert('请先粘贴合同正文（至少 10 个字符）。');return;}
  const btn=document.getElementById('contractSubmit'); btn.disabled=true;
  const status=document.getElementById('contractStatus');
  status.textContent='正在连接本机 DSH 合同桥…';
  try{
    const res=await fetch(CONTRACT_BRIDGE+'/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json(); contractRequestId=data.requestId;
    localStorage.setItem('niubashi_contract_request',contractRequestId);
    status.textContent='合同已安全暂存在本机。现在请在 DSH 对话中发送：分析牛巴士合同。此窗口正在等待识别结果，请勿关闭。';
    pollContract();
  }catch(e){
    status.textContent='未连接 DSH 合同桥。请先双击桌面“牛巴士.command”启动，再重试；也可点击“复制识别指令（备用）”，分析后用“粘贴识别 JSON”导入。';
  }finally{btn.disabled=false;}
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
function contractPrompt(){
  return '请识别以下牛巴士合同。只提取合同明确写明的数值，不得猜测；百分数按数值填写，例如 3% 填 3。无法识别就省略。返回纯 JSON，不要 Markdown：\n'+
    '{"fields":{"heads":0,"liveWt":0,"livePrice":0,"freight":0,"shrink":0,"slaughterFee":0,"coldFreight":0,"finDays":0,"finRate":0,"gatePrice":0},"evidence":{"字段名":"合同原文依据"},"summary":"简短说明","risks":["风险条款"]}\n'+
    '可用字段：'+Object.keys(CONTRACT_FIELDS).join(', ')+'。\n\n合同正文：\n'+contractText();
}
function copyContractPrompt(){
  if(contractText().length<10){alert('请先粘贴合同正文。');return;}
  const text=contractPrompt();
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(()=>alert('识别指令已复制，可发给 DSH。'),()=>prompt('手动复制：',text));
  else prompt('手动复制：',text);
}
function showJsonImport(){
  document.getElementById('contractInputView').style.display='none';
  document.getElementById('contractJsonView').style.display='';
}
function previewContractJson(){
  try{showContractReview(JSON.parse(document.getElementById('contractJson').value));}
  catch(e){alert('JSON 格式不正确，请检查后再试。');}
}
function normalizeContract(raw){
  if(!raw||typeof raw!=='object'||!raw.fields||typeof raw.fields!=='object') throw new Error('缺少 fields');
  const fields={},evidence=raw.evidence&&typeof raw.evidence==='object'?raw.evidence:{};
  Object.entries(raw.fields).forEach(([key,value])=>{
    if(!Object.prototype.hasOwnProperty.call(CONTRACT_FIELDS,key)) return;
    const n=Number(value); if(!Number.isFinite(n)||n<0) return;
    fields[key]=n;
  });
  return {fields,evidence,summary:String(raw.summary||''),risks:Array.isArray(raw.risks)?raw.risks.slice(0,8).map(String):[]};
}
function showContractReview(raw){
  let data; try{data=normalizeContract(raw);}catch(e){alert('识别结果不完整：'+e.message);return;}
  contractPending=data;
  document.getElementById('contractInputView').style.display='none';
  document.getElementById('contractJsonView').style.display='none';
  document.getElementById('contractReview').style.display='';
  const body=document.getElementById('contractReviewBody'); body.innerHTML='';
  const keys=Object.keys(data.fields);
  if(!keys.length){body.innerHTML='<tr><td colspan="3">没有识别到可填入的明确数值，当前参数不会修改。</td></tr>';}
  keys.forEach(key=>{
    const input=document.querySelector('[name="'+key+'"]'),old=input?input.value:'';
    const tr=document.createElement('tr'); tr.className=String(old)!==String(data.fields[key])?'changed':'';
    [CONTRACT_FIELDS[key],old||'0',String(data.fields[key])].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.appendChild(td);});
    if(data.evidence[key]){const small=document.createElement('div');small.className='contract-evidence';small.textContent='依据：'+data.evidence[key];tr.firstChild.appendChild(small);}
    body.appendChild(tr);
  });
  const notes=[]; if(data.summary) notes.push(data.summary); if(data.risks.length) notes.push('条款提示：'+data.risks.join('；'));
  const enabled=new Set(); keys.forEach(key=>Object.entries(MODULE_DEFS).forEach(([module,def])=>{if(def.fields.includes(key)&&V.modules[module]===false) enabled.add(MODULE_DEFS[module].label);}));
  if(enabled.size) notes.push('确认后将重新启用：'+[...enabled].join('、')+'。');
  notes.push('未列出的字段保持原值；利润由牛巴士公式重新计算。');
  document.getElementById('contractSummary').textContent=notes.join('\n');
}
function applyContract(){
  if(!contractPending) return;
  const enabled=new Set();
  Object.entries(contractPending.fields).forEach(([key,value])=>{
    const input=document.querySelector('[name="'+key+'"]'); if(!input) return;
    input.value=value;
    Object.entries(MODULE_DEFS).forEach(([module,def])=>{if(def.fields.includes(key)&&V.modules[module]===false) enabled.add(module);});
  });
  enabled.forEach(module=>setModule(module,true));
  save(); render(); closeContract();
  alert('合同数据已填入，利润与经营结论已重新计算。');
}
document.addEventListener('keydown',e=>{if(e.key==='Escape') closeContract();});
