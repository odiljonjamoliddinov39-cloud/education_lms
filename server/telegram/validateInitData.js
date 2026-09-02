import crypto from 'node:crypto';

const MAX_AGE_SECONDS = 24 * 60 * 60; // reject stale initData (replay protection)

/**
 * Validates Telegram Mini App initData per Telegram's documented algorithm:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 *
 * secret_key = HMAC_SHA256(key="WebAppData", data=bot_token)
 * computed   = HMAC_SHA256(key=secret_key, data=data_check_string)
 * valid if computed === the "hash" field, and auth_date isn't stale.
 *
 * Returns { ok: true, user } or { ok: false, error }.
 */
export function validateInitData(initData, botToken) {
  if (!initData || typeof initData !== 'string') return { ok: false, error: 'Missing initData' };
  if (!botToken) return { ok: false, error: 'Server is not configured with a Telegram bot token' };

  let params;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { ok: false, error: 'Malformed initData' };
  }

  const hash = params.get('hash');
  if (!hash) return { ok: false, error: 'Missing hash' };
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (computedHash !== hash) return { ok: false, error: 'Signature does not match — this initData was not signed by Telegram for this bot' };

  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_SECONDS) {
    return { ok: false, error: 'This session has expired — reopen the app from Telegram' };
  }

  let user;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch {
    user = null;
  }
  if (!user?.id) return { ok: false, error: 'No user info in initData' };

  return { ok: true, user };
}
