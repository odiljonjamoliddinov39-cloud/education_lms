export const fmtMoney = (n, currency = 'UZS') => `${Math.round(Number(n) || 0).toLocaleString('en-US').replace(/,/g, ' ')} ${currency || 'UZS'}`;
// The academy runs on Tashkent time (UTC+5).
const tashkent = () => new Date(Date.now() + 5 * 3600 * 1000);
export const thisMonth = () => tashkent().toISOString().slice(0, 7);
export const thisDate = () => tashkent().toISOString().slice(0, 10);
export function newKey() {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
export const shiftMonth = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  const i = y * 12 + m - 1 + delta;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
};
// Month and weekday names are spelled out here rather than taken from the
// browser's locale data, which doesn't reliably include Uzbek.
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ru: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  uz: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'],
};
// Index 0 = Sunday, matching Date#getUTCDay.
const WEEKDAYS = {
  en: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
  ru: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
  uz: ['yak', 'dush', 'sesh', 'chor', 'pay', 'jum', 'shan'],
};
export function monthName(month, lang) {
  return (MONTHS[lang] || MONTHS.en)[Number(month.split('-')[1]) - 1];
}
export function weekdayShort(date, lang) {
  return (WEEKDAYS[lang] || WEEKDAYS.en)[new Date(`${date}T00:00:00Z`).getUTCDay()];
}
// Weekday labels of a list of lesson dates, Monday first, without repeats.
export function weekdayLabels(dates, lang) {
  const seen = new Map();
  for (const d of dates) {
    const idx = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
    if (!seen.has(idx)) seen.set(idx, weekdayShort(d, lang));
  }
  return [...seen.entries()].sort((x, y) => x[0] - y[0]).map(([, label]) => label);
}
export const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
// 0 = Monday ... 6 = Sunday, for the calendar grid.
export const mondayIndex = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
