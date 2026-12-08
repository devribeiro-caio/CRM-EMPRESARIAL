import jwt from 'jsonwebtoken';
import User from '../models/User.js';
export async function authenticate(req, res, next) { try { const token = req.headers.authorization?.replace('Bearer ', ''); if (!token) return res.status(401).json({ message: 'Faça login para continuar.' }); req.user = jwt.verify(token, process.env.JWT_SECRET); const user = await User.findById(req.user.id); if (!user?.active) return res.status(401).json({ message: 'Acesso desativado ou conta removida.' }); next(); } catch { res.status(401).json({ message: 'Sessão inválida ou expirada.' }); } }
export const authorize = (...roles) => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Acesso não autorizado.' });
