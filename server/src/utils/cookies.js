export const SESSION_COOKIE_NAME = 'pdflite_session';

export function buildSessionCookieOptions(cookieSecure) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: Boolean(cookieSecure),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function clearSessionCookieOptions(cookieSecure) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: Boolean(cookieSecure),
  };
}
