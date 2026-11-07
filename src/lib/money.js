export const fmtMoney = (n, currency = 'UZS') => `${Number(n || 0).toLocaleString()} ${currency || 'UZS'}`;
// The academy runs on Tashkent time (UTC+5).
export const thisMonth = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 7);
export const STATUS_SCHEME = { debt: 'bad', due: 'warn', paid: 'good', advance: 'accent', undetermined: 'neutral' };
export function newKey() {
  return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
export const thisDate = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
