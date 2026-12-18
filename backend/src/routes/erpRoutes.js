import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { listErpModule } from '../controllers/erpController.js';

const router = Router();
router.use(authenticate, authorize('admin', 'manager', 'seller'));
router.get('/:module', listErpModule);
export default router;
