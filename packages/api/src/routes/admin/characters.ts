import { Router } from 'express';
import {
  listCharacters,
  createCharacter,
  getCharacter,
  updateCharacter,
  deleteCharacter,
  createPose,
  updatePose,
  deletePose,
} from '../../controllers/admin/characterController';
import { validate } from '../../middleware/validate';
import {
  createCharacterSchema,
  updateCharacterSchema,
  createCharacterPoseSchema,
  updateCharacterPoseSchema,
} from '@magic-bedtime/shared';

const router = Router();

router.get('/', listCharacters);
router.post('/', validate(createCharacterSchema), createCharacter);
router.get('/:id', getCharacter);
router.put('/:id', validate(updateCharacterSchema), updateCharacter);
router.delete('/:id', deleteCharacter);

router.post('/:id/poses', validate(createCharacterPoseSchema), createPose);
router.put('/:id/poses/:pose', validate(updateCharacterPoseSchema), updatePose);
router.delete('/:id/poses/:pose', deletePose);

export default router;
