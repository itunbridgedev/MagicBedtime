import { Router } from 'express';
import { uploadFacePhoto } from '../middleware/upload';
import { uploadFace, adjustFace } from '../controllers/uploadController';
import { validate } from '../middleware/validate';
import { adjustFaceSchema } from '@magic-bedtime/shared';

const router = Router();

router.post('/face', uploadFacePhoto, uploadFace);
router.post('/face/:uploadId/adjust', validate(adjustFaceSchema), adjustFace);

export default router;
