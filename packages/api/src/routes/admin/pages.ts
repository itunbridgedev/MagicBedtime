import { Router } from 'express';
import {
  listPages,
  createPage,
  getPage,
  updatePage,
  deletePage,
  reorderPages,
} from '../../controllers/admin/pageController';
import { validate } from '../../middleware/validate';
import {
  createStoryPageSchema,
  updateStoryPageSchema,
  reorderPagesSchema,
} from '@magic-bedtime/shared';

const router = Router({ mergeParams: true });

router.get('/', listPages);
router.post('/', validate(createStoryPageSchema), createPage);
router.patch('/reorder', validate(reorderPagesSchema), reorderPages);
router.get('/:pageId', getPage);
router.put('/:pageId', validate(updateStoryPageSchema), updatePage);
router.delete('/:pageId', deletePage);

export default router;
