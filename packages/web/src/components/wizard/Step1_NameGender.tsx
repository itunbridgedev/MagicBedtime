import { useState } from 'react';
import { useWizardStore } from '@/store/wizardStore';
import Button from '@/components/ui/Button';

type Gender = 'boy' | 'girl';

interface GenderOption {
  value: Gender;
  label: string;
  emoji: string;
  color: string;
  activeColor: string;
  ring: string;
}

const GENDER_OPTIONS: GenderOption[] = [
  {
    value:       'boy',
    label:       'Boy',
    emoji:       '🧒',
    color:       'bg-blue-50 border-blue-200 text-blue-700',
    activeColor: 'bg-blue-100 border-blue-500 text-blue-800 shadow-[0_0_16px_4px_rgba(59,130,246,0.35)]',
    ring:        'ring-blue-300',
  },
  {
    value:       'girl',
    label:       'Girl',
    emoji:       '👧',
    color:       'bg-pink-50 border-pink-200 text-pink-700',
    activeColor: 'bg-pink-100 border-secondary-500 text-secondary-700 shadow-fairy',
    ring:        'ring-secondary-300',
  },
];

export default function Step1_NameGender() {
  const { setChildName, setGender, nextStep, childName, gender } = useWizardStore();
  const [localName, setLocalName] = useState(childName);
  const [localGender, setLocalGender] = useState<Gender | null>(gender);

  const canContinue = localName.trim().length >= 1 && localGender !== null;

  function handleContinue() {
    if (!canContinue || !localGender) return;
    setChildName(localName.trim());
    setGender(localGender);
    nextStep();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && canContinue) handleContinue();
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 gap-8 max-w-md mx-auto w-full">
      {/* Heading */}
      <div className="text-center">
        <h2 className="font-display text-4xl text-primary-700 leading-tight mb-2">
          What's your name?
        </h2>
        <p className="text-gray-500 font-body text-lg">
          Let's start your magical adventure!
        </p>
      </div>

      {/* Name input */}
      <div className="w-full">
        <label
          htmlFor="child-name"
          className="block font-display text-xl text-primary-600 mb-2"
        >
          My name is...
        </label>
        <input
          id="child-name"
          type="text"
          className="input-base text-2xl text-center font-display"
          placeholder="Enter your name"
          value={localName}
          maxLength={40}
          autoFocus
          autoComplete="off"
          onChange={(e) => setLocalName(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </div>

      {/* Gender selection */}
      <div className="w-full">
        <p className="font-display text-xl text-primary-600 mb-3 text-center">
          I am a...
        </p>
        <div className="grid grid-cols-2 gap-4">
          {GENDER_OPTIONS.map((opt) => {
            const isSelected = localGender === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setLocalGender(opt.value)}
                className={[
                  'flex flex-col items-center justify-center gap-2 py-6 px-4',
                  'rounded-3xl border-2 transition-all duration-200',
                  'active:scale-95 focus-visible:outline-none focus-visible:ring-4',
                  opt.ring,
                  isSelected ? opt.activeColor : opt.color,
                ].join(' ')}
                aria-pressed={isSelected}
                aria-label={opt.label}
              >
                <span className="text-6xl leading-none" role="img" aria-hidden>
                  {opt.emoji}
                </span>
                <span className="font-display text-2xl">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Continue button */}
      <Button
        size="lg"
        className="w-full text-xl"
        disabled={!canContinue}
        onClick={handleContinue}
      >
        Continue ✨
      </Button>
    </div>
  );
}
