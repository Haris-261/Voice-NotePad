const tokenKey = 'voice-notepad-token';
const profilesKey = 'voice-notepad-profiles';
const apiBase = import.meta.env.VITE_API_URL || '';
export const getToken = () => localStorage.getItem(tokenKey);
export const setToken = token => token ? localStorage.setItem(tokenKey, token) : localStorage.removeItem(tokenKey);

export function getProfiles() {
  try {
    const raw = JSON.parse(localStorage.getItem(profilesKey) || '[]');
    return Array.isArray(raw) ? raw.filter(p => p?.id && p?.token) : [];
  } catch { return []; }
}

export function saveProfile(user, token) {
  if (!user?.id || !token) return getProfiles();
  const next = [
    { id: user.id, name: user.name, username: user.username || '', token },
    ...getProfiles().filter(p => p.id !== user.id)
  ];
  localStorage.setItem(profilesKey, JSON.stringify(next));
  setToken(token);
  return next;
}

export function removeProfile(profileId) {
  const next = getProfiles().filter(p => p.id !== profileId);
  localStorage.setItem(profilesKey, JSON.stringify(next));
  return next;
}

export async function api(path, options = {}) {
  const response = await fetch(`${apiBase}/api${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}), ...options.headers }
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && !path.startsWith('/auth/enter') && !path.startsWith('/auth/login')) {
    setToken(null);
    window.dispatchEvent(new CustomEvent('auth:expired'));
  }
  if (response.status === 403 && (data.code === 'ACCOUNT_BLOCKED' || data.code === 'ACCOUNT_SUSPENDED')) {
    window.dispatchEvent(new CustomEvent('auth:restricted', { detail: { code: data.code, message: data.message } }));
  }
  if (!response.ok) throw new Error(data.detail || data.message || 'Something went wrong');
  return data;
}
