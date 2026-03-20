import type { PoseType, GenderType, SessionStatus } from '../constants/poses';

// ─── API Response Envelope ───────────────────────────────────────────────────

export interface ApiSuccess<T> {
  data: T;
  error: null;
}

export interface ApiError {
  data: null;
  error: {
    message: string;
    code?: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// ─── Face Void ───────────────────────────────────────────────────────────────

/** Raw SVG shape geometry captured when the admin clicks the face-void element. */
export interface SvgShapeData {
  /** SVG element tag name, e.g. "path", "polygon", "ellipse" */
  tag: string;
  /** Shape-defining attributes (d, points, cx, cy, rx, ry, r, x, y, width, height) */
  attrs: Record<string, string>;
  /** The element's own transform attribute, if any */
  elemTransform?: string;
  /** Concatenated transform attributes from ancestor <g> elements up to the SVG root */
  ancestorTransform?: string;
  /** SVG viewBox width at capture time */
  vw: number;
  /** SVG viewBox height at capture time */
  vh: number;
}

export interface FaceVoid {
  x: number;
  y: number;
  width: number;
  height: number;
  shape: 'ellipse' | 'rect';
  rotation: number;
  /** Original (unscoped) CSS class name of the face-void placeholder shape */
  cls?: string;
  /** Exact SVG geometry for pixel-perfect clipping mask; falls back to bounding-box when absent */
  svgShape?: SvgShapeData;
  /** Clockwise rotation in degrees applied to the face photo within the clip — does not rotate the clip shape itself */
  photoTilt?: number;
}

// ─── Manual Offset ───────────────────────────────────────────────────────────

export interface ManualOffset {
  dx: number;
  dy: number;
  scale: number;
}

// ─── Animation Path ──────────────────────────────────────────────────────────

export interface AnimationPath {
  d: string;
  duration_ms: number;
  timing: string;
  /** Per-node metadata. When present, CharacterSprite builds per-segment keyframes. */
  anchors?: PathAnchor[];
}

// ─── Character ───────────────────────────────────────────────────────────────

export interface Character {
  id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
  face_void: FaceVoid;
  player_gender?: 'boy' | 'girl' | null;
  created_at: string;
  updated_at: string;
  poses?: CharacterPose[];
}

export interface CharacterPose {
  id: string;
  character_id: string;
  pose: PoseType;
  frame1_svg_url: string;
  frame2_svg_url: string;
  frame_duration_ms: number;
  frame1_face_void: FaceVoid | null;
  frame2_face_void: FaceVoid | null;
  frame1_color_excluded_classes: string[] | null;
  frame2_color_excluded_classes: string[] | null;
}

// ─── Destination ─────────────────────────────────────────────────────────────

export interface Destination {
  id: string;
  name: string;
  is_active: boolean;
  sort_order: number;
  preview_svg_url: string | null;
  cover_image_url?: string | null;
  created_at: string;
  updated_at: string;
  pages?: DestinationPage[];
}

// ─── Destination Page ────────────────────────────────────────────────────────

export interface PageCharacterPlacement {
  characterId: string;
  pose: PoseType;
  x: number;
  y: number;
  scale: number;
  playerMode?: 'human' | 'creature';
}

export interface PathAnchor {
  x: number;
  y: number;
  pose: PoseType;
  /** Decimal scale factor (1.0 = 100%). Interpolated smoothly between nodes in the player. */
  scale: number;
  characterType: 'human' | 'creature';
  /** Time in ms from this node to the next. Last node's value is stored but unused. */
  duration_ms: number;
  /** CSS easing from this node to the next. Last node's value is stored but unused. */
  timing: string;
  /** Mirror the character sprite horizontally at this node. */
  flipH?: boolean;
}

export interface PageAnimationPath {
  characterId: string;
  d: string;
  /** @deprecated Use per-anchor duration_ms instead. Kept for legacy compat. */
  duration_ms?: number;
  /** @deprecated Use per-anchor timing instead. Kept for legacy compat. */
  timing?: string;
  /** Per-node metadata. When present, `d` is computed from anchors[].{x,y}. */
  anchors?: PathAnchor[];
}

export interface PageTextBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
}

export interface DestinationPage {
  id: string;
  destinationId: string;
  pageOrder: number;
  backgroundImageUrl: string | null;
  narrationHtml: string;
  pageCharacters: PageCharacterPlacement[];
  animationPaths: PageAnimationPath[];
  textBoxes: PageTextBox[];
  createdAt: string;
  updatedAt: string;
}

// ─── Story Template ──────────────────────────────────────────────────────────

export interface StoryTemplate {
  id: string;
  title: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  pages?: StoryPage[];
}

export interface StoryPage {
  id: string;
  story_template_id: string;
  page_number: number;
  name: string | null;
  background_svg_url: string;
  overlay_svg_url: string | null;
  narrative_template: string;
  character_pose: PoseType;
  animation_path: AnimationPath | null;
  applies_to_gender: GenderType | null;
  applies_to_character_id: string | null;
  applies_to_destination_id: string | null;
}

// ─── Session ─────────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  child_name: string;
  gender: GenderType;
  character_id: string;
  destination_id: string;
  story_template_id: string;
  original_photo_url: string | null;
  processed_face_url: string | null;
  face_landmarks: Record<string, unknown> | null;
  manual_offset: ManualOffset | null;
  status: SessionStatus;
  /**
   * Costume SVGs keyed by "${pose}_${frameNum}" — each is a self-contained SVG
   * with the face-void placeholder replaced by a clipped <image> of the child's face.
   * Example: { "standing_1": "http://…/costume-abc.svg", "standing_2": "…" }
   * Populated at upload time; null when no face photo was uploaded.
   */
  composited_frames: Record<string, string> | null;
  created_at: string;
  expires_at: string;
}

// ─── Generated Story Page ────────────────────────────────────────────────────

export interface GeneratedStoryPage {
  page_number: number;
  background_svg_url: string;
  overlay_svg_url: string | null;
  narrative: string;
  character_pose: PoseType | null;  // null = no character on this page
  animation_path: AnimationPath | null;
  textBoxes: Array<{ x: number; y: number; width: number; height: number; text: string }>;
  /** Resolved character ID for this page. Overrides the session's default creature character. */
  character_id?: string | null;
}

// ─── Upload ──────────────────────────────────────────────────────────────────

export interface UploadResult {
  upload_id: string;
  file_url: string;
  face_detected: boolean;
  face_bounds: FaceVoid | null;
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export interface AdminUser {
  id: string;
  email: string;
  created_at: string;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

export interface LoginResponse {
  token: string;
  admin: AdminUser;
}

// ─── Re-export constants ─────────────────────────────────────────────────────

export type { PoseType, GenderType, SessionStatus };
