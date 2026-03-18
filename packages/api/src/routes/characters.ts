import { Router } from 'express';
import { listCharacters } from '../controllers/characterController';

const router = Router();

router.get('/', listCharacters);

export default router;
