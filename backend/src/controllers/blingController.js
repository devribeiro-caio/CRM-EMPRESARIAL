import jwt from 'jsonwebtoken';
import BlingIntegration from '../models/BlingIntegration.js';
import BlingOrder from '../models/BlingOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import Lead from '../models/Lead.js';
import { syncFromBling } from '../services/blingSync.js';
import { encryptBlingToken, exchangeBlingToken, getBlingAccessToken } from '../services/blingTokens.js';

const AUTHORIZE = 'https://bling.com.br/Api/v3/oauth/authorize';
const API = 'https://api.bling.com.br/Api/v3';
const resources = { clientes: '/contatos', produtos: '/produtos', pedidos: '/pedidos/vendas', vendedores: '/vendedores' };

function credentials() {
  const { BLING_CLIENT_ID, BLING_CLIENT_SECRET } = process.env;
  if (!BLING_CLIENT_ID || !BLING_CLIENT_SECRET || !process.env.BLING_REDIRECT_URI) throw new Error('Configure Client ID, Client Secret e URL de redirecionamento do Bling no backend.');
  return { id: BLING_CLIENT_ID, secret: BLING_CLIENT_SECRET, redirect: process.env.BLING_REDIRECT_URI };
}
async function currentIntegration() { return BlingIntegration.findOne({ key: 'formis' }); }

export async function status(_req, res, next) {
  try { const record = await currentIntegration(); res.json({ connected: Boolean(record), configured: Boolean(process.env.BLING_CLIENT_ID && process.env.BLING_CLIENT_SECRET && process.env.BLING_REDIRECT_URI && process.env.BLING_TOKEN_ENCRYPTION_KEY), expiresAt: record?.expiresAt || null }); }
  catch (error) { next(error); }
}
export async function connect(req, res, next) {
  try {
    const app = credentials();
    if (!process.env.BLING_TOKEN_ENCRYPTION_KEY) throw new Error('Configure BLING_TOKEN_ENCRYPTION_KEY no backend.');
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
    const result = await exchangeBlingToken({ grant_type: 'authorization_code', code: String(req.query.code) });
    await BlingIntegration.findOneAndUpdate({ key: 'formis' }, { key: 'formis', accessToken: encryptBlingToken(result.access_token), refreshToken: encryptBlingToken(result.refresh_token), expiresAt: new Date(Date.now() + Number(result.expires_in) * 1000), connectedBy: state.userId }, { upsert: true, new: true, setDefaultsOnInsert: true });
    syncFromBling(state.userId).catch(error => console.error('Bling sync após autorização:', error.message));
    res.redirect(`${client}/?bling=connected`);
  } catch (error) { console.error('Bling OAuth:', error.message); res.redirect(`${client}/?bling=error`); }
}
export async function listResource(req, res, next) {
  try {
    const path = resources[req.params.resource]; if (!path) return res.status(404).json({ message: 'Recurso do Bling não disponível.' });
    const record = await currentIntegration(); if (!record) return res.status(409).json({ message: 'Conecte a conta Bling primeiro.' });
    const url = new URL(`${API}${path}`); url.searchParams.set('pagina', String(Math.max(1, Number(req.query.pagina) || 1))); url.searchParams.set('limite', String(Math.min(100, Math.max(1, Number(req.query.limite) || 20))));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${await getBlingAccessToken(record)}`, Accept: 'application/json' } });
    const body = await response.json(); if (!response.ok) return res.status(response.status).json({ message: body.error?.description || body.message || 'Falha ao consultar o Bling.' });
    res.json(body);
  } catch (error) { next(error); }
}
export async function listSellers(_req, res, next) {
  try {
    const record = await currentIntegration();
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling primeiro.' });
    const token = await getBlingAccessToken(record);
    const sellers = [];
    for (let page = 1; page <= 100; page += 1) {
      if (page > 1) await new Promise(resolve => setTimeout(resolve, 350));
      const url = new URL(`${API}/vendedores`); url.searchParams.set('pagina', String(page)); url.searchParams.set('limite', '100');
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
      const body = await response.json();
      if (!response.ok) return res.status(response.status).json({ message: `Bling HTTP ${response.status}: ${body.error?.description || body.message || 'Falha ao consultar vendedores.'}` });
      const raw = body.data; const rows = Array.isArray(raw) ? raw : raw ? [raw] : []; sellers.push(...rows);
      if (rows.length < 100) break;
    }
    res.json({ data: sellers.map(item => {
      const contact = item.contato || {};
      return { id: String(item.id), contactId: String(item.idContato || contact.id || ''), name: contact.nome || item.nomeContato || item.nome || `Vendedor ${item.id}`, status: contact.situacao || item.situacao || '' };
    }) });
  } catch (error) { next(error); }
}
export async function syncNow(req, res, next) {
  try {
    const integration = await currentIntegration();
    if (!integration) return res.json({ connected: false, skipped: true });
    if (integration.syncing) return res.status(202).json({ syncing: true, started: false });
    const interval = Math.max(1, Number(process.env.BLING_SYNC_INTERVAL_MINUTES) || 15) * 60_000;
    if (req.query.force !== 'true' && integration.lastSyncedAt && Date.now() - integration.lastSyncedAt.getTime() < interval) return res.json({ connected: true, skipped: true, lastSyncedAt: integration.lastSyncedAt, counts: integration.lastSyncCounts });
    await BlingIntegration.updateOne({ key: 'formis' }, { $set: { syncing: true, lastSyncError: '' } });
    syncFromBling(req.user.id).catch(error => console.error('Bling sync solicitada:', error.message));
    res.status(202).json({ syncing: true, started: true });
  }
  catch (error) { next(error); }
}
export async function summary(_req, res, next) {
  try {
    const integration = await currentIntegration();
    const start = new Date(); start.setDate(1); start.setMonth(start.getMonth() - 11); start.setHours(0, 0, 0, 0);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const dailyStart = new Date(); dailyStart.setDate(dailyStart.getDate() - 29); dailyStart.setHours(0, 0, 0, 0);
    const [orderTotals, monthTotals, products, importedCustomers, monthly, daily, sellerPerformance] = await Promise.all([
      BlingOrder.aggregate([{ $match: { canceled: false } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: monthStart } } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingProduct.countDocuments(),
      Lead.countDocuments({ source: 'Bling' }),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: start } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: dailyStart } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, sellerId: { $nin: ['', null] } } }, { $group: { _id: '$sellerId', sellerName: { $last: '$sellerName' }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }])
    ]);
    res.json({ connected: Boolean(integration), syncing: Boolean(integration?.syncing), lastSyncedAt: integration?.lastSyncedAt || null, lastSyncError: integration?.lastSyncError || '', counts: { customers: importedCustomers, products, sellers: integration?.lastSyncCounts?.sellers || 0, orders: orderTotals[0]?.count || 0 }, revenueTotal: orderTotals[0]?.revenue || 0, revenueMonth: monthTotals[0]?.revenue || 0, ordersMonth: monthTotals[0]?.count || 0, monthly, daily, sellerPerformance: sellerPerformance.map(item => ({ sellerId: item._id, sellerName: item.sellerName || '', orders: item.orders, revenue: item.revenue })) });
  } catch (error) { next(error); }
}
export async function disconnect(_req, res, next) {
  try { await BlingIntegration.deleteOne({ key: 'formis' }); res.json({ connected: false }); }
  catch (error) { next(error); }
}
