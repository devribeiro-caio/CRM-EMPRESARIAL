import { connectWhatsApp, getWhatsAppStatus, removeWhatsAppIntegration, syncZapConversations } from '../services/whatsapp.js';

export async function status(_req, res, next) {
  try { res.json(await getWhatsAppStatus()); } catch (error) { next(error); }
}

export async function connect(_req, res, next) {
  try { res.json(await connectWhatsApp()); } catch (error) { next(error); }
}

export async function disconnect(_req, res, next) {
  try { res.json(await removeWhatsAppIntegration()); } catch (error) { next(error); }
}

export async function sync(_req, res, next) {
  try { res.json({ ok: true, ...(await syncZapConversations()) }); } catch (error) { next(error); }
}
