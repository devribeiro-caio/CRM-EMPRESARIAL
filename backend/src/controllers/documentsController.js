import Lead from '../models/Lead.js';
import ServiceOrder from '../models/ServiceOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import BlingIntegration from '../models/BlingIntegration.js';
import User from '../models/User.js';
import { blingApiRequest } from '../services/blingTokens.js';

const API = 'https://api.bling.com.br/Api/v3';
const canManage = user => ['admin', 'administrator', 'administrador', 'manager', 'gerente', 'gerentecomercial'].includes(String(user?.role || '').toLowerCase().replace(/[\s_-]/g, ''));
const errorMessage = (body, fallback) => {
  const text = value => {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value)) return value.map(text).filter(Boolean).join('; ');
    if (!value || typeof value !== 'object') return '';
    for (const key of ['description', 'error_description', 'message', 'detail', 'title', 'error', 'errors']) { const message = text(value[key]); if (message) return message; }
    try { return JSON.stringify(value); } catch { return ''; }
  };
  return text(body?.error) || text(body?.message) || text(body?.errors) || fallback;
};
async function blingCall(record, path, { method = 'GET', body } = {}) {
  const response = await blingApiRequest(record, `${API}${path}`, { method, headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(errorMessage(result, `Bling respondeu HTTP ${response.status}.`)); error.status = response.status; throw error; }
  return result;
}
const totalFor = items => items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);

export async function listServiceOrders(req, res, next) {
  try {
    const filter = canManage(req.user) ? {} : { owner: req.user.id };
    const rows = await ServiceOrder.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
    res.json(rows);
  } catch (error) { next(error); }
}

// Lista as ordens existentes no ERP. As ordens locais continuam sendo carregadas
// pelo endpoint acima; esta rota apenas consulta o Bling e nunca altera o ERP.
export async function listBlingServiceOrders(req, res, next) {
  try {
    const record = await BlingIntegration.findOne({ key: 'formis' });
    if (!record) return res.status(409).json({ message: 'Conecte o Bling em Configurações para consultar as ordens de serviço.' });

    let sellerId = '';
    if (!canManage(req.user)) {
      const user = await User.findById(req.user.id).select('blingSellerId').lean();
      sellerId = String(user?.blingSellerId || '');
      if (!sellerId) return res.json({ data: [], sellerLinked: false });
    }

    const requestedPage = Math.max(1, Number(req.query.pagina) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limite) || 100));
    const url = new URL(`${API}/ordens/servico`);
    url.searchParams.set('pagina', String(requestedPage));
    url.searchParams.set('limite', String(limit));
    const result = await blingCall(record, url.pathname + url.search);
    const rows = Array.isArray(result.data) ? result.data : [];
    const visibleRows = sellerId ? rows.filter(item => String(item.vendedor?.id || item.idVendedor || '') === sellerId) : rows;
    res.json({ data: visibleRows, sellerLinked: true, page: requestedPage, limit });
  } catch (error) {
    if (error.status === 403) error.message = 'O aplicativo Bling não tem permissão para consultar ordens de serviço. Habilite a leitura de Ordens de Serviço no app e reautorize em Configurações → Bling.';
    next(error);
  }
}

export async function getDocumentCatalog(_req, res, next) {
  try { const products = await BlingProduct.find({}).sort({ name: 1 }).limit(1000).select('blingId name code price').lean(); res.json({ products }); }
  catch (error) { next(error); }
}

export async function createServiceOrder(req, res, next) {
  try {
    const { customerName, leadId, customerBlingId, equipment, serialNumber, problem, notes, expectedAt, items = [] } = req.body;
    if (!String(customerName || '').trim()) return res.status(400).json({ message: 'Informe o cliente da ordem de serviço.' });
    if (!Array.isArray(items) || items.length > 100) return res.status(400).json({ message: 'A ordem deve conter até 100 itens.' });
    const cleanItems = items.map(item => ({ kind: item.kind === 'part' ? 'part' : 'service', blingProductId: String(item.blingProductId || ''), description: String(item.description || '').trim(), quantity: Number(item.quantity) || 1, unitPrice: Math.max(0, Number(item.unitPrice) || 0) }));
    if (cleanItems.some(item => !item.description || item.quantity <= 0)) return res.status(400).json({ message: 'Preencha a descrição e a quantidade de todos os itens.' });
    const lead = leadId ? await Lead.findOne({ _id: leadId, ...(canManage(req.user) ? {} : { owner: req.user.id }) }) : null;
    if (leadId && !lead) return res.status(404).json({ message: 'Lead não encontrado ou sem acesso.' });
    const number = `OS-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
    const order = await ServiceOrder.create({ number, owner: req.user.id, lead: lead?._id, customerName: String(customerName).trim(), customerBlingId: String(customerBlingId || lead?.blingContactId || ''), equipment, serialNumber, problem, notes, expectedAt: expectedAt || undefined, items: cleanItems, total: totalFor(cleanItems) });
    res.status(201).json(order);
  } catch (error) { next(error); }
}

export async function updateServiceOrder(req, res, next) {
  try {
    const filter = { _id: req.params.id, ...(canManage(req.user) ? {} : { owner: req.user.id }) };
    const order = await ServiceOrder.findOne(filter);
    if (!order) return res.status(404).json({ message: 'Ordem de serviço não encontrada.' });
    if (order.blingId && req.body.items) return res.status(409).json({ message: 'Esta OS já foi enviada ao Bling; altere os dados no ERP para evitar divergência.' });
    const editable = ['customerName', 'customerBlingId', 'equipment', 'serialNumber', 'problem', 'diagnosis', 'notes', 'status', 'expectedAt'];
    for (const key of editable) if (Object.hasOwn(req.body, key)) order[key] = req.body[key];
    if (Array.isArray(req.body.items)) {
      order.items = req.body.items.map(item => ({ kind: item.kind === 'part' ? 'part' : 'service', blingProductId: String(item.blingProductId || ''), description: String(item.description || '').trim(), quantity: Number(item.quantity) || 1, unitPrice: Math.max(0, Number(item.unitPrice) || 0) }));
      order.total = totalFor(order.items);
    }
    await order.save(); res.json(order);
  } catch (error) { next(error); }
}

export async function sendServiceOrderToBling(req, res, next) {
  try {
    if (!canManage(req.user)) return res.status(403).json({ message: 'Somente administradores e gerentes podem enviar documentos ao Bling.' });
    const order = await ServiceOrder.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Ordem de serviço não encontrada.' });
    if (order.blingId) return res.status(409).json({ message: `Esta ordem já está vinculada à OS ${order.blingNumber || order.blingId} do Bling.` });
    if (!order.customerBlingId) return res.status(400).json({ message: 'Vincule esta OS a um lead importado do Bling para enviar o ID do cliente ao ERP.' });
    if (!order.items.length) return res.status(400).json({ message: 'Adicione pelo menos um serviço ou peça antes de enviar ao Bling.' });
    const record = await BlingIntegration.findOne({ key: 'formis' });
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling em Configurações antes de enviar a OS.' });
    const payload = {
      contato: { id: Number(order.customerBlingId) },
      data: new Date(order.createdAt).toISOString().slice(0, 10),
      ...(order.expectedAt ? { dataPrevista: new Date(order.expectedAt).toISOString().slice(0, 10) } : {}),
      ...(order.serialNumber ? { numeroSerie: order.serialNumber } : {}),
      ...(order.equipment ? { equipamento: order.equipment } : {}),
      ...(order.problem ? { problema: order.problem } : {}),
      ...(order.notes ? { observacoes: order.notes } : {}),
      ...(order.diagnosis ? { observacoesInternas: order.diagnosis } : {}),
      servicos: order.items.filter(item => item.kind === 'service').map(item => ({ descricao: item.description, quantidade: item.quantity, valor: item.unitPrice, ...(item.blingProductId ? { produto: { id: Number(item.blingProductId) } } : {}) })),
      pecas: order.items.filter(item => item.kind === 'part').map(item => ({ produto: { id: Number(item.blingProductId) }, descricao: item.description, quantidade: item.quantity, valor: item.unitPrice }))
    };
    if (payload.pecas.some(item => !Number.isFinite(item.produto.id))) return res.status(400).json({ message: 'Cada peça precisa estar vinculada a um produto do Bling.' });
    const result = await blingCall(record, '/ordens/servico', { method: 'POST', body: payload });
    const data = result.data || result;
    order.blingId = String(data.id || data.idOrdemServico || '');
    order.blingNumber = String(data.numero || data.numeroOrdemServico || '');
    order.sentToBlingAt = new Date(); order.blingSyncError = '';
    await order.save();
    res.json({ order, bling: data });
  } catch (error) { next(error); }
}

export async function listInvoices(req, res, next) {
  try {
    if (!canManage(req.user)) return res.status(403).json({ message: 'Somente administradores e gerentes podem consultar notas fiscais.' });
    const kind = req.query.kind === 'nfse' ? 'nfse' : 'nfe';
    const record = await BlingIntegration.findOne({ key: 'formis' });
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling em Configurações.' });
    const page = Math.max(1, Number(req.query.page) || 1);
    const data = await blingCall(record, `/${kind}?pagina=${page}&limite=50`);
    res.json({ kind, data: data.data || [] });
  } catch (error) { next(error); }
}

export async function createInvoiceDraft(req, res, next) {
  try {
    if (!canManage(req.user)) return res.status(403).json({ message: 'Somente administradores e gerentes podem criar notas fiscais.' });
    const kind = req.params.kind === 'nfse' ? 'nfse' : req.params.kind === 'nfe' ? 'nfe' : null;
    if (!kind) return res.status(400).json({ message: 'Tipo de nota inválido.' });
    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return res.status(400).json({ message: 'Informe os dados fiscais completos para criar o rascunho no Bling.' });
    if (!payload.contato?.id) return res.status(400).json({ message: 'A nota precisa estar vinculada a um cliente do Bling.' });
    if (kind === 'nfe' && (!payload.naturezaOperacao?.id || !Array.isArray(payload.itens) || !payload.itens.length)) return res.status(400).json({ message: 'NF-e precisa de natureza de operação e ao menos um produto.' });
    if (kind === 'nfse' && (!payload.servico || !payload.servico.descricao)) return res.status(400).json({ message: 'NFS-e precisa dos dados do serviço.' });
    const record = await BlingIntegration.findOne({ key: 'formis' });
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling em Configurações.' });
    const result = await blingCall(record, `/${kind}`, { method: 'POST', body: payload });
    res.status(201).json({ kind, data: result.data || result, message: 'Rascunho criado no Bling. Revise os dados antes de transmitir.' });
  } catch (error) { next(error); }
}

export async function emitInvoice(req, res, next) {
  try {
    if (!canManage(req.user)) return res.status(403).json({ message: 'Somente administradores e gerentes podem transmitir notas fiscais.' });
    if (req.body?.confirmarEmissao !== true) return res.status(400).json({ message: 'Confirme a transmissão fiscal antes de continuar.' });
    const kind = req.params.kind === 'nfse' ? 'nfse' : req.params.kind === 'nfe' ? 'nfe' : null;
    if (!kind) return res.status(400).json({ message: 'Tipo de nota inválido.' });
    const id = encodeURIComponent(req.params.id);
    const record = await BlingIntegration.findOne({ key: 'formis' });
    if (!record) return res.status(409).json({ message: 'Conecte a conta Bling em Configurações.' });
    const result = await blingCall(record, `/${kind}/${id}/enviar?enviarEmail=false`, { method: 'POST', body: {} });
    res.json({ kind, data: result.data || result, message: 'Solicitação de transmissão enviada ao Bling.' });
  } catch (error) { next(error); }
}
