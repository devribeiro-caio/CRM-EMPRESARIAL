import mongoose from 'mongoose';

const blingInvoiceSchema = new mongoose.Schema({
  blingId: { type: String, required: true, unique: true },
  number: String,
  issueDate: Date,
  amount: { type: Number, default: 0 },
  status: String,
  type: String,
  canceled: { type: Boolean, default: false },
  detailSyncedAt: Date,
  syncedAt: Date
}, { timestamps: true });

export default mongoose.model('BlingInvoice', blingInvoiceSchema);
