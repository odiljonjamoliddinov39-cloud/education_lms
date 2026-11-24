import { partShort } from '../lib/financeUtil.js';

// Strings for the operators' side of the report: rates, leads and trials, and the connections to other systems.

const stageNames = {
  en: { NEW: 'New lead', QUALIFIED: 'Qualified lead', INFORMED: 'Told about the trial', AGREED: 'Agreed to join', TRIAL_SET: 'Trial day set', NO_SHOW: 'Did not come', ATTENDED: 'Came to the trial', PAID: 'Paid', JUNK: 'Junk' },
  ru: { NEW: 'Новый лид', QUALIFIED: 'Качественный лид', INFORMED: 'Рассказали о пробном', AGREED: 'Согласился', TRIAL_SET: 'Назначен день пробного', NO_SHOW: 'Не пришёл', ATTENDED: 'Пришёл на пробное', PAID: 'Оплатил', JUNK: 'Брак' },
  uz: { NEW: 'Yangi lid', QUALIFIED: 'Sifatli lid', INFORMED: 'Probnik haqida aytildi', AGREED: 'Qo‘shilaman dedi', TRIAL_SET: 'Probnik kuni belgilandi', NO_SHOW: 'Kelmadi', ATTENDED: 'Probnikka keldi', PAID: 'To‘lov qildi', JUNK: 'Chiqitga chiqdi' },
};
const extStages = {
  en: { NEW: 'New lead', TRIAL_SET: 'Trial day set → "on the way" here', JUNK: 'Junk' },
  ru: { NEW: 'Новый лид', TRIAL_SET: 'Назначен пробный → здесь «в пути»', JUNK: 'Брак' },
  uz: { NEW: 'Tushgan lid', TRIAL_SET: 'Probnik belgilandi → LMSda «yo‘lda»', JUNK: 'Chiqitga chiqdi' },
};
const hist = (v, t) => `${t.fixed} ${Math.round(v.fixed || 0).toLocaleString('en-US').replace(/,/g, ' ')} · ${t.trial} ${partShort(v.trial)} · ${t.stay} ${partShort(v.sale)}`;

export const salesStrings = {
  en: {
    stages: stageNames.en, modeLabel: 'Operator (leads → trial → stayed)', trialsBlock: 'Trials to confirm', connections: 'Connections', salesSettings: 'Operators',
    kpi: {
      source: 'Where the data comes from', internal: 'Inside the LMS', external: 'Outside CRM (Bitrix24)', trialTitle: 'For bringing a student to the trial', saleTitle: 'For a student who stayed',
      hintTrialFixed: (u) => (u === 'percent' ? 'A percent of the course price for each student who came to the trial.' : 'Number of students who came × this amount.'),
      hintTrialTier: 'By how many came to the trial in the month. Counting starts from zero every month.',
      hintSaleFixed: (u, b) => (b === 'registration' ? 'This amount for each student who joined a group.' : u === 'amount' ? 'This amount for each student who made the first payment.' : 'A percent of the first payments.'),
      hintSaleTier: 'By how many stayed in the month. Counting starts from zero every month.',
      note: (m) => `The fixed salary is the "Fixed salary" field above. A change applies from ${m}; closed months keep their rates. One student (by phone number) is counted once.`,
      history: (n) => `Rate history (${n})`, historyRow: (v) => hist(v, { fixed: 'fixed', trial: 'trial', stay: 'stayed' }),
      unit: 'Unit', unitAmount: 'Amount (UZS)', unitPercent: 'Percent (%)', sum: 'Amount, UZS', fixedMode: 'One rate', tieredMode: 'By count', basis: 'Counted as stayed', basisPayment: 'On the first payment', basisRegistration: 'On joining a group (amount only)',
      apply: 'The higher rate applies', marginal: 'Only to those after the step', applyAll: 'When the step is passed — to the whole month', fromZero: 'from 0', after: 'and more', addStep: '+ Add a step', removeStep: 'Remove the step',
    },
    card: {
      cardTitle: 'Operator KPI', cTrial: 'Came to the trial', cSale: 'Stayed (sale)', cTotal: 'TOTAL pay', withFixed: 'fixed included', noFixed: 'no fixed part', convTitle: 'Conversion', goalTitle: 'Daily goal', reminder: 'Reminder', goalHead: 'Daily goal', month: 'Month',
      noRule: 'The operator rates are not set yet.', leads: 'Leads', trialsSet: 'Trials set', attended: 'Came to the trial', stayed: 'Stayed', leadToTrial: 'Lead → trial', leadToSale: 'Lead → stayed', trialToSale: 'Trial → stayed',
      chekTrial: 'Trial rate', chekSale: 'Stay rate', nextChek: (r, n) => `next rate ${r} — ${n} more`, topChek: 'highest rate', onWay: 'On the way', sales: 'Sales',
      lampOff: (l, d) => `${l}: ${d} today · no daily plan set.`, lamp: (l, d, p, left) => `${l}: ${d} / ${p} today — ${left} more to go.`, lampDone: (l, d, p) => `${l} plan done: ${d} / ${p} today.`,
      dailyPlan: 'Daily plan', savePlan: 'Save plan', check: 'Check', trialPay: 'Came to the trial', salePay: (b) => (b === 'registration' ? 'Stayed (joined)' : 'Stayed (first payment)'), fixedPay: 'Fixed', total: 'TOTAL',
      percentOf: (base, p) => `${p}% of ${base}`,
    },
    leads: {
      title: (n) => `Trial students (${n})`, adminTitle: 'Trials to confirm', adminHint: 'You mark who came and the first payment here. The operator does not touch these steps.', add: '+ Add a trial student', name: 'Full name', phone: 'Phone', format: 'Format', online: 'Online', offline: 'Offline',
      course: 'Course', stage: 'Stage', trialDay: 'Trial day', operator: 'Operator', save: 'Save', cancel: 'Cancel', student: 'Student', formatCourse: 'Format · course', result: 'Result (admin)', duplicate: 'Repeated number · counted once', from: (s) => `from ${s}`,
      paid: (a) => `Paid · ${a}`, auto: 'found in Payments', came: 'Came', notCame: 'Did not come', cameTag: 'Came', notCameTag: 'Did not come', register: 'Joined', registeredOn: (d) => `Joined ${d}`, pay: 'Paid', amount: 'Amount', adminWill: 'The admin will mark it', empty: 'No trial students yet.',
    },
    team: { accessTitle: 'Access to the General report', accessHint: 'The people ticked see the "General report" (income, expenses, net profit, cash) and the "Check" in an operator\'s pay. The others see only their own "Report". At least one person must stay ticked.', trialTitle: 'Trial responsibles', trialHint: 'After the trial, "Came / Did not come" and the payment are marked by this admin. One admin can do both for now.', offline: 'Offline trial', online: 'Online trial', none: 'Not picked', viewersTitle: 'Who sees the operators\' conversion', viewersHint: 'The "Conversion" part of an operator\'s card is shown only to the people ticked here. An operator who is not ticked does not see it either.', toolsTitle: 'Report tools', toolsHint: 'Excel export of the report and the import of the old KPI sheet.' },
    settings: { title: 'Operators: who confirms and who sees', trialHint: 'After the trial, "came / did not come" and the first payment are marked by this admin. One person can do both.', viewersHint: 'Who sees the operators\' conversion numbers:', offline: 'Offline trials', online: 'Online trials', none: 'Not picked', save: 'Save', cancel: 'Cancel' },
    integrations: {
      title: 'Connections', lead: 'Only three things come from another system: **a new lead** (under their own operator), **a trial day set** and **a lead that went to junk**. Notes, calls and other stages are not taken.',
      flow: ['**A trial day set** → shows in the LMS under the operator as **"on the way"**; it does not count in the KPI.', 'When the student comes, the admin marks **"Came"** in the LMS → the trial goes to the operator\'s KPI. If not — it stays "on the way".', '**A sale** is the first payment in the LMS, tied to the lead by phone number. A sale without a trial counts too.', 'The KPI goes to **whoever sold**: the operator responsible at the time of "came" or of the payment.'],
      services: { bitrix24: { name: 'Bitrix24', sub: 'CRM: leads, stages, operators' }, amocrm: { name: 'amoCRM', sub: 'CRM: leads and pipeline stages' }, api: { name: 'Other system (API)', sub: 'Site form, Telegram bot, another CRM — sends leads' } },
      connectedBy: (w, d) => `Connected by ${w} · ${d}`, on: 'Connected', off: 'Not connected', off2: 'Disconnect', offAgain: 'Really disconnect? Press again', copy: 'Copy', copied: 'Copied.', verify: 'Check the connection',
      verifiedOk: (n) => `Connected: ${n} stages found.`, savedValue: (v) => `Saved: ${v} (type a new one to change)`, noOperators: 'No one is in the Operator category yet.', operators: 'Operators', address: 'Address', set: 'set',
      lastSync: (t) => `Last check ${t}`, sync: 'Check now', synced: (n) => `${n} leads updated.`, save: 'Save', connect: 'Connect', close: 'Close', saved: 'Saved.', newKeyMade: 'A new key was made. The old one no longer works.', stages: extStages.en,
      bx: {
        webhookTitle: 'Create a webhook in Bitrix24', webhookSteps: ['Bitrix24 → Applications → Developer resources → Other → Incoming webhook.', 'Permissions: CRM (crm) and Users (user).', 'After saving, copy the address and paste it below.'],
        stagesTitle: 'Stage match', stagesHint: 'Only 3 stages are needed — their codes in Bitrix24 (STATUS_ID). The rest are ignored.', trialField: 'Field with the trial day (optional, UF_CRM_…)',
        usersHint: 'Who in Bitrix24 (ASSIGNED_BY_ID) is which operator. The lead goes under that operator.', eventsTitle: 'Send at once (outgoing webhook)', eventsHint: 'In Bitrix24 create an outgoing webhook, events ONCRMLEADADD and ONCRMLEADUPDATE, with this address. The LMS also checks every hour for lost messages.',
        eventsNote: 'The LMS asks Bitrix24 for the lead itself, so nothing in the message is trusted.', appToken: 'application_token (optional, checked when set)',
      },
      amo: { title: 'Create an integration in amoCRM', steps: ['amoCRM → amoMarket → ⋯ → Create integration (private).', 'In "Keys and permissions" make a long-lived key.'], secret: 'Long-lived key', stagesTitle: 'Stage match (pipeline status_id)', userId: 'amoCRM user ID', eventsTitle: 'Quick updates', },
      api: {
        how: 'How it works', howText: 'Another system (site form, Telegram bot, Google Forms, another CRM) sends each new lead to the LMS with a POST request. The LMS checks the key, drops a repeated phone number and puts the lead under the operator.',
        keyTitle: 'Address and key', url: 'Address (POST)', key: 'Key (header: Authorization: Bearer …)', keyNote: 'Give the key only to a trusted system. If it leaks, make a new one.', noKey: 'No key yet.', newKey: 'Make a new key', makeKey: 'Make a key and connect',
        dataTitle: 'What to send (JSON)', dataNote: 'stage is NEW, TRIAL_SET or JUNK (a trial day goes in trial_date). The same external_id again updates the lead.',
      },
    },
  },
  ru: {
    stages: stageNames.ru, modeLabel: 'Оператор (лид → пробное → остался)', trialsBlock: 'Пробные для подтверждения', connections: 'Подключения', salesSettings: 'Операторы',
    kpi: {
      source: 'Откуда данные', internal: 'Внутри LMS', external: 'Внешняя CRM (Bitrix24)', trialTitle: 'За приведённого на пробное', saleTitle: 'За оставшегося учиться',
      hintTrialFixed: (u) => (u === 'percent' ? 'Процент от цены курса за каждого, кто пришёл на пробное.' : 'Число пришедших на пробное × эта сумма.'),
      hintTrialTier: 'По числу пришедших на пробное за месяц. Счёт каждый месяц начинается с нуля.',
      hintSaleFixed: (u, b) => (b === 'registration' ? 'Эта сумма за каждого, принятого в группу.' : u === 'amount' ? 'Эта сумма за каждого, кто сделал первую оплату.' : 'Процент от первых оплат.'),
      hintSaleTier: 'По числу оставшихся за месяц. Счёт каждый месяц начинается с нуля.',
      note: (m) => `Фиксированная часть — поле «Фикс» выше. Изменение действует с ${m}; закрытые месяцы сохраняют свои ставки. Один ученик (по номеру телефона) считается один раз.`,
      history: (n) => `История ставок (${n})`, historyRow: (v) => hist(v, { fixed: 'фикс', trial: 'пробное', stay: 'остался' }),
      unit: 'Единица', unitAmount: 'Сумма (сум)', unitPercent: 'Процент (%)', sum: 'Сумма, сум', fixedMode: 'Одна ставка', tieredMode: 'По количеству', basis: 'Считать «остался»', basisPayment: 'При первой оплате', basisRegistration: 'При приёме в группу (только сумма)',
      apply: 'Высокая ставка действует', marginal: 'Только для тех, кто после порога', applyAll: 'При превышении порога — на весь месяц', fromZero: 'с 0', after: 'и больше', addStep: '+ Добавить порог', removeStep: 'Убрать порог',
    },
    card: {
      cardTitle: 'KPI оператора', cTrial: 'Пришли на пробное', cSale: 'Чек продаж', cTotal: 'ИТОГО зарплата', withFixed: 'с фиксой', noFixed: 'без фиксы', convTitle: 'Конверсия', goalTitle: 'Дневная цель', reminder: 'Напоминание', goalHead: 'Дневная цель', month: 'Месяц',
      noRule: 'Ставки оператора ещё не заданы.', leads: 'Лиды', trialsSet: 'Назначено пробных', attended: 'Пришли на пробное', stayed: 'Остались', leadToTrial: 'Лид → пробное', leadToSale: 'Лид → остался', trialToSale: 'Пробное → остался',
      chekTrial: 'Ставка за пробное', chekSale: 'Ставка за оставшегося', nextChek: (r, n) => `следующая ставка ${r} — ещё ${n}`, topChek: 'высшая ставка', onWay: 'В пути', sales: 'Продажи',
      lampOff: (l, d) => `${l}: сегодня ${d} · дневной план не задан.`, lamp: (l, d, p, left) => `${l}: сегодня ${d} / ${p} — осталось ${left}.`, lampDone: (l, d, p) => `План «${l}» выполнен: сегодня ${d} / ${p}.`,
      dailyPlan: 'Дневной план', savePlan: 'Сохранить план', check: 'Проверка', trialPay: 'Пришли на пробное', salePay: (b) => (b === 'registration' ? 'Остались (приняты)' : 'Остались (первая оплата)'), fixedPay: 'Фикс', total: 'ИТОГО',
      percentOf: (base, p) => `${p}% от ${base}`,
    },
    leads: {
      title: (n) => `Пробные ученики (${n})`, adminTitle: 'Пробные для подтверждения', adminHint: 'Здесь вы отмечаете, кто пришёл, и первую оплату. Оператор в этих шагах не участвует.', add: '+ Добавить пробного ученика', name: 'Имя фамилия', phone: 'Телефон', format: 'Формат', online: 'Онлайн', offline: 'Офлайн',
      course: 'Курс', stage: 'Этап', trialDay: 'День пробного', operator: 'Оператор', save: 'Сохранить', cancel: 'Отмена', student: 'Ученик', formatCourse: 'Формат · курс', result: 'Результат (админ)', duplicate: 'Повтор номера · считается один раз', from: (s) => `из ${s}`,
      paid: (a) => `Оплатил · ${a}`, auto: 'найдено в Оплатах', came: 'Пришёл', notCame: 'Не пришёл', cameTag: 'Пришёл', notCameTag: 'Не пришёл', register: 'Принят в группу', registeredOn: (d) => `Принят ${d}`, pay: 'Оплатил', amount: 'Сумма', adminWill: 'Отметит админ', empty: 'Пробных учеников пока нет.',
    },
    team: { accessTitle: 'Доступ к Общему отчёту', accessHint: 'Отмеченные сотрудники видят «Общий отчёт» (доходы, расходы, чистую прибыль, кассу) и «Проверку» в зарплате оператора. Остальные видят только свой «Отчёт». Должен остаться хотя бы один человек.', trialTitle: 'Ответственные за пробные', trialHint: 'После пробного «Пришёл / Не пришёл» и оплату отмечает этот админ. Пока один админ может делать оба.', offline: 'Офлайн пробное', online: 'Онлайн пробное', none: 'Не выбран', viewersTitle: 'Кто видит конверсию операторов', viewersHint: 'Раздел «Конверсия» в карточке оператора виден только отмеченным здесь. Оператор, не отмеченный здесь, его тоже не видит.', toolsTitle: 'Инструменты отчёта', toolsHint: 'Выгрузка отчёта в Excel и импорт старой таблицы KPI.' },
    settings: { title: 'Операторы: кто подтверждает и кто видит', trialHint: 'После пробного «пришёл / не пришёл» и первую оплату отмечает этот админ. Один человек может делать оба.', viewersHint: 'Кто видит конверсию операторов:', offline: 'Офлайн пробные', online: 'Онлайн пробные', none: 'Не выбран', save: 'Сохранить', cancel: 'Отмена' },
    integrations: {
      title: 'Подключения', lead: 'Из другой системы берутся только три вещи: **новый лид** (на своего оператора), **назначенный день пробного** и **лид, ушедший в брак**. Заметки, звонки и прочие этапы не берутся.',
      flow: ['**Назначен день пробного** → в LMS появляется у оператора как **«в пути»**; в KPI не идёт.', 'Когда ученик пришёл, админ в LMS отмечает **«Пришёл»** → пробное идёт в KPI оператора. Не пришёл — остаётся «в пути».', '**Продажа** — это первая оплата в LMS, связанная с лидом по номеру телефона. Продажа без пробного тоже считается.', 'KPI получает **тот, кто продал**: оператор, ответственный в момент «пришёл» или оплаты.'],
      services: { bitrix24: { name: 'Bitrix24', sub: 'CRM: лиды, этапы, операторы' }, amocrm: { name: 'amoCRM', sub: 'CRM: лиды и этапы воронки' }, api: { name: 'Другая система (API)', sub: 'Форма на сайте, Telegram-бот, другая CRM — присылает лиды' } },
      connectedBy: (w, d) => `Подключил ${w} · ${d}`, on: 'Подключено', off: 'Не подключено', off2: 'Отключить', offAgain: 'Точно отключить? Нажмите ещё раз', copy: 'Копировать', copied: 'Скопировано.', verify: 'Проверить подключение',
      verifiedOk: (n) => `Подключено: найдено этапов — ${n}.`, savedValue: (v) => `Сохранено: ${v} (введите новое, чтобы изменить)`, noOperators: 'В категории «Оператор» пока никого нет.', operators: 'Операторы', address: 'Адрес', set: 'задан',
      lastSync: (t) => `Последняя проверка ${t}`, sync: 'Проверить сейчас', synced: (n) => `Обновлено лидов: ${n}.`, save: 'Сохранить', connect: 'Подключить', close: 'Закрыть', saved: 'Сохранено.', newKeyMade: 'Создан новый ключ. Старый больше не работает.', stages: extStages.ru,
      bx: {
        webhookTitle: 'Создайте вебхук в Bitrix24', webhookSteps: ['Bitrix24 → Приложения → Ресурсы для разработчиков → Другое → Входящий вебхук.', 'Права: CRM (crm) и Пользователи (user).', 'После сохранения скопируйте адрес и вставьте ниже.'],
        stagesTitle: 'Соответствие этапов', stagesHint: 'Нужны только 3 этапа — их коды в Bitrix24 (STATUS_ID). Остальные игнорируются.', trialField: 'Поле с днём пробного (необязательно, UF_CRM_…)',
        usersHint: 'Кто в Bitrix24 (ASSIGNED_BY_ID) какой оператор. Лид попадает на этого оператора.', eventsTitle: 'Мгновенная отправка (исходящий вебхук)', eventsHint: 'В Bitrix24 создайте исходящий вебхук, события ONCRMLEADADD и ONCRMLEADUPDATE, с этим адресом. Раз в час LMS также проверяет потерянные сообщения.',
        eventsNote: 'LMS сама запрашивает лид у Bitrix24, поэтому данным из сообщения не доверяет.', appToken: 'application_token (необязательно, проверяется если задан)',
      },
      amo: { title: 'Создайте интеграцию в amoCRM', steps: ['amoCRM → amoMarket → ⋯ → Создать интеграцию (частную).', 'В «Ключи и доступы» создайте долгосрочный ключ.'], secret: 'Долгосрочный ключ', stagesTitle: 'Соответствие этапов (status_id воронки)', userId: 'ID пользователя amoCRM', eventsTitle: 'Быстрые обновления', },
      api: {
        how: 'Как это работает', howText: 'Другая система (форма на сайте, Telegram-бот, Google Forms, другая CRM) присылает каждый новый лид в LMS запросом POST. LMS проверяет ключ, убирает повтор номера и ставит лид на оператора.',
        keyTitle: 'Адрес и ключ', url: 'Адрес (POST)', key: 'Ключ (заголовок: Authorization: Bearer …)', keyNote: 'Давайте ключ только доверенной системе. Если утёк — создайте новый.', noKey: 'Ключа пока нет.', newKey: 'Создать новый ключ', makeKey: 'Создать ключ и подключить',
        dataTitle: 'Что отправлять (JSON)', dataNote: 'stage — NEW, TRIAL_SET или JUNK (день пробного — в trial_date). Тот же external_id ещё раз — лид обновляется.',
      },
    },
  },
  uz: {
    stages: stageNames.uz, modeLabel: 'Operator (lid → probnik → qoldi)', trialsBlock: 'Tasdiqlanadigan probniklar', connections: 'Ulanishlar', salesSettings: 'Operatorlar',
    kpi: {
      source: 'Ma’lumot manbai', internal: 'Ichki tizim (LMS)', external: 'Tashqi CRM (Bitrix24)', trialTitle: 'Probnikka olib kelgani uchun', saleTitle: 'O‘qishda qolgani uchun',
      hintTrialFixed: (u) => (u === 'percent' ? 'Probnikka kelgan har bir o‘quvchi uchun kurs narxining shu foizi.' : 'Probnikka kelganlar soni × shu summa.'),
      hintTrialTier: 'Oyda probnikka kelganlar soniga qarab. Sanash har oy noldan boshlanadi.',
      hintSaleFixed: (u, b) => (b === 'registration' ? 'Guruhga qabul qilingan har bir o‘quvchi uchun shu summa.' : u === 'amount' ? '1-to‘lov qilgan har bir o‘quvchi uchun shu summa.' : '1-to‘lovlar summasining shu foizi.'),
      hintSaleTier: 'Oyda o‘qishda qolganlar soniga qarab. Sanash har oy noldan boshlanadi.',
      note: (m) => `Fiksa — yuqoridagi «Fiksa» maydoni. O‘zgarish ${m} oyidan kuchga kiradi; yopilgan oylar o‘z stavkasini saqlaydi. Bir o‘quvchi (telefon raqami bo‘yicha) bir marta sanaladi.`,
      history: (n) => `Stavka tarixi (${n})`, historyRow: (v) => hist(v, { fixed: 'fiksa', trial: 'probnik', stay: 'qoldi' }),
      unit: 'Birlik', unitAmount: 'Summa (so‘m)', unitPercent: 'Foiz (%)', sum: 'Summa, so‘m', fixedMode: 'Doimiy', tieredMode: 'Soniga qarab', basis: 'Qoldi deb sanash', basisPayment: '1-to‘lov qilganda', basisRegistration: 'Guruhga qabul qilinganda (faqat summa)',
      apply: 'Yuqori stavka qo‘llanadi', marginal: 'Faqat chegaradan keyingilarga', applyAll: 'Chegara oshsa — oyning hammasiga', fromZero: '0 dan', after: 'tadan oshsa', addStep: '+ Bosqich qo‘shish', removeStep: 'Bosqichni o‘chirish',
    },
    card: {
      cardTitle: 'Operator KPI', cTrial: 'Probnikka keldi', cSale: 'Chek sotuv', cTotal: 'JAMI maosh', withFixed: 'fiksa bilan', noFixed: 'fiksa yo‘q', convTitle: 'Konversiya', goalTitle: 'Kunlik maqsad', reminder: 'Eslatma', goalHead: 'Kunlik maqsad', month: 'Oy',
      noRule: 'Operator stavkalari hali kiritilmagan.', leads: 'Lidlar', trialsSet: 'Probnik belgilandi', attended: 'Probnikka keldi', stayed: 'Qoldi', leadToTrial: 'Lid → probnik', leadToSale: 'Lid → qoldi', trialToSale: 'Probnik → qoldi',
      chekTrial: 'Probnik stavkasi', chekSale: 'Qolgan stavkasi', nextChek: (r, n) => `keyingi stavka ${r} — yana ${n} ta`, topChek: 'eng yuqori stavka', onWay: 'Probnik yo‘lda', sales: 'Sotuv',
      lampOff: (l, d) => `${l}: bugun ${d} ta · kunlik reja kiritilmagan.`, lamp: (l, d, p, left) => `${l}: bugun ${d} / ${p} — yana ${left} ta qoldi.`, lampDone: (l, d, p) => `${l} rejasi bajarildi: bugun ${d} / ${p}.`,
      dailyPlan: 'Kunlik reja', savePlan: 'Rejani saqlash', check: 'Tekshirish', trialPay: 'Probnikka keldi', salePay: (b) => (b === 'registration' ? 'Qoldi (ro‘yxat)' : 'Qoldi (1-to‘lov)'), fixedPay: 'Fiksa', total: 'JAMI',
      percentOf: (base, p) => `${base}ning ${p}%`,
    },
    leads: {
      title: (n) => `Probnik o‘quvchilar (${n})`, adminTitle: 'Tasdiqlanadigan probniklar', adminHint: '«Keldi / Kelmadi» va birinchi to‘lovni shu yerda belgilaysiz. Operator bu bosqichga aralashmaydi.', add: '+ Probnik o‘quvchi qo‘shish', name: 'Ism familiya', phone: 'Telefon', format: 'Format', online: 'Onlayn', offline: 'Offlayn',
      course: 'Kurs', stage: 'Bosqich', trialDay: 'Probnik kuni', operator: 'Operator', save: 'Saqlash', cancel: 'Bekor qilish', student: 'O‘quvchi', formatCourse: 'Format · kurs', result: 'Natija (admin)', duplicate: 'Takroriy raqam · bir marta sanaladi', from: (s) => `${s} dan`,
      paid: (a) => `To‘ladi · ${a}`, auto: 'To‘lovlardan topildi', came: 'Keldi', notCame: 'Kelmadi', cameTag: 'Keldi', notCameTag: 'Kelmadi', register: 'Ro‘yxatdan o‘tdi', registeredOn: (d) => `Ro‘yxatdan o‘tdi ${d}`, pay: 'To‘lov qildi', amount: 'Summa', adminWill: 'Admin belgilaydi', empty: 'Hali probnik o‘quvchi yo‘q.',
    },
    team: { accessTitle: 'Umumiy hisobotga ruxsat', accessHint: 'Belgilangan xodimlar «Umumiy hisobot»ni (tushum, xarajat, sof foyda, kassa) va operator maoshidagi «Tekshirish»ni ko‘radi. Qolganlar faqat o‘z «Hisobot»ini ko‘radi. Kamida bitta odam belgilangan bo‘lishi kerak.', trialTitle: 'Probnik mas’ullari', trialHint: 'Probnikdan keyin «Qatnashdi / Qatnashmadi» va to‘lovni shu admin belgilaydi. Hozir bitta admin ikkalasini ham qilishi mumkin.', offline: 'Offlayn probnik', online: 'Onlayn probnik', none: 'Tanlanmagan', viewersTitle: 'Operator konversiyasini ko‘radiganlar', viewersHint: 'Operator kartasidagi «Konversiya» bo‘limi faqat shu yerda belgilangan xodimlarga ko‘rinadi. Operator o‘zi ham belgilanmagan bo‘lsa ko‘rmaydi.', toolsTitle: 'Hisobot vositalari', toolsHint: 'Hisobotni Excelga yuklash va eski KPI jadvalini import qilish.' },
    settings: { title: 'Operatorlar: kim tasdiqlaydi, kim ko‘radi', trialHint: 'Probnikdan keyin «keldi / kelmadi» va birinchi to‘lovni shu admin belgilaydi. Bitta odam ikkalasini ham qilishi mumkin.', viewersHint: 'Operatorlar konversiyasini kim ko‘radi:', offline: 'Offlayn probnik', online: 'Onlayn probnik', none: 'Tanlanmagan', save: 'Saqlash', cancel: 'Bekor qilish' },
    integrations: {
      title: 'Ulanishlar', lead: 'Tashqi tizimdan faqat 3 narsa olinadi: **tushgan lid** (o‘z operatori nomiga), **probnik belgilandi** va **chiqitga chiqdi**. Ichki izohlar, qo‘ng‘iroqlar, boshqa bosqichlar olinmaydi.',
      flow: ['**Probnik belgilandi** → LMSda operator nomiga **«yo‘lda»** bo‘lib tushadi, KPI’ga qo‘shilmaydi.', 'O‘quvchi kelsa, admin LMSda **«Keldi»** belgilaydi → probnik operator KPI’siga o‘tadi. Kelmasa — «yo‘lda»da qoladi.', '**Sotuv** — LMSdagi 1-to‘lov, telefon raqami bo‘yicha lidga ulanadi. Probniksiz sotuv ham sanaladi.', 'KPI **kim sotgan bo‘lsa** — probnik «keldi» yoki to‘lov paytidagi mas’ul operatorga yoziladi.'],
      services: { bitrix24: { name: 'Bitrix24', sub: 'CRM: lidlar, bosqichlar, operatorlar' }, amocrm: { name: 'amoCRM', sub: 'CRM: lidlar va voronka bosqichlari' }, api: { name: 'Boshqa tizim (API)', sub: 'Sayt formasi, Telegram bot, boshqa CRM — lid yuboradi' } },
      connectedBy: (w, d) => `Ulagan: ${w} · ${d}`, on: 'Ulangan', off: 'Ulanmagan', off2: 'Uzish', offAgain: 'Rostdan uzilsinmi? Yana bosing', copy: 'Nusxalash', copied: 'Nusxalandi.', verify: 'Ulanishni tekshirish',
      verifiedOk: (n) => `Ulandi: ${n} ta bosqich topildi.`, savedValue: (v) => `Saqlangan: ${v} (o‘zgartirish uchun yangisini kiriting)`, noOperators: 'Operator kategoriyasida hali xodim yo‘q.', operators: 'Operatorlar', address: 'Manzil', set: 'kiritilgan',
      lastSync: (t) => `Oxirgi tekshiruv ${t}`, sync: 'Hozir tekshirish', synced: (n) => `${n} ta lid yangilandi.`, save: 'Saqlash', connect: 'Ulash', close: 'Yopish', saved: 'Saqlandi.', newKeyMade: 'Yangi kalit yaratildi. Eski kalit ishlamaydi.', stages: extStages.uz,
      bx: {
        webhookTitle: 'Bitrix24’da webhook yarating', webhookSteps: ['Bitrix24 → Ilovalar → Dasturchilar uchun → Boshqa → Kiruvchi webhook.', 'Ruxsatlar: CRM (crm) va Foydalanuvchilar (user).', '«Saqlash»dan keyin chiqqan manzilni nusxalab, pastga qo‘ying.'],
        stagesTitle: 'Bosqichlar mosligi', stagesHint: 'Faqat 3 ta bosqich kerak — Bitrix24’dagi kodi (STATUS_ID). Qolganlari e’tiborga olinmaydi.', trialField: 'Probnik kuni maydoni (ixtiyoriy, UF_CRM_…)',
        usersHint: 'Bitrix24’dagi mas’ul xodim (ASSIGNED_BY_ID) qaysi operatorimiz. Lid shu operator nomiga tushadi.', eventsTitle: 'Darhol yuborish (chiquvchi webhook)', eventsHint: 'Bitrix24’da chiquvchi webhook yarating, hodisalar ONCRMLEADADD va ONCRMLEADUPDATE, manzil — quyidagisi. Soatiga bir marta LMS o‘zi ham yo‘qolgan xabarlarni tekshiradi.',
        eventsNote: 'LMS lidni Bitrix24’dan o‘zi so‘raydi, shuning uchun xabardagi ma’lumotga ishonmaydi.', appToken: 'application_token (ixtiyoriy, kiritilsa tekshiriladi)',
      },
      amo: { title: 'amoCRM’da integratsiya yarating', steps: ['amoCRM → amoMarket → ⋯ → Integratsiya yaratish (shaxsiy).', '«Kalitlar va ruxsatlar» bo‘limidan uzoq muddatli kalit yarating.'], secret: 'Uzoq muddatli kalit', stagesTitle: 'Bosqichlar mosligi (voronka status_id)', userId: 'amoCRM foydalanuvchi ID', eventsTitle: 'Tezkor yangilanish', },
      api: {
        how: 'Qanday ishlaydi', howText: 'Boshqa tizim (sayt formasi, Telegram bot, Google Forms, boshqa CRM) har bir yangi lidni LMSga POST so‘rov bilan yuboradi. LMS kalitni tekshiradi, takroriy telefonni olib tashlaydi va lidni operatorga yozadi.',
        keyTitle: 'Manzil va kalit', url: 'Manzil (POST)', key: 'Kalit (sarlavhada: Authorization: Bearer …)', keyNote: 'Kalitni faqat ishonchli tizimga bering. Oshkor bo‘lsa — yangisini yarating.', noKey: 'Hali kalit yo‘q.', newKey: 'Yangi kalit yaratish', makeKey: 'Kalit yaratib ulash',
        dataTitle: 'Yuboriladigan ma’lumot (JSON)', dataNote: 'stage — NEW, TRIAL_SET yoki JUNK (probnik sanasi trial_date da). Bir xil external_id qayta kelsa — lid yangilanadi.',
      },
    },
  },
};
