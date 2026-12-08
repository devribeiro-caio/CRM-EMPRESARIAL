import Lead from '../models/Lead.js';
import BlingIntegration from '../models/BlingIntegration.js';
import BlingOrder from '../models/BlingOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import User from '../models/User.js';
import { getBlingAccessToken } from './blingTokens.js';

const API = 'https://api.bling.com.br/Api/v3';
let activeSync;
let lastRequestAt = 0;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function getPage(path, token, page, params = {}) {
  const wait = 350 - (Date.now() - lastRequestAt); if (wait > 0) await pause(wait); lastRequestAt = Date.now();
  const url = new URL(`${API}${path}`); url.searchParams.set('pagina', String(page)); url.searchParams.set('limite', '100');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.description || body.message || `Bling retornou HTTP ${response.status} em ${path}.`);
  const data = body.data;
  return Array.isArray(data) ? data : data ? [data] : [];
}
async function getAll(path, token, params = {}) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    if (page > 1) await pause(350);
    const data = await getPage(path, token, page, params); all.push(...data);
    if (data.length < 100) break;
  }
  return all;
}
const first = (...values) => values.find(value => value !== undefined && value !== null && String(value).trim() !== '');

async function syncImpl(actorId) {
  const integration = await BlingIntegration.findOne({ key: 'formis' });
  if (!integration) throw new Error('Conecte a conta Bling antes de sincronizar.');
  integration.syncing = true; integration.lastSyncError = ''; await integration.save();
  const token = await getBlingAccessToken(integration);
  const types = await getAll('/contatos/tipos', token);
  const customerTypeIds = types.filter(type => /cliente/i.test(type.descricao || type.nome || '')).map(type => type.id).filter(Boolean);
  if (!customerTypeIds.length) throw new Error('Não encontrei um tipo de contato “Cliente” no Bling. Confira os tipos de contato e o escopo de Contatos.');

  const contacts = [];
  for (const typeId of customerTypeIds) contacts.push(...await getAll('/contatos', token, { idTipoContato: typeId }));
  const uniqueContacts = [...new Map(contacts.filter(item => item.id).map(item => [String(item.id), item])).values()];
  const sellers = await User.find({ role: 'seller', active: true }).select('_id').lean(); let nextSeller = 0;
  for (const item of uniqueContacts) {
    const id = String(item.id); const name = first(item.nome, item.nomeFantasia, 'Contato Bling');
    const data = { name, company: first(item.nomeFantasia, item.nome, ''), email: String(item.email || '').toLowerCase(), phone: first(item.celular, item.telefone, item.fone, ''), source: 'Bling', blingContactId: id };
    let existing = await Lead.findOne({ blingContactId: id });
    if (!existing && data.email) existing = await Lead.findOne({ email: data.email });
    if (existing) { Object.assign(existing, data); if (!existing.blingContactId) existing.blingContactId = id; await existing.save(); }
    else { const owner = sellers.length ? sellers[nextSeller++ % sellers.length]._id : actorId; await Lead.create({ ...data, stage: 'Novo lead', status: 'Morno', owner, notes: 'Importado e sincronizado do Bling.' }); }
  }

  const products = await getAll('/produtos', token);
  const blingSellers = await getAll('/vendedores', token);
  const orders = await getAll('/pedidos/vendas', token);
  const orderSellerById = new Map();
  for (const seller of blingSellers.filter(item => item.id)) {
    for (let page = 1; page <= 100; page += 1) {
      const sellerOrders = await getPage('/pedidos/vendas', token, page, { idVendedor: seller.id });
      for (const order of sellerOrders) orderSellerById.set(String(order.id), { id: String(seller.id), name: seller.contato?.nome || seller.nomeContato || `Vendedor ${seller.id}` });
      if (sellerOrders.length < 100) break;
    }
  }
  const syncedAt = new Date();
  const productOps = products.filter(item => item.id).map(item => ({ updateOne: { filter: { blingId: String(item.id) }, update: { $set: { name: item.nome || '', code: item.codigo || '', price: Number(item.preco) || 0, active: item.situacao === 'A', syncedAt } }, upsert: true } }));
  if (productOps.length) await BlingProduct.bulkWrite(productOps, { ordered: false });
  const orderOps = orders.filter(item => item.id).map(item => {
    const situation = String(item.situacao?.valor || item.situacao || '');
    const seller = item.vendedor && typeof item.vendedor === 'object' ? item.vendedor : {};
    const sellerId = orderSellerById.get(String(item.id))?.id || seller.id || seller.idVendedor || item.idVendedor || (typeof item.vendedor === 'number' || typeof item.vendedor === 'string' ? item.vendedor : '');
    const sellerName = orderSellerById.get(String(item.id))?.name || seller.nome || seller.contato?.nome || item.nomeVendedor || '';
    return { updateOne: { filter: { blingId: String(item.id) }, update: { $set: { number: String(item.numero || ''), contactId: String(item.contato?.id || ''), contactName: item.contato?.nome || '', sellerId: String(sellerId), sellerName, date: item.data ? new Date(item.data) : null, total: Number(item.total) || 0, status: situation, canceled: /cancelad/i.test(situation), syncedAt } }, upsert: true } };
  });
  if (orderOps.length) await BlingOrder.bulkWrite(orderOps, { ordered: false });
  integration.lastSyncedAt = syncedAt;
  integration.syncing = false;
  integration.lastSyncCounts = { contacts: uniqueContacts.length, products: products.length, sellers: blingSellers.length, orders: orders.length };
  integration.lastSyncError = '';
  await integration.save();
  return { synced: true, lastSyncedAt: syncedAt, counts: integration.lastSyncCounts };
}

export function syncFromBling(actorId) {
  if (activeSync) return activeSync;
  activeSync = syncImpl(actorId).catch(async error => {
    await BlingIntegration.updateOne({ key: 'formis' }, { $set: { syncing: false, lastSyncError: error.message } });
    throw error;
  }).finally(() => { activeSync = null; });
  return activeSync;
}
