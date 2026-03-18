import { Router } from 'express';
import { login, me } from '../../controllers/admin/authController';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { loginSchema } from '@magic-bedtime/shared';

const router = Router();

router.post('/login', validate(loginSchema), login);
router.get('/me', requireAuth, me);

export default router;
