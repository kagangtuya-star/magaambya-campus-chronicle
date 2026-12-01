import crypto from 'node:crypto';

export function generateId(prefix = ''): string {
  const rand = crypto.randomBytes(10).toString('base64url');
  return prefix ? `${prefix}_${rand}` : rand;
}
