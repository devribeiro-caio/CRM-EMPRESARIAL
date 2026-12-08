import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { listForLead, createInteraction } from '../controllers/interactionController.js';
const router=Router();
router.use(authenticate);
router.get('/',listForLead);
router.post('/',createInteraction);
export default router;
