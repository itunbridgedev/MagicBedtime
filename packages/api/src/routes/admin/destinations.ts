import { Router } from 'express';
import {
  listDestinations,
  createDestination,
  getDestination,
  updateDestination,
  deleteDestination,
} from '../../controllers/admin/destinationController';
import { validate } from '../../middleware/validate';
import { createDestinationSchema, updateDestinationSchema } from '@magic-bedtime/shared';

const router = Router();

router.get('/', listDestinations);
router.post('/', validate(createDestinationSchema), createDestination);
router.get('/:id', getDestination);
router.put('/:id', validate(updateDestinationSchema), updateDestination);
router.delete('/:id', deleteDestination);

export default router;
