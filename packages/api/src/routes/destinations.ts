import { Router } from 'express';
import { listDestinations } from '../controllers/destinationController';

const router = Router();

router.get('/', listDestinations);

export default router;
