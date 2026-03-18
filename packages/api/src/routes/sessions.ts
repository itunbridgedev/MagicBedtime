import { Router } from 'express';
import { createSession, getSession, getSessionPages } from '../controllers/sessionController';
import { validate } from '../middleware/validate';
import { createSessionSchema } from '@magic-bedtime/shared';

const router = Router();

router.post('/', validate(createSessionSchema), createSession);
router.get('/:sessionId', getSession);
router.get('/:sessionId/pages', getSessionPages);

export default router;
