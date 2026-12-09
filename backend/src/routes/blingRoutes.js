import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { callback, connect, disconnect, listResource, listSellers, status, summary, syncNow } from '../controllers/blingController.js';

const router = Router();
router.get('/callback', callback);
router.get('/summary', authenticate, authorize('admin', 'manager', 'seller'), summary);
router.use(authenticate, authorize('admin', 'manager'));
router.get('/status', status);
router.get('/connect', connect);
router.get('/sellers', listSellers);
router.post('/sync', syncNow);
router.get('/:resource', listResource);
router.delete('/', disconnect);
export default router;
