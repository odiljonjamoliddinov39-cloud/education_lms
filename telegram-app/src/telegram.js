// Thin wrapper around the Telegram WebApp SDK (loaded via <script> in
// index.html). Sign-in is now email/password rather than Telegram
// identity, but the app is still normally opened through Telegram's
// WebView, so this still tells it to expand to full height and hide its
// own loading chrome.

export function getWebApp() {
  return window.Telegram?.WebApp || null;
}

export function initWebApp() {
  const webApp = getWebApp();
  if (!webApp) return;
  webApp.ready();
  webApp.expand();
}
