/**
 * Errors that are safe to show to users. Anything else is replaced with a
 * friendly generic message by `friendlyError` — database errors never reach the screen.
 */
export class AppError extends Error {
  code: string;
  constructor(message: string, code = 'app_error') {
    super(message);
    this.code = code;
    this.name = 'AppError';
  }
}

const KNOWN_PREFIX = 'OJ:'; // Postgres functions raise 'OJ:<friendly message>'

export function friendlyError(e: unknown): string {
  if (e instanceof AppError) return e.message;
  const msg = (e as { message?: string })?.message ?? '';
  const idx = msg.indexOf(KNOWN_PREFIX);
  if (idx >= 0) return msg.slice(idx + KNOWN_PREFIX.length).trim();
  if (/invalid login credentials/i.test(msg)) return 'That email and password do not match an account.';
  if (/user already registered|already been registered/i.test(msg)) return 'An account with this email already exists. Try logging in.';
  if (/password should be at least/i.test(msg)) return 'Your password needs at least 8 characters.';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a moment and try again.';
  if (/network|fetch failed|Failed to fetch|timeout/i.test(msg)) return 'We couldn’t reach Odd Job. Check your connection and try again.';
  if (typeof __DEV__ !== 'undefined' && __DEV__ && msg) console.warn('[Odd Job] unexpected error:', msg);
  return 'Something went wrong. Please try again.';
}

