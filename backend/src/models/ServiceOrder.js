import mongoose from 'mongoose';

const serviceOrderItemSchema = new mongoose.Schema({
  kind: { type: String, enum: ['service', 'part'], default: 'service' },
  blingProductId: String,
  description: { type: String, required: true },
  quantity: { type: Number, min: 0.01, default: 1 },
  unitPrice: { type: Number, min: 0, default: 0 }
}, { _id: false });

const serviceOrderSchema = new mongoose.Schema({
  number: { type: String, unique: true, index: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead' },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  customerName: { type: String, required: true, trim: true },
  customerBlingId: String,
  equipment: { type: String, trim: true },
  serialNumber: { type: String, trim: true },
  problem: { type: String, trim: true },
  diagnosis: { type: String, trim: true },
  notes: { type: String, trim: true },
  status: { type: String, enum: ['Aberta', 'Orçamento', 'Aprovada', 'Em execução', 'Aguardando peças', 'Concluída', 'Cancelada'], default: 'Aberta', index: true },
  expectedAt: Date,
  items: { type: [serviceOrderItemSchema], default: [] },
  total: { type: Number, min: 0, default: 0 },
  blingId: String,
  blingNumber: String,
  blingSyncError: String,
  sentToBlingAt: Date
}, { timestamps: true });

export default mongoose.model('ServiceOrder', serviceOrderSchema);
