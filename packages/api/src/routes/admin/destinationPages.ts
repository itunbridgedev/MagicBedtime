import { Router } from 'express';
import {
  listDestinationPages,
  createDestinationPage,
  getDestinationPage,
  updateDestinationPage,
  deleteDestinationPage,
  reorderDestinationPages,
} from '../../controllers/admin/destinationPageController';
import { validate } from '../../middleware/validate';
import {
  createDestinationPageSchema,
  updateDestinationPageSchema,
  reorderDestinationPagesSchema,
} from '@magic-bedtime/shared';

const router = Router({ mergeParams: true });

router.get('/', listDestinationPages);
router.post('/', validate(createDestinationPageSchema), createDestinationPage);
router.patch('/reorder', validate(reorderDestinationPagesSchema), reorderDestinationPages);
router.get('/:pageId', getDestinationPage);
router.put('/:pageId', validate(updateDestinationPageSchema), updateDestinationPage);
router.delete('/:pageId', deleteDestinationPage);

export default router;
