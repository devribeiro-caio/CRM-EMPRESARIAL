import { Router } from 'express';
import { login, register } from '../controllers/authController.js';
import initializeOrAdmin from '../middleware/initializeOrAdmin.js';
const router = Router();
router.post('/login', login);
router.post('/register', initializeOrAdmin, register);
export default router;
