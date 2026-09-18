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
