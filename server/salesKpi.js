// Operator (sales) KPI: lead -> trial -> stayed. Pure functions, no I/O.
// Rules are kept as versions {from:'YYYY-MM', ...}: a change applies from its month, earlier months keep their own rule.


/** Bosqichlar. bitrix — Bitrix24'dagi bosqich nomi (STATUS_ID keyin moslashtiriladi). */
const STAGES = [
  { code: 'NEW',       name: 'Yangi lid',                          owner: 'seller' },
  { code: 'QUALIFIED', name: 'Sifatli lid',                        owner: 'seller' },
  { code: 'INFORMED',  name: 'Probnik haqida ma’lumot berildi', owner: 'seller' },
  { code: 'AGREED',    name: 'Qo‘shilaman dedi',              owner: 'seller' },
  { code: 'TRIAL_SET', name: 'Probnik kuni belgilandi',            owner: 'seller' },
  { code: 'NO_SHOW',   name: 'Qatnashmadi – qayta aloqa',      owner: 'admin' },
  { code: 'ATTENDED',  name: 'Probnikda qatnashdi',                owner: 'admin' },
  { code: 'PAID',      name: 'To‘lov qildi',                  owner: 'admin' },
  { code: 'JUNK',      name: 'Chiqitga chiqdi',                    owner: 'external' },
];
const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.code, i]));
const SELLER_STAGES = STAGES.filter(s => s.owner === 'seller').map(s => s.code);

/** Telefon raqamini solishtirish uchun: faqat raqamlar, oxirgi 9 ta (998 kodisiz). */
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/** Sotuvchi qoidasi shu oy uchun: versiyalardan from <= month bo'lgan eng oxirgisi. */
function ruleFor(config, month) {
  const versions = (config && config.salesHistory) || [];
  let found = null;
  for (const v of versions) if (v.from <= month && (!found || v.from >= found.from)) found = v;
  return found || null;
}

/** Telefon bo'yicha birinchi marta sanaladigan lidlar (qatnashgan probnik va birinchi to'lov). */
function creditedSets(leads) {
  const byDate = (field) => leads.slice().sort((a, b) =>
    String(field(a) || '9999').localeCompare(String(field(b) || '9999')) || String(a.id).localeCompare(String(b.id)));
  const attended = new Set(), paid = new Set(), registered = new Set(), seenA = new Set(), seenP = new Set(), seenR = new Set();
  for (const l of byDate(x => x.registeredAt)) {
    if (!l.registeredAt) continue;
    const key = normalizePhone(l.phone); if (seenR.has(key)) continue; seenR.add(key); registered.add(l.id);
  }
  for (const l of byDate(x => x.trialDate)) {
    if (l.attended !== true || !l.trialDate) continue;
    const key = normalizePhone(l.phone); if (seenA.has(key)) continue; seenA.add(key); attended.add(l.id);
  }
  for (const l of byDate(x => x.firstPayment && x.firstPayment.date)) {
    if (!l.firstPayment || !(Number(l.firstPayment.amount) > 0)) continue;
    const key = normalizePhone(l.phone); if (seenP.has(key)) continue; seenP.add(key); paid.add(l.id);
  }
  return { attended, paid, registered };
}

function uniqueByPhone(list) {
  const seen = new Set(); const out = [];
  for (const l of list) { const k = normalizePhone(l.phone); if (seen.has(k)) continue; seen.add(k); out.push(l); }
  return out;
}

/**
 * Stavka qismi (probnik yoki qolgan):
 *  {mode:'fixed', unit, value}                       — doimiy
 *  {mode:'tiered', apply:'marginal'|'all', tiers:[{from:0,unit,value},{from:60,unit,value},...]}
 *   'from' — "shu sondan OSHSA": from=60 bo'lsa 61-o'quvchidan boshlab.
 *   'marginal' — yuqori stavka faqat chegaradan keyingilarga; 'all' — chegara oshsa oyning hammasiga.
 * Eski yozuv {unit, value} doimiy deb o'qiladi.
 */
function normalizePart(part) {
  if (!part) return null;
  // By conversion: the rate depends on the month's conversion percent ('from' = percent, "from this percent up", 0 first).
  // metric 'qualified' = students who stayed / qualified leads; 'trial' = students who stayed / students who came to the trial.
  if (part.mode === 'conversion') {
    const tiers = (part.tiers || []).map(t => ({ from: Math.max(0, Number(t.from) || 0), unit: t.unit === 'percent' ? 'percent' : 'amount', value: Number(t.value) || 0 }))
      .sort((a, b) => a.from - b.from);
    if (!tiers.length || tiers[0].from !== 0) tiers.unshift({ from: 0, unit: (tiers[0] && tiers[0].unit) || 'amount', value: 0 });
    return { mode: 'conversion', metric: part.metric === 'trial' ? 'trial' : 'qualified', tiers, basis: part.basis === 'registration' ? 'registration' : 'payment' };
  }
  if (part.mode === 'tiered') {
    const tiers = (part.tiers || []).map(t => ({ from: Math.max(0, Number(t.from) || 0), unit: t.unit === 'percent' ? 'percent' : 'amount', value: Number(t.value) || 0 }))
      .sort((a, b) => a.from - b.from);
    if (!tiers.length || tiers[0].from !== 0) tiers.unshift({ from: 0, unit: (tiers[0] && tiers[0].unit) || 'amount', value: 0 });
    return { mode: 'tiered', apply: part.apply === 'all' ? 'all' : 'marginal', tiers, basis: part.basis === 'registration' ? 'registration' : 'payment' };
  }
  return { mode: 'fixed', unit: part.unit === 'percent' ? 'percent' : 'amount', value: Number(part.value) || 0, basis: part.basis === 'registration' ? 'registration' : 'payment' };
}
function tierFor(part, n) { // n-o'quvchi (1 dan) yoki jami soni uchun bosqich
  let found = part.tiers[0];
  for (const t of part.tiers) if (n > t.from) found = t;
  return found;
}
/** The tier a conversion percent falls in: the highest step whose 'from' it has reached. */
function conversionTier(part, pct) {
  let found = part.tiers[0];
  for (const t of part.tiers) if (pct >= t.from) found = t;
  return found;
}
/** items: [{base}] sanaga ko'ra tartiblangan; base — foiz olinadigan summa. ctx.conv = { qualified, trial } (percents) for conversion steps. */
function payFor(part, items, ctx = {}) {
  part = normalizePart(part);
  if (!part) return { amount: 0, lines: [] };
  const rateOf = (rate, base) => rate.unit === 'percent' ? base * rate.value / 100 : rate.value;
  const convRate = part.mode === 'conversion' ? conversionTier(part, Number(ctx.conv && ctx.conv[part.metric]) || 0) : null;
  const lines = items.map((it, i) => {
    const rate = part.mode === 'fixed' ? part : part.mode === 'conversion' ? convRate : tierFor(part, part.apply === 'all' ? items.length : i + 1);
    return { ...it, rate, amount: rateOf(rate, Number(it.base) || 0) };
  });
  return { amount: Math.round(lines.reduce((t, l) => t + l.amount, 0)), lines, part };
}
/** Keyingi bosqichga yetish uchun maslahat. daysLeft — oy tugashigacha qolgan kunlar (bugun ham). */
function nextStep(part, count, daysLeft) {
  part = normalizePart(part);
  if (!part || part.mode !== 'tiered') return null;
  // keyingi bosqich: from >= count, lekin 0-bosqichning o'zi (from:0) emas — u allaqachon amalda
  const next = part.tiers.find(t => t.from > 0 && t.from >= count);
  if (!next) return null;
  const need = next.from + 1 - count;
  return { need, target: next.from + 1, rate: next, apply: part.apply, perDay: daysLeft > 0 ? Math.ceil(need / daysLeft) : null, daysLeft,
    later: part.tiers.filter(t => t.from > next.from).map(t => ({ target: t.from + 1, rate: t, perDay: daysLeft > 0 ? Math.ceil((t.from + 1 - count) / daysLeft) : null })) };
}

/** Operatorning oylik KPI kartasi. month = 'YYYY-MM'. today — maslahat uchun (ixtiyoriy). */
function sellerMonth({ leads, sellerId, month, config, today, admins }) {
  const inMonth = d => Boolean(d) && d.startsWith(month);
  const rule = ruleFor(config, month);
  // An admin's KPI looks at the trials of their own format (online / offline), an operator's at the leads they brought in.
  // forceRole: a trial admin whose KPI is not set to Sales yet still gets the admin view of their trials (no pay from it).
  const asAdmin = Boolean((rule && rule.role === 'admin') || (!rule && config && config.forceRole === 'admin'));
  const mine = asAdmin ? leads.filter(l => responsibleAdmin(l, admins || {}) === sellerId) : leads.filter(l => l.sellerId === sellerId);
  const credited = creditedSets(leads);
  const leadsGiven = uniqueByPhone(mine.filter(l => inMonth(l.createdAt) && l.stage !== 'JUNK')).length;
  const trialsSet = uniqueByPhone(mine.filter(l => inMonth(l.trialDate) && l.stage !== 'JUNK' && STAGE_INDEX[l.stage] >= STAGE_INDEX.TRIAL_SET)).length;
  const attendedList = mine.filter(l => credited.attended.has(l.id) && inMonth(l.trialDate))
    .sort((a, b) => a.trialDate.localeCompare(b.trialDate) || String(a.id).localeCompare(String(b.id)));
  const paidList = mine.filter(l => credited.paid.has(l.id) && inMonth(l.firstPayment.date))
    .sort((a, b) => a.firstPayment.date.localeCompare(b.firstPayment.date) || String(a.id).localeCompare(String(b.id)));
  const firstPaymentsSum = paidList.reduce((t, l) => t + Number(l.firstPayment.amount), 0);
  const registeredList = mine.filter(l => credited.registered.has(l.id) && inMonth(l.registeredAt))
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt) || String(a.id).localeCompare(String(b.id)));
  // "Qoldi" qanday sanaladi: 1-to'lov (foiz 1-to'lovdan) yoki ro'yxatdan o'tish (faqat summa; foiz uchun asos yo'q)
  const saleBasis = rule && rule.sale && rule.sale.basis === 'registration' ? 'registration' : 'payment';
  const stayedList = saleBasis === 'registration' ? registeredList : paidList;
  const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
  // Conversion figures: all leads of the month (junk too), the qualified ones, and the students who stayed.
  const leadsAll = uniqueByPhone(mine.filter(l => inMonth(l.createdAt))).length;
  const qualifiedList = uniqueByPhone(mine.filter(l => inMonth(l.createdAt) && l.stage !== 'JUNK' && STAGE_INDEX[l.stage] >= STAGE_INDEX.QUALIFIED));
  const convQualified = pct(stayedList.length, qualifiedList.length);
  const convTrial = pct(stayedList.length, attendedList.length);
  const convOverall = pct(stayedList.length, leadsAll);
  const ctx = { conv: { qualified: convQualified, trial: convTrial } };
  const trial = payFor(rule && rule.trial, attendedList.map(l => ({ id: l.id, base: l.coursePrice })), ctx);
  const sale = payFor(rule && rule.sale, saleBasis === 'registration'
    ? registeredList.map(l => ({ id: l.id, base: 0 }))
    : paidList.map(l => ({ id: l.id, base: l.firstPayment.amount })), ctx);
  // Trials of the month that did not (yet) count: the student did not come, or the trial is not finished.
  const attendedIds = new Set(attendedList.map(l => l.id));
  const missedList = uniqueByPhone(mine.filter(l => inMonth(l.trialDate) && l.stage !== 'JUNK' && STAGE_INDEX[l.stage] >= STAGE_INDEX.TRIAL_SET && !attendedIds.has(l.id)));
  const fixed = rule ? Number(rule.fixed) || 0 : 0;
  let daysLeft = null;
  if (today && today.startsWith(month)) {
    const [y, m] = month.split('-').map(Number);
    daysLeft = new Date(Date.UTC(y, m, 0)).getUTCDate() - Number(today.slice(8, 10)) + 1;
  }
  return {
    month, rule,
    leadsGiven, trialsSet, leadsAll, qualifiedCount: qualifiedList.length, convQualified, convTrial, convOverall, role: asAdmin ? 'admin' : 'operator', missedLeads: missedList,
    attended: attendedList.length,
    conversion: pct(attendedList.length, leadsGiven),          // lid → probnikka keldi
    conversions: { leadToTrial: pct(attendedList.length, leadsGiven), leadToSale: pct(stayedList.length, leadsGiven), trialToSale: pct(stayedList.length, attendedList.length) },
    saleBasis, stayedCount: stayedList.length, stayedLeads: stayedList,
    registeredCount: registeredList.length, registeredLeads: registeredList,
    paidCount: paidList.length, firstPaymentsSum,
    trialPay: trial.amount, saleBonus: sale.amount, fixed,
    total: fixed + trial.amount + sale.amount,
    trialLines: trial.lines, saleLines: sale.lines,
    attendedLeads: attendedList, paidLeads: paidList,
    next: daysLeft == null ? null : { trial: nextStep(rule && rule.trial, attendedList.length, daysLeft), sale: nextStep(rule && rule.sale, stayedList.length, daysLeft) },
    daysLeft,
    ruleMissing: !rule,
  };
}

/** Qoidaning oddiy so'zli tavsifi. money — summani formatlovchi funksiya. */
function describeRule(rule, money) {
  if (!rule) return 'Operator KPI qoidasi kiritilmagan.';
  const m = money || (n => Number(n).toLocaleString('uz-UZ') + ' so‘m');
  const rateText = (r, pctBase) => r.unit === 'percent' ? `${pctBase} ${r.value}%` : m(r.value);
  const partText = (raw, what, pctBase) => {
    const p = normalizePart(raw); if (!p) return null;
    if (p.mode === 'fixed') return p.value > 0 ? `${what} ${rateText(p, pctBase)}` : null;
    if (!p.tiers.some(t => t.value > 0)) return null;
    if (p.mode === 'conversion') return `${p.metric === 'trial' ? 'probnikdan to‘lovga' : 'sifatli'} konversiyaga qarab, 1 o‘quvchi uchun: ` + p.tiers.map(t => `${t.from}% dan → ${rateText(t, pctBase)}`).join(', ');
    const steps = p.tiers.map((t, i) => (i === 0 ? '' : `${t.from} tadan oshsa `) + rateText(t, pctBase)).join(', ');
    return `${what} ${steps} (${p.apply === 'all' ? 'chegara oshsa butun oyga' : 'chegaradan keyingilarga'})`;
  };
  const parts = [partText(rule.trial, 'probnikka olib kelgan har bir o‘quvchi uchun', 'kurs narxining'),
                 partText(rule.sale, rule.sale && rule.sale.basis === 'registration' ? 'ro‘yxatdan o‘tgan har bir o‘quvchi uchun' : 'o‘qishda qolgan (1-to‘lov) har bir o‘quvchi uchun', '1-to‘lovning')].filter(Boolean);
  let text = parts.length ? parts.join(' + ') : 'probnik va qolgan o‘quvchi uchun stavka kiritilmagan';
  text = text[0].toUpperCase() + text.slice(1);
  if (Number(rule.fixed) > 0) text = `Fiksa ${m(rule.fixed)} + ` + text[0].toLowerCase() + text.slice(1);
  return text + '.';
}

/** Sotuvchi bosqichni o'zgartira oladimi (admin bosqichlari unga yopiq). */
function canSellerSet(stage) { return SELLER_STAGES.includes(stage); }
/** Probnikni qaysi admin belgilaydi: formatga qarab. admins = {online:id, offline:id} */
function responsibleAdmin(lead, admins) { return lead.format === 'online' ? admins.online : admins.offline; }


export { STAGES, STAGE_INDEX, SELLER_STAGES, normalizePhone, ruleFor, sellerMonth, describeRule, canSellerSet, responsibleAdmin, creditedSets, normalizePart, payFor, nextStep };
