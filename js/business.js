/* ============================================================
   PS游戏机租赁平台 — 管理端业务模块（高保真）
   基于 plan_ps_rental.md 阶段六「管理与运营后台」：
   商家端 9 模块 + 平台端 7 模块，全部以 mock 数据打通流程
   依赖 app.js 暴露的 window.RY
   ============================================================ */
(function () {
  'use strict';
  const RY = window.RY;
  const { el, $, $$, toast, openModal, registerView, MENUS, fmtDate } = RY;

  /* ---------- mock 数据 ---------- */
  const K = {
    spu: 'ps_spu', sku: 'ps_sku', inst: 'ps_inst', order: 'ps_order',
    skuAttr: 'ps_sku_attr', skuVal: 'ps_sku_val',
    merchant: 'ps_merchant', coupon: 'ps_coupon',
    settle: 'ps_settle', ticket: 'ps_ticket', finance: 'ps_finance',     config: 'ps_config',
    onboard: 'ps_onboard',
    user: 'ps_user', address: 'ps_address',
  };
  const seed = (k, d) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(d)); return JSON.parse(localStorage.getItem(k)); };
  const save = (k, d) => localStorage.setItem(k, JSON.stringify(d));
  const gid = (k) => { const a = JSON.parse(localStorage.getItem(k)) || []; return Math.max(0, ...a.map((x) => x.id)) + 1; };

  /* ---------- SKU 属性表工具 ---------- */
  const getSkuAttrs = () => JSON.parse(localStorage.getItem(K.skuAttr));
  const getSkuVals = () => JSON.parse(localStorage.getItem(K.skuVal));
  const getValsOf = (attrId) => getSkuVals().filter((v) => v.attrId === attrId).sort((a, b) => a.sort - b.sort);
  const attrName = (attrId) => ((getSkuAttrs().find((a) => a.id === attrId) || {}).name) || '';
  // 按属性 sort 顺序把 SKU.attrs 拼成文本，如「标配·95新·30天租」
  function skuAttrText(sku) {
    if (!sku || !sku.attrs) return '';
    const attrs = getSkuAttrs();
    return sku.attrs.slice().sort((a, b) => (attrs.find((x) => x.id === a.attrId) || {}).sort - (attrs.find((x) => x.id === b.attrId) || {}).sort).map((a) => a.value).join('·');
  }
  // 按「每个属性一个值」的选中映射查找匹配的 SKU
  function findSkuBySel(spuId, selMap) {
    return JSON.parse(localStorage.getItem(K.sku)).find((s) => s.spuId === spuId && (s.attrs || []).every((a) => selMap[a.attrId] === a.valueId));
  }
  // 信用分影响押金率（BE-2.1 实时算价「信用分×押金比例动态计算」/ BE-4.10 信用分影响规则应用「押金率」）
  // 按 userName 查信用等级 → 取该等级押金率 → 实际押金；rate=0 即免押
  // 信用免押：依赖支付宝芝麻信用分（BE-1.4 授权同步分数快照），平台不自维护信用分。
  // 达到免押阈值即免押（纯信用免押，不冻结）；未达阈值则按全额押金/预授权冻结处理（BE-2.1）。
  function calcDeposit(userName, baseDeposit) {
    const cfg = (JSON.parse(localStorage.getItem(K.config)).credit) || {};
    const threshold = (cfg.threshold != null) ? cfg.threshold : 650;
    const u = (JSON.parse(localStorage.getItem(K.user)) || []).find((x) => x.userName === userName);
    const score = u && u.zhimaScore != null ? u.zhimaScore : 0;
    const authorized = u ? !!u.authorized : false;
    const free = authorized && score >= threshold;
    const rate = free ? 0 : 1;
    const actual = Math.round((baseDeposit || 0) * rate);
    return { score, threshold, authorized, free, rate, actual };
  }

  /* 日租金模型（BIZ_VER=11）：价格完全由商户在 SKU（属性组合）上设定，平台不维护任何租期折扣/档位结构。
     每个 SKU 仅有一个基础日租金 price（元/天），C 端选租期(天数)仅作为租赁时长，总价 = price × 天数；
     若商户希望不同租期不同价，自行用 SKU 属性(如再加一个「租期」属性维度)拆出多个 SKU 组合即可。 */
  const RENT_OPTS = [7, 30, 90, 180, 365];
  // 某 SKU 的每日单价 = 该 SKU 自身设定的基础日租金（与租期天数无关，平台不做任何折算）
  function skuDayRate(sku, days) {
    return sku ? (sku.price || 0) : 0;
  }
  // SPU 起租价 = 其下所有 SKU 基础日租的最小值
  function spuBasePrice(spuId) {
    const list = JSON.parse(localStorage.getItem(K.sku)).filter((x) => x.spuId === spuId);
    if (!list.length) return null;
    return Math.min(...list.map((s) => s.price || 0));
  }

  /* 数据版本：schema 变化时递增，自动清掉旧业务数据重灌，避免 stale localStorage 造成交互失效 */
  const BIZ_VER = 11;
  if (localStorage.getItem('ps_biz_ver') !== String(BIZ_VER)) {
    Object.values(K).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('ps_biz_ver', String(BIZ_VER));
  }

  const spus = seed(K.spu, [
    { id: 1, name: 'PlayStation 5 光驱版', category: '主机', brand: 'Sony', model: 'CFI-1216A', deposit: 2000, audit: '已通过', stock: 12, attrIds: [1, 3], desc: '次世代主机，支持 4K 蓝光光驱' },
    { id: 2, name: 'PlayStation 5 数字版', category: '主机', brand: 'Sony', model: 'CFI-1216B', deposit: 1800, audit: '已通过', stock: 8, attrIds: [1, 3], desc: '无光驱纯数字版' },
    { id: 3, name: 'PlayStation 4 Pro', category: '主机', brand: 'Sony', model: 'CUH-7216', deposit: 1200, audit: '审核中', stock: 20, attrIds: [1, 3], desc: '经典上世代主机' },
    { id: 4, name: 'PS5 手柄 DualSense', category: '配件', brand: 'Sony', model: 'CFI-ZCT1W', deposit: 300, audit: '已通过', stock: 40, attrIds: [4], desc: '自适应扳机无线手柄' },
  ]);
  // 属性定义表 sku_attribute（全局属性维度）；租期不再作为 SKU 属性，改为下单时自由选天数
  const skuAttrs = seed(K.skuAttr, [
    { id: 1, name: '套餐', sort: 1 },
    { id: 3, name: '成色', sort: 3 },
    { id: 4, name: '颜色', sort: 4 },
  ]);
  // 属性值表 sku_attribute_value
  const skuVals = seed(K.skuVal, [
    { id: 1, attrId: 1, value: '标配', sort: 1 },
    { id: 2, attrId: 1, value: '豪华', sort: 2 },
    { id: 5, attrId: 3, value: '95新', sort: 1 },
    { id: 6, attrId: 3, value: '99新', sort: 2 },
    { id: 7, attrId: 4, value: '无色', sort: 1 },
    { id: 8, attrId: 4, value: '黑色', sort: 2 },
  ]);
  // SKU = 各属性选一个值（套餐×成色等）；price 为该「属性组合」自身的基础日租金（元/天），由商户自定，平台不做任何折算
  const skus = seed(K.sku, [
    { id: 1, spuId: 1, spuName: 'PlayStation 5 光驱版', attrs: [{ attrId: 1, attrName: '套餐', valueId: 1, value: '标配' }, { attrId: 3, attrName: '成色', valueId: 5, value: '95新' }], price: 30, deposit: 2000 },
    { id: 2, spuId: 1, spuName: 'PlayStation 5 光驱版', attrs: [{ attrId: 1, attrName: '套餐', valueId: 1, value: '标配' }, { attrId: 3, attrName: '成色', valueId: 6, value: '99新' }], price: 32, deposit: 2000 },
    { id: 3, spuId: 4, spuName: 'PS5 手柄 DualSense', attrs: [{ attrId: 4, attrName: '颜色', valueId: 7, value: '无色' }], price: 6, deposit: 300 },
  ]);
  const insts = seed(K.inst, [
    { id: 1, sn: 'SN-PS5-0001', spuName: 'PlayStation 5 光驱版', status: '空闲', inbound: '2026-06-01', psn: 'player01@psn' },
    { id: 2, sn: 'SN-PS5-0002', spuName: 'PlayStation 5 光驱版', status: '租赁中', inbound: '2026-06-01', psn: 'player02@psn' },
    { id: 3, sn: 'SN-PS5-0003', spuName: 'PlayStation 5 数字版', status: '维修中', inbound: '2026-06-02', psn: '' },
    { id: 4, sn: 'SN-PS4-0101', spuName: 'PlayStation 4 Pro', status: '空闲', inbound: '2026-05-20', psn: 'player04@psn' },
    { id: 5, sn: 'SN-DS-1001', spuName: 'PS5 手柄 DualSense', status: '空闲', inbound: '2026-06-10', psn: '' },
  ]);
  const orders = seed(K.order, [
    { id: 1, orderNo: 'PS202607290001', userName: '王先生', spuName: 'PlayStation 5 光驱版', sku: '标配·95新·30天租', rentDays: 30, startDate: '2026-07-20', endDate: '2026-08-19', status: '租赁中', amount: 750, deposit: 2000, createTime: '2026-07-15 10:22' },
    { id: 2, orderNo: 'PS202607290002', userName: '李女士', spuName: 'PS5 手柄 DualSense', sku: '无色·95新', rentDays: 15, startDate: '2026-07-25', endDate: '2026-08-09', status: '待发货', amount: 75, deposit: 300, createTime: '2026-07-22 14:10' },
    { id: 3, orderNo: 'PS202607290003', userName: '张先生', spuName: 'PlayStation 5 数字版', sku: '标配·99新·90天租', rentDays: 90, startDate: '2026-07-18', endDate: '2026-10-16', status: '待归还', amount: 1980, deposit: 1800, createTime: '2026-07-10 09:05' },
    { id: 4, orderNo: 'PS202607290004', userName: '赵女士', spuName: 'PlayStation 4 Pro', sku: '标配·95新', rentDays: 30, startDate: '2026-07-28', endDate: '2026-08-27', status: '待支付', amount: 450, deposit: 1200, createTime: '2026-07-28 20:30' },
    { id: 5, orderNo: 'PS202607290005', userName: '陈先生', spuName: 'PlayStation 5 光驱版', sku: '标配·95新·30天租', rentDays: 30, startDate: '2026-07-01', endDate: '2026-07-31', status: '待归还', amount: 750, deposit: 2000, createTime: '2026-06-25 11:00' },
    { id: 6, orderNo: 'PS202607290006', userName: '刘女士', spuName: 'PS5 手柄 DualSense', sku: '无色·95新', rentDays: 7, startDate: '2026-07-26', endDate: '2026-08-02', status: '已取消', amount: 35, deposit: 300, createTime: '2026-07-26 08:15' },
  ]);
  seed(K.merchant, [
    { id: 1, name: '极客租玩旗舰店', contact: '周经理', phone: '13900001111', status: '待审核', createTime: '2026-07-20 10:00' },
    { id: 2, name: '乐玩游戏租借', contact: '吴店长', phone: '13800002222', status: '已通过', createTime: '2026-07-10 15:30' },
    { id: 3, name: '次元租赁屋', contact: '郑老板', phone: '13700003333', status: '已驳回', createTime: '2026-07-18 09:40' },
  ]);
  seed(K.coupon, [
    { id: 1, name: '新客立减20', type: '满减', amount: 20, threshold: 100, total: 500, used: 320, validFrom: '2026-07-01', validTo: '2026-08-31', status: '进行中' },
    { id: 2, name: '长租9折', type: '折扣', amount: 9, threshold: 0, total: 200, used: 60, validFrom: '2026-07-01', validTo: '2026-12-31', status: '进行中' },
  ]);
  // 注意：信用分依赖支付宝芝麻信用（BE-1.4 授权同步分数快照），平台不自维护。
  // 分数快照随用户存储于 ps_user（zhimaScore / authorized / zhimaSyncTime），不再单独建表。
  // C 端小程序用户（支付宝小程序注册用户，平台端运营管理）。
  // 信用分来自芝麻信用授权同步快照：zhimaScore（分数）/ authorized（是否授权）/ zhimaSyncTime（同步时间）
  seed(K.user, [
    { id: 1, userName: '王先生', nickname: '老王玩主机', phone: '13800001001', regTime: '2026-03-12 09:30', status: '正常', defaultAddrId: 1, zhimaScore: 780, authorized: true, zhimaSyncTime: '2026-07-20 09:30' },
    { id: 2, userName: '李女士', nickname: '莉莉', phone: '13800001002', regTime: '2026-04-02 14:10', status: '正常', defaultAddrId: 3, zhimaScore: 620, authorized: true, zhimaSyncTime: '2026-07-22 14:10' },
    { id: 3, userName: '张先生', nickname: '租机达人', phone: '13800001003', regTime: '2026-02-20 11:00', status: '正常', defaultAddrId: 5, zhimaScore: 480, authorized: true, zhimaSyncTime: '2026-07-18 11:00' },
    { id: 4, userName: '赵女士', nickname: '小赵', phone: '13800001004', regTime: '2026-05-18 16:45', status: '受限', defaultAddrId: 7, zhimaScore: 350, authorized: true, zhimaSyncTime: '2026-05-18 16:45' },
    { id: 5, userName: '陈先生', nickname: '大陈', phone: '13800001005', regTime: '2026-06-01 08:20', status: '正常', defaultAddrId: 9, zhimaScore: 705, authorized: true, zhimaSyncTime: '2026-06-01 08:20' },
    { id: 6, userName: '刘女士', nickname: '刘刘', phone: '13800001006', regTime: '2026-06-15 19:05', status: '已注销', defaultAddrId: 11, zhimaScore: null, authorized: false, zhimaSyncTime: '' },
  ]);
  // 收货地址（BE-1.6 user_address）：归属 C 端用户，平台端可管理
  seed(K.address, [
    { id: 1, userId: 1, userName: '王先生', name: '王建国', phone: '13800001001', province: '上海市', city: '上海市', district: '浦东新区', detail: '张江路 88 弄 12 号 1601 室', isDefault: true },
    { id: 2, userId: 1, userName: '王先生', name: '王建国', phone: '13800001001', province: '江苏省', city: '苏州市', district: '工业园区', detail: '星湖街 200 号 5 栋 302', isDefault: false },
    { id: 3, userId: 2, userName: '李女士', name: '李娜', phone: '13800001002', province: '北京市', city: '北京市', district: '朝阳区', detail: '建国路 99 号 SOHO 现代城 B 座 2208', isDefault: true },
    { id: 5, userId: 3, userName: '张先生', name: '张伟', phone: '13800001003', province: '广东省', city: '深圳市', district: '南山区', detail: '科技园南区 科苑路 15 号 3 单元', isDefault: true },
    { id: 7, userId: 4, userName: '赵女士', name: '赵敏', phone: '13800001004', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文三路 478 号 华星时代广场 901', isDefault: true },
    { id: 9, userId: 5, userName: '陈先生', name: '陈强', phone: '13800001005', province: '四川省', city: '成都市', district: '高新区', detail: '天府大道 966 号 天府软件园 C 区 7 栋', isDefault: true },
    { id: 11, userId: 6, userName: '刘女士', name: '刘洋', phone: '13800001006', province: '湖北省', city: '武汉市', district: '洪山区', detail: '光谷大道 77 号 光谷世达广场 1802', isDefault: true },
  ]);
  seed(K.settle, [
    { id: 1, merchant: '乐玩游戏租借', period: '2026-W29', orderCount: 18, amount: 4320, commission: 432, payable: 3888, status: '待审核' },
    { id: 2, merchant: '极客租玩旗舰店', period: '2026-W29', orderCount: 25, amount: 6250, commission: 625, payable: 5625, status: '已打款' },
  ]);
  seed(K.ticket, [
    { id: 1, orderNo: 'PS202607290003', type: '设备故障', status: '处理中', desc: '开机黑屏', createTime: '2026-07-26 12:00' },
    { id: 2, orderNo: 'PS202607290005', type: '咨询', status: '待处理', desc: '如何换游戏', createTime: '2026-07-27 18:20' },
  ]);
  seed(K.finance, [
    { id: 1, type: '收入', merchant: '乐玩游戏租借', amount: 4320, balance: 3888, time: '2026-07-21 10:00' },
    { id: 2, type: '退款', merchant: '乐玩游戏租借', amount: -300, balance: 3588, time: '2026-07-22 14:00' },
    { id: 3, type: '提现', merchant: '乐玩游戏租借', amount: -2000, balance: 1588, time: '2026-07-23 09:30' },
  ]);
  seed(K.config, {
    device: { maxRentDays: 365, depositMode: '预授权冻结', overdueRate: 2 },
    order: { autoCloseMin: 30, autoConfirmDay: 7 },
    payment: { alipay: '开启', wechat: '开启' },
    credit: { threshold: 650, freeMode: '纯信用免押', unpaidMode: '预授权冻结', authHint: '用户需在支付宝内授权芝麻信用，平台同步分数快照用于免押判定（不自维护信用分）' },
    settle: { cycle: '每周一', commissionRate: 10 },
  });
  seed(K.onboard, { status: 'none' }); // 商家入驻状态：none/待审核/已驳回/已通过

  /* ---------- 通用工具 ---------- */
  const orderStatusTag = (s) => {
    const m = { '待支付': 'tag-gray', '已支付': 'tag-blue', '待发货': 'tag-blue', '租赁中': 'tag-green', '待归还': 'tag-gray', '归还中': 'tag-blue', '已完成': 'tag-green', '已取消': 'tag-red' };
    return `<span class="tag ${m[s] || 'tag-gray'}">${s}</span>`;
  };
  const tag = (s, cls) => `<span class="tag ${cls}">${s}</span>`;
  function tableCard(headers, rowsHtml, footerHtml) {
    const t = el(`<div class="card"><table class="table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="empty">暂无数据</td></tr>`}</tbody></table>${footerHtml || ''}</div>`);
    return t;
  }
  function barSVG(data, labels) {
    const W = 560, H = 240, pad = 30, max = Math.max(...data, 1) * 1.1;
    const bw = (W - pad * 2) / data.length; let s = '';
    data.forEach((d, i) => { const h = (d / max) * (H - pad * 2); const x = pad + i * bw + bw * 0.2; const y = H - pad - h;
      s += `<rect x="${x}" y="${y}" width="${bw * 0.6}" height="${h}" rx="3" fill="#1ab394"><title>${labels[i]}: ${d}</title></rect>`;
      s += `<text x="${x + bw * 0.3}" y="${y - 6}" font-size="11" fill="#666" text-anchor="middle">${d}</text>`;
      s += `<text x="${x + bw * 0.3}" y="${H - pad + 16}" font-size="11" fill="#888" text-anchor="middle">${labels[i]}</text>`; });
    return el(`<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:240px">${s}<line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#eee"/><line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" stroke="#eee"/></svg>`);
  }
  function pieSVG(data) {
    const total = data.reduce((a, d) => a + d.v, 0), R = 70, cx = 90, cy = 90; let ang = -Math.PI / 2, s = '';
    data.forEach((d) => { const a2 = ang + (d.v / total) * Math.PI * 2; const x1 = cx + R * Math.cos(ang), y1 = cy + R * Math.sin(ang), x2 = cx + R * Math.cos(a2), y2 = cy + R * Math.sin(a2); const lg = d.v / total > 0.5 ? 1 : 0;
      s += `<path d="M${cx} ${cy} L${x1} ${y1} A${R} ${R} 0 ${lg} 1 ${x2} ${y2} Z" fill="${d.c}"><title>${d.n}: ${d.v}</title></path>`; ang = a2; });
    let lg = ''; data.forEach((d) => lg += `<div style="display:flex;align-items:center;gap:6px;margin:5px 0;font-size:13px"><span style="width:10px;height:10px;border-radius:2px;background:${d.c}"></span>${d.n} ${d.v}</div>`);
    return el(`<div style="display:flex;align-items:center;gap:20px"><svg viewBox="0 0 180 180" style="width:150px;height:150px">${s}</svg><div>${lg}</div></div>`);
  }

  /* ============================================================
     商家端 · 工作台
     ============================================================ */
  registerView('/biz/merchant/dashboard', '商家工作台', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">商家工作台</div><div class="btn btn-primary">📊 数据概览</div></div>`));
    const o = JSON.parse(localStorage.getItem(K.order));
    const stats = [
      { num: o.length, label: '当前订单', icon: '📦', bg: '#1ab394' },
      { num: o.filter((x) => x.status === '租赁中').length, label: '租赁中设备', icon: '🟢', bg: '#409eff' },
      { num: o.filter((x) => x.status === '待发货').length, label: '待发货', icon: '🚚', bg: '#e6a23c' },
      { num: '¥' + o.reduce((a, x) => a + (x.status === '已取消' ? 0 : x.amount), 0), label: '在租金额', icon: '💰', bg: '#f56c6c' },
    ];
    const grid = el(`<div class="stat-grid"></div>`);
    stats.forEach((s) => grid.appendChild(el(`<div class="stat-card"><div class="stat-icon" style="background:${s.bg}">${s.icon}</div><div class="stat-meta"><div class="num">${s.num}</div><div class="label">${s.label}</div></div></div>`)));
    c.appendChild(grid);
    const row = el(`<div class="dash-row"></div>`);
    const b = el(`<div class="card"><div class="chart-title">近 7 日订单量</div></div>`); b.appendChild(barSVG([3, 5, 4, 6, 7, 5, 8], ['周一', '周二', '周三', '周四', '周五', '周六', '周日']));
    const p = el(`<div class="card"><div class="chart-title">设备状态分布</div></div>`);
    const inst = JSON.parse(localStorage.getItem(K.inst));
    const cnt = (st) => inst.filter((x) => x.status === st).length;
    p.appendChild(pieSVG([{ n: '空闲', v: cnt('空闲'), c: '#1ab394' }, { n: '租赁中', v: cnt('租赁中'), c: '#409eff' }, { n: '维修中', v: cnt('维修中'), c: '#e6a23c' }, { n: '已报废', v: cnt('已报废') || 0, c: '#f56c6c' }]));
    row.appendChild(b); row.appendChild(p); c.appendChild(row);
    const row2 = el(`<div class="dash-row"></div>`);
    const todo = el(`<div class="card"><div class="chart-title">待办事项</div></div>`);
    [['待发货订单', o.filter((x) => x.status === '待发货').length + ' 单'], ['待归还检查', o.filter((x) => x.status === '待归还').length + ' 单'], ['待处理工单', JSON.parse(localStorage.getItem(K.ticket)).filter((x) => x.status !== '已解决').length + ' 个']].forEach(([t, n]) => {
      todo.appendChild(el(`<div class="todo-item"><span class="switch on"></span><span>${t}</span><b style="margin-left:auto;color:#1ab394">${n}</b></div>`)); });
    const tl = el(`<div class="card"><div class="chart-title">最新动态</div><div class="timeline"></div></div>`);
    [['新订单 PS202607290002 待发货', '李女士'], ['设备 SN-PS5-0003 转入维修', '系统'], ['结算单 2026-W29 已生成', '财务']].forEach(([w, who]) => tl.querySelector('.timeline').appendChild(el(`<div class="tl-item"><b>${who}</b> ${w}<div class="tl-time">${fmtDate()}</div></div>`)));
    row2.appendChild(todo); row2.appendChild(tl); c.appendChild(row2);
  });

  /* ============================================================
     商家端 · 设备管理（SPU → SKU → 实例 联动 + 商品示例）
     ============================================================ */
  let devTab = 'spu';
  registerView('/biz/device', '设备管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">设备管理</div>
      <div>${devTab === 'sku' ? '<button class="btn btn-primary" id="dev-add">＋ 新增SKU</button>' : '<button class="btn btn-primary" id="dev-add">＋ 新增</button>'}</div></div>`));
    const tabs = el(`<div class="card" style="padding-bottom:14px">
      <div style="display:flex;gap:8px">
        <button class="btn ${devTab === 'spu' ? 'btn-primary' : ''}" data-t="spu">商品 SPU</button>
        <button class="btn ${devTab === 'sku' ? 'btn-primary' : ''}" data-t="sku">规格 SKU</button>
        <button class="btn ${devTab === 'inst' ? 'btn-primary' : ''}" data-t="inst">设备实例</button>
      </div>
      <div class="hint" style="color:#999;font-size:12px;margin:12px 0 0">SPU=商品（如「PlayStation 5 光驱版」），SKU=具体规格（如「99新·90天租」），设备实例=逐台实物（SN）。点击 SPU 行的「商品示例」可查看 C 端效果并管理其 SKU 与实例。</div>
      <div id="dev-body" style="margin-top:14px"></div></div>`);
    c.appendChild(tabs);
    $$('[data-t]', tabs).forEach((b) => b.onclick = () => { devTab = b.dataset.t; RY.rerender(); });
    $('#dev-add', c).onclick = () => devTab === 'sku' ? openSkuForm(null, null) : openSpuForm(null);
    renderDevBody($('#dev-body', tabs));
  });

  function renderDevBody(root) {
    root.innerHTML = '';
    if (devTab === 'spu') {
      const spus = JSON.parse(localStorage.getItem(K.spu));
      const skuAll = JSON.parse(localStorage.getItem(K.sku));
      const instAll = JSON.parse(localStorage.getItem(K.inst));
      const rows = spus.map((s) => {
        const skuN = skuAll.filter((x) => x.spuId === s.id).length;
        const instN = instAll.filter((x) => x.spuName === s.name).length;
        return `<tr><td>${s.id}</td>
          <td><a style="color:#1ab394;cursor:pointer" data-view="${s.id}">${s.name}</a></td>
          <td>${s.category}</td><td>${s.brand}</td>
          <td>¥${s.deposit}</td>
          <td>SKU <b style="color:#1ab394">${skuN}</b> · 实例 <b style="color:#409eff">${instN}</b></td>
          <td>${tag(s.audit, s.audit === '已通过' ? 'tag-green' : 'tag-blue')}</td>
          <td class="op"><a style="color:#1ab394;cursor:pointer" data-view="${s.id}">商品示例</a><a data-e="${s.id}">编辑</a><a class="danger" data-d="${s.id}">删除</a></td></tr>`;
      }).join('');
      const t = tableCard(['ID', '商品名称', '分类', '品牌', '押金', '关联', '审核', '操作'], rows);
      root.appendChild(t);
      $$('[data-view]', t).forEach((a) => a.onclick = () => openSpuDetail(+a.dataset.view));
      $$('[data-e]', t).forEach((a) => a.onclick = () => openSpuForm(+a.dataset.e));
      $$('[data-d]', t).forEach((a) => a.onclick = () => { if (!confirm('确认删除该 SPU？其下 SKU 与实例将一并移除')) return; const l = JSON.parse(localStorage.getItem(K.spu)).filter((x) => x.id != a.dataset.d); save(K.spu, l); toast('删除成功'); RY.rerender(); });
    } else if (devTab === 'sku') {
      const spuMap = Object.fromEntries(JSON.parse(localStorage.getItem(K.spu)).map((s) => [s.id, s.name]));
      const rows = JSON.parse(localStorage.getItem(K.sku)).map((s) => `<tr><td>${s.id}</td><td>${spuMap[s.spuId] || s.spuName}</td><td>${skuAttrText(s)}</td><td>¥${s.price}/天起</td><td>¥${s.deposit}</td><td class="op"><a data-e="${s.id}">编辑</a><a class="danger" data-d="${s.id}">删除</a></td></tr>`).join('');
      root.appendChild(tableCard(['ID', '所属SPU', '规格属性', '起租价', '押金', '操作'], rows || `<tr><td colspan="6" class="empty">暂无 SKU，请先在 SPU 下「商品示例」中新增</td></tr>`));
      $$('[data-e]', root).forEach((a) => a.onclick = () => openSkuForm(+a.dataset.e, null));
      $$('[data-d]', root).forEach((a) => a.onclick = () => { if (!confirm('确认删除该 SKU？')) return; const l = JSON.parse(localStorage.getItem(K.sku)).filter((x) => x.id != a.dataset.d); save(K.sku, l); toast('删除成功'); RY.rerender(); });
    } else {
      const rows = JSON.parse(localStorage.getItem(K.inst)).map((s) => `<tr><td>${s.sn}</td><td>${s.spuName}</td><td>${tag(s.status, s.status === '空闲' ? 'tag-green' : s.status === '维修中' ? 'tag-blue' : 'tag-gray')}</td><td>${s.inbound}</td><td>${s.psn || '—'}</td><td class="op"><a data-v="${s.id}">查看</a><a data-m="${s.id}">${s.status === '维修中' ? '修复' : '维修'}</a></td></tr>`).join('');
      const t = tableCard(['设备SN', '商品', '状态', '入库日期', 'PSN账号', '操作'], rows);
      root.appendChild(t);
      $$('[data-v]', t).forEach((a) => a.onclick = () => openInstView(+a.dataset.v));
      $$('[data-m]', t).forEach((a) => a.onclick = () => { const l = JSON.parse(localStorage.getItem(K.inst)); const it = l.find((x) => x.id == a.dataset.m); it.status = it.status === '维修中' ? '空闲' : '维修中'; save(K.inst, l); toast(it.status === '维修中' ? '已转入维修' : '已修复，转空闲'); RY.rerender(); });
    }
  }

  function openSpuForm(id) {
    const isEdit = id != null; const spu = isEdit ? JSON.parse(localStorage.getItem(K.spu)).find((x) => x.id == id) : null;
    const body = el(`<div><div class="form-row"><div class="form-item"><label>商品名称 *</label><input id="s-name" value="${spu ? spu.name : ''}" placeholder="如：PlayStation 5 光驱版"></div>
      <div class="form-item"><label>分类</label><select id="s-cat"><option ${spu && spu.category === '主机' ? 'selected' : ''}>主机</option><option ${spu && spu.category === '配件' ? 'selected' : ''}>配件</option></select></div></div>
      <div class="form-row"><div class="form-item"><label>品牌</label><input id="s-brand" value="${spu ? spu.brand : 'Sony'}"></div>
      <div class="form-item"><label>型号</label><input id="s-model" value="${spu ? spu.model : ''}"></div></div>
      <div class="form-row"><div class="form-item"><label>押金(元)</label><input id="s-dep" type="number" value="${spu ? spu.deposit : 2000}"></div></div>
      <div class="form-item"><label>库存</label><input id="s-stock" type="number" value="${spu ? spu.stock : 10}"></div>
      <div class="form-item" style="margin-top:12px"><label>商品图片（示例）</label><div class="upload-box">📷 上传主图（演示）</div></div>
      <div class="form-item" style="margin-top:12px"><label>商品描述</label><textarea id="s-desc" rows="2" placeholder="一句话卖点，将展示在「商品示例」">${spu ? (spu.desc || '') : ''}</textarea></div></div>`);
    openModal({ title: isEdit ? '编辑 SPU' : '新增 SPU', width: 600, body, onOk: (close) => {
      const name = $('#s-name', body).value.trim(); if (!name) { toast('请填写商品名称', 'error'); return; }
      const l = JSON.parse(localStorage.getItem(K.spu));
      const data = { name, category: $('#s-cat', body).value, brand: $('#s-brand', body).value, model: $('#s-model', body).value, deposit: +$('#s-dep', body).value, stock: +$('#s-stock', body).value, desc: $('#s-desc', body).value };
      if (isEdit) Object.assign(l.find((x) => x.id == id), data);
      else l.push({ id: gid(K.spu), audit: '审核中', attrIds: [], ...data });
      save(K.spu, l); close(); toast(isEdit ? '更新成功' : '新增成功，待平台审核'); RY.rerender();
    } });
  }

  function openSkuForm(id, presetSpuId, after) {
    const isEdit = id != null; const sku = isEdit ? JSON.parse(localStorage.getItem(K.sku)).find((x) => x.id == id) : null;
    const spus = JSON.parse(localStorage.getItem(K.spu));
    const selId = presetSpuId || (sku ? sku.spuId : (spus[0] && spus[0].id));
    const body = el(`<div>
      <div class="form-item"><label>所属 SPU *</label><select id="k-spu">${spus.map((s) => `<option value="${s.id}" ${s.id == selId ? 'selected' : ''}>${s.name}</option>`).join('')}</select></div>
      <div class="sub-title" style="margin:6px 0 4px">规格属性 <span style="color:#999;font-weight:400;font-size:12px">（按 SPU 绑定的属性动态生成，数据来自 sku_attribute / sku_attribute_value 两张表）</span></div>
      <div id="k-attrs"></div>
      <div class="form-item" style="margin-top:10px"><label>起租价(元/天) *</label><input id="k-price" type="number" value="${sku ? sku.price : 30}"><span class="hint" style="color:#999;font-size:12px">该「属性组合」自身的日租金，由商户自定；平台不做任何租期折算</span></div>
      <div class="form-item" style="margin-top:12px"><label>押金(元)</label><input id="k-dep" type="number" value="${sku ? sku.deposit : 2000}"></div>`);

    function renderAttrs(spuId) {
      const spu = spus.find((s) => s.id == spuId);
      const attrIds = (spu && spu.attrIds) || [];
      const host = $('#k-attrs', body);
      if (!attrIds.length) { host.innerHTML = '<div class="empty" style="padding:10px">该 SPU 尚未绑定任何属性，请先在「商品示例 → 属性管理」中绑定</div>'; return; }
      host.innerHTML = attrIds.map((aid) => {
        const a = getSkuAttrs().find((x) => x.id === aid);
        const vals = getValsOf(aid);
        const preset = (sku && sku.attrs || []).find((x) => x.attrId === aid);
        return `<div class="form-item"><label>${a ? a.name : '属性' + aid} *</label><select class="k-av" data-attr="${aid}">${vals.map((v) => `<option value="${v.id}" ${preset && preset.valueId == v.id ? 'selected' : ''}>${v.value}</option>`).join('')}</select></div>`;
      }).join('');
    }
    $('#k-spu', body).onchange = () => renderAttrs(+$('#k-spu', body).value);
    renderAttrs(selId);

    openModal({ title: isEdit ? '编辑 SKU' : '新增 SKU', width: 600, body, onOk: (close) => {
      const spuId = +$('#k-spu', body).value;
      const spuName = (spus.find((s) => s.id == spuId) || {}).name;
      const avEls = $$('.k-av', body);
      if (!avEls.length) { toast('该 SPU 无可选属性，请先配置', 'error'); return; }
      const attrs = avEls.map((sel) => {
        const aid = +sel.dataset.attr; const vid = +sel.value;
        const v = getSkuVals().find((x) => x.id === vid) || {};
        return { attrId: aid, attrName: attrName(aid), valueId: vid, value: v.value };
      });
      const l = JSON.parse(localStorage.getItem(K.sku));
      const data = { spuId, spuName, attrs, price: +$('#k-price', body).value || 0, deposit: +$('#k-dep', body).value };
      if (isEdit) Object.assign(l.find((x) => x.id == id), data);
      else l.push({ id: gid(K.sku), ...data });
      save(K.sku, l); close(); toast(isEdit ? 'SKU 已更新' : 'SKU 已新增'); if (after) after(); else RY.rerender();
    } });
  }

  function openInstView(id) {
    const i = JSON.parse(localStorage.getItem(K.inst)).find((x) => x.id == id);
    const body = el(`<div><div class="form-row"><div class="form-item"><label>设备 SN</label><input value="${i.sn}" disabled></div><div class="form-item"><label>商品</label><input value="${i.spuName}" disabled></div></div>
      <div class="form-row"><div class="form-item"><label>状态</label><input value="${i.status}" disabled></div><div class="form-item"><label>入库日期</label><input value="${i.inbound}" disabled></div></div>
      <div class="form-item"><label>PSN 账号</label><input value="${i.psn || '—'}" disabled></div></div>`);
    openModal({ title: '设备实例详情', width: 520, body });
  }

  function openInstForm(spuId, spuName, after) {
    const body = el(`<div><div class="form-item"><label>设备 SN *</label><input id="i-sn" placeholder="如：SN-PS5-0012"></div>
      <div class="form-item"><label>所属商品</label><input value="${spuName}" disabled></div>
      <div class="form-row"><div class="form-item"><label>入库日期</label><input id="i-in" value="${fmtDate()}" type="date"></div>
      <div class="form-item"><label>初始状态</label><select id="i-st"><option>空闲</option><option>租赁中</option><option>维修中</option></select></div></div>
      <div class="form-item"><label>PSN 账号</label><input id="i-psn" placeholder="选填，如 player@psn"></div></div>`);
    openModal({ title: '新增设备实例', width: 520, body, onOk: (close) => {
      const sn = $('#i-sn', body).value.trim(); if (!sn) { toast('请填写设备 SN', 'error'); return; }
      const l = JSON.parse(localStorage.getItem(K.inst));
      l.push({ id: gid(K.inst), sn, spuName, status: $('#i-st', body).value, inbound: $('#i-in', body).value, psn: $('#i-psn', body).value });
      save(K.inst, l); close(); toast('设备实例已入库'); if (after) after();
    } });
  }

  /* 商品示例：SPU 详情抽屉
     左 = C 端预览卡（按属性「套餐×成色」选规格匹配 SKU，再选租期按阶梯价实时算价）
     右 = 子页（SKU 规格 / 设备实例 / 属性管理） */
  function openSpuDetail(id) {
    const spu = JSON.parse(localStorage.getItem(K.spu)).find((x) => x.id == id);
    const body = el(`<div class="spu-detail">
      <div class="prod-preview">
        <div class="prod-img">🎮</div>
        <div class="prod-title">${spu.name}</div>
        <div class="prod-tags">${tag(spu.category, 'tag-blue')} ${tag(spu.audit === '已通过' ? '在售' : '待审核', 'tag-gray')}</div>
        ${spu.desc ? `<div class="prod-desc">${spu.desc}</div>` : ''}
        <div class="prod-price" id="pp-price"></div>
        <div class="prod-sku-label">选择规格与租期：</div>
        <div id="pp-attrs" class="prod-attrs"></div>
        <div class="prod-rent" id="pp-rent" style="margin-top:10px"></div>
        <div class="prod-note">↑ 商品示例（C 端视角）。规格选项由 SKU 属性表动态生成（套餐/成色），匹配到某「属性组合(SKU)」后取其基础日租金；租期仅是租赁时长（总价=日租×天数），价格完全由商户在 SKU 上设定，平台不做任何折算；「可租设备」为本 SPU 在库物理设备数。</div>
      </div>
      <div class="prod-meta">
        <div class="sub-tabs">
          <button class="st on" data-st="sku">SKU 规格</button>
          <button class="st" data-st="inst">设备实例</button>
          <button class="st" data-st="attr">属性管理</button>
        </div>
        <div id="meta-body" style="margin-top:12px"></div>
      </div>
    </div>`);
    openModal({ title: `商品示例 · ${spu.name}`, width: 880, body });

    /* ---- C 端预览：属性三级联动 ---- */
    function renderPreview() {
      const sp = JSON.parse(localStorage.getItem(K.spu)).find((x) => x.id === id);
      const attrIds = sp.attrIds || [];
      const host = $('#pp-attrs', body);
      if (!attrIds.length) { host.innerHTML = '<div class="empty" style="padding:12px">该商品尚未绑定 SKU 属性，请到「属性管理」中添加</div>'; $('#pp-price', body).innerHTML = '—'; return; }
      const sel = { days: 30 };
      host.innerHTML = attrIds.map((aid) => {
        const a = getSkuAttrs().find((x) => x.id === aid); const vals = getValsOf(aid);
        if (vals[0]) sel[aid] = vals[0].id;
        return `<div class="attr-row"><span class="attr-name">${a ? a.name : '属性' + aid}</span><div class="attr-vals">${vals.map((v) => `<button class="av-chip" data-attr="${aid}" data-vid="${v.id}">${v.value}</button>`).join('')}</div></div>`;
      }).join('');
      function renderRent() {
        const rh = $('#pp-rent', body);
        rh.innerHTML = `<div class="attr-row"><span class="attr-name">租期</span><div class="attr-vals">${RENT_OPTS.map((d) => `<button class="av-chip ${sel.days === d ? 'on' : ''}" data-d="${d}">${d}天</button>`).join('')}</div></div>`;
        $$('.av-chip', rh).forEach((b) => b.onclick = () => { sel.days = +b.dataset.d; renderRent(); paint(); });
      }
      function paint() {
        $$('.av-chip', host).forEach((b) => b.classList.toggle('on', sel[+b.dataset.attr] === +b.dataset.vid));
        const s = findSkuBySel(id, sel);
        if (!s) { $('#pp-price', body).innerHTML = '该组合暂未开放，请调整规格'; return; }
        const rate = skuDayRate(s, sel.days);
        const total = rate * sel.days;
        $('#pp-price', body).innerHTML = `¥${rate}/天 · 租 ${sel.days} 天共 <b>¥${total}</b> · 押金 ¥${s.deposit} · 可租 <b>${sp.stock}</b> 台`;
      }
      $$('.av-chip', host).forEach((b) => b.onclick = () => { sel[+b.dataset.attr] = +b.dataset.vid; paint(); });
      renderRent(); paint();
    }

    /* ---- 右侧子页 ---- */
    function skuHtml() {
      const list = JSON.parse(localStorage.getItem(K.sku)).filter((x) => x.spuId === id);
      return list.length ? `<table class="table sm"><thead><tr><th>规格属性</th><th>起租价</th><th>押金</th><th>操作</th></tr></thead><tbody>${list.map((s) => `<tr><td>${skuAttrText(s)}</td><td>¥${s.price}/天起</td><td>¥${s.deposit}</td><td class="op"><a data-se="${s.id}">编辑</a><a class="danger" data-sd="${s.id}">删除</a></td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="padding:14px">该 SPU 暂无 SKU，点下方「＋新增SKU」</div>';
    }
    function instHtml() {
      const list = JSON.parse(localStorage.getItem(K.inst)).filter((x) => x.spuName === spu.name);
      return list.length ? `<table class="table sm"><thead><tr><th>SN</th><th>状态</th><th>入库</th><th>操作</th></tr></thead><tbody>${list.map((i) => `<tr><td>${i.sn}</td><td>${tag(i.status, i.status === '空闲' ? 'tag-green' : i.status === '维修中' ? 'tag-blue' : 'tag-gray')}</td><td>${i.inbound}</td><td class="op"><a data-iv="${i.id}">查看</a></td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="padding:14px">该 SPU 暂无设备实例</div>';
    }
    function attrHtml() {
      const sp = JSON.parse(localStorage.getItem(K.spu)).find((x) => x.id === id);
      const attrIds = sp.attrIds || [];
      const rows = attrIds.map((aid) => {
        const a = getSkuAttrs().find((x) => x.id === aid); const vals = getValsOf(aid);
        return `<div class="attr-mg-item"><b>${a ? a.name : '属性' + aid}</b> <span style="color:#999">(${vals.length} 个值)</span><div class="attr-vals" style="margin-top:6px">${vals.map((v) => `<span class="av-chip static">${v.value}</span>`).join('') || '<span style="color:#bbb">无值</span>'}</div></div>`;
      }).join('');
      return `<div class="hint" style="color:#999;font-size:12px;margin-bottom:10px">属性维度与属性值存于全局表 <code>sku_attribute</code> / <code>sku_attribute_value</code>，可跨 SPU 复用。下方管理可增删属性、绑定到本 SPU、增删属性值。${attrIds.length ? '' : '<br><b style="color:#e6a23c">当前 SPU 尚未绑定属性</b>'}</div>${rows || '<div class="empty" style="padding:10px">暂无绑定属性</div>'}<div style="margin-top:12px"><button class="btn btn-primary" id="open-am">打开属性管理</button></div>`;
    }
    function renderMeta(sub) {
      const host = $('#meta-body', body);
      if (sub === 'sku') host.innerHTML = skuHtml() + '<div style="margin-top:10px"><button class="btn btn-sm btn-primary" id="add-sku">＋ 新增SKU</button></div>';
      else if (sub === 'inst') host.innerHTML = instHtml() + '<div style="margin-top:10px"><button class="btn btn-sm btn-primary" id="add-inst">＋ 新增实例</button></div>';
      else host.innerHTML = attrHtml();
      if (sub === 'sku') { $('#add-sku', body).onclick = () => openSkuForm(null, id, () => { renderMeta('sku'); renderPreview(); }); }
      if (sub === 'inst') { $('#add-inst', body).onclick = () => openInstForm(id, spu.name, () => renderMeta('inst')); }
      if (sub === 'attr') { $('#open-am', body).onclick = () => openAttrManage(id, () => { renderMeta('attr'); renderPreview(); }); }
      $$('[data-se]', host).forEach((a) => a.onclick = () => openSkuForm(+a.dataset.se, id, () => { renderMeta('sku'); renderPreview(); }));
      $$('[data-sd]', host).forEach((a) => a.onclick = () => { if (!confirm('确认删除该 SKU？')) return; const l = JSON.parse(localStorage.getItem(K.sku)).filter((x) => x.id != a.dataset.sd); save(K.sku, l); toast('删除成功'); renderMeta('sku'); renderPreview(); });
      $$('[data-iv]', host).forEach((a) => a.onclick = () => openInstView(+a.dataset.iv));
    }
    $$('.st', body).forEach((b) => b.onclick = () => { $$('.st', body).forEach((x) => x.classList.remove('on')); b.classList.add('on'); renderMeta(b.dataset.st); });
    renderMeta('sku'); renderPreview();
  }

  /* 属性管理弹窗：动态维护 sku_attribute / sku_attribute_value 两张表 */
  function openAttrManage(spuId, after) {
    const wrap = el(`<div><div id="am-body"></div></div>`);
    openModal({ title: 'SKU 属性管理', width: 640, body: wrap, onOk: (close) => close() });
    function render() {
      const host = $('#am-body', wrap);
      const attrs = getSkuAttrs().slice().sort((a, b) => a.sort - b.sort);
      const spu = JSON.parse(localStorage.getItem(K.spu)).find((x) => x.id === spuId);
      const bound = spu.attrIds || [];
      const unbound = attrs.filter((a) => !bound.includes(a.id));
      const attrBlocks = attrs.map((a) => {
        const vals = getValsOf(a.id);
        const isBound = bound.includes(a.id);
        return `<div class="am-attr">
          <div class="am-attr-head"><input class="am-name" data-aid="${a.id}" value="${a.name}"><span class="am-bind ${isBound ? 'on' : ''}">${isBound ? '已绑定本SPU' : '未绑定'}</span>
            <button class="btn btn-xs ${isBound ? 'btn-default' : 'btn-primary'}" data-bind="${a.id}">${isBound ? '解绑' : '绑定到本SPU'}</button>
            <button class="btn btn-xs btn-danger" data-delattr="${a.id}">删除维度</button></div>
          <div class="attr-vals">${vals.map((v) => `<span class="av-chip static" data-editval="${v.id}">${v.value} <i class="x" data-delval="${v.id}">×</i></span>`).join('') || '<span style="color:#bbb">无值</span>'}<button class="btn btn-xs btn-default" data-addval="${a.id}" style="margin-left:6px">＋值</button></div>
        </div>`;
      }).join('');
      host.innerHTML = `<div class="am-section-title">属性维度与值（全局表）</div>${attrBlocks}
        <div style="margin-top:10px"><button class="btn btn-primary" id="add-dim">＋ 新建属性维度</button></div>
        <div class="hint" style="color:#999;font-size:12px;margin-top:10px">说明：属性维度为全局，可绑定到多个 SPU；属性值（如「30天租」「99新」）挂在维度下。删除维度/值会同步从相关 SKU 中移除对应属性。</div>`;
      // 绑定/解绑
      $$('[data-bind]', host).forEach((b) => b.onclick = () => {
        const l = JSON.parse(localStorage.getItem(K.spu)); const s = l.find((x) => x.id === spuId);
        if (!s.attrIds) s.attrIds = [];
        const aid = +b.dataset.bind;
        if (s.attrIds.includes(aid)) s.attrIds = s.attrIds.filter((x) => x !== aid);
        else s.attrIds.push(aid);
        save(K.spu, l); render(); if (after) after();
      });
      // 删除维度
      $$('[data-delattr]', host).forEach((b) => b.onclick = () => {
        if (!confirm('删除该属性维度？其下属性值及相关 SKU 中的该属性将被一并移除')) return;
        const aid = +b.dataset.delattr;
        save(K.skuAttr, getSkuAttrs().filter((x) => x.id !== aid));
        save(K.skuVal, getSkuVals().filter((x) => x.attrId !== aid));
        const l = JSON.parse(localStorage.getItem(K.spu)); l.forEach((s) => { if (s.attrIds) s.attrIds = s.attrIds.filter((x) => x !== aid); }); save(K.spu, l);
        save(K.sku, JSON.parse(localStorage.getItem(K.sku)).map((sk) => { sk.attrs = (sk.attrs || []).filter((a) => a.attrId !== aid); return sk; }));
        toast('已删除属性维度'); render(); if (after) after();
      });
      // 删除值
      $$('[data-delval]', host).forEach((b) => b.onclick = () => {
        const vid = +b.dataset.delval;
        save(K.skuVal, getSkuVals().filter((x) => x.id !== vid));
        save(K.sku, JSON.parse(localStorage.getItem(K.sku)).map((sk) => { sk.attrs = (sk.attrs || []).filter((a) => a.valueId !== vid); return sk; }));
        render(); if (after) after();
      });
      // 编辑值（点击值文字）
      $$('[data-editval]', host).forEach((b) => b.onclick = (e) => {
        if (e.target.classList.contains('x')) return;
        const vid = +b.dataset.editval; const v = getSkuVals().find((x) => x.id === vid);
        const nv = prompt('修改属性值', v.value); if (nv == null) return; const t = nv.trim(); if (!t) return;
        v.value = t; save(K.skuVal, getSkuVals()); render(); if (after) after();
      });
      // 加值
      $$('[data-addval]', host).forEach((b) => b.onclick = () => {
        const aid = +b.dataset.addval; const nv = prompt('新增属性值'); if (nv == null) return; const t = nv.trim(); if (!t) return;
        const vals = getSkuVals(); const maxSort = vals.filter((x) => x.attrId === aid).reduce((m, x) => Math.max(m, x.sort), 0);
        vals.push({ id: gid(K.skuVal), attrId: aid, value: t, sort: maxSort + 1 }); save(K.skuVal, vals); render(); if (after) after();
      });
      // 改名
      $$('.am-name', host).forEach((inp) => inp.onchange = () => {
        const aid = +inp.dataset.aid; const a = getSkuAttrs().find((x) => x.id === aid); a.name = inp.value.trim() || a.name; save(K.skuAttr, getSkuAttrs()); if (after) after();
      });
      // 新建维度
      $('#add-dim', host).onclick = () => {
        const nm = prompt('属性维度名称（如：套餐 / 租期 / 成色 / 颜色）'); if (nm == null) return; const t = nm.trim(); if (!t) return;
        const attrs = getSkuAttrs(); const maxSort = attrs.reduce((m, x) => Math.max(m, x.sort), 0);
        attrs.push({ id: gid(K.skuAttr), name: t, sort: maxSort + 1 });
        save(K.skuAttr, attrs);
        toast('已新建属性维度，记得为其添加属性值并绑定到 SPU'); render(); if (after) after();
      };
    }
    render();
  }

  /* ============================================================
     商家端 · 订单管理（含详情抽屉）
     ============================================================ */
  let ordTab = 'all';
  let ordQuery = '';
  registerView('/biz/order', '订单管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">订单管理</div></div>`));
    const tabsArr = [['all', '全部'], ['待支付', '待支付'], ['待发货', '待发货'], ['租赁中', '租赁中'], ['待归还', '待归还'], ['已完成', '已完成'], ['已取消', '已取消']];
    const bar = el(`<div class="card search-bar" style="gap:8px">${tabsArr.map(([k, t]) => `<button class="btn ${ordTab === k ? 'btn-primary' : ''}" data-k="${k}">${t}</button>`).join('')}
      <input id="o-q" placeholder="订单号/用户" style="padding:7px 10px;border:1px solid #e8e8e8;border-radius:4px;min-width:200px;height:34px">
      <button class="btn btn-primary" id="o-search">搜索</button></div>`);
    c.appendChild(bar);
    const card = el(`<div class="card"><table class="table"><thead><tr><th>订单号</th><th>用户</th><th>商品</th><th>租期</th><th>金额</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead><tbody id="o-body"></tbody></table></div>`);
    c.appendChild(card);
    $$('[data-k]', bar).forEach((b) => b.onclick = () => { ordTab = b.dataset.k; RY.rerender(); });
    $('#o-search', c).onclick = () => { ordQuery = $('#o-q', c).value.trim(); RY.rerender(); };
    renderOrders($('#o-body', card));
  });
  function renderOrders(body) {
    let l = JSON.parse(localStorage.getItem(K.order));
    const q = ordQuery;
    if (ordTab !== 'all') l = l.filter((x) => x.status === ordTab);
    if (q) l = l.filter((x) => x.orderNo.includes(q) || x.userName.includes(q));
    body.innerHTML = l.length ? l.map((o) => {
      const dp = calcDeposit(o.userName, o.deposit);
      const tk = JSON.parse(localStorage.getItem(K.ticket)).filter((t) => t.orderNo === o.orderNo);
      const acts = orderListActions(o, tk);
      const actHtml = `<a data-v="${o.id}">详情</a>` + acts.map(([label, cls, kind]) => ` <a data-act="${kind}" data-id="${o.id}"${cls === 'btn-danger' ? ' class="danger"' : ''}>${label}</a>`).join('');
      return `<tr><td>${o.orderNo}</td><td>${o.userName}</td><td>${o.spuName}</td><td>${o.rentDays}天<br><span style="color:#999;font-size:11px">${o.startDate}~${o.endDate}</span></td><td>¥${o.amount}<br><span style="color:#999;font-size:11px">${dp.free ? '✅ 信用免押' : '押金¥' + dp.actual}</span></td><td>${orderStatusTag(o.status)}</td><td>${o.createTime}</td><td class="op">${actHtml}</td></tr>`;
    }).join('') : `<tr><td colspan="8" class="empty">暂无数据</td></tr>`;
    $$('[data-v]', body).forEach((a) => a.onclick = () => openOrderDetail(+a.dataset.v));
    $$('[data-act]', body).forEach((a) => a.onclick = () => {
      const kind = a.dataset.act, id = +a.dataset.id;
      if (kind === 'ship') openShipModal(id);
      else if (kind === 'inspect') openInspectModal(id);
      else if (kind === 'logi') { const o = JSON.parse(localStorage.getItem(K.order)).find((x) => x.id == id); toast(`物流：${(o.logistics && o.logistics.company) || '顺丰速运'} ${o.logistics && o.logistics.no || 'SF1234567890'}（SN ${o.logistics && o.logistics.sn || '—'}）`, 'info'); }
      else if (kind === 'ticket') { aftersaleInitTab = 'ticket'; RY.openTab('/biz/aftersale'); }
      else if (kind === 'cancel') cancelOrder(id);
    });
  }
  function openOrderDetail(id) {
    const o = JSON.parse(localStorage.getItem(K.order)).find((x) => x.id == id);
    const d = calcDeposit(o.userName, o.deposit);
    const st = ['待支付', '已支付', '待发货', '租赁中', '待归还', '已完成'];
    const idx = st.indexOf(o.status) >= 0 ? st.indexOf(o.status) : 0;
    const tickets = JSON.parse(localStorage.getItem(K.ticket)).filter((t) => t.orderNo === o.orderNo);
    // 商家侧处理动作：按订单状态给出，不替用户发起续租/买断/归还
    const actBtns = [];
    if (o.status === '待发货') { actBtns.push(['发货', 'btn-success', 'ship']); actBtns.push(['取消', 'btn-danger', 'cancel']); }
    else if (o.status === '待归还') actBtns.push(['发起归还检查', 'btn-primary', 'inspect']);
    else if (o.status === '租赁中') actBtns.push(['查看物流', 'btn', 'logi']);
    else if (o.status === '待支付' || o.status === '已支付') actBtns.push(['取消', 'btn-danger', 'cancel']);
    else if (o.status === '已完成') actBtns.push(['done']);
    if (tickets.some((t) => t.status !== '已解决')) actBtns.push(['处理关联工单', 'btn', 'ticket']);
    const body = el(`<div>
      <div style="background:#f8f8f9;padding:14px;border-radius:6px;margin-bottom:14px">
        <div style="font-size:15px;font-weight:600">${o.orderNo}</div>
        <div style="color:#888;margin-top:4px">${o.userName} · 创建于 ${o.createTime}</div>
      </div>
      <div class="form-row"><div class="form-item"><label>租赁商品</label><input value="${o.spuName}（${o.sku}）" disabled></div>
        <div class="form-item"><label>租期</label><input value="${o.rentDays}天（${o.startDate} ~ ${o.endDate}）" disabled></div></div>
      <div class="form-row"><div class="form-item"><label>租金</label><input value="¥${o.amount}" disabled></div>
        <div class="form-item"><label>押金 ${d.free ? '<span class="tag tag-green" style="font-size:11px">信用免押</span>' : ''}</label><input value="${d.free ? '¥0（已免押）' : '¥' + d.actual}" disabled></div></div>
      <div class="form-row"><div class="form-item"><label>芝麻信用</label><input value="${d.authorized ? '芝麻分' + d.score + (d.free ? ' · 免押' : ' · 需押金/冻结') : '未授权芝麻'}" disabled></div>
        <div class="form-item"><label>免押阈值</label><input value="${d.threshold}" disabled></div></div>
      ${o.logistics ? `<div class="form-item"><label>物流</label><input value="${(o.logistics.company || '')} ${o.logistics.no || ''}（SN ${o.logistics.sn || ''}）" disabled></div>` : ''}
      <div class="chart-title" style="margin-top:6px">状态时间线</div>
      <div class="timeline">${st.map((s, i) => `<div class="tl-item" style="${i <= idx ? '' : 'opacity:.4'}"><b style="color:${i === idx ? '#1ab394' : '#333'}">${s}</b>${i === idx ? ' · 当前' : ''}</div>`).join('')}</div>
      <div class="chart-title" style="margin-top:14px">用户诉求 / 来源</div>
      <div>${tickets.length ? tickets.map((t) => `<div style="border:1px solid #ebeef5;border-radius:6px;padding:10px 12px;margin-bottom:8px;font-size:13px">
          <span class="tag ${t.status === '已解决' ? 'tag-green' : 'tag-blue'}">${t.status}</span> <b>${t.type}</b> · ${t.desc} <span style="color:#999">（${t.createTime}）</span></div>`).join('') : '<div style="color:#999;font-size:13px;padding:4px 0">暂无用户发起的换游戏/买断等诉求记录</div>'}</div>
      <div class="chart-title" style="margin-top:14px">商家处理</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        ${actBtns.map(([label, cls, kind]) => {
          if (kind === 'hint') return '<span style="color:#999;font-size:13px">等待用户支付，无需商家操作</span>';
          if (kind === 'done') return '<span style="color:#1ab394;font-size:13px">✓ 该订单流程已结束</span>';
          return `<button class="btn ${cls}" data-act="${kind}">${label}</button>`;
        }).join('')}
      </div>
      <div style="font-size:12px;color:#999;margin-top:10px">注：续租 / 换游戏 / 买断 / 归还 均为用户在支付宝小程序侧发起的操作，商家端仅处理其产生的诉求与后续履约。</div>
    </div>`);
    const m = openModal({ title: '订单详情（商家端）', width: 640, body });
    $$('[data-act]', body).forEach((b) => b.onclick = () => {
      const kind = b.dataset.act;
      if (kind === 'ship') { m.close(); openShipModal(id); }
      else if (kind === 'inspect') { m.close(); openInspectModal(id); }
      else if (kind === 'logi') { toast(`物流：${(o.logistics && o.logistics.company) || '顺丰速运'} ${o.logistics && o.logistics.no || 'SF1234567890'}（SN ${o.logistics && o.logistics.sn || '—'}）`, 'info'); }
      else if (kind === 'ticket') { m.close(); aftersaleInitTab = 'ticket'; RY.openTab('/biz/aftersale'); }
      else if (kind === 'cancel') { m.close(); cancelOrder(id); }
    });
  }

  // 发货弹窗（订单管理/订单详情共用）
  function openShipModal(id) {
    const o = JSON.parse(localStorage.getItem(K.order)).find((x) => x.id == id);
    const inst = JSON.parse(localStorage.getItem(K.inst)).filter((x) => x.spuName === o.spuName);
    const body = el(`<div>
      <div class="form-item" style="margin-bottom:12px"><label>选择出库设备（SN）</label>
        <div style="border:1px solid #e8e8e8;border-radius:4px;padding:8px;max-height:130px;overflow:auto">
          ${inst.map((i) => `<label style="display:flex;align-items:center;gap:8px;padding:5px 4px;font-size:13px"><input type="radio" name="sn" value="${i.sn}" ${i.status === '空闲' ? '' : 'disabled'}> ${i.sn} <span class="tag ${i.status === '空闲' ? 'tag-green' : 'tag-gray'}">${i.status}</span></label>`).join('') || '<span style="color:#999">无可用空闲设备</span>'}
        </div></div>
      <div class="form-item" style="margin-bottom:12px"><label>出库检查清单</label>
        <div>${['外观完好无划痕', '配件齐全（手柄/电源线/数据线）', '功能正常可开机', '已消毒清洁'].map((t) => `<label style="display:flex;align-items:center;gap:6px;margin:5px 0;font-size:13px"><input type="checkbox" checked> ${t}</label>`).join('')}</div></div>
      <div class="form-item" style="margin-bottom:12px"><label>出库拍照</label>
        <div style="border:1px dashed #c8c8c8;border-radius:6px;height:80px;display:flex;align-items:center;justify-content:center;color:#aaa;font-size:13px">📷 点击上传出库照片（演示）</div></div>
      <div class="form-row"><div class="form-item"><label>物流公司</label><select id="lg"><option>顺丰速运</option><option>京东物流</option><option>中通快递</option></select></div>
        <div class="form-item"><label>物流单号</label><input id="lgno" placeholder="请输入物流单号"></div></div>
    </div>`);
    openModal({ title: `发货 · ${o.orderNo}`, width: 620, body, okText: '确认发货', onOk: (close) => {
      const sn = (body.querySelector('input[name="sn"]:checked') || {}).value;
      if (!sn) { toast('请选择出库设备', 'error'); return; }
      const l = JSON.parse(localStorage.getItem(K.order)); const t = l.find((x) => x.id == id); t.status = '租赁中'; t.logistics = { sn, company: $('#lg', body).value, no: $('#lgno', body).value };
      save(K.order, l);
      const ins = JSON.parse(localStorage.getItem(K.inst)); const ii = ins.find((x) => x.sn === sn); if (ii) { ii.status = '租赁中'; save(K.inst, ins); }
      close(); toast(`已发货：${sn}`, 'success'); RY.rerender();
    } });
  }

  // 列表操作列：按订单状态给出触发按钮
  function orderListActions(o, tickets) {
    const acts = [];
    if (o.status === '待发货') { acts.push(['发货', 'btn-success', 'ship']); acts.push(['取消', 'btn-danger', 'cancel']); }
    else if (o.status === '待归还') acts.push(['发起归还检查', 'btn-primary', 'inspect']);
    else if (o.status === '租赁中') acts.push(['查看物流', 'btn', 'logi']);
    else if (o.status === '待支付' || o.status === '已支付') acts.push(['取消', 'btn-danger', 'cancel']);
    if (tickets && tickets.some((t) => t.status !== '已解决')) acts.push(['处理工单', 'btn', 'ticket']);
    return acts;
  }
  // 取消订单（原型演示：置为「已取消」，不触发真实退款）
  function cancelOrder(id) {
    const o = JSON.parse(localStorage.getItem(K.order)).find((x) => x.id == id);
    const body = el(`<div class="form-item"><label>取消原因（选填）</label><input id="cn-reason" placeholder="如：用户重复下单 / 库存不足"></div>
      <div style="font-size:12px;color:#999;margin-top:6px">取消后订单状态置为「已取消」并进入对应 Tab；原型中为演示，不触发真实退款流程。</div>`);
    openModal({ title: `取消订单 · ${o.orderNo}`, width: 480, body, okText: '确认取消', onOk: (close) => {
      const l = JSON.parse(localStorage.getItem(K.order)); const t = l.find((x) => x.id == id);
      t.status = '已取消'; const r = $('#cn-reason', body).value.trim(); if (r) t.cancelReason = r;
      save(K.order, l); close(); toast('订单已取消', 'success'); RY.rerender();
    } });
  }

  /* ============================================================
     商家端 · 售后管理（归还检查 + 工单 合并为一个模块）
     ============================================================ */
  let aftersaleInitTab = 'inspect'; // 默认进「归还检查」；订单详情「处理关联工单」会临时切到 ticket
  registerView('/biz/aftersale', '售后管理', (c) => {
    let curTab = aftersaleInitTab;
    const render = () => {
      c.innerHTML = '';
      c.appendChild(el(`<div class="page-head"><div class="page-title">售后管理</div></div>`));
      const seg = el(`<div class="seg" style="margin-bottom:14px">
        <span class="seg-item ${curTab === 'inspect' ? 'on' : ''}" data-t="inspect">归还检查</span>
        <span class="seg-item ${curTab === 'ticket' ? 'on' : ''}" data-t="ticket">工单管理</span>
      </div>`);
      c.appendChild(seg);
      $$('[data-t]', seg).forEach((s) => s.onclick = () => { curTab = s.dataset.t; aftersaleInitTab = curTab; render(); });
      if (curTab === 'inspect') renderInspect(c);
      else renderTicket(c);
    };
    render();
  });
  function renderInspect(c) {
    const list = JSON.parse(localStorage.getItem(K.order)).filter((x) => x.status === '待归还');
    if (!list.length) { c.appendChild(el(`<div class="card empty">🎉 暂无待归还检查订单</div>`)); return; }
    const rows = list.map((o) => `<tr><td>${o.orderNo}</td><td>${o.userName}</td><td>${o.spuName}</td><td>${o.endDate}</td><td>${orderStatusTag(o.status)}</td><td class="op"><a data-i="${o.id}">检查</a></td></tr>`).join('');
    c.appendChild(tableCard(['订单号', '用户', '商品', '应还日期', '状态', '操作'], rows, ''));
    $$('[data-i]', c).forEach((a) => a.onclick = () => openInspectModal(+a.dataset.i));
  }
  function renderTicket(c) {
    c.appendChild(el(`<div style="margin-bottom:12px"><button class="btn btn-primary" id="tk-add">＋ 新建工单</button></div>`));
    const rows = JSON.parse(localStorage.getItem(K.ticket)).map((t) => `<tr><td>#${t.id}</td><td>${t.orderNo}</td><td>${t.type}</td><td>${t.desc}</td><td>${tag(t.status, t.status === '已解决' ? 'tag-green' : 'tag-blue')}</td><td>${t.createTime}</td><td class="op"><a data-h="${t.id}">处理</a></td></tr>`).join('');
    c.appendChild(tableCard(['工单', '关联订单', '类型', '描述', '状态', '创建时间', '操作'], rows));
    $('#tk-add', c).onclick = () => { const b = el(`<div class="form-item"><label>关联订单号</label><input id="tk-o" placeholder="PS2026..."></div><div class="form-item" style="margin-top:12px"><label>问题描述</label><input id="tk-d" placeholder="请输入问题"></div>`); openModal({ title: '新建工单', width: 480, body: b, onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.ticket)); l.push({ id: gid(K.ticket), orderNo: $('#tk-o', b).value || 'PS2026xxxx', type: '咨询', status: '待处理', desc: $('#tk-d', b).value, createTime: fmtDate() }); save(K.ticket, l); close(); toast('工单已创建'); RY.rerender(); } }); };
    $$('[data-h]', c).forEach((a) => a.onclick = () => { const b = el(`<div><p>处理方式：</p>${['远程指导', '发起换机', '安排维修'].map((x) => `<button class="btn" style="margin:6px 6px 0 0">${x}</button>`).join('')}<div class="form-item" style="margin-top:12px"><label>处理备注</label><input placeholder="处理说明"></div></div>`); openModal({ title: '处理工单', width: 480, body: b, onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.ticket)); const t = l.find((x) => x.id == a.dataset.h); t.status = '处理中'; save(K.ticket, l); close(); toast('已更新处理状态'); RY.rerender(); } }); });
  }
  function openInspectModal(id) {
    const o = JSON.parse(localStorage.getItem(K.order)).find((x) => x.id == id);
    const sn = (o.logistics && o.logistics.sn) || 'SN-PS5-0002';
    const checks = ['外壳/外观', '手柄', '电源线/数据线', '开机功能', '光盘读取'];
    const body = el(`<div>
      <div class="form-item" style="margin-bottom:12px"><label>SN 核对</label><input id="sn-chk" value="" placeholder="应还：${sn}"></div>
      <div class="form-item" style="margin-bottom:12px"><label>检查清单（异常将触发扣费）</label>
        <div>${checks.map((t, i) => `<div style="display:flex;align-items:center;gap:10px;margin:6px 0;font-size:13px">${t}<span class="switch on" data-c="${i}"></span><span class="chk-label" style="color:#1ab394">正常</span></div>`).join('')}</div></div>
      <div class="form-item" style="margin-bottom:12px"><label>损坏说明 / 照片</label><input placeholder="如：外壳划痕，已拍照"></div>
      <div class="form-row"><div class="form-item"><label>押金（元）</label><input value="${o.deposit}" disabled></div>
        <div class="form-item"><label>预计扣费（元）</label><input id="deduct" value="0" disabled></div></div>
      <div style="font-size:12px;color:#999">结论：通过（退还押金） / 扣费（部分退还） / 拒收（不退还）</div>
    </div>`);
    $$('[data-c]', body).forEach((sw) => sw.onclick = () => {
      sw.classList.toggle('on'); const lab = sw.nextElementSibling; const on = sw.classList.contains('on');
      lab.textContent = on ? '正常' : '异常'; lab.style.color = on ? '#1ab394' : '#f56c6c';
      const bad = $$('[data-c]', body).filter((x) => !x.classList.contains('on')).length;
      $('#deduct', body).value = bad * 200;
    });
    openModal({ title: `归还检查 · ${o.orderNo}`, width: 600, body, okText: '提交结论', onOk: (close) => {
      const inputSn = $('#sn-chk', body).value.trim();
      if (inputSn && inputSn !== sn) { toast('SN 与应还设备不一致', 'error'); return; }
      const bad = $$('[data-c]', body).filter((x) => !x.classList.contains('on')).length;
      const l = JSON.parse(localStorage.getItem(K.order)); const t = l.find((x) => x.id == id); t.status = '已完成'; save(K.order, l);
      const ins = JSON.parse(localStorage.getItem(K.inst)); const ii = ins.find((x) => x.sn === sn); if (ii) { ii.status = bad ? '维修中' : '空闲'; save(K.inst, ins); }
      close(); toast(bad ? `检查完成：${bad} 项异常，扣费 ¥${bad * 200}` : '检查通过，押金已退还', bad ? 'info' : 'success'); RY.rerender();
    } });
  }

  /* ============================================================
     商家端 · 财务管理
     ============================================================ */
  registerView('/biz/finance', '财务管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">财务管理</div><div><button class="btn btn-primary" id="wd">💸 申请提现</button></div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.finance)).map((f) => `<tr><td>${f.type}</td><td>${f.merchant}</td><td style="color:${f.amount < 0 ? '#f56c6c' : '#1ab394'}">${f.amount < 0 ? '' : '+'}${f.amount}</td><td>${f.balance}</td><td>${f.time}</td></tr>`).join('');
    c.appendChild(tableCard(['类型', '商家', '金额', '账户余额', '时间'], rows));
    $('#wd', c).onclick = () => { const b = el(`<div class="form-item"><label>提现金额(元)</label><input id="wd-amt" type="number" placeholder="如：1000"></div><div class="form-item" style="margin-top:12px"><label>收款账户</label><input value="招商银行 ****8888"></div>`); openModal({ title: '申请提现', width: 460, body: b, onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.finance)); const amt = -Math.abs(+$('#wd-amt', b).value || 0); l.push({ id: gid(K.finance), type: '提现', merchant: '乐玩游戏租借', amount: amt, balance: 1588 + amt, time: fmtDate() }); save(K.finance, l); close(); toast('提现申请已提交'); RY.rerender(); } }); };
  });

  /* ============================================================
     商家端 · 结算管理
     ============================================================ */
  registerView('/biz/settlement', '结算管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">结算管理</div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.settle)).map((s) => `<tr><td>${s.period}</td><td>${s.merchant}</td><td>${s.orderCount}</td><td>¥${s.amount}</td><td>¥${s.commission}</td><td><b>¥${s.payable}</b></td><td>${tag(s.status, s.status === '已打款' ? 'tag-green' : 'tag-blue')}</td><td class="op"><a data-d="${s.id}">详情</a></td></tr>`).join('');
    c.appendChild(tableCard(['结算周期', '商家', '订单数', '总金额', '佣金', '应付', '状态', '操作'], rows));
    $$('[data-d]', c).forEach((a) => a.onclick = () => { const s = JSON.parse(localStorage.getItem(K.settle)).find((x) => x.id == a.dataset.d); const b = el(`<div><div class="form-row"><div class="form-item"><label>结算周期</label><input value="${s.period}" disabled></div><div class="form-item"><label>商家</label><input value="${s.merchant}" disabled></div></div><div class="form-row"><div class="form-item"><label>订单数</label><input value="${s.orderCount}" disabled></div><div class="form-item"><label>总金额</label><input value="¥${s.amount}" disabled></div></div><div class="form-row"><div class="form-item"><label>平台佣金(10%)</label><input value="¥${s.commission}" disabled></div><div class="form-item"><label>应付金额</label><input value="¥${s.payable}" disabled></div></div></div>`); openModal({ title: '结算单详情', width: 560, body: b }); });
  });

  /* ============================================================
     平台端 · 商家管理
     ============================================================ */
  registerView('/biz/platform/merchant', '商家管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">商家管理（平台端）</div><div class="btn btn-primary" id="go-onboard">＋ 商家入驻</div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.merchant)).map((m) => `<tr><td>${m.id}</td><td>${m.name}</td><td>${m.contact}</td><td>${m.phone}</td><td>${tag(m.status, m.status === '已通过' ? 'tag-green' : m.status === '待审核' ? 'tag-blue' : 'tag-red')}</td><td>${m.createTime}</td><td>${m.rejectReason ? '<span style="color:#f56c6c">驳回：' + m.rejectReason + '</span>' : '—'}</td><td class="op">${m.status === '待审核' ? `<a data-pass="${m.id}">通过</a><a class="danger" data-rej="${m.id}">驳回</a>` : '<span style="color:#999">已处理</span>'}</td></tr>`).join('');
    c.appendChild(tableCard(['ID', '商家名称', '联系人', '电话', '状态', '入驻时间', '驳回原因', '操作'], rows));
    $('#go-onboard', c).onclick = () => RY.openTab('/biz/onboard');
    $$('[data-pass]', c).forEach((a) => a.onclick = () => { const l = JSON.parse(localStorage.getItem(K.merchant)); const m = l.find((x) => x.id == a.dataset.pass); m.status = '已通过'; save(K.merchant, l); syncOnboard(m.id, '已通过'); toast('商家已通过审核'); RY.rerender(); });
    $$('[data-rej]', c).forEach((a) => a.onclick = () => { const b = el(`<div class="form-item"><label>驳回原因</label><input id="rj" placeholder="如：资质不全"></div>`); openModal({ title: '驳回商家', width: 420, body: b, onOk: (close) => { const reason = $('#rj', b).value.trim() || '资质不全'; const l = JSON.parse(localStorage.getItem(K.merchant)); const m = l.find((x) => x.id == a.dataset.rej); m.status = '已驳回'; m.rejectReason = reason; save(K.merchant, l); syncOnboard(m.id, '已驳回', reason); close(); toast('已驳回'); RY.rerender(); } }); });
  });
  // 平台审核结果回写商家端入驻状态，形成 申请→审核 闭环
  function syncOnboard(merchantId, status, reason) {
    const ob = JSON.parse(localStorage.getItem(K.onboard));
    if (ob.merchantId === merchantId) { ob.status = status; if (reason) ob.rejectReason = reason; save(K.onboard, ob); }
  }

  /* ============================================================
     平台端 · 商品审核
     ============================================================ */
  registerView('/biz/platform/goods-audit', '商品审核', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">商品审核（平台端）</div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.spu)).filter((s) => s.audit !== '已通过').map((s) => `<tr><td>${s.id}</td><td>${s.name}</td><td>${s.category}</td><td>${spuBasePrice(s.id) != null ? '¥' + spuBasePrice(s.id) + '/天起' : '—'}</td><td>${tag(s.audit, 'tag-blue')}</td><td class="op"><a data-p="${s.id}">通过</a><a class="danger" data-r="${s.id}">驳回</a></td></tr>`).join('');
    c.appendChild(tableCard(['ID', '商品', '分类', '起租价', '审核状态', '操作'], rows || `<tr><td colspan="6" class="empty">全部商品已审核通过</td></tr>`));
    $$('[data-p]', c).forEach((a) => a.onclick = () => { const l = JSON.parse(localStorage.getItem(K.spu)); l.find((x) => x.id == a.dataset.p).audit = '已通过'; save(K.spu, l); toast('商品已上架'); RY.rerender(); });
    $$('[data-r]', c).forEach((a) => a.onclick = () => { const b = el(`<div class="form-item"><label>驳回原因</label><input id="rj" placeholder="如：图片不清晰"></div>`); openModal({ title: '驳回商品', width: 420, body: b, onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.spu)); l.find((x) => x.id == a.dataset.r).audit = '已驳回'; save(K.spu, l); close(); toast('已驳回'); RY.rerender(); } }); });
  });

  /* ============================================================
     平台端 · 优惠券管理
     ============================================================ */
  registerView('/biz/platform/coupon', '优惠券管理', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">优惠券管理（平台端）</div><div><button class="btn btn-primary" id="cp-add">＋ 创建优惠券</button><button class="btn" id="cp-send">批量发放</button></div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.coupon)).map((cp) => `<tr><td>${cp.id}</td><td>${cp.name}</td><td>${tag(cp.type, 'tag-blue')}</td><td>${cp.type === '满减' ? '满' + cp.threshold + '减' + cp.amount : cp.amount + '折'}</td><td>${cp.used}/${cp.total}</td><td>${cp.validFrom}~${cp.validTo}</td><td>${tag(cp.status, 'tag-green')}</td><td class="op"><a>编辑</a><a class="danger">删除</a></td></tr>`).join('');
    c.appendChild(tableCard(['ID', '名称', '类型', '面额', '领取', '有效期', '状态', '操作'], rows));
    $('#cp-add', c).onclick = () => { const b = el(`<div class="form-row"><div class="form-item"><label>名称 *</label><input id="cp-n" placeholder="如：新客立减20"></div><div class="form-item"><label>类型</label><select id="cp-t"><option>满减</option><option>折扣</option></select></div></div><div class="form-row"><div class="form-item"><label>面额</label><input id="cp-a" type="number" placeholder="满减填金额/折扣填倍数"></div><div class="form-item"><label>门槛</label><input id="cp-th" type="number" placeholder="0 表示无门槛"></div></div><div class="form-row"><div class="form-item"><label>发放总量</label><input id="cp-to" type="number" value="200"></div><div class="form-item"><label>有效期至</label><input id="cp-v" value="2026-12-31"></div></div>`); openModal({ title: '创建优惠券', width: 580, body: b, onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.coupon)); l.push({ id: gid(K.coupon), name: $('#cp-n', b).value, type: $('#cp-t', b).value, amount: +$('#cp-a', b).value, threshold: +$('#cp-th', b).value, total: +$('#cp-to', b).value, used: 0, validFrom: '2026-07-29', validTo: $('#cp-v', b).value, status: '进行中' }); save(K.coupon, l); close(); toast('优惠券已创建'); RY.rerender(); } }); };
    $('#cp-send', c).onclick = () => toast('已向目标用户批量发放优惠券', 'success');
  });

  // 信用管理已并入「系统配置」：芝麻信用接入配置（免押阈值/达标方式/未达标处理/授权说明 + 免押判定预览）统一在 /biz/platform/config 的「芝麻信用接入配置」组维护

  /* ============================================================
     平台端 · 结算审核
     ============================================================ */
  registerView('/biz/platform/settle-audit', '结算审核', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">结算审核（平台端）</div></div>`));
    const rows = JSON.parse(localStorage.getItem(K.settle)).map((s) => `<tr><td>${s.period}</td><td>${s.merchant}</td><td>¥${s.payable}</td><td>${tag(s.status, s.status === '已打款' ? 'tag-green' : 'tag-blue')}</td><td class="op">${s.status === '待审核' ? `<a data-ok="${s.id}">审核打款</a>` : '—'}</td></tr>`).join('');
    c.appendChild(tableCard(['结算周期', '商家', '应付金额', '状态', '操作'], rows));
    $$('[data-ok]', c).forEach((a) => a.onclick = () => { const b = el(`<p>确认向 <b>${JSON.parse(localStorage.getItem(K.settle)).find((x) => x.id == a.dataset.ok).merchant}</b> 打款 <b>¥${JSON.parse(localStorage.getItem(K.settle)).find((x) => x.id == a.dataset.ok).payable}</b> ？</p>`); openModal({ title: '结算打款', width: 420, body: b, okText: '确认打款', onOk: (close) => { const l = JSON.parse(localStorage.getItem(K.settle)); l.find((x) => x.id == a.dataset.ok).status = '已打款'; save(K.settle, l); close(); toast('打款成功'); RY.rerender(); } }); });
  });

  /* ============================================================
     平台端 · 统计分析（核心页）
     ============================================================ */
  registerView('/biz/platform/stats', '统计分析', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">统计分析（平台端）</div><div><button class="btn">📅 近30天</button><button class="btn btn-primary">⬇ 导出报表</button></div></div>`));
    const grid = el(`<div class="stat-grid"></div>`);
    [['平台GMV', '¥12,846'], ['订单总数', '328'], ['活跃设备', '256'], ['入驻商家', '18']].forEach(([l, n]) => grid.appendChild(el(`<div class="stat-card"><div class="stat-icon" style="background:#1ab394">📈</div><div class="stat-meta"><div class="num">${n}</div><div class="label">${l}</div></div></div>`)));
    c.appendChild(grid);
    const row = el(`<div class="dash-row"></div>`);
    const b = el(`<div class="card"><div class="chart-title">收入趋势（近7日）</div></div>`); b.appendChild(barSVG([3200, 4100, 3800, 5200, 6100, 5400, 7200], ['周一', '周二', '周三', '周四', '周五', '周六', '周日']));
    const p = el(`<div class="card"><div class="chart-title">订单来源占比</div></div>`); p.appendChild(pieSVG([{ n: '支付宝小程序', v: 62, c: '#1ab394' }, { n: 'H5', v: 22, c: '#409eff' }, { n: '其他', v: 16, c: '#e6a23c' }]));
    row.appendChild(b); row.appendChild(p); c.appendChild(row);
    const row2 = el(`<div class="dash-row"></div>`);
    const d1 = el(`<div class="card"><div class="chart-title">设备利用率</div></div>`); d1.appendChild(pieSVG([{ n: '租赁中', v: 56, c: '#1ab394' }, { n: '空闲', v: 34, c: '#409eff' }, { n: '维修中', v: 10, c: '#e6a23c' }]));
    const d2 = el(`<div class="card"><div class="chart-title">商家分布</div></div>`); d2.appendChild(pieSVG([{ n: '华东', v: 8, c: '#1ab394' }, { n: '华南', v: 5, c: '#409eff' }, { n: '华北', v: 3, c: '#e6a23c' }, { n: '其他', v: 2, c: '#f56c6c' }]));
    row2.appendChild(d1); row2.appendChild(d2); c.appendChild(row2);
  });

  /* ============================================================
     平台端 · 系统配置
     ============================================================ */
  registerView('/biz/platform/config', '系统配置', (c) => {
    c.appendChild(el(`<div class="page-head"><div class="page-title">系统配置（平台端）</div><div><button class="btn btn-primary" id="cfg-save">保存配置</button></div></div>`));
    const cfg = JSON.parse(localStorage.getItem(K.config));
    const groups = [['设备', cfg.device], ['订单', cfg.order], ['支付', cfg.payment], ['信用', cfg.credit], ['结算', cfg.settle]];
    groups.forEach(([g, obj]) => {
      const isCredit = g === '信用';
      const cardTitle = isCredit ? '芝麻信用接入配置' : (g + '配置');
      const card = el(`<div class="card"><div class="chart-title">${cardTitle}</div>${isCredit ? '<div style="font-size:12px;color:#999;margin-bottom:10px">依据 BE-1.4：平台不自维护信用分，用户授权支付宝芝麻信用后同步分数快照；达到免押阈值即免押金（BE-2.1）。</div>' : ''}<div class="form-row" id="g-${g}"></div></div>`);
      const row = $('#g-' + g, card);
      if (isCredit) {
        row.appendChild(el(`<div class="form-item"><label>免押阈值(芝麻分)</label><input id="cfg-th" type="number" value="${obj.threshold}"></div>`));
        row.appendChild(el(`<div class="form-item"><label>达标免押方式</label><input id="cfg-free" value="${obj.freeMode}"></div>`));
        row.appendChild(el(`<div class="form-item"><label>未达标处理</label><input id="cfg-unpaid" value="${obj.unpaidMode}"></div>`));
        row.appendChild(el(`<div class="form-item"><label>授权说明</label><input id="cfg-hint" value="${obj.authHint || ''}"></div>`));
      } else {
        Object.entries(obj).forEach(([k, v]) => row.appendChild(el(`<div class="form-item"><label>${k}</label><input value="${v}"></div>`)));
      }
      c.appendChild(card);
    });
    // 免押判定预览（由「信用管理」模块并入：实时显示已授权用户的免押结论）
    const thC = (cfg.credit && cfg.credit.threshold != null) ? cfg.credit.threshold : 650;
    const demoC = (JSON.parse(localStorage.getItem(K.user)) || []).filter((u) => u.authorized);
    const rowsC = demoC.map((u) => `<tr><td>${u.nickname}(${u.userName})</td><td>${u.zhimaScore}</td><td>${u.zhimaScore >= thC ? '<span class="tag tag-green">免押</span>' : '<span class="tag tag-blue">需押金/冻结</span>'}</td></tr>`).join('');
    c.appendChild(tableCard(['用户(已授权)', '芝麻分', `免押判定(阈值${thC})`], rowsC));
    $('#cfg-save', c).onclick = () => {
      const cfg2 = JSON.parse(localStorage.getItem(K.config));
      cfg2.credit.threshold = Math.max(0, +$('#cfg-th', c).value || 650);
      cfg2.credit.freeMode = $('#cfg-free', c).value;
      cfg2.credit.unpaidMode = $('#cfg-unpaid', c).value;
      cfg2.credit.authHint = $('#cfg-hint', c).value;
      save(K.config, cfg2);
      toast('系统配置已保存', 'success'); RY.rerender();
    };
  });

  /* ============================================================
     平台端 · 用户管理（支付宝小程序 C 端用户 + 地址管理）
     ============================================================ */
  function orderStatusCls(s) {
    if (s === '租赁中' || s === '已完成') return 'tag-green';
    if (s === '已取消' || s === '已驳回') return 'tag-red';
    return 'tag-blue';
  }
  registerView('/biz/platform/user', '用户管理', (c) => {
    c.appendChild(el(`<div class='page-head'><div class='page-title'>用户管理（平台端 · 支付宝小程序 C 端用户）</div><div><input id='um-search' placeholder='搜索昵称 / 用户名 / 手机号' style='width:220px;height:32px;border:1px solid #dcdfe6;border-radius:4px;padding:0 10px'></div></div>`));
    c.appendChild(el(`<div id='um-wrap'></div>`));
    const wrap = $('#um-wrap', c);
    const render = () => {
      const kw = ($('#um-search', c).value || '').trim().toLowerCase();
      const users = JSON.parse(localStorage.getItem(K.user));
      const cfg = JSON.parse(localStorage.getItem(K.config)).credit;
      const th = (cfg && cfg.threshold != null) ? cfg.threshold : 650;
      const list = users.filter((u) => !kw || (u.nickname || '').toLowerCase().includes(kw) || (u.userName || '').toLowerCase().includes(kw) || (u.phone || '').includes(kw));
      const rows = list.map((u) => {
        const addrN = JSON.parse(localStorage.getItem(K.address)).filter((a) => a.userId === u.id).length;
        const score = u.zhimaScore != null ? u.zhimaScore : '—';
        const free = u.authorized && u.zhimaScore != null && u.zhimaScore >= th;
        const creditCell = score === '—' ? '未授权' : `<b style='color:${free ? '#1ab394' : '#409eff'}'>${score}</b> ${free ? '<span class=\'tag tag-green\'>免押</span>' : '<span class=\'tag tag-blue\'>需押金</span>'}`;
        const stTag = u.status === '正常' ? 'tag-green' : u.status === '已注销' ? 'tag-red' : 'tag-blue';
        return `<tr><td>${u.id}</td><td>${u.nickname}</td><td>${u.userName}</td><td>${u.phone}</td><td>${creditCell}</td><td>${u.regTime}</td><td>${tag(u.status, stTag)}</td><td class='op'><a data-v='${u.id}'>查看</a><a data-a='${u.id}'>地址(${addrN})</a></td></tr>`;
      }).join('');
      wrap.innerHTML = '';
      wrap.appendChild(tableCard(['ID', '昵称', '用户名', '手机号', '信用', '注册时间', '状态', '操作'], rows));
      const w2 = $('#um-wrap', c);
      $$('[data-v]', w2).forEach((a) => a.onclick = () => openUserModal(+a.dataset.v, 'base'));
      $$('[data-a]', w2).forEach((a) => a.onclick = () => openUserModal(+a.dataset.a, 'addr'));
    };
    render();
    $('#um-search', c).oninput = render;
  });

  function openUserModal(id, initTab) {
    const u = JSON.parse(localStorage.getItem(K.user)).find((x) => x.id === id);
    if (!u) return;
    const body = el(`<div>
      <div class='seg' id='um-seg'>
        <div class='seg-item on' data-t='base'>基本信息</div>
        <div class='seg-item' data-t='credit'>信用</div>
        <div class='seg-item' data-t='order'>我的订单</div>
        <div class='seg-item' data-t='addr'>地址管理</div>
      </div>
      <div id='um-panel' style='margin-top:14px'></div>
    </div>`);
    openModal({ title: '用户详情 · ' + u.nickname + '（' + u.userName + '）', width: 780, body, okText: '关 闭', onOk: (close) => close() });
    const panel = $('#um-panel', body);
    const seg = $('#um-seg', body);
    function paintAddr() {
      const list = JSON.parse(localStorage.getItem(K.address)).filter((a) => a.userId === u.id);
      const rows = list.map((a) => `<tr><td>${a.isDefault ? '<span class=\'tag tag-green\'>默认</span>' : ''}</td><td>${a.name}</td><td>${a.phone}</td><td>${a.province}${a.city}${a.district}${a.detail}</td><td class='op'><a data-e='${a.id}'>编辑</a>${a.isDefault ? '<span style=\'color:#bbb\'>默认</span>' : `<a data-dft='${a.id}'>设为默认</a>`}<a class='danger' data-del='${a.id}'>删除</a></td></tr>`).join('');
      panel.innerHTML = '';
      panel.appendChild(el(`<div style='display:flex;justify-content:space-between;align-items:center;margin-bottom:8px'><div style='font-size:13px;color:#999'>共 ${list.length} 条收货地址</div><button class='btn btn-primary btn-sm' id='um-add-addr'>＋ 新增地址</button></div>`));
      panel.appendChild(tableCard(['', '收货人', '电话', '地址', '操作'], rows));
      $('#um-add-addr', panel).onclick = () => openAddrModal(u, null, paintAddr);
      $$('[data-e]', panel).forEach((a) => a.onclick = () => openAddrModal(u, +a.dataset.e, paintAddr));
      $$('[data-dft]', panel).forEach((a) => a.onclick = () => {
        const lid = +a.dataset.dft; const all = JSON.parse(localStorage.getItem(K.address));
        all.forEach((x) => { if (x.userId === u.id) x.isDefault = (x.id === lid); });
        save(K.address, all); u.defaultAddrId = lid;
        const us = JSON.parse(localStorage.getItem(K.user)); const cur = us.find((x) => x.id === u.id); cur.defaultAddrId = lid; save(K.user, us);
        toast('已设为默认地址'); paintAddr();
      });
      $$('[data-del]', panel).forEach((a) => a.onclick = () => {
        const lid = +a.dataset.del; const all = JSON.parse(localStorage.getItem(K.address)).filter((x) => x.id !== lid); save(K.address, all); toast('地址已删除'); paintAddr();
      });
    }
    function paintBase() {
      const def = JSON.parse(localStorage.getItem(K.address)).find((a) => a.id === u.defaultAddrId);
      panel.innerHTML = `<div class='form-row'><div class='form-item'><label>用户ID</label><input value='${u.id}' disabled></div><div class='form-item'><label>昵称</label><input value='${u.nickname}' disabled></div></div>
      <div class='form-row'><div class='form-item'><label>用户名</label><input value='${u.userName}' disabled></div><div class='form-item'><label>手机号</label><input value='${u.phone}' disabled></div></div>
      <div class='form-row'><div class='form-item'><label>注册时间</label><input value='${u.regTime}' disabled></div><div class='form-item'><label>状态</label><input value='${u.status}' disabled></div></div>
      <div class='form-item' style='margin-top:6px'><label>默认收货地址</label><input value='${def ? def.province + def.city + def.district + def.detail + '（' + def.name + ' ' + def.phone + '）' : '未设置'}' disabled></div>`;
    }
    function paintCredit() {
      const score = u.zhimaScore != null ? u.zhimaScore : null;
      const cfg = JSON.parse(localStorage.getItem(K.config)).credit;
      const th = (cfg && cfg.threshold != null) ? cfg.threshold : 650;
      const free = u.authorized && score != null && score >= th;
      if (!u.authorized || score == null) {
        panel.innerHTML = '<div class=\'empty\'>该用户未授权芝麻信用，需付押金 / 预授权冻结</div>';
        return;
      }
      panel.innerHTML = `<div class='form-row'><div class='form-item'><label>芝麻分</label><input value='${score}' disabled></div><div class='form-item'><label>免押阈值</label><input value='${th}' disabled></div></div>
      <div class='form-row'><div class='form-item'><label>免押判定</label><input value='${free ? '达标 · 免押金' : '未达标 · 需押金'}' disabled></div><div class='form-item'><label>授权状态</label><input value='${u.authorized ? '已授权' : '未授权'}' disabled></div></div>
      <div class='form-item' style='margin-top:6px'><label>规则说明</label><input value='平台不自维护信用分，依赖支付宝芝麻信用（BE-1.4）；达阈值即免押（BE-2.1）' disabled></div>`;
    }
    function paintOrder() {
      const list = JSON.parse(localStorage.getItem(K.order)).filter((x) => x.userName === u.userName);
      const rows = list.map((o) => `<tr><td>${o.orderNo}</td><td>${o.spuName}</td><td>${o.sku}</td><td>${o.rentDays}天</td><td>${tag(o.status, orderStatusCls(o.status))}</td><td>¥${o.amount}</td></tr>`).join('');
      panel.innerHTML = '';
      panel.appendChild(tableCard(['订单号', '商品', '规格', '租期', '状态', '金额'], rows));
    }
    const painters = { base: paintBase, credit: paintCredit, order: paintOrder, addr: paintAddr };
    function switchTo(t) { $$('.seg-item', seg).forEach((b) => b.classList.toggle('on', b.dataset.t === t)); (painters[t] || paintBase)(); }
    $$('.seg-item', seg).forEach((b) => b.onclick = () => switchTo(b.dataset.t));
    switchTo(initTab || 'base');
  }

  function openAddrModal(u, addrId, after) {
    const a = addrId ? JSON.parse(localStorage.getItem(K.address)).find((x) => x.id === addrId) : null;
    const body = el(`<div>
      <div class='form-item'><label>收货人</label><input id='ad-name' value='${a ? a.name : ''}'></div>
      <div class='form-item'><label>电话</label><input id='ad-phone' value='${a ? a.phone : ''}'></div>
      <div class='form-row'><div class='form-item'><label>省</label><input id='ad-prov' value='${a ? a.province : ''}'></div><div class='form-item'><label>市</label><input id='ad-city' value='${a ? a.city : ''}'></div><div class='form-item'><label>区</label><input id='ad-dist' value='${a ? a.district : ''}'></div></div>
      <div class='form-item'><label>详细地址</label><input id='ad-detail' value='${a ? a.detail : ''}'></div>
      <label style='font-size:13px;display:flex;align-items:center;gap:6px;margin-top:8px;cursor:pointer'><input type='checkbox' id='ad-def' ${a ? (a.isDefault ? 'checked' : '') : (!addrId ? 'checked' : '')} style='width:auto'> 设为默认地址</label>
    </div>`);
    openModal({ title: a ? '编辑地址' : '新增地址', width: 480, body, onOk: (close) => {
      const name = $('#ad-name', body).value.trim();
      const phone = $('#ad-phone', body).value.trim();
      const prov = $('#ad-prov', body).value.trim();
      const city = $('#ad-city', body).value.trim();
      const dist = $('#ad-dist', body).value.trim();
      const detail = $('#ad-detail', body).value.trim();
      const isDef = $('#ad-def', body).checked;
      if (!name || !phone || !detail) { toast('请填写收货人、电话、详细地址', 'error'); return; }
      const all = JSON.parse(localStorage.getItem(K.address));
      let newId = addrId;
      if (!addrId) { newId = gid(K.address); all.push({ id: newId, userId: u.id, userName: u.userName, name, phone, province: prov, city, district: dist, detail, isDefault: isDef }); }
      else { const cur = all.find((x) => x.id === addrId); Object.assign(cur, { name, phone, province: prov, city, district: dist, detail, isDefault: isDef }); }
      if (isDef) { all.forEach((x) => { if (x.userId === u.id) x.isDefault = (x.id === newId); }); u.defaultAddrId = newId; }
      save(K.address, all);
      const us = JSON.parse(localStorage.getItem(K.user)); const cu = us.find((x) => x.id === u.id); cu.defaultAddrId = u.defaultAddrId; save(K.user, us);
      close(); toast(a ? '地址已更新' : '地址已新增', 'success'); if (after) after();
    } });
  }

  /* ============================================================
     商家入驻（申请 → 平台审核 闭环）
     ============================================================ */
  registerView('/biz/onboard', '商家入驻', (c) => {
    const ob = JSON.parse(localStorage.getItem(K.onboard));
    const steps = ['提交资料', '平台审核', '签署协议', '开通店铺'];
    const cur = { none: 0, '待审核': 1, '已驳回': 0, '已通过': 3 }[ob.status] || 0;
    c.appendChild(el(`<div class="page-head"><div class="page-title">商家入驻</div></div>`));
    c.appendChild(el(`<div class="stepper">${steps.map((s, i) => `<div class="step ${i < cur ? 'done' : ''} ${i === cur ? 'active' : ''}"><div class="dot">${i < cur ? '✓' : i + 1}</div><div class="stxt">${s}</div></div>`).join('')}</div>`));

    if (ob.status === 'none' || ob.status === '已驳回') {
      const reason = ob.status === '已驳回' ? `<div class="alert alert-red">上次入驻被驳回：${ob.rejectReason || '资质不全'}，请修改后重新提交。</div>` : '';
      const form = el(`<div class="card" style="margin-top:16px">${reason}
        <div class="chart-title">入驻资料</div>
        <div class="form-row"><div class="form-item"><label>店铺名称 *</label><input id="o-name" value="${ob.info ? ob.info.name : ''}" placeholder="如：极客租玩旗舰店"></div>
          <div class="form-item"><label>经营类目 *</label><select id="o-cat"><option>游戏机主机</option><option>游戏手柄配件</option><option>VR设备</option><option>游戏光盘</option></select></div></div>
        <div class="form-row"><div class="form-item"><label>联系人 *</label><input id="o-contact" value="${ob.info ? ob.info.contact : ''}" placeholder="负责人姓名"></div>
          <div class="form-item"><label>联系电话 *</label><input id="o-phone" value="${ob.info ? ob.info.phone : ''}" placeholder="11位手机号"></div></div>
        <div class="form-row"><div class="form-item"><label>身份证号</label><input id="o-id" value="${ob.info ? ob.info.idcard : ''}" placeholder="用于实名认证"></div>
          <div class="form-item"><label>营业执照号</label><input id="o-lic" value="${ob.info ? ob.info.lic : ''}" placeholder="统一社会信用代码"></div></div>
        <div class="form-item"><label>结算账户（收款银行卡）</label><input id="o-bank" value="${ob.info ? ob.info.bank : ''}" placeholder="如：招商银行 ****8888"></div>
        <div class="form-item" style="margin-top:12px"><label>资质证件</label><div class="upload-box">📎 上传营业执照 / 身份证（演示，可多张）</div></div>
        <div style="margin-top:16px"><button class="btn btn-primary" id="o-submit">提交入驻申请</button></div>
      </div>`);
      c.appendChild(form);
      $('#o-submit', form).onclick = () => {
        const name = $('#o-name', form).value.trim(), contact = $('#o-contact', form).value.trim(), phone = $('#o-phone', form).value.trim();
        if (!name || !contact || !phone) { toast('请填写店铺名称、联系人和电话', 'error'); return; }
        const info = { name, cat: $('#o-cat', form).value, contact, phone, idcard: $('#o-id', form).value, lic: $('#o-lic', form).value, bank: $('#o-bank', form).value };
        const ml = JSON.parse(localStorage.getItem(K.merchant));
        const merchant = { id: gid(K.merchant), name, contact, phone, status: '待审核', createTime: fmtDate(), rejectReason: '' };
        ml.push(merchant); save(K.merchant, ml);
        save(K.onboard, { status: '待审核', merchantId: merchant.id, info });
        toast('入驻申请已提交，等待平台审核', 'success'); RY.rerender();
      };
    } else if (ob.status === '待审核') {
      c.appendChild(el(`<div class="card" style="margin-top:16px;text-align:center;padding:40px">
        <div style="font-size:48px">⏳</div>
        <div style="font-size:18px;font-weight:600;margin:12px 0">资料审核中</div>
        <div style="color:#888">平台正在审核「${ob.info.name}」的入驻资料，预计 1-3 个工作日。</div>
        <div style="margin-top:18px"><button class="btn" id="go-review">前往平台「商家管理」审核（演示）</button></div>
      </div>`));
      $('#go-review', c).onclick = () => RY.openTab('/biz/platform/merchant');
    } else if (ob.status === '已通过') {
      c.appendChild(el(`<div class="card" style="margin-top:16px;text-align:center;padding:40px">
        <div style="font-size:48px">🎉</div>
        <div style="font-size:18px;font-weight:600;margin:12px 0">店铺已开通</div>
        <div style="color:#888">恭喜，「${ob.info.name}」已完成入驻，现在可以在「设备管理」发布商品、接收订单了。</div>
        <div style="margin-top:18px"><button class="btn btn-primary" id="go-device">去设备管理发布商品</button></div>
      </div>`));
      $('#go-device', c).onclick = () => RY.openTab('/biz/device');
    }
  });

  /* ============================================================
     注入菜单：商家端 / 平台端 / 商家入驻
     ============================================================ */
  MENUS.push(
    { title: '商家端', icon: '🏪', children: [
      { title: '商家工作台', path: '/biz/merchant/dashboard' },
      { title: '设备管理', path: '/biz/device' },
      { title: '订单管理', path: '/biz/order' },
      { title: '售后管理', path: '/biz/aftersale' },
      { title: '财务管理', path: '/biz/finance' },
      { title: '结算管理', path: '/biz/settlement' },
    ]},
    { title: '商家入驻', icon: '📝', children: [
      { title: '商家入驻', path: '/biz/onboard' },
    ]},
    { title: '平台端', icon: '🛡️', children: [
      { title: '商家管理', path: '/biz/platform/merchant' },
      { title: '商品审核', path: '/biz/platform/goods-audit' },
      { title: '优惠券管理', path: '/biz/platform/coupon' },
      { title: '用户管理', path: '/biz/platform/user' },
      { title: '结算审核', path: '/biz/platform/settle-audit' },
      { title: '统计分析', path: '/biz/platform/stats' },
      { title: '系统配置', path: '/biz/platform/config' },
    ]},
  );
})();
