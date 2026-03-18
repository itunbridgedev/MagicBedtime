import type { Character } from '@magic-bedtime/shared';

interface CharacterCardProps {
  character:  Character;
  isSelected: boolean;
  onClick:    () => void;
}

/** Returns a deterministic pastel background for a character given its name. */
function getPlaceholderColor(name: string): string {
  const colors = [
    'bg-purple-100 text-purple-600',
    'bg-pink-100 text-pink-600',
    'bg-blue-100 text-blue-600',
    'bg-green-100 text-green-600',
    'bg-yellow-100 text-yellow-600',
    'bg-orange-100 text-orange-600',
    'bg-teal-100 text-teal-600',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return colors[hash % colors.length];
}

function isPlaceholderUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  return (
    url.startsWith('placeholder') ||
    url.includes('example.com') ||
    url.includes('placeholder')
  );
}

export default function CharacterCard({
  character,
  isSelected,
  onClick,
}: CharacterCardProps) {
  const standingPose = character.poses?.find((p) => p.pose === 'standing') ?? character.poses?.[0];
  const svgUrl       = standingPose?.frame1_svg_url;
  const showImage    = svgUrl && !isPlaceholderUrl(svgUrl);
  const placeholderColor = getPlaceholderColor(character.name);

  return (
    <button
      onClick={onClick}
      aria-pressed={isSelected}
      aria-label={`Choose ${character.name}`}
      className={[
        'card-base flex flex-col items-center gap-3 p-4',
        'border-2 cursor-pointer active:scale-95 focus-visible:outline-none',
        'focus-visible:ring-4 focus-visible:ring-primary-300',
        'hover:scale-105 hover:shadow-magic',
        isSelected
          ? 'border-primary-500 shadow-magic ring-4 ring-primary-200'
          : 'border-transparent',
      ].join(' ')}
    >
      {/* Character preview */}
      <div className="w-full aspect-square rounded-2xl overflow-hidden relative">
        {showImage ? (
          <img
            src={svgUrl}
            alt={character.name}
            className="w-full h-full object-contain"
            loading="lazy"
          />
        ) : (
          <div
            className={`w-full h-full flex items-center justify-center rounded-2xl text-5xl font-display ${placeholderColor}`}
          >
            {character.name.charAt(0).toUpperCase()}
          </div>
        )}

        {/* Selected checkmark */}
        {isSelected && (
          <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-primary-500 flex items-center justify-center shadow-md">
            <svg
              className="w-4 h-4 text-white"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        )}
      </div>

      {/* Character name */}
      <span
        className={[
          'font-display text-xl leading-tight text-center',
          isSelected ? 'text-primary-700' : 'text-gray-700',
        ].join(' ')}
      >
        {character.name}
      </span>
    </button>
  );
}
