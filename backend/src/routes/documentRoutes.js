import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { createInvoiceDraft, createServiceOrder, emitInvoice, getDocumentCatalog, listBlingServiceOrders, listInvoices, listServiceOrders, sendServiceOrderToBling, updateServiceOrder } from '../controllers/documentsController.js';

const router = Router();
router.use(authenticate);
router.get('/catalog', getDocumentCatalog);
router.get('/service-orders', listServiceOrders);
router.get('/service-orders/bling', listBlingServiceOrders);
router.post('/service-orders', createServiceOrder);
router.patch('/service-orders/:id', updateServiceOrder);
router.post('/service-orders/:id/send-to-bling', sendServiceOrderToBling);
router.get('/invoices', listInvoices);
router.post('/invoices/:kind/drafts', createInvoiceDraft);
router.post('/invoices/:kind/:id/emit', emitInvoice);
export default router;
