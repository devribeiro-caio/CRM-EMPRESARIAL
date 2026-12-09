import mongoose from 'mongoose';

const blingIntegrationSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'formis' },
  accessToken: { type: String, required: true },
  refreshToken: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  blingCompanyName: String,
  blingCompanyEmail: String,
  blingCompanyDocument: String,
  blingUserName: String,
  blingUserEmail: String,
  lastSyncedAt: Date,
  syncing: { type: Boolean, default: false },
  syncStartedAt: Date,
  lastSyncCounts: { contacts: { type: Number, default: 0 }, products: { type: Number, default: 0 }, sellers: { type: Number, default: 0 }, orders: { type: Number, default: 0 }, purchases: { type: Number, default: 0 }, stock: { type: Number, default: 0 }, receivables: { type: Number, default: 0 }, payables: { type: Number, default: 0 }, invoices: { type: Number, default: 0 } },
  lastSyncErrors: { type: mongoose.Schema.Types.Mixed, default: {} },
  lastSyncError: String
}, { timestamps: true });

export default mongoose.model('BlingIntegration', blingIntegrationSchema);
