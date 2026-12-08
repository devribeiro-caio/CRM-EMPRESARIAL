import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes.js';
import leadRoutes from './routes/leadRoutes.js';
import userRoutes from './routes/userRoutes.js';
import interactionRoutes from './routes/interactionRoutes.js';
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Formis CRM API' }));
app.use('/api/auth', authRoutes); app.use('/api/leads', leadRoutes); app.use('/api/users', userRoutes); app.use('/api/interactions', interactionRoutes);
app.use((err, _req, res, _next) => { console.error(err); res.status(err.status || 500).json({ message: err.message || 'Erro interno.' }); });
const port = process.env.PORT || 4000;
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/formis_crm')
  .then(() => app.listen(port, () => console.log(`Formis CRM API na porta ${port}`)))
  .catch((error) => { console.error('MongoDB indisponível:', error.message); process.exit(1); });
