import crypto from 'node:crypto';

const API = 'https://api.bling.com.br/Api/v3';
const refreshErrors = new WeakMap();
function tokenKey() {
  if (!process.env.BLING_TOKEN_ENCRYPTION_KEY) throw new Error('Configure BLING_TOKEN_ENCRYPTION_KEY no backend.');
  return crypto.createHash('sha256').update(process.env.BLING_TOKEN_ENCRYPTION_KEY).digest();
}
export function encryptBlingToken(value) {
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}
export function decryptBlingToken(value) {
  const [iv, tag, data] = value.split('.'); const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
export async function exchangeBlingToken(body) {
  const { BLING_CLIENT_ID: id, BLING_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret || !process.env.BLING_REDIRECT_URI) throw new Error('Configure Client ID, Client Secret e URL de redirecionamento do Bling no backend.');
  const response = await fetch(`${API}/oauth/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error_description || result.error || 'O Bling recusou a autenticação.');
  return result;
}
export async function refreshBlingAccessToken(record) {
  if (refreshErrors.has(record)) throw new Error(refreshErrors.get(record));
  try {
    const refreshed = await exchangeBlingToken({ grant_type: 'refresh_token', refresh_token: decryptBlingToken(record.refreshToken) });
    record.accessToken = encryptBlingToken(refreshed.access_token); record.refreshToken = encryptBlingToken(refreshed.refresh_token);
    record.expiresAt = new Date(Date.now() + Number(refreshed.expires_in) * 1000); await record.save();
    return refreshed.access_token;
  } catch (error) {
    const message = /invalid_grant|refresh.?token|token.*invalid|invalid.*token/i.test(error.message)
      ? 'O token do Bling expirou ou foi revogado. Reautorize a integração em Configurações → Bling.'
      : error.message;
    refreshErrors.set(record, message);
    throw new Error(message);
  }
}
export async function getBlingAccessToken(record) {
  if (refreshErrors.has(record)) throw new Error(refreshErrors.get(record));
  if (record.expiresAt.getTime() > Date.now() + 60_000) return decryptBlingToken(record.accessToken);
  return refreshBlingAccessToken(record);
}
export async function blingApiRequest(record, url, options = {}) {
  const send = token => fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(20_000), headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` } });
  let response = await send(await getBlingAccessToken(record));
  if (response.status !== 401) return response;
  const refreshedToken = await refreshBlingAccessToken(record);
  response = await send(refreshedToken);
  return response;
}
