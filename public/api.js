export async function request(path, options = {}, onSessionExpired = () => {}) {
  const r = await fetch('/api/' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const result = await r.json();
  if (r.status === 401 && path !== 'auth/session') {
    onSessionExpired();
    throw Error('La sesión finalizó. Ingresá nuevamente.');
  }
  if (!r.ok) throw Error(result.error || 'Error de conexión');
  return result;
}
