import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import BlingIntegration from '../models/BlingIntegration.js';

const API = 'https://api.bling.com.br/Api/v3';
const AUTHORIZE = 'https://bling.com.br/Api/v3/oauth/authorize';
const resources = { clientes: '/contatos', produtos: '/produtos', pedidos: '/pedidos/vendas' };

function tokenKey() {
  if (!process.env.BLING_TOKEN_ENCRYPTION_KEY) throw new Error('Configure BLING_TOKEN_ENCRYPTION_KEY no backend.');
  return crypto.createHash('sha256').update(process.env.BLING_TOKEN_ENCRYPTION_KEY).digest();
}
function encrypt(value) {
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}
function decrypt(value) {
  const [iv, tag, data] = value.split('.'); const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}
function credentials() {
  const { BLING_CLIENT_ID, BLING_CLIENT_SECRET } = process.env;
  if (!BLING_CLIENT_ID || !BLING_CLIENT_SECRET || !process.env.BLING_REDIRECT_URI) throw new Error('Configure Client ID, Client Secret e URL de redirecionamento do Bling no backend.');
  return { id: BLING_CLIENT_ID, secret: BLING_CLIENT_SECRET, redirect: process.env.BLING_REDIRECT_URI };
}
async function exchange(body) {
  const app = credentials();
  const response = await fetch(`${API}/oauth/token`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error_description || result.error || 'O Bling recusou a autenticação.');
  return result;
}
async function currentIntegration() { return BlingIntegration.findOne({ key: 'formis' }); }
async function validAccessToken(record) {
  if (record.expiresAt.getTime() > Date.now() + 60_000) return decrypt(record.accessToken);
  const refreshed = await exchange({ grant_type: 'refresh_token', refresh_token: decrypt(record.refreshToken) });
  record.accessToken = encrypt(refreshed.access_token); record.refreshToken = encrypt(refreshed.refresh_token);
  record.expiresAt = new Date(Date.now() + Number(refreshed.expires_in) * 1000); await record.save();
  return refreshed.access_token;
}

export async function status(_req, res, next) {
  try { const record = await currentIntegration(); res.json({ connected: Boolean(record), configured: Boolean(process.env.BLING_CLIENT_ID && process.env.BLING_CLIENT_SECRET && process.env.BLING_REDIRECT_URI && process.env.BLING_TOKEN_ENCRYPTION_KEY), expiresAt: record?.expiresAt || null }); }
  catch (error) { next(error); }
}
export async function connect(req, res, next) {
  try {
    const app = credentials(); tokenKey();
    const state = jwt.sign({ purpose: 'bling_oauth', userId: req.user.id }, process.env.JWT_SECRET, { expiresIn: '10m' });
    const url = new URL(AUTHORIZE); url.searchParams.set('response_type', 'code'); url.searchParams.set('client_id', app.id); url.searchParams.set('state', state);
    res.json({ url: url.toString() });
  } catch (error) { next(error); }
}
export async function callback(req, res) {
  const client = process.env.CLIENT_URL || 'http://localhost:5173';
  try {
    if (req.query.error) throw new Error('A autorização do Bling foi cancelada.');
    const state = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET);
    if (state.purpose !== 'bling_oauth' || !req.query.code) throw new Error('Retorno de autorização inválido.');
    const result = await exchange({ grant_type: 'authorization_code', code: String(req.query.code) });
    await BlingIntegration.findOneAndUpdate({ key: 'formis' }, { key: 'formis', accessToken: encrypt(result.access_token), refreshToken: encrypt(result.refresh_token), expiresAt: new Date(Date.now() + Number(result.expires_in) * 1000), connectedBy: state.userId }, { upsert: true, new: true, setDefaultsOnInsert: true });
    res.redirect(`${client}/?bling=connected`);
  } catch (error) { console.error('Bling OAuth:', error.message); res.redirect(`${client}/?bling=error`); }
}
export async function listResource(req, res, next) {
  try {
    const path = resources[req.params.resource]; if (!path) return res.status(404).json({ message: 'Recurso do Bling não disponível.' });
    const record = await currentIntegration(); if (!record) return res.status(409).json({ message: 'Conecte a conta Bling primeiro.' });
    const url = new URL(`${API}${path}`); url.searchParams.set('pagina', String(Math.max(1, Number(req.query.pagina) || 1))); url.searchParams.set('limite', String(Math.min(100, Math.max(1, Number(req.query.limite) || 20))));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${await validAccessToken(record)}`, Accept: 'application/json' } });
    const body = await response.json(); if (!response.ok) return res.status(response.status).json({ message: body.error?.description || body.message || 'Falha ao consultar o Bling.' });
    res.json(body);
  } catch (error) { next(error); }
}
export async function disconnect(_req, res, next) {
  try { await BlingIntegration.deleteOne({ key: 'formis' }); res.json({ connected: false }); }
  catch (error) { next(error); }
}
