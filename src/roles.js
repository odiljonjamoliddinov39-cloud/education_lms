export const ROLE_LABELS = {
  administrator: 'Administrator',
  sales_manager: 'Sales Manager',
  teacher: 'Teacher',
};

// Which sidebar pages each role can see, in display order.
// 'team' (account management) only ever appears for administrators.
export const ROLE_PAGES = {
  administrator: ['overview', 'students', 'groups', 'parents', 'lessons', 'homework', 'team'],
  sales_manager: ['overview', 'students', 'parents'],
  teacher: ['groups', 'lessons', 'homework'],
};

export function defaultPageFor(role) {
  return ROLE_PAGES[role]?.[0] ?? 'overview';
}

export function canAccess(role, pageKey) {
  return Boolean(ROLE_PAGES[role]?.includes(pageKey));
}
