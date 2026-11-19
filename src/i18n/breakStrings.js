// Strings for a student's study status: learning, or on a break.

export const breakStrings = {
  en: {
    field: 'Status', learning: 'Learning', break: 'On the break',
    tag: 'On the break', filter: 'On the break',
    hint: 'On the break: no debt, no reminders, not counted in the Overview money. Back to Learning moves the payment date on by the time away.',
    since: (d) => `On a break since ${d}`,
    appliedOn: 'Date the student applied for the break',
    cashBlocked: 'This student is on a break — set them back to Learning to take a payment.',
  },
  ru: {
    field: 'Статус', learning: 'Учится', break: 'В перерыве',
    tag: 'В перерыве', filter: 'В перерыве',
    hint: 'В перерыве: нет долга, нет напоминаний, не входит в деньги на главной. При возврате «Учится» дата оплаты сдвигается на время отсутствия.',
    since: (d) => `В перерыве с ${d}`,
    appliedOn: 'Дата, когда студент подал заявку на перерыв',
    cashBlocked: 'Студент в перерыве — верните статус «Учится», чтобы принять оплату.',
  },
  uz: {
    field: 'Holati', learning: "O'qiyapti", break: 'Tanaffusda',
    tag: 'Tanaffusda', filter: 'Tanaffusda',
    hint: "Tanaffusda: qarz yo'q, eslatma yo'q, bosh sahifadagi pulga kirmaydi. «O'qiyapti»ga qaytganda to'lov sanasi yo'qlik muddatiga suriladi.",
    since: (d) => `${d} dan beri tanaffusda`,
    appliedOn: "O'quvchi tanaffusga ariza bergan sana",
    cashBlocked: "O'quvchi tanaffusda — to'lov olish uchun uni «O'qiyapti» holatiga qaytaring.",
  },
};
