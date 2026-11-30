/* 16 / 32 分体计价模板。
 * 出成率均为“占宰前活重 %”，单价为元/kg；全部可在网页和 Excel 中修改。
 * 重要：这不是国家统一的部位清单或固定出成率。初值只用于起步测算，
 * 必须按实际合同的部位名称、带骨/去骨口径和当批分割结算单校正。
 * 分项只计算分割肉；下水、牛皮、未在表内列出的余骨由副产品卡计算。 */
const CUT_TEMPLATES={
  cut16:[
    {key:'c16_neck',name:'牛颈肉',y:3.5,p:52},
    {key:'c16_chuck',name:'上脑',y:2.5,p:82},
    {key:'c16_ribeye',name:'眼肉',y:1.2,p:110},
    {key:'c16_striploin',name:'西冷 / 外脊',y:1.5,p:105},
    {key:'c16_tenderloin',name:'里脊 / 牛柳',y:0.6,p:135},
    {key:'c16_shoulder',name:'肩肉',y:4.5,p:68},
    {key:'c16_blade',name:'板腱',y:1.2,p:82},
    {key:'c16_brisket',name:'前胸肉',y:3,p:58},
    {key:'c16_brisket_trim',name:'牛腩 / 碎腩',y:4,p:56},
    {key:'c16_ribs',name:'带骨牛排骨',y:6.5,p:62},
    {key:'c16_plate',name:'腹肉',y:4,p:66},
    {key:'c16_silverside',name:'米龙',y:3,p:72},
    {key:'c16_knuckle',name:'牛霖',y:2.5,p:78},
    {key:'c16_topside',name:'子盖',y:3,p:64},
    {key:'c16_shank',name:'牛腱子',y:4,p:76},
    {key:'c16_tail_trim',name:'尾碎 / 修整肉',y:2,p:38}
  ],
  cut32:[
    {key:'c32_neck',name:'脖肉',y:2,p:52},
    {key:'c32_neck_back',name:'颈背肉',y:1.5,p:56},
    {key:'c32_chuck',name:'上脑',y:2,p:82},
    {key:'c32_chuck_edge',name:'上脑边',y:0.5,p:64},
    {key:'c32_ribeye_core',name:'眼肉芯',y:0.9,p:118},
    {key:'c32_ribeye_cap',name:'眼肉盖',y:0.3,p:92},
    {key:'c32_striploin',name:'西冷',y:1.1,p:110},
    {key:'c32_striploin_edge',name:'外脊边',y:0.4,p:82},
    {key:'c32_tenderloin',name:'里脊',y:0.45,p:140},
    {key:'c32_tenderloin_edge',name:'里脊边',y:0.15,p:105},
    {key:'c32_shoulder',name:'肩肉',y:2.5,p:68},
    {key:'c32_chuck_tender',name:'嫩肩 / 辣椒条',y:2,p:78},
    {key:'c32_blade',name:'板腱',y:0.9,p:86},
    {key:'c32_blade_edge',name:'板腱边',y:0.3,p:64},
    {key:'c32_brisket',name:'前胸肉',y:2,p:58},
    {key:'c32_brisket_fat',name:'胸口油 / 胸叉',y:1,p:42},
    {key:'c32_brisket_belly',name:'牛腩',y:2.5,p:62},
    {key:'c32_brisket_trim',name:'碎腩',y:1.5,p:50},
    {key:'c32_ribs',name:'带骨牛排骨',y:4.5,p:62},
    {key:'c32_rib_finger',name:'牛肋条 / 牛仔骨',y:2,p:68},
    {key:'c32_plate',name:'腹肉',y:2.5,p:66},
    {key:'c32_short_plate',name:'肥牛',y:1.5,p:70},
    {key:'c32_silverside',name:'米龙',y:2,p:74},
    {key:'c32_silverside_tip',name:'尾龙扒',y:1,p:66},
    {key:'c32_knuckle',name:'牛霖',y:1.7,p:80},
    {key:'c32_knuckle_edge',name:'牛霖边',y:0.8,p:64},
    {key:'c32_topside',name:'子盖',y:2,p:66},
    {key:'c32_topside_edge',name:'银条 / 子盖边',y:1,p:58},
    {key:'c32_foreshank',name:'前腱',y:2,p:76},
    {key:'c32_hindshank',name:'后腱',y:2,p:80},
    {key:'c32_tail_trim',name:'尾碎',y:1.2,p:40},
    {key:'c32_trim',name:'修整肉',y:0.8,p:36}
  ]
};
const CUT_MODE_LABELS={blend:'三档综合',cut16:'16 分体',cut32:'32 分体'};
function cutYieldKey(item){return item.key+'_y';}
function cutPriceKey(item){return item.key+'_p';}
