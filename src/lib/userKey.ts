export function userKeyFromAuth(authHeader?: string) {
  const raw = authHeader || 'anonymous';
  return `u_${raw.slice(-12)}`;
}
