import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { uploadSvgFile, uploadImageFile } from '../../middleware/upload';
import { uploadSvg } from '../../controllers/admin/svgUploadController';
import authRoutes from './auth';
import characterRoutes from './characters';
import destinationRoutes from './destinations';
import storyTemplateRoutes from './storyTemplates';
import pageRoutes from './pages';
import destinationPageRoutes from './destinationPages';

const router = Router();

// Auth routes — login is public, /me is protected
router.use('/auth', authRoutes);

// All other admin routes require JWT
router.use(requireAuth);

router.post('/uploads/svg', uploadSvgFile, uploadSvg);
router.post('/uploads/image', uploadImageFile, uploadSvg);
router.use('/characters', characterRoutes);
router.use('/destinations', destinationRoutes);
router.use('/destinations/:id/pages', destinationPageRoutes);
router.use('/story-templates', storyTemplateRoutes);
router.use('/story-templates/:templateId/pages', pageRoutes);

export default router;
