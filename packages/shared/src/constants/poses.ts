export const POSE_TYPES = ['standing', 'walking', 'flying', 'swimming', 'dancing'] as const;
export type PoseType = (typeof POSE_TYPES)[number];

export const GENDER_TYPES = ['boy', 'girl'] as const;
export type GenderType = (typeof GENDER_TYPES)[number];

export const SESSION_STATUSES = ['pending', 'processing', 'ready', 'error'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
