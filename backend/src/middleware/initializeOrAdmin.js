import jwt from 'jsonwebtoken';
import User from '../models/User.js';
export default async function initializeOrAdmin(req, res, next) {
  try {
    if (await User.countDocuments() === 0) return next();
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ message: 'Este banco já possui um administrador. Volte ao login e entre com a conta administrativa existente.' });
    const identity = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(identity.id);
    if (!user?.active || user.role !== 'admin') return res.status(403).json({ message: 'Somente administradores podem cadastrar colaboradores.' });
    req.user = identity; next();
  } catch { res.status(401).json({ message: 'Sessão inválida ou expirada.' }); }
}
