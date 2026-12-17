// Strings for the new Overview home (greeting, collected-this-month chart, today's lessons, payments needing attention,
// homework by group).
export const dashStrings = {
  en: {
    greeting: (h, name) => `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${name}`,
    collected: 'Collected this month', collectedSub: 'Daily payments received, UZS',
    todayLessons: "Today's lessons", fullSchedule: 'Full schedule', noLessonsToday: 'No lessons today.',
    payAttention: 'Payments needing attention', viewAll: 'View all', allClear: 'Nothing is overdue or due soon.',
    cols: { student: 'Student', group: 'Group', due: 'Due', amount: 'Amount', status: 'Status' },
    overdue: 'Overdue', dueSoon: 'Due soon',
    hwByGroup: 'Homework by group', noHomework: 'No homework yet.',
    offline: 'Offline', online: 'Online', addStudent: 'Add student',
  },
  ru: {
    greeting: (h, name) => `${h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'}, ${name}`,
    collected: 'Получено за месяц', collectedSub: 'Платежи по дням, UZS',
    todayLessons: 'Уроки сегодня', fullSchedule: 'Всё расписание', noLessonsToday: 'Сегодня уроков нет.',
    payAttention: 'Платежи, требующие внимания', viewAll: 'Смотреть все', allClear: 'Нет просроченных и ближайших платежей.',
    cols: { student: 'Студент', group: 'Группа', due: 'Срок', amount: 'Сумма', status: 'Статус' },
    overdue: 'Просрочен', dueSoon: 'Скоро срок',
    hwByGroup: 'Домашние задания по группам', noHomework: 'Домашних заданий пока нет.',
    offline: 'Офлайн', online: 'Онлайн', addStudent: 'Добавить студента',
  },
  uz: {
    greeting: (h, name) => `${h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech'}, ${name}`,
    collected: 'Shu oyda tushgan', collectedSub: 'Kunlik tushgan to‘lovlar, UZS',
    todayLessons: 'Bugungi darslar', fullSchedule: 'To‘liq jadval', noLessonsToday: 'Bugun dars yo‘q.',
    payAttention: 'E’tibor talab qiladigan to‘lovlar', viewAll: 'Hammasi', allClear: 'Muddati o‘tgan yoki yaqin to‘lovlar yo‘q.',
    cols: { student: 'O‘quvchi', group: 'Guruh', due: 'Muddat', amount: 'Summa', status: 'Holat' },
    overdue: 'Muddati o‘tgan', dueSoon: 'Yaqinda',
    hwByGroup: 'Guruhlar bo‘yicha uy vazifasi', noHomework: 'Hali uy vazifasi yo‘q.',
    offline: 'Offlayn', online: 'Onlayn', addStudent: 'O‘quvchi qo‘shish',
  },
};
