import { Router } from 'express';
import {
  listTemplates,
  createTemplate,
  getTemplate,
  updateTemplate,
  deleteTemplate,
} from '../../controllers/admin/storyTemplateController';
import { validate } from '../../middleware/validate';
import { createStoryTemplateSchema, updateStoryTemplateSchema } from '@magic-bedtime/shared';

const router = Router();

router.get('/', listTemplates);
router.post('/', validate(createStoryTemplateSchema), createTemplate);
router.get('/:id', getTemplate);
router.put('/:id', validate(updateStoryTemplateSchema), updateTemplate);
router.delete('/:id', deleteTemplate);

export default router;
