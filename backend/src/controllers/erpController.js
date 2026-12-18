import BlingIntegration from '../models/BlingIntegration.js';
import BlingOrder from '../models/BlingOrder.js';
import BlingProduct from '../models/BlingProduct.js';
import BlingPurchase from '../models/BlingPurchase.js';
import BlingFinancialEntry from '../models/BlingFinancialEntry.js';
import BlingInvoice from '../models/BlingInvoice.js';
import BlingStock from '../models/BlingStock.js';
import Lead from '../models/Lead.js';
import User from '../models/User.js';

const managementRoles = new Set(['admin', 'manager']);
const isManager = user => managementRoles.has(String(user?.role || '').toLowerCase());
const pageQuery = req => ({
  page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
  limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25)),
  q: String(req.query.q || '').trim().slice(0, 100),
  status: String(req.query.status || '').trim().slice(0, 60),
  seller: String(req.query.seller || '').trim().slice(0, 100),
  dateFrom: String(req.query.dateFrom || '').trim(),
  dateTo: String(req.query.dateTo || '').trim()
});
const regex = value => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const statusLabel = value => {
  if (value == null || value === '') return 'Indefinido';
  if (typeof value !== 'object') return String(value) === '[object Object]' ? 'Indefinido' : String(value);
  return statusLabel(value.valor ?? value.descricao ?? value.nome ?? value.situacao ?? value.label ?? value.id);
};

const modules = {
  clientes: {
    model: Lead, base: { source: 'Bling' }, fields: ['name', 'company', 'email', 'phone'],
    map: row => ({ id: row._id, name: row.name, company: row.company, email: row.email, phone: row.phone, status: row.status, updatedAt: row.updatedAt })
  },
  pedidos: {
    model: BlingOrder, fields: ['number', 'contactName', 'sellerName', 'status'],
    map: row => ({ id: row.blingId, number: row.number, date: row.date, contactName: row.contactName, sellerName: row.sellerName, total: row.total, status: row.canceled ? 'Cancelado' : statusLabel(row.status) })
  },
  produtos: {
    model: BlingProduct, fields: ['name', 'code'],
    map: row => ({ id: row.blingId, name: row.name, code: row.code, price: row.price, status: row.active === false ? 'Inativo' : 'Ativo' })
  },
  estoque: {
    model: BlingStock, fields: ['name', 'code'],
    map: row => ({ id: row.blingProductId, name: row.name, code: row.code, physical: row.physical, available: row.available, status: row.available <= 0 ? 'Sem saldo' : 'Disponível' })
  },
  compras: {
    model: BlingPurchase, fields: ['number', 'supplierName', 'status'],
    map: row => ({ id: row.blingId, number: row.number, date: row.date, supplierName: row.supplierName, total: row.total, status: row.canceled ? 'Cancelado' : statusLabel(row.status) })
  },
  receber: {
    model: BlingFinancialEntry, base: { kind: 'receivable' }, fields: ['contactName', 'status'],
    map: row => ({ id: row.blingId, contactName: row.contactName, issueDate: row.issueDate, dueDate: row.dueDate, amount: row.amount, balance: row.balance, status: statusLabel(row.status) })
  },
  pagar: {
    model: BlingFinancialEntry, base: { kind: 'payable' }, fields: ['contactName', 'status'],
    map: row => ({ id: row.blingId, contactName: row.contactName, issueDate: row.issueDate, dueDate: row.dueDate, amount: row.amount, balance: row.balance, status: statusLabel(row.status) })
  },
  notas: {
    model: BlingInvoice, fields: ['number', 'type', 'status'],
    map: row => ({ id: row.blingId, number: row.number, issueDate: row.issueDate, type: row.type, amount: row.amount, status: statusLabel(row.status) })
  }
};

export async function listErpModule(req, res, next) {
  try {
    const key = String(req.params.module || '').toLowerCase();
    const config = modules[key];
    if (!config) return res.status(404).json({ message: 'Módulo não encontrado.' });
    const manager = isManager(req.user);
    if (['compras', 'receber', 'pagar', 'notas'].includes(key) && !manager) return res.status(403).json({ message: 'Este módulo está disponível para administradores e gerentes.' });
    const { page, limit, q, status, seller, dateFrom, dateTo } = pageQuery(req);
    const filter = { ...(config.base || {}) };
    if (status) {
      if (key === 'produtos') filter.active = status === 'Ativo';
      else if (key === 'estoque') filter.available = status === 'Sem saldo' ? { $lte: 0 } : { $gt: 0 };
      else if (['pedidos', 'compras'].includes(key) && status === 'Cancelado') filter.canceled = true;
      else filter.status = regex(status);
    }
    if (key === 'pedidos') {
      if (seller && manager) filter.sellerName = regex(seller);
      if (dateFrom || dateTo) {
        filter.date = {};
        if (dateFrom && !Number.isNaN(Date.parse(dateFrom))) filter.date.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
        if (dateTo && !Number.isNaN(Date.parse(dateTo))) filter.date.$lte = new Date(`${dateTo}T23:59:59.999Z`);
        if (!Object.keys(filter.date).length) delete filter.date;
      }
    }
    if (q) filter.$or = config.fields.map(field => ({ [field]: regex(q) }));
    if (key === 'clientes' && req.user.role === 'seller') filter.owner = req.user.id;
    if (key === 'pedidos' && !manager) {
      const user = await User.findById(req.user.id).select('blingSellerId').lean();
      if (!user?.blingSellerId) return res.json({ data: [], page, limit, total: 0, lastSyncedAt: null });
      filter.sellerId = String(user.blingSellerId);
    }
    const [rows, total, integration] = await Promise.all([
      config.model.find(filter).sort({ date: -1, issueDate: -1, updatedAt: -1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      config.model.countDocuments(filter),
      BlingIntegration.findOne({ key: 'formis' }).select('lastSyncedAt').lean()
    ]);
    res.json({ data: rows.map(config.map), page, limit, total, lastSyncedAt: integration?.lastSyncedAt || null });
  } catch (error) { next(error); }
}
