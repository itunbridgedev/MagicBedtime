import { useWizardStore } from '@/store/wizardStore';
import ProgressDots from '@/components/ui/ProgressDots';
import Step1_NameGender from './Step1_NameGender';
import Step2_CharacterSelect from './Step2_CharacterSelect';
import Step3_FaceCapture from './Step3_FaceCapture';
import Step4_DestinationSelect from './Step4_DestinationSelect';

function StepContent({ step }: { step: 1 | 2 | 3 | 4 }) {
  switch (step) {
    case 1: return <Step1_NameGender />;
    case 2: return <Step2_CharacterSelect />;
    case 3: return <Step3_FaceCapture />;
    case 4: return <Step4_DestinationSelect />;
  }
}

export default function WizardShell() {
  const step = useWizardStore((s) => s.step);

  return (
    <div className="min-h-screen flex flex-col bg-parchment-100 select-none">
      {/* ── Header ── */}
      <header className="shrink-0 flex flex-col items-center pt-6 pb-3 px-4 gap-2">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <span className="text-3xl animate-float" aria-hidden>✨</span>
          <h1 className="font-display text-4xl gradient-text leading-none tracking-wide">
            MagicBedtime
          </h1>
          <span className="text-3xl animate-float [animation-delay:0.5s]" aria-hidden>✨</span>
        </div>

        {/* Progress dots */}
        <ProgressDots current={step} className="mt-1" />

        {/* Step label */}
        <p className="text-sm font-semibold text-primary-400 tracking-wider uppercase">
          Step {step} of 4
        </p>
      </header>

      {/* ── Main content ── */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Animated transition wrapper — key forces remount on step change */}
        <div
          key={step}
          className="flex-1 flex flex-col animate-[fadeSlideIn_0.3s_ease-out]"
          style={{ animationFillMode: 'both' }}
        >
          <StepContent step={step} />
        </div>
      </main>

      {/* Inject keyframe not available in Tailwind config */}
      <style>{`
        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
