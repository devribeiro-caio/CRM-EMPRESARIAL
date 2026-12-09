import mongoose from 'mongoose';

const blingStockSchema = new mongoose.Schema({
  blingProductId: { type: String, required: true, unique: true, index: true },
  name: String,
  code: String,
  physical: { type: Number, default: 0 },
  available: { type: Number, default: 0 },
  syncedAt: Date
}, { timestamps: true });

export default mongoose.model('BlingStock', blingStockSchema);
