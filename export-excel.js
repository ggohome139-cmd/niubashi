/* 牛巴士 Excel 导出：参数、公式和敏感性分析都可继续编辑。
 * SheetJS 已随项目本地打包，导出过程不联网。 */
function exportExcel(){
  if(typeof XLSX==='undefined'){ alert('Excel 组件未加载，请刷新页面后重试。'); return; }
  const wb=XLSX.utils.book_new();
  const P={};
  const params=[['参数','数值','单位 / 说明']];
  const nMods=Object.keys(MODULE_DEFS).length;          // 模块开关行数（含下水与副产品）
  const offalModeRef="'参数'!$B$"+(6+nMods);               // 下水计价方式行
  const paramHeadRow=8+nMods;                               // 参数表头行
  let row=9+nMods;
  function param(key,label,unit,value){
    P[key]="'参数'!$B$"+row;
    params.push([label,typeof value==='number'?value:Number(value)||0,unit||'']);
    row++;
  }
  const moduleRows={};
  Object.entries(MODULE_DEFS).forEach(([key,def],i)=>{moduleRows[key]=5+i;});
  const M=key=>"'参数'!$B$"+moduleRows[key];
  const raw=key=>num(key);

  [
    ['heads','采购数量','头'],['liveWt','头均出栏活重','kg'],['livePrice','活牛收购价','元/kg'],
    ['agentFee','经纪人/中介费','元/头'],['originQua','产地检疫费','元/头'],['catchFee','抓牛/装车人工','元/头'],
    ['freight','单头运费（包干）','元/头'],['shrink','运输失重率','%'],['escortFee','押运/换证/消毒','元/头'],
    ['transIns','运输保险费率','% 活牛货值'],['deathRes','死亡损耗准备','% 活牛货值'],['unloadFee','过磅/卸车','元/头'],
    ['slaughterFee','屠宰代宰费','元/头'],['slaughterQua','屠宰检疫费','元/头'],['chillFee','预冷排酸费','元/头'],
    ['cutPack','分割包装费','元/头'],['cutLoss','排酸分割损耗率','% 净肉'],['coldStore','冷藏/冷冻仓储','元/头'],
    ['plantOH','水电/管理分摊','元/头'],['harmless','无害化处理费','元/头'],
    ['dressRate','屠宰率','% 宰前重'],['meatRate','可售分割品出成率','% 宰前重 · 含带骨排骨'],['bonePrice','牛骨回收价','元/kg'],
    ['offalSetPrice','全套牛下水价值','元/套'],['hidePrice','牛皮','元/张'],['otherBy','其他副产品','元/头'],
    ['ob_baiye_w','牛百叶重量','kg'],['ob_baiye_p','牛百叶单价','元/kg'],['ob_du_w','牛肚重量','kg'],['ob_du_p','牛肚单价','元/kg'],
    ['ob_chang_w','牛肠重量','kg'],['ob_chang_p','牛肠单价','元/kg'],['ob_zang_w','心肝肺重量','kg'],['ob_zang_p','心肝肺单价','元/kg'],
    ['ob_tou_w','牛头重量','kg'],['ob_tou_p','牛头单价','元/kg'],['ob_she_w','牛舌重量','kg'],['ob_she_p','牛舌单价','元/kg'],
    ['ob_xue_w','牛血重量','kg'],['ob_xue_p','牛血单价','元/kg'],['ob_other','其他杂件','元/头'],
    ['s1share','高端部位占比','%'],['s1price','高端出货价','元/kg'],['s2share','中端部位占比','%'],['s2price','中端出货价','元/kg'],
    ['s3share','普通部位占比','%'],['s3price','普通出货价','元/kg'],
    ['coldFreight','冷链运输','元/kg 肉'],['stallFee','市场进场/摊位费','元/头'],['commission','代销/批发佣金','% 销售额'],
    ['dUnload','分销装卸','元/头'],['whFee','暂存仓储','元/头'],
    ['platform','平台/渠道扣点','% 销售额'],['delivery','终端配送','元/头'],['saleLoss','损耗/滞销准备','% 销售额'],
    ['bonus','销售人员提成','% 销售额'],['mkt','营销推广','% 销售额'],['tax','综合税费','% 销售额'],['retail','终端零售价','元/kg'],
    ['finRatio','融资比例','% 现金垫付基数'],['finDays','资金占用','天'],['finRate','融资年利率','%'],
    ['guarRate','担保/保证保险费率','%'],['scfRate','供应链服务费率','%'],
    ['billRatio','票据回款占比','%'],['billRate','贴现年利率','%'],['billDays','贴现账期','天'],['badDebt','坏账/逾期准备','% 销售额'],
    ['gatePrice','门到门到场活牛售价','元/kg']
  ].forEach(a=>param(a[0],a[1],a[2],raw(a[0])));

  // 分体模式：把每个部位做成可编辑参数行，Excel 里改一项网页和表格都能对上。
  const saleMode=CUT_TEMPLATES[V.saleMode]?V.saleMode:'blend';
  const cutList=CUT_TEMPLATES[saleMode]||null;
  const cutRef={};
  if(cutList){
    cutList.forEach(item=>{
      const yk=cutYieldKey(item), pk=cutPriceKey(item);
      param(yk,CUT_MODE_LABELS[saleMode]+' · '+item.name+' 出成率','% 宰前重',raw(yk));
      param(pk,CUT_MODE_LABELS[saleMode]+' · '+item.name+' 单价','元/kg',raw(pk));
      cutRef[item.key]={y:P[yk],p:P[pk],name:item.name};
    });
  }
  const isCut=!!cutList;
  const cutYieldSum=isCut?cutList.map(it=>cutRef[it.key].y).join('+'):'';
  const cutRevSum=isCut?cutList.map(it=>'('+W_UNSAFE(it)+')').join('+'):'';
  function W_UNSAFE(item){
    // 单部位收入 = 宰前重 × 出成率 ÷100 ×(1−分割损耗) × 单价
    return "'测算单'!$B$6*"+cutRef[item.key].y+"/100*(1-"+P.cutLoss+"/100)*"+cutRef[item.key].p;
  }

  const ps=XLSX.utils.aoa_to_sheet([
    ['牛巴士 · 可编辑参数'],
    ['只改本页 B 列数值；测算单和敏感性分析会自动重算。环节开关：1=计费，0=不计费（原输入保留）。'],
    [],
    ['环节开关','1=启用 / 0=停用','说明'],
    ...Object.entries(MODULE_DEFS).map(([key,def])=>[def.label,V.modules[key]===false?0:1,'关闭后该环节费用按 0 计']),
    [],
    ['下水计价方式',V.offalMode==='item'?0:1,'1=整套计价；0=按下水分项计价'],
    [],
    ...params
  ]);
  ps['!cols']=[{wch:30},{wch:18},{wch:34}];
  ps['!freeze']={xSplit:0,ySplit:paramHeadRow};
  ps['!autofilter']={ref:'A'+paramHeadRow+':C'+(row-1)};
  XLSX.utils.book_append_sheet(wb,ps,'参数');

  const ws={}; const merges=[]; let maxRow=1;
  function cell(addr,value,formula,fmt){
    ws[addr]=formula?{t:'n',f:formula,z:fmt||'#,##0.00'}:{t:typeof value==='number'?'n':'s',v:value,z:fmt};
    const r=Number(addr.match(/\d+/)[0]); if(r>maxRow) maxRow=r;
  }
  function text(c,r,v){cell(c+r,v);}
  function formula(c,r,f,fmt){cell(c+r,0,f,fmt);}
  text('A',1,'牛巴士 · 全链条成本利润测算单');
  text('A',2,'本页全部由公式计算。请回到「参数」页修改 B 列；金额单位默认为元/头。计价方式：'+CUT_MODE_LABELS[V.saleMode||'blend']+'。');
  merges.push({s:{r:0,c:0},e:{r:0,c:6}});
  text('A',3,'重量与收入'); text('A',4,'项目'); text('B',4,'数值'); text('C',4,'口径');
  const weights={live:5,kill:6,carcass:7,gross:8,sale:9,bone:10,shares:11,avg:12,meatRev:13,offal:14,hide:15,boneRev:16,other:17,rev:18,cash:20};
  const W={}; Object.entries(weights).forEach(([k,r])=>W[k]="'测算单'!$B$"+r);
  const baseRows=[
    ['出栏活重',P.liveWt,'kg'],['宰前活重',W.live+'*(1-'+P.shrink+'/100)','kg'],
    ['胴体重量',W.kill+'*'+P.dressRate+'/100','kg'],
    [isCut?'已列分体（分割前）':'可售分割品（分割前）',isCut?W.kill+'*('+cutYieldSum+')/100':W.kill+'*'+P.meatRate+'/100','kg'],
    ['可售分割品（扣损耗）',W.gross+'*(1-'+P.cutLoss+'/100)','kg'],
    ['未列余骨重量','MAX(0,'+W.carcass+'-'+W.gross+')','kg'],
    [isCut?'分体合计出成率':'三档占比合计',isCut?'('+cutYieldSum+')':P.s1share+'+'+P.s2share+'+'+P.s3share,'%'],
    [isCut?'分体加权均价':'综合出货肉价',isCut?'IF('+W.sale+'>0,'+W.meatRev+'/'+W.sale+',0)'
      :'IF('+W.shares+'>0,('+P.s1share+'*'+P.s1price+'+'+P.s2share+'*'+P.s2price+'+'+P.s3share+'*'+P.s3price+')/'+W.shares+',0)','元/kg'],
    [isCut?'分体计价收入':'分割肉收入',isCut?cutRevSum:W.sale+'*'+W.avg,'元/头']
  ];
  baseRows.forEach((a,i)=>{text('A',i+5,a[0]);formula('B',i+5,a[1]);text('C',i+5,a[2]);});
  const itemSum=['baiye','du','chang','zang','tou','she','xue'].map(k=>P['ob_'+k+'_w']+'*'+P['ob_'+k+'_p']).join('+');
  const BY=M('byproduct');
  text('A',14,'下水收入');formula('B',14,'IF('+offalModeRef+'=1,'+P.offalSetPrice+','+itemSum+'+'+P.ob_other+')*'+BY);text('C',14,'元/头');
  text('A',15,'牛皮收入');formula('B',15,P.hidePrice+'*'+BY);text('C',15,'元/头');
  text('A',16,'牛骨收入');formula('B',16,W.bone+'*'+P.bonePrice+'*'+BY);text('C',16,'元/头');
  text('A',17,'其他副产品');formula('B',17,'IF('+offalModeRef+'=1,'+P.otherBy+',0)*'+BY);text('C',17,'元/头');
  text('A',18,'总收入');formula('B',18,'SUM(B13:B17)');text('C',18,'元/头');
  text('A',20,'现金垫付基数');formula('B',20,'SUM(C24:C27,C30:C34,C37:C43)');text('C',20,'采购+调运+屠宰');

  text('A',22,'成本结构');text('A',23,'环节');text('B',23,'项目');text('C',23,'金额（元/头）');
  const subtotalCells=[];
  const groups=[
    ['① 出栏收购',null,[
      ['活牛收购',W.live+'*'+P.livePrice],['经纪人/中介费',P.agentFee],['产地检疫费',P.originQua],['抓牛/装车人工',P.catchFee]
    ]],
    ['② 调运入厂','transport',[
      ['运费（包干）',P.freight],['押运/换证/途中消毒',P.escortFee],['运输保险',W.live+'*'+P.livePrice+'*'+P.transIns+'/100'],
      ['死亡损耗准备',W.live+'*'+P.livePrice+'*'+P.deathRes+'/100'],['到场过磅/卸车',P.unloadFee]
    ]],
    ['③ 屠宰分割','slaughter',[
      ['屠宰代宰费',P.slaughterFee],['屠宰检疫费',P.slaughterQua],['预冷排酸费',P.chillFee],['分割包装费',P.cutPack],
      ['冷藏/冷冻仓储',P.coldStore],['水电/管理分摊',P.plantOH],['无害化处理费',P.harmless]
    ]],
    ['④ 冷链分销','distribution',[
      ['冷链运输',P.coldFreight+'*'+W.sale],['市场进场/摊位费',P.stallFee],['代销/批发佣金',P.commission+'/100*'+W.rev],
      ['分销装卸',P.dUnload],['暂存仓储',P.whFee]
    ]],
    ['⑤ 销售与消费端','sales',[
      ['平台/渠道扣点',P.platform+'/100*'+W.rev],['终端配送费',P.delivery],['损耗/滞销准备',P.saleLoss+'/100*'+W.rev],
      ['销售人员提成',P.bonus+'/100*'+W.rev],['营销推广',P.mkt+'/100*'+W.rev],['综合税费',P.tax+'/100*'+W.rev]
    ]],
    ['⑥ 金融配套','finance',[
      ['融资利息',W.cash+'*'+P.finRatio+'/100*'+P.finRate+'/100*'+P.finDays+'/365'],
      ['担保/保证保险费',W.cash+'*'+P.finRatio+'/100*'+P.guarRate+'/100'],
      ['供应链服务费',W.cash+'*'+P.finRatio+'/100*'+P.scfRate+'/100'],
      ['票据贴现息',W.rev+'*'+P.billRatio+'/100*'+P.billRate+'/100*'+P.billDays+'/365'],
      ['坏账/逾期准备',W.rev+'*'+P.badDebt+'/100']
    ]]
  ];
  let cr=24;
  groups.forEach(([name,mod,items])=>{
    const start=cr;
    items.forEach(([label,f])=>{text('A',cr,name);text('B',cr,label);formula('C',cr,mod?'('+f+')*'+M(mod):f);cr++;});
    text('B',cr,'小计 '+name);formula('C',cr,'SUM(C'+start+':C'+(cr-1)+')');subtotalCells.push('C'+cr);cr+=2;
  });
  const totalRow=cr-1;
  text('B',totalRow,'总成本');formula('C',totalRow,subtotalCells.join('+'));
  const C={total:"'测算单'!$C$"+totalRow};

  text('F',3,'核心结果');text('F',4,'指标');text('G',4,'结果');
  const kpis=[
    ['单头总收入',W.rev,'#,##0.00'],['单头总成本',C.total,'#,##0.00'],['单头净利润','G5-G6','#,##0.00'],
    ['成本利润率','IF(G6>0,G7/G6,0)','0.0%'],['保本综合肉价','IF('+W.sale+'>0,(G6-SUM(B14:B17))/'+W.sale+',0)','#,##0.00'],
    ['本批次总收入','G5*'+P.heads,'#,##0.00'],['本批次总成本','G6*'+P.heads,'#,##0.00'],['本批次净利润','G7*'+P.heads,'#,##0.00'],
    ['门到门到场成本','SUM(C24:C27,C30:C34)','#,##0.00'],['门到门保本价','IF('+W.kill+'>0,G13/'+W.kill+',0)','#,##0.00'],
    ['门到门单头净利润',W.kill+'*'+P.gatePrice+'-G13','#,##0.00']
  ];
  kpis.forEach((a,i)=>{text('F',i+5,a[0]);formula('G',i+5,a[1],a[2]);});
  ws['!ref']='A1:G'+maxRow; ws['!cols']=[{wch:20},{wch:32},{wch:18},{wch:3},{wch:3},{wch:28},{wch:20}];ws['!merges']=merges;
  XLSX.utils.book_append_sheet(wb,ws,'测算单');

  // 出成率 × 肉价：每格都是完整利润公式，随参数页联动。
  const sens=[['单头净利润：出成率 × 肉价变化'],
    [isCut?'行=分体合计出成率；列=全部分项单价同时涨跌。正数即盈利，单位：元/头。':'行=可售分割品出成率；列=三档肉价同时涨跌。正数即盈利，单位：元/头。'],[]];
  const rates=[-5,-2.5,0,2.5,5], factors=[-0.10,-0.05,0,0.05,0.10];
  const baseYield=isCut?cutList.reduce((s,it)=>s+(Number(raw(cutYieldKey(it)))||0),0):raw('meatRate');
  sens.push([(isCut?'分体合计出成率':'出成率')+' \\ 肉价',...factors.map(x=>x)]);
  rates.forEach(d=>{
    const line=[Math.round((baseYield+d)*100)/100];
    factors.forEach((_,j)=>{
      const rr=5+rates.indexOf(d), cc=String.fromCharCode(66+j);
      const rate='$A'+rr, factor=cc+'$4';
      // 分体按比例缩放全部分项出成时，合计重量同样等于 宰前重×新合计出成率。
      const newGross='('+W.kill+'*'+rate+'/100)', newSale='('+newGross+'*(1-'+P.cutLoss+'/100))';
      const newMeatRev='('+newSale+'*'+W.avg+'*(1+'+factor+'))';
      const bySwitch="'参数'!$B$"+(4+Object.keys(MODULE_DEFS).length);
      const newBoneRev='(MAX(0,'+W.carcass+'-'+newGross+')*'+P.bonePrice+'*'+bySwitch+')';
      const revDelta='('+newMeatRev+'+'+newBoneRev+'-'+W.meatRev+'-'+W.boneRev+')';
      const saleDelta='('+newSale+'-'+W.sale+')';
      const revPct='('+M('distribution')+'*'+P.commission+'/100+'+M('sales')+'*('+P.platform+'+'+P.saleLoss+'+'+P.bonus+'+'+P.mkt+'+'+P.tax+')/100+'+M('finance')+'*('+P.badDebt+'/100+'+P.billRatio+'/100*'+P.billRate+'/100*'+P.billDays+'/365))';
      const f="'测算单'!$G$7+"+revDelta+'-'+M('distribution')+'*'+P.coldFreight+'*'+saleDelta+'-'+revDelta+'*'+revPct;
      line.push({t:'n',f,z:'#,##0'});
    });
    sens.push(line);
  });
  sens.push([]);sens.push(['活牛收购价（元/kg）','单头净利润（元/头）']);
  for(let price=20;price<=36;price++){
    const delta='('+price+'-'+P.livePrice+')';
    const cashDelta='('+W.live+'*'+delta+'*(1+'+M('transport')+'*('+P.transIns+'+'+P.deathRes+')/100))';
    const finDelta='('+cashDelta+'*'+M('finance')+'*'+P.finRatio+'/100*('+P.finRate+'/100*'+P.finDays+'/365+'+P.guarRate+'/100+'+P.scfRate+'/100))';
    sens.push([price,{t:'n',f:"'测算单'!$G$7-"+cashDelta+'-'+finDelta,z:'#,##0'}]);
  }
  const ss=XLSX.utils.aoa_to_sheet(sens);
  ss['!cols']=[{wch:25},{wch:18},{wch:18},{wch:18},{wch:18},{wch:18}];
  ['B4','C4','D4','E4','F4'].forEach(a=>{if(ss[a])ss[a].z='0%';});
  XLSX.utils.book_append_sheet(wb,ss,'敏感性分析');

  // 分体明细：每项都是活公式，改参数页的出成率或单价，这里和测算单一起变。
  let ds=null;
  if(isCut){
    const aoa=[[CUT_MODE_LABELS[saleMode]+' · 分项计价明细'],
      ['出成率与单价均可在「参数」页修改。合计出成率请与当批分割结算单核对，模板初值不是国家统一标准。'],[],
      ['部位','出成率 %宰前重','宰前重×出成率 kg','扣损耗可售 kg','单价 元/kg','收入 元/头']];
    cutList.forEach((item,i)=>{
      const r=5+i;
      aoa.push([item.name,
        {t:'n',f:cutRef[item.key].y},
        {t:'n',f:"'测算单'!$B$6*B"+r+"/100"},
        {t:'n',f:'C'+r+'*(1-'+P.cutLoss+'/100)'},
        {t:'n',f:cutRef[item.key].p},
        {t:'n',f:'D'+r+'*E'+r}]);
    });
    const last=4+cutList.length;
    aoa.push(['合计',{t:'n',f:'SUM(B5:B'+last+')'},{t:'n',f:'SUM(C5:C'+last+')'},{t:'n',f:'SUM(D5:D'+last+')'},{t:'n',f:'IF(D'+(last+1)+'>0,F'+(last+1)+'/D'+(last+1)+',0)'},{t:'n',f:'SUM(F5:F'+last+')'}]);
    ds=XLSX.utils.aoa_to_sheet(aoa);
    ds['!cols']=[{wch:20},{wch:18},{wch:20},{wch:18},{wch:16},{wch:16}];
    ds['!merges']=[{s:{r:0,c:0},e:{r:0,c:5}},{s:{r:1,c:0},e:{r:1,c:5}}];
    XLSX.utils.book_append_sheet(wb,ds,'分体明细');
  }

  // 清楚的视觉层级：黄色=可编辑参数，绿色=表头/结果，全部带边框方便打印。
  const border={top:{style:'thin',color:'D9E2DC'},bottom:{style:'thin',color:'D9E2DC'},left:{style:'thin',color:'D9E2DC'},right:{style:'thin',color:'D9E2DC'}};
  const baseStyle={font:{name:'Microsoft YaHei',sz:10,color:'23302A'},border,alignment:{vertical:'center'}};
  const green={fill:{fgColor:{rgb:'1F7A4D'}},font:{name:'Microsoft YaHei',sz:10,bold:true,color:'FFFFFF'}};
  const pale={fill:{fgColor:{rgb:'E8F3EC'}},font:{name:'Microsoft YaHei',sz:10,bold:true,color:'165C39'}};
  const yellow={fill:{fgColor:{rgb:'FFF2CC'}},font:{name:'Microsoft YaHei',sz:10,color:'174A7C'}};
  function eachCell(sheet,fn){
    Object.keys(sheet).forEach(a=>{if(a[0]==='!')return;const c=sheet[a];if(!c||typeof c!=='object')return;c.s=Object.assign({},baseStyle,c.s||{});fn(c,a);});
  }
  function styleRange(sheet,range,style){
    const [a,b]=range.split(':'),sc=a.match(/[A-Z]+/)[0],ec=b.match(/[A-Z]+/)[0];
    const sr=Number(a.match(/\d+/)[0]),er=Number(b.match(/\d+/)[0]);
    const col=x=>x.split('').reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0);
    for(let r=sr;r<=er;r++)for(let c=col(sc);c<=col(ec);c++){
      const addr=XLSX.utils.encode_cell({r:r-1,c:c-1});if(!sheet[addr])sheet[addr]={t:'s',v:''};
      sheet[addr].s=Object.assign({},sheet[addr].s||baseStyle,style);
    }
  }
  ps['!merges']=[{s:{r:0,c:0},e:{r:0,c:2}}];
  eachCell(ps,()=>{});
  styleRange(ps,'A1:C1',Object.assign({},green,{font:{name:'Microsoft YaHei',sz:16,bold:true,color:'FFFFFF'}}));
  styleRange(ps,'A4:C4',green);styleRange(ps,'A'+paramHeadRow+':C'+paramHeadRow,green);
  styleRange(ps,'B5:B'+(4+nMods),yellow);styleRange(ps,'B'+(6+nMods)+':B'+(6+nMods),yellow);
  styleRange(ps,'B'+(paramHeadRow+1)+':B'+(row-1),yellow);
  ps['!rows']=[{hpt:28},{hpt:32}];
  eachCell(ws,()=>{});
  styleRange(ws,'A1:G1',Object.assign({},green,{font:{name:'Microsoft YaHei',sz:16,bold:true,color:'FFFFFF'}}));
  ['A3:C3','F3:G3','A4:C4','F4:G4','A22:C22','A23:C23'].forEach(r=>styleRange(ws,r,green));
  styleRange(ws,'A18:C18',pale);styleRange(ws,'B'+totalRow+':C'+totalRow,pale);styleRange(ws,'F7:G7',pale);
  ws['!rows']=[{hpt:28},{hpt:30}];
  eachCell(ss,()=>{});
  styleRange(ss,'A4:F4',green);styleRange(ss,'A5:A9',pale);styleRange(ss,'A11:B11',green);
  const center=XLSX.utils.encode_cell({r:6,c:3});ss[center].s=Object.assign({},ss[center].s,pale);
  ss['!merges']=[{s:{r:0,c:0},e:{r:0,c:5}},{s:{r:1,c:0},e:{r:1,c:5}}];
  if(ds){
    eachCell(ds,()=>{});
    styleRange(ds,'A1:F1',Object.assign({},green,{font:{name:'Microsoft YaHei',sz:16,bold:true,color:'FFFFFF'}}));
    styleRange(ds,'A4:F4',green);
    const tot=5+cutList.length;
    styleRange(ds,'A'+tot+':F'+tot,pale);
    styleRange(ds,'B5:C'+(tot-1),yellow);
    styleRange(ds,'E5:E'+(tot-1),yellow);
    ds['!rows']=[{hpt:28},{hpt:30}];
  }

  wb.Props={Title:'牛巴士成本利润测算单',Subject:'可编辑参数与公式',Author:'牛巴士',CreatedDate:new Date()};
  XLSX.writeFile(wb,'牛巴士测算单_'+new Date().toISOString().slice(0,10)+'.xlsx',{compression:true});
}
