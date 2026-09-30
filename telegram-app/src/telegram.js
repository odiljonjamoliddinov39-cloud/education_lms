// Thin wrapper around the Telegram WebApp SDK (loaded via <script> in
// index.html). Sign-in is now email/password rather than Telegram
// identity, but the app is still normally opened through Telegram's
// WebView, so this still tells it to expand to full height and hide its
// own loading chrome.

export function getWebApp() {
  return window.Telegram?.WebApp || null;
}

// The raw, signed initData string — verified server-side before it's
// trusted for anything (see server/telegram/initData.js). Empty outside
// an actual Telegram chat (e.g. testing the app in a plain browser tab).
export function getInitData() {
  return getWebApp()?.initData || null;
}

export function initWebApp() {
  const webApp = getWebApp();
  if (!webApp) return;
  webApp.ready();
  webApp.expand();
}

// A join-request invite link is a t.me URL — openTelegramLink hands it to
// Telegram's own client rather than the WebView's browser, which is what
// actually lets the group's join-request flow (and the bot's
// approve/decline) trigger correctly. Falls back to a plain new tab
// outside Telegram (e.g. testing this page in a desktop browser).
export function openTelegramLink(url) {
  const webApp = getWebApp();
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else window.open(url, '_blank');
}
