// Supabase returns errors as plain objects, not Error instances.
export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const { message, code, hint } = error as { message?: string; code?: string; hint?: string };
    if (message) return [message, hint, code && `(${code})`].filter(Boolean).join(' ');
  }
  return typeof error === 'string' && error ? error : fallback;
}
