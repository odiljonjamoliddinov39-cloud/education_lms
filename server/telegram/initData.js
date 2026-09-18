import crypto from 'node:crypto';

// Verifies a Telegram WebApp `initData` string against the bot token, per
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-web-app —
// this is the only way to trust a chat id handed to us by the frontend,
// since initDataUnsafe.user.id is client-supplied and easily spoofed.
export function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return { ok: false };

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { ok: false };
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (computedHash.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(computedHash), Buffer.from(hash))) {
    return { ok: false };
  }

  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > 86400) return { ok: false };

  let user = null;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch {
    // Malformed user payload — treated as verification failure below.
  }
  if (!user?.id) return { ok: false };

  return { ok: true, user, chatId: user.id };
}
