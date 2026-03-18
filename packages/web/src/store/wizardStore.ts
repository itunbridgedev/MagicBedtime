import { create } from 'zustand';
import type { FaceVoid } from '@magic-bedtime/shared';

// FaceLandmarks is a flexible record matching Session.face_landmarks
export type FaceLandmarks = Record<string, unknown>;

interface ManualOffset {
  dx: number;
  dy: number;
  scale: number;
}

interface WizardState {
  step: 1 | 2 | 3 | 4;
  childName: string;
  gender: 'boy' | 'girl' | null;
  selectedCharacterId: string | null;
  selectedDestinationId: string | null;
  uploadId: string | null;
  processedFaceUrl: string | null;
  faceLandmarks: FaceLandmarks | null;
  faceVoidBounds: FaceVoid | null;
  manualOffset: ManualOffset;
  sessionId: string | null;

  // Actions
  setStep: (step: WizardState['step']) => void;
  nextStep: () => void;
  prevStep: () => void;
  setChildName: (name: string) => void;
  setGender: (gender: 'boy' | 'girl') => void;
  setSelectedCharacterId: (id: string) => void;
  setSelectedDestinationId: (id: string) => void;
  setUploadResult: (
    uploadId: string,
    faceLandmarks: FaceLandmarks | null,
    faceVoidBounds?: FaceVoid | null,
  ) => void;
  setProcessedFaceUrl: (url: string) => void;
  setManualOffset: (offset: ManualOffset) => void;
  setSessionId: (id: string) => void;
  reset: () => void;
}

const DEFAULT_MANUAL_OFFSET: ManualOffset = { dx: 0, dy: 0, scale: 1 };

const initialState: Omit<
  WizardState,
  | 'setStep' | 'nextStep' | 'prevStep'
  | 'setChildName' | 'setGender'
  | 'setSelectedCharacterId' | 'setSelectedDestinationId'
  | 'setUploadResult' | 'setProcessedFaceUrl'
  | 'setManualOffset' | 'setSessionId' | 'reset'
> = {
  step: 1,
  childName: '',
  gender: null,
  selectedCharacterId: null,
  selectedDestinationId: null,
  uploadId: null,
  processedFaceUrl: null,
  faceLandmarks: null,
  faceVoidBounds: null,
  manualOffset: DEFAULT_MANUAL_OFFSET,
  sessionId: null,
};

export const useWizardStore = create<WizardState>((set, get) => ({
  ...initialState,

  setStep: (step) => set({ step }),

  nextStep: () => {
    const current = get().step;
    if (current < 4) set({ step: (current + 1) as WizardState['step'] });
  },

  prevStep: () => {
    const current = get().step;
    if (current > 1) set({ step: (current - 1) as WizardState['step'] });
  },

  setChildName: (childName) => set({ childName }),

  setGender: (gender) => set({ gender }),

  setSelectedCharacterId: (selectedCharacterId) => set({ selectedCharacterId }),

  setSelectedDestinationId: (selectedDestinationId) =>
    set({ selectedDestinationId }),

  setUploadResult: (uploadId, faceLandmarks, faceVoidBounds = null) =>
    set({ uploadId, faceLandmarks, faceVoidBounds }),

  setProcessedFaceUrl: (processedFaceUrl) => set({ processedFaceUrl }),

  setManualOffset: (manualOffset) => set({ manualOffset }),

  setSessionId: (sessionId) => set({ sessionId }),

  reset: () => set({ ...initialState }),
}));

// Named export alias for consistency
export default useWizardStore;
