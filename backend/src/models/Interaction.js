import mongoose from 'mongoose';
const interactionSchema = new mongoose.Schema({ lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true }, user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, type: { type: String, enum: ['whatsapp', 'call', 'email', 'meeting', 'note'], default: 'note' }, direction: { type: String, enum: ['inbound', 'outbound'] }, body: { type: String, required: true }, fileName: String, occurredAt: { type: Date, default: Date.now }, externalId: String }, { timestamps: true });
export default mongoose.model('Interaction', interactionSchema);
