import mongoose from 'mongoose';

const blingProductSchema = new mongoose.Schema({
  blingId: { type: String, required: true, unique: true, index: true },
  name: String,
  code: String,
  price: { type: Number, default: 0 },
  active: Boolean,
  syncedAt: Date
}, { timestamps: true });

export default mongoose.model('BlingProduct', blingProductSchema);
