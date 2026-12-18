import Lead from '../models/Lead.js';
import BlingIntegration from '../models/BlingIntegration.js';
import BlingOrder from '../models/BlingOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import BlingFinancialEntry from '../models/BlingFinancialEntry.js';
import BlingInvoice from '../models/BlingInvoice.js';
import BlingStock from '../models/BlingStock.js';
import BlingPurchase from '../models/BlingPurchase.js';
import User from '../models/User.js';
import { blingApiRequest, getBlingAccessToken } from './blingTokens.js';

const API = 'https://api.bling.com.br/Api/v3';
let activeSync;
let lastRequestAt = 0;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function apiErrorMessage(body, fallback) {
  const describe = value => {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value)) return value.map(describe).filter(Boolean).join('; ');
    if (!value || typeof value !== 'object') return '';
    for (const key of ['description', 'error_description', 'message', 'detail', 'title']) {
      const message = describe(value[key]);
      if (message) return message;
    }
    if (value.error) return describe(value.error);
    if (value.errors) return describe(value.errors);
    try { return JSON.stringify(value); } catch { return ''; }
  };
  return describe(body?.error) || describe(body?.message) || describe(body?.errors) || fallback;
}
async function getPage(path, integration, page, params = {}) {
  const wait = 350 - (Date.now() - lastRequestAt); if (wait > 0) await pause(wait); lastRequestAt = Date.now();
  const url = new URL(`${API}${path}`); url.searchParams.set('pagina', String(page)); url.searchParams.set('limite', '100');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  const response = await blingApiRequest(integration, url, { headers: { Accept: 'application/json' } });
  const body = await response.json();
  if (!response.ok) throw new Error(apiErrorMessage(body, `Bling retornou HTTP ${response.status} em ${path}.`));
  const data = body.data;
  return Array.isArray(data) ? data : data ? [data] : [];
}
async function getRecord(path, integration, id) {
  const wait = 350 - (Date.now() - lastRequestAt); if (wait > 0) await pause(wait); lastRequestAt = Date.now();
  const response = await blingApiRequest(integration, `${API}${path}/${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
  const body = await response.json();
  if (!response.ok) throw new Error(apiErrorMessage(body, `Bling retornou HTTP ${response.status} em ${path}/${id}.`));
  return body.data || {};
}
async function getResource(path, integration) {
  const wait = 350 - (Date.now() - lastRequestAt); if (wait > 0) await pause(wait); lastRequestAt = Date.now();
  const response = await blingApiRequest(integration, `${API}${path}`, { headers: { Accept: 'application/json' } });
  const body = await response.json();
  if (!response.ok) throw new Error(apiErrorMessage(body, `Bling retornou HTTP ${response.status} em ${path}.`));
  return body.data || {};
}
async function getAll(path, integration, params = {}) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    if (page > 1) await pause(350);
    const data = await getPage(path, integration, page, params); all.push(...data);
    if (data.length < 100) break;
  }
  return all;
}
export async function getStockBalances(productIds, integration) {
  const ids = [...new Set(productIds.map(id => String(id || '')).filter(Boolean))];
  const all = [];
  for (let offset = 0; offset < ids.length; offset += 50) {
    const wait = 350 - (Date.now() - lastRequestAt); if (wait > 0) await pause(wait);
    const url = new URL(`${API}/estoques/saldos`);
    for (const id of ids.slice(offset, offset + 50)) url.searchParams.append('idsProdutos[]', id);
    lastRequestAt = Date.now();
    const response = await blingApiRequest(integration, url, { headers: { Accept: 'application/json' } });
    const body = await response.json();
    if (!response.ok) throw new Error(apiErrorMessage(body, `Bling retornou HTTP ${response.status} em /estoques/saldos.`));
    if (Array.isArray(body.data)) all.push(...body.data);
    else if (body.data) all.push(body.data);
  }
  return all;
}
const first = (...values) => values.find(value => value !== undefined && value !== null && String(value).trim() !== '');
const numericMoney = (...values) => {
  for (const value of values) {
    if (value === undefined || value === null || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return undefined;
};
const numericValue = (...values) => {
  for (const value of values) {
    if (value === undefined || value === null || value === '') continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
};
const dateOrNull = value => { if (!value) return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; };
const statusText = (value, kind = '') => {
  const raw = value?.valor ?? value?.descricao ?? value;
  const code = Number(raw);
  if (Number.isInteger(code)) {
    const labels = kind === 'invoice'
      ? { 1: 'Pendente', 2: 'Cancelada', 3: 'Aguardando recibo', 4: 'Rejeitada', 5: 'Autorizada', 6: 'Emitida DANFE', 7: 'Registrada', 8: 'Aguardando protocolo', 9: 'Denegada', 10: 'Consulta situação', 11: 'Bloqueada' }
      : { 1: 'Em aberto', 2: kind === 'payable' ? 'Pago' : 'Recebido', 3: 'Parcialmente recebido', 4: 'Devolvido', 5: 'Cancelado' };
    return labels[code] || String(raw);
  }
  return String(raw || '');
};

async function syncImpl(actorId) {
  const integration = await BlingIntegration.findOne({ key: 'formis' });
  if (!integration) throw new Error('Conecte a conta Bling antes de sincronizar.');
  integration.syncing = true; integration.syncStartedAt = new Date(); integration.lastSyncError = ''; await integration.save();
  await getBlingAccessToken(integration);
  const company = await getResource('/empresas/me', integration).catch(error => {
    console.warn('Bling: não foi possível consultar os dados da empresa:', error.message);
    return {};
  });
  const blingUser = await getResource('/usuarios/me', integration).catch(error => {
    console.warn('Bling: não foi possível consultar o usuário autorizado:', error.message);
    return {};
  });
  const syncErrors = {};
  const safeAll = async (key, path, params = {}) => {
    const startedAt = Date.now();
    try {
      const rows = await getAll(path, integration, params);
      console.log(`Bling sync ${key}: ${rows.length} registros em ${Math.round((Date.now() - startedAt) / 1000)}s`);
      return rows;
    }
    catch (error) { syncErrors[key] = error.message; console.error(`Bling sync ${key}:`, error.message); return []; }
  };
  const safeRows = async (key, fetchRows) => {
    const startedAt = Date.now();
    try {
      const rows = await fetchRows();
      console.log(`Bling sync ${key}: ${rows.length} registros em ${Math.round((Date.now() - startedAt) / 1000)}s`);
      return rows;
    } catch (error) { syncErrors[key] = error.message; console.error(`Bling sync ${key}:`, error.message); return []; }
  };
  const types = await safeAll('clientes', '/contatos/tipos');
  const customerTypeIds = types.filter(type => /cliente/i.test(type.descricao || type.nome || '')).map(type => type.id).filter(Boolean);
  if (!customerTypeIds.length && !syncErrors.clientes) syncErrors.clientes = 'Não encontrei tipo de contato “Cliente” na conta Bling.';

  const contacts = [];
  for (const typeId of customerTypeIds) contacts.push(...await safeAll('clientes', '/contatos', { idTipoContato: typeId }));
  const uniqueContacts = [...new Map(contacts.filter(item => item.id).map(item => [String(item.id), item])).values()];
  const sellers = await User.find({ role: 'seller', active: true }).select('_id').lean(); let nextSeller = 0;
  const contactIds = uniqueContacts.map(item => String(item.id));
  const contactEmails = uniqueContacts.map(item => String(item.email || '').trim().toLowerCase()).filter(Boolean);
  const existingLeads = contactIds.length
    ? await Lead.find({ $or: [{ blingContactId: { $in: contactIds } }, ...(contactEmails.length ? [{ email: { $in: contactEmails } }] : [])] }).select('_id name email blingContactId').lean()
    : [];
  const leadByBlingId = new Map(existingLeads.filter(lead => lead.blingContactId).map(lead => [String(lead.blingContactId), lead]));
  const leadByEmail = new Map(existingLeads.filter(lead => lead.email).map(lead => [String(lead.email).trim().toLowerCase(), lead]));
  const plannedLeads = new Map();
  const plannedByBlingId = new Map(leadByBlingId);
  const plannedByEmail = new Map(leadByEmail);
  for (const item of uniqueContacts) {
    const id = String(item.id); const email = String(item.email || '').trim().toLowerCase();
    const data = { name: first(item.nome, item.nomeFantasia, 'Contato Bling'), company: first(item.nomeFantasia, item.nome, ''), email, phone: first(item.celular, item.telefone, item.fone, ''), source: 'Bling', blingContactId: id };
    let target = plannedByBlingId.get(id) || (email ? plannedByEmail.get(email) : null);
    if (!target) {
      const existing = leadByBlingId.get(id) || (email ? leadByEmail.get(email) : null);
      const owner = existing ? undefined : sellers.length ? sellers[nextSeller++ % sellers.length]._id : actorId;
      target = { existing, initialBlingId: id, owner, data: null };
      plannedLeads.set(existing ? `lead:${existing._id}` : `new:${id}`, target);
    }
    target.data = data;
    plannedByBlingId.set(id, target);
    if (email) plannedByEmail.set(email, target);
  }
  const leadOps = [...plannedLeads.values()].map(target => ({ updateOne: {
    filter: target.existing ? { _id: target.existing._id } : { blingContactId: target.initialBlingId },
    update: { $set: target.data, ...(!target.existing ? { $setOnInsert: { stage: 'Novo lead', status: 'Morno', owner: target.owner, notes: 'Importado e sincronizado do Bling.' } } : {}) },
    upsert: !target.existing
  } }));
  for (let offset = 0; offset < leadOps.length; offset += 500) {
    await Lead.bulkWrite(leadOps.slice(offset, offset + 500), { ordered: false });
  }

  const products = await safeAll('produtos', '/produtos');
  const blingSellers = await safeAll('vendedores', '/vendedores');
  const orders = await safeAll('pedidos', '/pedidos/vendas');
  const purchases = await safeAll('purchases', '/pedidos/compras');
  const stockBalances = await safeRows('stock', () => getStockBalances(products.map(item => item.id), integration));
  const receivables = await safeAll('receivables', '/contas/receber');
  const payables = await safeAll('payables', '/contas/pagar');
  const invoiceStart = new Date(); invoiceStart.setMonth(invoiceStart.getMonth() - 11); invoiceStart.setDate(1);
  const invoiceStartKey = `${invoiceStart.getFullYear()}-${String(invoiceStart.getMonth() + 1).padStart(2, '0')}-01`;
  const invoices = await safeAll('invoices', '/nfe', { dataEmissaoInicial: invoiceStartKey });
  console.log(`Bling sync: listagem concluída; ${uniqueContacts.length} clientes, ${products.length} produtos, ${orders.length} pedidos, ${invoices.length} NF-e`);
  const sellerNamesById = new Map(blingSellers.filter(item => item.id).map(item => [String(item.id), item.contato?.nome || item.nomeContato || item.nome || `Vendedor ${item.id}`]));
  const syncedAt = new Date();
  const productOps = products.filter(item => item.id).map(item => ({ updateOne: { filter: { blingId: String(item.id) }, update: { $set: { name: item.nome || '', code: item.codigo || '', price: Number(item.preco) || 0, active: item.situacao === 'A', syncedAt } }, upsert: true } }));
  if (productOps.length) await BlingProduct.bulkWrite(productOps, { ordered: false });
  const orderOps = orders.filter(item => item.id).map(item => {
    const situation = String(item.situacao?.valor || item.situacao || '');
    const seller = item.vendedor && typeof item.vendedor === 'object' ? item.vendedor : {};
    const sellerId = seller.id || seller.idVendedor || item.idVendedor || (typeof item.vendedor === 'number' || typeof item.vendedor === 'string' ? item.vendedor : '');
    const sellerName = seller.nome || seller.contato?.nome || item.nomeVendedor || sellerNamesById.get(String(sellerId)) || '';
    return { updateOne: { filter: { blingId: String(item.id) }, update: { $set: { number: String(item.numero || ''), contactId: String(item.contato?.id || ''), contactName: item.contato?.nome || '', sellerId: String(sellerId), sellerName, date: item.data ? new Date(item.data) : null, total: Number(item.total) || 0, status: situation, canceled: /cancelad/i.test(situation), syncedAt } }, upsert: true } };
  });
  if (orderOps.length) await BlingOrder.bulkWrite(orderOps, { ordered: false });
  const purchaseOps = purchases.filter(item => item.id).map(item => {
    const situation = String(item.situacao?.valor || item.situacao?.descricao || item.situacao || '');
    const supplier = item.contato || item.fornecedor || {};
    return { updateOne: { filter: { blingId: String(item.id) }, update: { $set: { number: String(item.numero || item.numeroCompra || ''), supplierId: String(supplier.id || ''), supplierName: supplier.nome || item.nomeFornecedor || '', date: dateOrNull(first(item.data, item.dataEmissao, item.dataPrevista)), total: numericMoney(item.total, item.valorTotal) || 0, status: situation, canceled: /cancelad/i.test(situation), syncedAt } }, upsert: true } };
  });
  if (purchaseOps.length) await BlingPurchase.bulkWrite(purchaseOps, { ordered: false });
  const productById = new Map(products.filter(item => item.id).map(item => [String(item.id), item]));
  const stockOps = stockBalances.filter(item => item.produto?.id || item.idProduto).map(item => {
    const product = item.produto || {};
    const productDetails = productById.get(String(product.id || item.idProduto)) || {};
    const physical = numericValue(item.saldoFisicoTotal, item.saldoFisico, item.estoqueAtual) || 0;
    const available = numericValue(item.saldoVirtualTotal, item.saldoVirtual, item.estoqueDisponivel);
    return { updateOne: { filter: { blingProductId: String(product.id || item.idProduto) }, update: { $set: { name: product.nome || item.nome || productDetails.nome || '', code: product.codigo || item.codigo || productDetails.codigo || '', physical, available: available ?? physical, syncedAt } }, upsert: true } };
  });
  if (stockOps.length) await BlingStock.bulkWrite(stockOps, { ordered: false });
  const financialOps = [];
  for (const item of [...receivables.map(item => ({ ...item, kind: 'receivable' })), ...payables.map(item => ({ ...item, kind: 'payable' }))].filter(item => item.id)) {
    const status = statusText(item.situacao, item.kind);
    const situationCode = Number(item.situacao?.valor ?? item.situacao?.id ?? item.situacao);
    const isOpen = situationCode === 1 || /em aberto/i.test(status);
    const isPartial = [3, 6].includes(situationCode) || /parcial/i.test(status);
    const amount = numericMoney(item.valor, item.valorOriginal, item.total) || 0;
    let balance = numericMoney(item.valorSaldo, item.saldoAtual, item.saldo);
    if (isPartial && balance === undefined) {
      try {
        const detail = await getRecord(`/contas/${item.kind === 'receivable' ? 'receber' : 'pagar'}`, integration, item.id);
        balance = numericMoney(detail.valorSaldo, detail.saldoAtual, detail.saldo);
        if (balance === undefined && Array.isArray(detail.pagamentos)) {
          const paid = detail.pagamentos.reduce((sum, payment) => sum + (numericMoney(payment.valorRecebido, payment.valorPago, payment.valor) || 0), 0);
          balance = Math.max(0, amount - paid);
        }
      } catch (error) { syncErrors[item.kind === 'receivable' ? 'receivables' : 'payables'] = error.message; }
    }
    if (balance === undefined) balance = isOpen ? amount : 0;
    if ((!isOpen && !isPartial) || /pago|recebid|baixad|cancelad|devolvid/i.test(status)) balance = 0;
    financialOps.push({ updateOne: { filter: { kind: item.kind, blingId: String(item.id) }, update: { $set: { issueDate: dateOrNull(first(item.dataEmissao, item.data)), dueDate: dateOrNull(first(item.dataVencimento, item.vencimento)), amount, balance, status, contactId: String(item.contato?.id || item.cliente?.id || ''), contactName: item.contato?.nome || item.cliente?.nome || '', syncedAt } }, upsert: true } });
  }
  if (financialOps.length) await BlingFinancialEntry.bulkWrite(financialOps, { ordered: false });
  const invoiceOps = [];
  const invoiceIds = invoices.filter(item => item.id).map(item => String(item.id));
  const existingInvoices = invoiceIds.length
    ? await BlingInvoice.find({ blingId: { $in: invoiceIds } }).select('blingId amount detailSyncedAt').lean()
    : [];
  const invoiceById = new Map(existingInvoices.map(item => [String(item.blingId), item]));
  const invoiceDetailLimit = 100;
  let invoiceDetailsFetched = 0;
  for (const item of invoices.filter(item => item.id)) {
    const status = statusText(item.situacao, 'invoice');
    const existing = invoiceById.get(String(item.id));
    let rawAmount = first(item.valorNota, item.valor, item.total, item.valorTotal);
    let detailSyncedAt;
    if (rawAmount === undefined) {
      if (existing?.detailSyncedAt || (Number(existing?.amount) > 0)) {
        rawAmount = existing.amount;
        detailSyncedAt = existing.detailSyncedAt;
      } else if (invoiceDetailsFetched >= invoiceDetailLimit) {
        rawAmount = Number(existing?.amount) || 0;
      } else {
        invoiceDetailsFetched += 1;
        try {
          const detail = await getRecord('/nfe', integration, item.id);
          rawAmount = first(detail.valorNota, detail.valor, detail.total, detail.valorTotal);
          detailSyncedAt = syncedAt;
        } catch (error) {
          syncErrors.invoices = error.message;
          console.error('Bling sync invoices:', error.message);
          break;
        }
      }
    }
    const canceled = /cancelad|denegad/i.test(status);
    invoiceOps.push({ updateOne: { filter: { blingId: String(item.id) }, update: { $set: { number: String(item.numero || item.numeroDocumento || ''), issueDate: dateOrNull(first(item.dataEmissao, item.data)), amount: Number(rawAmount) || 0, status, type: String(first(item.tipo, item.tipoNota, '')), canceled, detailSyncedAt, syncedAt } }, upsert: true } });
  }
  if (invoiceOps.length) await BlingInvoice.bulkWrite(invoiceOps, { ordered: false });
  console.log(`Bling sync: ${invoiceDetailsFetched} detalhes de NF-e consultados (limite ${invoiceDetailLimit} por execução)`);
  integration.lastSyncedAt = syncedAt;
  integration.blingCompanyName = first(company.fantasia, company.nome, integration.blingCompanyName, '');
  integration.blingCompanyEmail = first(company.email, integration.blingCompanyEmail, '');
  integration.blingCompanyDocument = first(company.cnpj, company.cpf, integration.blingCompanyDocument, '');
  integration.blingUserName = first(blingUser.nome, integration.blingUserName, '');
  integration.blingUserEmail = first(blingUser.email, integration.blingUserEmail, '');
  integration.syncing = false;
  integration.syncStartedAt = undefined;
  const previousCounts = integration.lastSyncCounts?.toObject?.() || integration.lastSyncCounts || {};
  const updatedCounts = { contacts: uniqueContacts.length, products: products.length, sellers: blingSellers.length, orders: orders.length, purchases: purchases.length, stock: stockBalances.length, receivables: receivables.length, payables: payables.length, invoices: invoices.length };
  const errorKeyByCount = { contacts: 'clientes', sellers: 'vendedores', orders: 'pedidos' };
  integration.lastSyncCounts = Object.fromEntries(Object.entries(updatedCounts).map(([key, value]) => [key, syncErrors[errorKeyByCount[key] || key] ? previousCounts[key] || 0 : value]));
  integration.lastSyncErrors = syncErrors;
  integration.lastSyncError = Object.entries(syncErrors).map(([key, message]) => `${key}: ${message}`).join(' | ');
  await integration.save();
  return { synced: true, lastSyncedAt: syncedAt, counts: integration.lastSyncCounts };
}

export function syncFromBling(actorId) {
  if (activeSync) return activeSync;
  activeSync = syncImpl(actorId).catch(async error => {
    await BlingIntegration.updateOne({ key: 'formis' }, { $set: { syncing: false, lastSyncError: error.message }, $unset: { syncStartedAt: 1 } });
    throw error;
  }).finally(() => { activeSync = null; });
  return activeSync;
}

export function isBlingSyncActive() {
  return Boolean(activeSync);
}
