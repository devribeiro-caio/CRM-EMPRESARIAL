import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { list, create, update, remove } from '../controllers/leadController.js';
const router = Router();
router.use(authenticate); router.get('/', list); router.post('/', create); router.patch('/:id', update); router.delete('/:id', remove);
export default router;
