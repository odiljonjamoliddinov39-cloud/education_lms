// Strings for switching a group on/off and the dates it is active between.

export const activityStrings = {
  en: {
    on: 'Active', off: 'Inactive', switchLabel: 'Group is active',
    section: 'Group activity', from: 'Active from', until: 'Active until', pickDate: 'Select a date', clear: 'Clear', today: 'Today',
    hint: 'While the switch is off, or today is outside these dates, the group is treated as if it did not exist: its students, lessons, homework and payments are hidden everywhere and no reminders or messages are sent for it. Nothing is deleted.',
    reasons: { off: 'Switched off', not_started: (d) => `Starts ${d}`, ended: (d) => `Ended ${d}` },
    range: (a, b) => (a && b ? `${a} – ${b}` : a ? `from ${a}` : `until ${b}`),
    hiddenNote: 'Its students, lessons, homework and payments are hidden everywhere.',
    confirmOff: (n) => `Switch off "${n}"?\n\nIts students, lessons, homework and payments disappear from every page, and no reminders or messages are sent for it, until you switch it on again. Nothing is deleted.`,
    errorGeneric: 'Something went wrong. Please try again.',
  },
  ru: {
    on: 'Активна', off: 'Неактивна', switchLabel: 'Группа активна',
    section: 'Активность группы', from: 'Активна с', until: 'Активна до', pickDate: 'Выберите дату', clear: 'Очистить', today: 'Сегодня',
    hint: 'Пока переключатель выключен или сегодня вне этих дат, группа считается несуществующей: её студенты, уроки, домашние задания и платежи скрыты везде, напоминания и сообщения для неё не отправляются. Ничего не удаляется.',
    reasons: { off: 'Выключена', not_started: (d) => `Начнётся ${d}`, ended: (d) => `Закончилась ${d}` },
    range: (a, b) => (a && b ? `${a} – ${b}` : a ? `с ${a}` : `до ${b}`),
    hiddenNote: 'Её студенты, уроки, домашние задания и платежи скрыты везде.',
    confirmOff: (n) => `Выключить «${n}»?\n\nЕё студенты, уроки, домашние задания и платежи пропадут со всех страниц, напоминания и сообщения не отправляются, пока вы её снова не включите. Ничего не удаляется.`,
    errorGeneric: 'Что-то пошло не так. Попробуйте ещё раз.',
  },
  uz: {
    on: 'Faol', off: 'Faol emas', switchLabel: 'Guruh faol',
    section: 'Guruh faolligi', from: 'Faol bo‘lgan sana (dan)', until: 'Faol bo‘lgan sana (gacha)', pickDate: 'Sana tanlang', clear: 'Tozalash', today: 'Bugun',
    hint: 'Tugma o‘chiq bo‘lsa yoki bugun bu sanalardan tashqarida bo‘lsa, guruh yo‘qdek hisoblanadi: uning o‘quvchilari, darslari, uy vazifalari va to‘lovlari hamma joyda yashiriladi, unga eslatma va xabarlar yuborilmaydi. Hech narsa o‘chirilmaydi.',
    reasons: { off: 'O‘chirilgan', not_started: (d) => `${d} dan boshlanadi`, ended: (d) => `${d} da tugagan` },
    range: (a, b) => (a && b ? `${a} – ${b}` : a ? `${a} dan` : `${b} gacha`),
    hiddenNote: 'Uning o‘quvchilari, darslari, uy vazifalari va to‘lovlari hamma joyda yashirilgan.',
    confirmOff: (n) => `«${n}» o‘chirilsinmi?\n\nUning o‘quvchilari, darslari, uy vazifalari va to‘lovlari barcha sahifalardan yo‘qoladi va qayta yoqmaguningizcha eslatma/xabarlar yuborilmaydi. Hech narsa o‘chirilmaydi.`,
    errorGeneric: 'Nimadir xato ketdi. Qayta urinib ko‘ring.',
  },
};
