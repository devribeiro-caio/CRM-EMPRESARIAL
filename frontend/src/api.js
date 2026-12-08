const configuredBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const base = configuredBase === '/api' || configuredBase.endsWith('/api') ? configuredBase : `${configuredBase}/api`;
export const apiUrl = path => `${base}${path.startsWith('/') ? path : `/${path}`}`;
