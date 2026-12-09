import mongoose from 'mongoose';

const blingPurchaseSchema = new mongoose.Schema({
  blingId: { type: String, required: true, unique: true, index: true },
  number: String,
  supplierId: String,
  supplierName: String,
  date: Date,
  total: { type: Number, default: 0 },
  status: String,
  canceled: { type: Boolean, default: false },
  syncedAt: Date
}, { timestamps: true });

export default mongoose.model('BlingPurchase', blingPurchaseSchema);
