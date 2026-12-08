import mongoose from 'mongoose';

const blingIntegrationSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'formis' },
  accessToken: { type: String, required: true },
  refreshToken: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export default mongoose.model('BlingIntegration', blingIntegrationSchema);
