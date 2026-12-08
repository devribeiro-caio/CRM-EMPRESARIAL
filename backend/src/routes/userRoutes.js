import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { listUsers, updateUser, deleteUser } from '../controllers/userController.js';
const router = Router();
router.use(authenticate);
router.get('/', authorize('admin','manager'), listUsers);
router.patch('/:id', authorize('admin'), updateUser);
router.delete('/:id', authorize('admin'), deleteUser);
export default router;
