import mongoose from 'mongoose';

const blingFinancialEntrySchema = new mongoose.Schema({
  blingId: { type: String, required: true },
  kind: { type: String, enum: ['receivable', 'payable'], required: true },
  issueDate: Date,
  dueDate: Date,
  amount: { type: Number, default: 0 },
  balance: { type: Number, default: 0 },
  status: String,
  contactId: String,
  contactName: String,
  syncedAt: Date
}, { timestamps: true });

blingFinancialEntrySchema.index({ kind: 1, blingId: 1 }, { unique: true });

export default mongoose.model('BlingFinancialEntry', blingFinancialEntrySchema);
