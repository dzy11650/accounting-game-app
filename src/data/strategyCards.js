/**
 * 经营策略卡（roguelike 季度 Draft 牌池）
 *
 * 设计原则：
 * - 13 张牌 = 3 乘区（量/价/周转）× 4 张 + 1 张 keystone
 * - 普通/稀有牌只改业务参数，报表仍由真实凭证过账产生
 * - keystone 属于「模型简化区」，必须在牌面明确标注，并写清现实会计准则
 */
export const ZONES = {
  volume: { id: 'volume', name: '📦 量·订单量', desc: '放大每月可承接的订单规模与成交金额' },
  price: { id: 'price', name: '💎 价·客单价', desc: '提升成交价与毛利率，但需承担退货与营销成本' },
  turnover: { id: 'turnover', name: '🔄 周转·效率', desc: '增加可接订单张数并缩短赊销回款账期' },
}

export const STRATEGY_CARD_POOL = [
  // ===== 📦 量·订单量（4 张）=====
  {
    id: 'localAds', name: '社区地推', emoji: '📣', zone: 'volume', rarity: 'common',
    effect: { kind: 'add', value: 0.15 },
    desc: '订单规模 +15%（同区加算）。',
    learn: '营销投入费用化进「管理费用-营销」，换取订单量增长；收入增加时，存货与主营业务成本也同步结转。',
  },
  {
    id: 'chainChannel', name: '连锁渠道', emoji: '🏬', zone: 'volume', rarity: 'common',
    effect: { kind: 'add', value: 0.18 },
    desc: '订单规模 +18%（同区加算）。',
    learn: '渠道铺货带来销量，但赊销比例上升会形成「应收账款」；收入确认与现金回款是两件事。',
  },
  {
    id: 'viralHit', name: '爆款裂变', emoji: '🔥', zone: 'volume', rarity: 'rare',
    effect: { kind: 'mult', value: 1.40 },
    desc: '订单量 ×1.40（与其余乘区相乘，形成规模复利）。',
    learn: '规模效应摊薄单位固定成本，但销量增长要有对应的采购、存货与成本结转，资产负债表才会平衡。',
  },
  {
    id: 'franchise', name: '加盟扩张', emoji: '🌐', zone: 'volume', rarity: 'common',
    effect: { kind: 'add', value: 0.20 },
    desc: '订单规模 +20%（同区加算）。',
    learn: '加盟分销扩大收入基数；若采用赊销，需同步关注应收账款周转率与坏账风险。',
  },

  // ===== 💎 价·客单价（4 张）=====
  {
    id: 'brandBuild', name: '品牌升级', emoji: '🏷️', zone: 'price', rarity: 'common',
    effect: { kind: 'add', value: 0.12 },
    desc: '客单价与毛利率 +12%（同区加算）。',
    learn: '品牌溢价体现为更高毛利率；持续品牌建设支出费用化，不能确认为自创商誉资产。',
  },
  {
    id: 'premiumPack', name: '高端包装', emoji: '🎁', zone: 'price', rarity: 'common',
    effect: { kind: 'add', value: 0.15 },
    desc: '客单价与毛利率 +15%（同区加算）。',
    learn: '包装物随商品销售结转「主营业务成本」；提价提升毛利，但包装与售后成本也会吃掉部分毛利。',
  },
  {
    id: 'pricingMoat', name: '定价护城河', emoji: '💠', zone: 'price', rarity: 'rare',
    effect: { kind: 'mult', value: 1.35 },
    desc: '成交价 ×1.35（与其余乘区相乘）。',
    learn: '定价权提高单位毛利，但高价可能带来退货与促销费用；毛利率 =（收入-成本）/收入。',
  },
  {
    id: 'valueAdded', name: '增值服务', emoji: '🛠️', zone: 'price', rarity: 'common',
    effect: { kind: 'add', value: 0.14 },
    desc: '客单价与毛利率 +14%（同区加算）。',
    learn: '随主商品一并提供的增值服务与商品一起确认主营业务收入，需按履约义务配比对应成本。',
  },

  // ===== 🔄 周转·效率（4 张）=====
  {
    id: 'fastCheckout', name: '快速结算', emoji: '⚡', zone: 'turnover', rarity: 'common',
    effect: { kind: 'add', value: 0.12 },
    desc: '周转效率 +12%（同区加算），可接更多订单、缩短账期。',
    learn: '现销比例提升使「银行存款」更快回笼；应收账款周转天数下降，现金循环周期缩短。',
  },
  {
    id: 'inventoryLean', name: '精益库存', emoji: '📊', zone: 'turnover', rarity: 'common',
    effect: { kind: 'add', value: 0.15 },
    desc: '周转效率 +15%（同区加算），可接更多订单、缩短账期。',
    learn: '存货周转加快降低仓储与跌价风险；存货发出按成本结转进「主营业务成本」。',
  },
  {
    id: 'zeroInventory', name: '零库存周转', emoji: '♻️', zone: 'turnover', rarity: 'rare',
    effect: { kind: 'mult', value: 1.35 },
    desc: '周转效率 ×1.35（与其余乘区相乘）。',
    learn: '以销定采减少存货占用资金，但供应链中断时可能缺货；存货与应付账款、现金循环互相牵动。',
  },
  {
    id: 'creditControl', name: '信用管理', emoji: '🛡️', zone: 'turnover', rarity: 'common',
    effect: { kind: 'add', value: 0.14 },
    desc: '周转效率 +14%（同区加算），可接更多订单、缩短账期。',
    learn: '收紧信用政策减少「应收账款」与坏账损失，但可能牺牲部分赊销订单。',
  },

  // ===== 🌟 核心牌（keystone，全局限 1 张）=====
  {
    id: 'flywheel', name: '增长飞轮', emoji: '🌀', zone: 'volume', rarity: 'keystone',
    effect: { kind: 'keystone', value: 1.35 },
    desc: '若上月营收环比增长 ≥10%，飞轮层数 +1（上限 5），三大乘区本月再 ×1.35^(1+层数)。',
    learn: '规模增长会带来边际成本摊薄与现金再投入，但现实中需要持续营销、产能与营运资金支持。',
    simplificationNote: '【模型简化】本牌把「增长」直接折算为三乘区复利倍率并逐季累积；现实中流量与热度不能确认为资产，高增长还需投入营销/产能、承担存货应收与竞争压力，不代表会计准则。',
  },
]

export function getStrategyCard(id) {
  return STRATEGY_CARD_POOL.find((c) => c.id === id) || null
}
