import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes.js';
import leadRoutes from './routes/leadRoutes.js';
import userRoutes from './routes/userRoutes.js';
import interactionRoutes from './routes/interactionRoutes.js';
import blingRoutes from './routes/blingRoutes.js';
import whatsappRoutes from './routes/whatsappRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import erpRoutes from './routes/erpRoutes.js';
import BlingIntegration from './models/BlingIntegration.js';
import { syncFromBling } from './services/blingSync.js';
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '8mb' }));
app.get('/api/health', (_req, res) => { const connected = mongoose.connection.readyState === 1; res.status(connected ? 200 : 503).json({ ok: connected, service: 'Formis CRM API', database: mongoose.connection.name, databaseConnected: connected }); });
app.use('/api/auth', authRoutes); app.use('/api/leads', leadRoutes); app.use('/api/users', userRoutes); app.use('/api/interactions', interactionRoutes); app.use('/api/integrations/bling', blingRoutes); app.use('/api/integrations/whatsapp', whatsappRoutes); app.use('/api/documents', documentRoutes); app.use('/api/erp', erpRoutes);
app.use((err, _req, res, _next) => { console.error(err); res.status(err.status || 500).json({ message: err.message || 'Erro interno.' }); });
const port = process.env.PORT || 4000;
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/formis_crm', { dbName: process.env.MONGODB_DB_NAME || 'formis_crm' })
  .then(() => {
    app.listen(port, '0.0.0.0', () => console.log(`Formis CRM API na porta ${port}`));
    const interval = Math.max(1, Number(process.env.BLING_SYNC_INTERVAL_MINUTES) || 15) * 60_000;
    const synchronizeIfDue = async () => { const integration = await BlingIntegration.findOne({ key: 'formis' }); if (!integration || (integration.lastSyncedAt && Date.now() - integration.lastSyncedAt.getTime() < interval)) return; await syncFromBling(integration.connectedBy); };
    setTimeout(() => synchronizeIfDue().catch(error => console.error('Bling sync automática:', error.message)), 20_000);
    setInterval(() => synchronizeIfDue().catch(error => console.error('Bling sync automática:', error.message)), interval);
  })
  .catch((error) => { console.error('MongoDB indisponível:', error.message); process.exit(1); });
