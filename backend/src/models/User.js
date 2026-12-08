import mongoose from 'mongoose';
const userSchema = new mongoose.Schema({ name: { type: String, required: true }, email: { type: String, required: true, unique: true, lowercase: true }, password: { type: String, required: true, select: false }, role: { type: String, enum: ['admin', 'manager', 'seller'], default: 'seller' }, active: { type: Boolean, default: true }, blingSellerId: { type: String, default: '' } }, { timestamps: true });
export default mongoose.model('User', userSchema);
