import WhatsAppIntegration from '../models/WhatsAppIntegration.js';
import Lead from '../models/Lead.js';
import Interaction from '../models/Interaction.js';
import User from '../models/User.js';

const apiBase = () => (process.env.ZAPPLATAFORMA_API_URL || 'https://api-formis.zapplataforma.chat').replace(/\/$/, '');
const apiKey = () => process.env.ZAPPLATAFORMA_API_KEY;

function requireApiKey() {
  const key = apiKey();
  if (!key) throw new Error('Configure ZAPPLATAFORMA_API_KEY nas variáveis do backend no Render.');
  return key;
}

async function zapRequest(path, options = {}) {
  const response = await fetch(`${apiBase()}${path}`, {
    ...options,
    signal: options.signal || AbortSignal.timeout(20_000),
    headers: { Accept: 'application/json', ...(options.headers || {}), Authorization: `Bearer ${requireApiKey()}` }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || body.error?.message || body.error || `ZapPlataforma retornou HTTP ${response.status}.`);
  return body;
}

const asList = value => {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of ['data', 'items', 'results', 'contacts', 'messages', 'connections', 'rows']) {
    if (Array.isArray(value[key])) return value[key];
    if (value[key] && typeof value[key] === 'object') {
      const nested = asList(value[key]);
      if (nested.length) return nested;
    }
  }
  return [];
};
const connectionReady = connection => {
  if (typeof connection?.connected === 'boolean') return connection.connected;
  if (typeof connection?.isConnected === 'boolean') return connection.isConnected;
  if (typeof connection?.online === 'boolean') return connection.online;
  return /conect|online|ready|ativa/i.test(String(connection?.status || connection?.state || connection?.connectionStatus || ''));
};
const normalizePhone = value => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits;
};
const first = (...values) => values.find(value => value !== undefined && value !== null && String(value).trim() !== '');

function contactPhone(contact) {
  return normalizePhone(first(contact?.phone, contact?.number, contact?.whatsapp, contact?.wa_id, contact?.cellphone, contact?.telephone, contact?.mobile));
}

async function resolveLead(contact, ownerId) {
  const phone = contactPhone(contact);
  if (!phone) return null;
  let lead = await Lead.findOne({ whatsappPhone: phone });
  const name = String(first(contact.name, contact.fullName, contact.full_name, contact.pushName, contact.pushname, contact.contact?.name, contact.nameContact, phone)).trim().slice(0, 120);
  if (!lead) {
    lead = await Lead.create({
      name,
      phone: String(first(contact.phone, contact.number, phone)),
      whatsappPhone: phone,
      source: 'WhatsApp · ZapPlataforma',
      stage: 'Novo lead',
      status: 'Morno',
      owner: ownerId,
      notes: 'Contato importado da ZapPlataforma.'
    });
  } else if ((!lead.name || lead.name === phone) && name !== phone) {
    lead.name = name;
    await lead.save();
  }
  return lead;
}

function messageBody(message) {
  const text = first(message.body, message.text, message.content, message.message, message.caption, message.mediaCaption, message.data?.body, message.data?.text);
  if (typeof text === 'string') return text;
  if (text && typeof text === 'object') return String(first(text.body, text.text, text.caption, '[Mídia recebida]'));
  return String(first(message.fileName, message.media?.name, message.type && `[${message.type} recebida]`, '[Mensagem WhatsApp]'));
}

function messagePhone(message) {
  return normalizePhone(first(
    message.contact?.phone, message.contact?.number, message.contact?.whatsapp, message.contact?.mobile, message.contact?.telephone,
    message.ticket?.contact?.phone, message.ticket?.contact?.number,
    message.from, message.fromNumber, message.phone, message.number, message.remoteJid, message.chatId, message.chat_id,
    message.to && message.to !== message.connection?.number ? message.to : null
  ));
}

function isOutbound(message) {
  if (typeof message.fromMe === 'boolean') return message.fromMe;
  if (typeof message.from_me === 'boolean') return message.from_me;
  if (typeof message.isFromMe === 'boolean') return message.isFromMe;
  const direction = String(message.direction || message.type || '').toLowerCase();
  return ['outbound', 'sent', 'sending', 'outgoing', 'from_me'].includes(direction);
}

export async function getWhatsAppStatus() {
  if (!apiKey()) return { connected: false, configured: false, provider: 'ZapPlataforma', lastError: '' };
  const integration = await WhatsAppIntegration.findOne({ key: 'formis' }).select('phoneNumber lastWebhookAt lastError connectedAt').lean();
  try {
    const connections = asList(await zapRequest('/api/connections'));
    const active = connections.find(connectionReady);
    const ready = Boolean(active);
    const phoneNumber = String(first(active?.phone, active?.number, active?.phoneNumber, connections[0]?.phone, connections[0]?.number, connections[0]?.phoneNumber, integration?.phoneNumber, ''));
    await WhatsAppIntegration.updateOne({ key: 'formis' }, { $set: { key: 'formis', phoneNumber, provider: 'ZapPlataforma', connectedAt: integration?.connectedAt || new Date(), lastError: '' } }, { upsert: true });
    return { connected: ready, configured: true, provider: 'ZapPlataforma', phoneNumber, lastWebhookAt: integration?.lastWebhookAt || null, lastError: '' };
  } catch (error) {
    await WhatsAppIntegration.updateOne({ key: 'formis' }, { $set: { lastError: error.message } }, { upsert: true });
    return { connected: false, configured: true, provider: 'ZapPlataforma', phoneNumber: integration?.phoneNumber || '', lastWebhookAt: integration?.lastWebhookAt || null, lastError: error.message };
  }
}

export async function connectWhatsApp() {
  const result = await zapRequest('/api/connections');
  const connections = asList(result);
  const active = connections.find(connectionReady);
  const connection = active || connections[0] || {};
  const phoneNumber = String(first(connection.phone, connection.number, connection.phoneNumber, ''));
  await WhatsAppIntegration.updateOne({ key: 'formis' }, { $set: { key: 'formis', provider: 'ZapPlataforma', phoneNumber, connectedAt: new Date(), lastError: '' } }, { upsert: true });
  return { connected: Boolean(active), configured: true, provider: 'ZapPlataforma', phoneNumber };
}

export async function sendWhatsAppMessage(lead, body, attachment) {
  if (attachment?.data) throw new Error('O envio de texto está integrado. Para anexos, a ZapPlataforma exige o formato específico da rota de mídia; envie o trecho “SendMediaMessage” da documentação para ativarmos sem arriscar um envio incorreto.');
  if (!lead.phone) throw new Error('Cadastre um número de WhatsApp para este lead.');
  const to = normalizePhone(lead.phone);
  if (!to) throw new Error('O número do lead não é válido para o WhatsApp.');
  if (!String(body || '').trim()) throw new Error('Escreva uma mensagem para enviar.');
  const result = await zapRequest(`/api/send/${encodeURIComponent(to)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: String(body).trim(), connectionFrom: Number(process.env.ZAPPLATAFORMA_CONNECTION_FROM || 0) })
  });
  return String(first(result.id, result.messageId, result.message_id, result.data?.id, result.data?.messageId, ''));
}

export async function syncZapConversations() {
  const owner = (await User.findOne({ role: 'admin', active: true }).select('_id').lean())?._id;
  const [contactsResult, messagesResult] = await Promise.all([
    zapRequest('/api/contacts'),
    zapRequest('/api/messages')
  ]);
  let contactsImported = 0;
  for (const contact of asList(contactsResult)) {
    if (await resolveLead(contact, owner)) contactsImported++;
  }
  let messagesImported = 0;
  for (const message of asList(messagesResult)) {
    const externalId = String(first(message.id, message.messageId, message.message_id, message.uuid, ''));
    if (!externalId || await Interaction.exists({ externalId })) continue;
    const phone = messagePhone(message);
    if (!phone) continue;
    const contact = message.contact || (asList(contactsResult).find(item => contactPhone(item) === phone)) || { phone, name: message.contactName || message.pushName };
    const lead = await resolveLead(contact, owner);
    if (!lead) continue;
    const outbound = isOutbound(message);
    const body = messageBody(message);
    const time = first(message.createdAt, message.created_at, message.timestamp, message.date, message.sentAt);
    try {
      const interaction = await Interaction.create({
        lead: lead.id, type: 'whatsapp', direction: outbound ? 'outbound' : 'inbound', body,
        externalId, occurredAt: time ? new Date(typeof time === 'number' || /^\d+$/.test(String(time)) ? (Number(time) < 1e12 ? Number(time) * 1000 : Number(time)) : time) : new Date()
      });
      lead.history.push(interaction.id);
      await lead.save();
      messagesImported++;
    } catch (error) { if (error.code !== 11000) throw error; }
  }
  await WhatsAppIntegration.updateOne({ key: 'formis' }, { $set: { lastWebhookAt: new Date(), lastError: '' } }, { upsert: true });
  return { contactsImported, messagesImported };
}

export async function recordWhatsAppWebhook() {
  await WhatsAppIntegration.updateOne({ key: 'formis' }, { $set: { lastWebhookAt: new Date() } }, { upsert: true });
}
export async function removeWhatsAppIntegration() {
  await WhatsAppIntegration.updateOne({ key: 'formis' }, { $unset: { lastError: '', phoneNumber: '' } }, { upsert: true });
  return { connected: false, configured: Boolean(apiKey()), provider: 'ZapPlataforma' };
}
