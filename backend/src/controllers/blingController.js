import jwt from 'jsonwebtoken';
import BlingIntegration from '../models/BlingIntegration.js';
import BlingOrder from '../models/BlingOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import BlingFinancialEntry from '../models/BlingFinancialEntry.js';
import BlingInvoice from '../models/BlingInvoice.js';
import BlingStock from '../models/BlingStock.js';
import BlingPurchase from '../models/BlingPurchase.js';
import Lead from '../models/Lead.js';
import User from '../models/User.js';
import { getStockBalances, isBlingSyncActive, syncFromBling } from '../services/blingSync.js';
import { blingApiRequest, encryptBlingToken, exchangeBlingToken } from '../services/blingTokens.js';

const AUTHORIZE = 'https://bling.com.br/Api/v3/oauth/authorize';
const API = 'https://api.bling.com.br/Api/v3';
const resources = { clientes: '/contatos', produtos: '/produtos', naturezas: '/naturezas-operacoes', pedidos: '/pedidos/vendas', vendedores: '/vendedores', compras: '/pedidos/compras', estoque: '/estoques/saldos' };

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
    const page = Math.max(1, Number(req.query.pagina) || 1); const limit = Math.min(100, Math.max(1, Number(req.query.limite) || 20));
    if (req.params.resource === 'estoque') {
      const products = await BlingProduct.find().sort({ name: 1 }).skip((page - 1) * limit).limit(limit).select('blingId name code').lean();
      const productById = new Map(products.map(product => [String(product.blingId), product]));
      const balances = await getStockBalances(products.map(product => product.blingId), record);
      return res.json({ data: balances.map(item => {
        const id = String(item.produto?.id || item.idProduto || ''); const product = productById.get(id) || {};
        return { ...item, id, nome: item.produto?.nome || product.name || '', codigo: item.produto?.codigo || product.code || '' };
      }) });
    }
    const url = new URL(`${API}${path}`); url.searchParams.set('pagina', String(page)); url.searchParams.set('limite', String(limit));
    const response = await blingApiRequest(record, url, { headers: { Accept: 'application/json' } });
    const body = await response.json(); if (!response.ok) return res.status(response.status).json({ message: body.error?.description || body.message || 'Falha ao consultar o Bling.' });
    res.json(body);
  } catch (error) { next(error); }
}
export async function listSellers(_req, res, next) {
  try {
    const record = await currentIntegration();
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling primeiro.' });
    const sellers = [];
    for (let page = 1; page <= 100; page += 1) {
      if (page > 1) await new Promise(resolve => setTimeout(resolve, 350));
      const url = new URL(`${API}/vendedores`); url.searchParams.set('pagina', String(page)); url.searchParams.set('limite', '100');
      const response = await blingApiRequest(record, url, { headers: { Accept: 'application/json' } });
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
    let integration = await currentIntegration();
    if (!integration) return res.json({ connected: false, skipped: true });
    if (integration.syncing) {
      if (isBlingSyncActive()) return res.status(202).json({ syncing: true, started: false });
      await BlingIntegration.updateOne({ key: 'formis' }, { $set: { syncing: false }, $unset: { syncStartedAt: 1 } });
      integration = await currentIntegration();
    }
    const interval = Math.max(1, Number(process.env.BLING_SYNC_INTERVAL_MINUTES) || 15) * 60_000;
    if (req.query.force !== 'true' && integration.lastSyncedAt && Date.now() - integration.lastSyncedAt.getTime() < interval) return res.json({ connected: true, skipped: true, lastSyncedAt: integration.lastSyncedAt, counts: integration.lastSyncCounts });
    await BlingIntegration.updateOne({ key: 'formis' }, { $set: { syncing: true, syncStartedAt: new Date(), lastSyncError: '' } });
    syncFromBling(req.user.id).catch(error => console.error('Bling sync solicitada:', error.message));
    res.status(202).json({ syncing: true, started: true });
  }
  catch (error) { next(error); }
}
export async function summary(req, res, next) {
  try {
    const integration = await currentIntegration();
    const timezone = 'America/Sao_Paulo';
    const todayParts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const todayKey = `${todayParts.find(part => part.type === 'year').value}-${todayParts.find(part => part.type === 'month').value}-${todayParts.find(part => part.type === 'day').value}`;
    const todayStart = new Date(`${todayKey}T00:00:00-03:00`); const todayEnd = new Date(todayStart); todayEnd.setUTCDate(todayEnd.getUTCDate() + 1);
    const monthStart = new Date(`${todayKey.slice(0, 7)}-01T00:00:00-03:00`); const start = new Date(monthStart); start.setUTCMonth(start.getUTCMonth() - 11);
    const dailyStart = new Date(todayStart); dailyStart.setUTCDate(dailyStart.getUTCDate() - 29);
    const dateGroup = format => ({ $dateToString: { format, date: '$date', timezone } });
    const invoiceDateGroup = format => ({ $dateToString: { format, date: '$issueDate', timezone } });
    if (req.user?.role === 'seller') {
      const user = await User.findById(req.user.id).select('blingSellerId').lean();
      const sellerId = String(user?.blingSellerId || '');
      if (!sellerId) return res.json({ connected: Boolean(integration), syncing: Boolean(integration?.syncing), lastSyncedAt: integration?.lastSyncedAt || null, sellerLinked: false, ordersMonth: 0, revenueMonth: 0, today: { orders: { total: 0, inProgress: 0, completed: 0, canceled: 0, revenue: 0 } } });
      const sellerMatch = { sellerId, canceled: false };
      const [monthOrders, todayOrders] = await Promise.all([
        BlingOrder.aggregate([{ $match: { ...sellerMatch, date: { $gte: monthStart } } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
        BlingOrder.aggregate([{ $match: { sellerId, date: { $gte: todayStart, $lt: todayEnd } } }, { $group: { _id: { canceled: '$canceled', status: '$status' }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }])
      ]);
      const todaySummary = todayOrders.reduce((acc, row) => { const status = String(row._id?.status || ''); if (row._id?.canceled || /cancelad/i.test(status)) acc.canceled += row.orders; else if (/atendid|conclu|finaliz|entregue/i.test(status)) acc.completed += row.orders; else acc.inProgress += row.orders; acc.total += row.orders; acc.revenue += row.revenue; return acc; }, { total: 0, inProgress: 0, completed: 0, canceled: 0, revenue: 0 });
      return res.json({ connected: Boolean(integration), syncing: Boolean(integration?.syncing), lastSyncedAt: integration?.lastSyncedAt || null, sellerLinked: true, ordersMonth: monthOrders[0]?.count || 0, revenueMonth: monthOrders[0]?.revenue || 0, today: { orders: todaySummary } });
    }
    const [orderTotals, monthTotals, products, importedCustomers, monthly, daily, sellerPerformance, todayOrdersByStatus, receivables, payables, overdueReceivables, overduePayables, invoicesMonth, invoicesDaily, invoicesToday, stockSummary, purchasesMonth, purchaseCount] = await Promise.all([
      BlingOrder.aggregate([{ $match: { canceled: false } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: monthStart } } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingProduct.countDocuments(),
      Lead.countDocuments({ source: 'Bling' }),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: start } } }, { $group: { _id: dateGroup('%Y-%m'), revenue: { $sum: '$total' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, date: { $gte: dailyStart } } }, { $group: { _id: dateGroup('%Y-%m-%d'), revenue: { $sum: '$total' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingOrder.aggregate([{ $match: { canceled: false, sellerId: { $nin: ['', null] } } }, { $group: { _id: '$sellerId', sellerName: { $last: '$sellerName' }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingOrder.aggregate([{ $match: { date: { $gte: todayStart, $lt: todayEnd } } }, { $group: { _id: { canceled: '$canceled', status: '$status' }, orders: { $sum: 1 }, revenue: { $sum: '$total' } } }]),
      BlingFinancialEntry.aggregate([{ $match: { kind: 'receivable', balance: { $gt: 0 } } }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$balance' } } }]),
      BlingFinancialEntry.aggregate([{ $match: { kind: 'payable', balance: { $gt: 0 } } }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$balance' } } }]),
      BlingFinancialEntry.aggregate([{ $match: { kind: 'receivable', balance: { $gt: 0 }, dueDate: { $lt: todayStart } } }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$balance' } } }]),
      BlingFinancialEntry.aggregate([{ $match: { kind: 'payable', balance: { $gt: 0 }, dueDate: { $lt: todayStart } } }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$balance' } } }]),
      BlingInvoice.aggregate([{ $match: { canceled: false, status: { $in: ['Autorizada', 'Emitida DANFE'] }, issueDate: { $gte: start } } }, { $group: { _id: invoiceDateGroup('%Y-%m'), revenue: { $sum: '$amount' }, invoices: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingInvoice.aggregate([{ $match: { canceled: false, status: { $in: ['Autorizada', 'Emitida DANFE'] }, issueDate: { $gte: dailyStart } } }, { $group: { _id: invoiceDateGroup('%Y-%m-%d'), revenue: { $sum: '$amount' }, invoices: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      BlingInvoice.aggregate([{ $match: { canceled: false, status: { $in: ['Autorizada', 'Emitida DANFE'] }, issueDate: { $gte: todayStart, $lt: todayEnd } } }, { $group: { _id: null, count: { $sum: 1 }, revenue: { $sum: '$amount' } } }]),
      BlingStock.aggregate([{ $group: { _id: null, products: { $sum: 1 }, physical: { $sum: '$physical' }, available: { $sum: '$available' }, outOfStock: { $sum: { $cond: [{ $lte: ['$available', 0] }, 1, 0] } } } }]),
      BlingPurchase.aggregate([{ $match: { canceled: false, date: { $gte: monthStart, $lt: todayEnd } } }, { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$total' } } }]),
      BlingPurchase.countDocuments({ canceled: false })
    ]);
    const orderDay = todayOrdersByStatus.reduce((acc, row) => { const status = String(row._id?.status || ''); if (row._id?.canceled || /cancelad/i.test(status)) acc.canceled += row.orders; else if (/atendid|conclu|finaliz|entregue/i.test(status)) acc.completed += row.orders; else acc.inProgress += row.orders; acc.total += row.orders; acc.revenue += row.revenue; return acc; }, { total: 0, inProgress: 0, completed: 0, canceled: 0, revenue: 0 });
    const receive = receivables[0] || { count: 0, total: 0 }; const pay = payables[0] || { count: 0, total: 0 }; const receivedLate = overdueReceivables[0] || { count: 0, total: 0 }; const paidLate = overduePayables[0] || { count: 0, total: 0 };
    const invoiceMonthTotal = invoicesMonth.reduce((sum, row) => sum + row.revenue, 0); const invoiceMonthCount = invoicesMonth.reduce((sum, row) => sum + row.invoices, 0);
    const canViewAdminCharts = req.user?.role === 'admin';
    res.json({ connected: Boolean(integration), syncing: Boolean(integration?.syncing), lastSyncedAt: integration?.lastSyncedAt || null, lastSyncError: integration?.lastSyncError || '', lastSyncErrors: integration?.lastSyncErrors || {}, company: integration ? { name: integration.blingCompanyName || '', email: integration.blingCompanyEmail || '', document: integration.blingCompanyDocument || '' } : null, blingUser: integration ? { name: integration.blingUserName || '', email: integration.blingUserEmail || '' } : null, counts: { customers: importedCustomers, products, sellers: integration?.lastSyncCounts?.sellers || 0, orders: orderTotals[0]?.count || 0, purchases: purchaseCount, stockProducts: stockSummary[0]?.products || 0, receivables: receive.count, payables: pay.count, invoices: invoiceMonthCount }, stock: stockSummary[0] || { products: 0, physical: 0, available: 0, outOfStock: 0 }, purchases: purchasesMonth[0] || { count: 0, total: 0 }, revenueTotal: orderTotals[0]?.revenue || 0, revenueMonth: monthTotals[0]?.revenue || 0, ordersMonth: monthTotals[0]?.count || 0, monthly: canViewAdminCharts ? monthly : [], daily: canViewAdminCharts ? daily : [], today: { orders: orderDay, receivables: receive, payables: pay, invoices: invoicesToday[0] || { count: 0, revenue: 0 } }, overdue: { receivables: receivedLate, payables: paidLate }, invoicesMonthly: canViewAdminCharts ? invoicesMonth : [], invoicesDaily: canViewAdminCharts ? invoicesDaily : [], invoiceMonthTotal, averageTicket: invoiceMonthCount ? invoiceMonthTotal / invoiceMonthCount : 0, sellerPerformance: canViewAdminCharts ? sellerPerformance.map(item => ({ sellerId: item._id, sellerName: item.sellerName || '', orders: item.orders, revenue: item.revenue })) : [] });
  } catch (error) { next(error); }
}
export async function disconnect(_req, res, next) {
  try { await BlingIntegration.deleteOne({ key: 'formis' }); res.json({ connected: false }); }
  catch (error) { next(error); }
}
