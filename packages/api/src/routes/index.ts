import { Router } from 'express';
import characterRoutes from './characters';
import destinationRoutes from './destinations';
import uploadRoutes from './uploads';
import sessionRoutes from './sessions';
import adminRoutes from './admin/index';

const router = Router();

router.use('/characters', characterRoutes);
router.use('/destinations', destinationRoutes);
router.use('/uploads', uploadRoutes);
router.use('/sessions', sessionRoutes);
router.use('/admin', adminRoutes);

export default router;
