import mongoose from 'mongoose';

const whatsappIntegrationSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'formis' },
  provider: { type: String, default: 'ZapPlataforma' },
  phoneNumber: String,
  connectedAt: { type: Date, default: Date.now },
  lastWebhookAt: Date,
  lastError: String
}, { timestamps: true });

export default mongoose.model('WhatsAppIntegration', whatsappIntegrationSchema);
