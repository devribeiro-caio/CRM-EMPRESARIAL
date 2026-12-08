import mongoose from 'mongoose';

const blingOrderSchema = new mongoose.Schema({
  blingId: { type: String, required: true, unique: true, index: true },
  number: String,
  contactId: String,
  contactName: String,
  sellerId: String,
  sellerName: String,
  date: Date,
  total: { type: Number, default: 0 },
  status: String,
  canceled: { type: Boolean, default: false },
  syncedAt: Date
}, { timestamps: true });

export default mongoose.model('BlingOrder', blingOrderSchema);
