// Thin wrapper around the Telegram WebApp SDK (loaded via <script> in index.html).
// Falls back to a `?initData=` query param when opened in a plain browser during
// development, since the real SDK object only exists inside the Telegram client.

export function getWebApp() {
  return window.Telegram?.WebApp || null;
}

export function initWebApp() {
  const webApp = getWebApp();
  if (!webApp) return;
  webApp.ready();
  webApp.expand();
}

export function getInitData() {
  const webApp = getWebApp();
  if (webApp?.initData) return webApp.initData;

  // Dev-only fallback: lets us test outside the Telegram client with a
  // self-signed payload, e.g. http://localhost:5175/?initData=auth_date%3D...
  const fromQuery = new URLSearchParams(window.location.search).get('initData');
  return fromQuery || null;
}

export function isInsideTelegram() {
  return Boolean(getWebApp()?.initData);
}
