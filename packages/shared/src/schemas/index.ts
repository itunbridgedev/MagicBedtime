import { z } from 'zod';
import { POSE_TYPES, GENDER_TYPES } from '../constants/poses';

// ─── Shared primitives ────────────────────────────────────────────────────────

export const uuidSchema = z.string().uuid();

export const poseTypeSchema = z.enum(POSE_TYPES);

export const genderTypeSchema = z.enum(GENDER_TYPES);

// ─── FaceVoid ────────────────────────────────────────────────────────────────

const svgShapeDataSchema = z.object({
  tag: z.string(),
  attrs: z.record(z.string()),
  elemTransform: z.string().optional(),
  ancestorTransform: z.string().optional(),
  vw: z.number(),
  vh: z.number(),
});

export const faceVoidSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  shape: z.enum(['ellipse', 'rect']),
  rotation: z.number(),
  cls: z.string().optional(),
  svgShape: svgShapeDataSchema.optional(),
  photoTilt: z.number().optional(),
});

// ─── ManualOffset ────────────────────────────────────────────────────────────

export const manualOffsetSchema = z.object({
  dx: z.number(),
  dy: z.number(),
  scale: z.number().positive(),
});

// ─── AnimationPath ───────────────────────────────────────────────────────────

export const animationPathSchema = z.object({
  d: z.string().min(1),
  duration_ms: z.number().int().positive(),
  timing: z.string().min(1),
});

// ─── Admin Auth ───────────────────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export type LoginInput = z.infer<typeof loginSchema>;

// ─── Character ───────────────────────────────────────────────────────────────

export const createCharacterSchema = z.object({
  name: z.string().min(1).max(100),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).optional().default(0),
  face_void: faceVoidSchema,
});

export const updateCharacterSchema = createCharacterSchema.partial();

export const createCharacterPoseSchema = z.object({
  pose: poseTypeSchema,
  frame1_svg_url: z.string().url(),
  frame2_svg_url: z.string().url(),
  frame_duration_ms: z.number().int().positive().optional().default(400),
  frame1_face_void: faceVoidSchema.nullable().optional(),
  frame2_face_void: faceVoidSchema.nullable().optional(),
  frame1_color_excluded_classes: z.array(z.string()).nullable().optional(),
  frame2_color_excluded_classes: z.array(z.string()).nullable().optional(),
});

export const updateCharacterPoseSchema = createCharacterPoseSchema
  .omit({ pose: true })
  .partial();

export type CreateCharacterInput = z.infer<typeof createCharacterSchema>;
export type UpdateCharacterInput = z.infer<typeof updateCharacterSchema>;
export type CreateCharacterPoseInput = z.infer<typeof createCharacterPoseSchema>;
export type UpdateCharacterPoseInput = z.infer<typeof updateCharacterPoseSchema>;

// ─── Destination ─────────────────────────────────────────────────────────────

export const createDestinationSchema = z.object({
  name: z.string().min(1).max(100),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).optional().default(0),
  preview_svg_url: z.string().url().nullable().optional(),
  cover_image_url: z.string().url().nullable().optional(),
});

export const updateDestinationSchema = createDestinationSchema.partial();

export type CreateDestinationInput = z.infer<typeof createDestinationSchema>;
export type UpdateDestinationInput = z.infer<typeof updateDestinationSchema>;

// ─── Story Template ──────────────────────────────────────────────────────────

export const createStoryTemplateSchema = z.object({
  title: z.string().min(1).max(200),
  is_active: z.boolean().optional().default(true),
});

export const updateStoryTemplateSchema = createStoryTemplateSchema.partial();

export type CreateStoryTemplateInput = z.infer<typeof createStoryTemplateSchema>;
export type UpdateStoryTemplateInput = z.infer<typeof updateStoryTemplateSchema>;

// ─── Story Page ───────────────────────────────────────────────────────────────

export const createStoryPageSchema = z.object({
  page_number: z.number().int().positive(),
  name: z.string().max(100).nullable().optional(),
  background_svg_url: z.string().url(),
  overlay_svg_url: z.string().url().nullable().optional(),
  narrative_template: z.string().min(1),
  character_pose: poseTypeSchema.optional().default('walking'),
  animation_path: animationPathSchema.nullable().optional(),
  applies_to_gender: genderTypeSchema.nullable().optional(),
  applies_to_character_id: uuidSchema.nullable().optional(),
  applies_to_destination_id: uuidSchema.nullable().optional(),
});

export const updateStoryPageSchema = createStoryPageSchema.partial();

export const reorderPagesSchema = z.object({
  order: z.array(
    z.object({
      id: uuidSchema,
      page_number: z.number().int().positive(),
    })
  ),
});

export type CreateStoryPageInput = z.infer<typeof createStoryPageSchema>;
export type UpdateStoryPageInput = z.infer<typeof updateStoryPageSchema>;
export type ReorderPagesInput = z.infer<typeof reorderPagesSchema>;

// ─── Destination Page ─────────────────────────────────────────────────────────

export const pageCharacterPlacementSchema = z.object({
  characterId: uuidSchema,
  pose: poseTypeSchema,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().positive().default(1.0),
  playerMode: z.enum(['human', 'creature']).optional(),
});

export const pathAnchorSchema = z.object({
  x: z.number(),
  y: z.number(),
  pose: poseTypeSchema,
  scale: z.number().positive(),
  characterType: z.enum(['human', 'creature']),
  duration_ms: z.number().int().positive(),
  timing: z.string().min(1),
  flipH: z.boolean().optional(),
});

export const pageAnimationPathSchema = z.object({
  characterId: uuidSchema,
  d: z.string().min(1),
  duration_ms: z.number().int().positive().optional(),
  timing: z.string().min(1).optional(),
  anchors: z.array(pathAnchorSchema).optional(),
});

export const pageTextBoxSchema = z.object({
  id: z.string().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive(),
  height: z.number().positive(),
  text: z.string().default(''),
});

export const createDestinationPageSchema = z.object({
  page_order: z.number().int().positive(),
  background_image_url: z.string().url().nullable().optional(),
  narration_html: z.string().optional().default(''),
  page_characters: z.array(pageCharacterPlacementSchema).optional().default([]),
  animation_paths: z.array(pageAnimationPathSchema).optional().default([]),
  text_boxes: z.array(pageTextBoxSchema).optional().default([]),
});

export const updateDestinationPageSchema = createDestinationPageSchema.partial();

export const reorderDestinationPagesSchema = z.object({
  order: z.array(
    z.object({
      id: uuidSchema,
      page_order: z.number().int().positive(),
    })
  ),
});

export type CreateDestinationPageInput = z.infer<typeof createDestinationPageSchema>;
export type UpdateDestinationPageInput = z.infer<typeof updateDestinationPageSchema>;
export type ReorderDestinationPagesInput = z.infer<typeof reorderDestinationPagesSchema>;

// ─── Session ─────────────────────────────────────────────────────────────────

export const createSessionSchema = z.object({
  child_name: z.string().min(1).max(100),
  gender: genderTypeSchema,
  character_id: uuidSchema,
  destination_id: uuidSchema,
  story_template_id: uuidSchema.optional(),
  upload_id: uuidSchema.optional(),
});

export const adjustFaceSchema = z.object({
  manual_offset: manualOffsetSchema,
});

export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type AdjustFaceInput = z.infer<typeof adjustFaceSchema>;
