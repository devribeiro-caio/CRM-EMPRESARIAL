import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { connect, disconnect, status, sync } from '../controllers/whatsappController.js';

const router = Router();
router.get('/status', authenticate, authorize('admin', 'manager', 'seller'), status);
router.post('/connect', authenticate, authorize('admin'), connect);
router.post('/sync', authenticate, authorize('admin', 'manager', 'seller'), sync);
router.delete('/', authenticate, authorize('admin'), disconnect);
export default router;
