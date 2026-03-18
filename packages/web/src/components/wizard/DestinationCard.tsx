import type { Destination } from '@magic-bedtime/shared';

interface DestinationCardProps {
  destination: Destination;
  isSelected:  boolean;
  onClick:     () => void;
}

const DESTINATION_EMOJIS: Record<string, string> = {
  ocean:        '🌊',
  forest:       '🌲',
  space:        '🚀',
  castle:       '🏰',
  mountain:     '🏔️',
  underwater:   '🐠',
  jungle:       '🌴',
  desert:       '🏜️',
  volcano:      '🌋',
  cloud:        '☁️',
};

function getDestinationEmoji(name: string): string {
  const lower = name.toLowerCase();
  for (const [key, emoji] of Object.entries(DESTINATION_EMOJIS)) {
    if (lower.includes(key)) return emoji;
  }
  return '🗺️';
}

function getPlaceholderGradient(name: string): string {
  const gradients = [
    'from-blue-200 to-cyan-200',
    'from-green-200 to-emerald-200',
    'from-purple-200 to-violet-200',
    'from-orange-200 to-amber-200',
    'from-pink-200 to-rose-200',
    'from-teal-200 to-sky-200',
    'from-yellow-200 to-lime-200',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return gradients[hash % gradients.length];
}

function isPlaceholderUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  return url.startsWith('placeholder') || url.includes('example.com');
}

export default function DestinationCard({
  destination,
  isSelected,
  onClick,
}: DestinationCardProps) {
  const showImage  = !isPlaceholderUrl(destination.preview_svg_url);
  const gradient   = getPlaceholderGradient(destination.name);
  const emoji      = getDestinationEmoji(destination.name);

  return (
    <button
      onClick={onClick}
      aria-pressed={isSelected}
      aria-label={`Choose ${destination.name}`}
      className={[
        'card-base flex flex-col items-center gap-3 p-4',
        'border-2 cursor-pointer active:scale-95 focus-visible:outline-none',
        'focus-visible:ring-4 focus-visible:ring-secondary-300',
        'hover:scale-105 hover:shadow-fairy',
        isSelected
          ? 'border-secondary-500 shadow-fairy ring-4 ring-secondary-200'
          : 'border-transparent',
      ].join(' ')}
    >
      {/* Destination preview */}
      <div className="w-full aspect-video rounded-2xl overflow-hidden relative">
        {showImage ? (
          <img
            src={destination.preview_svg_url!}
            alt={destination.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${gradient} flex items-center justify-center text-5xl`}
          >
            {emoji}
          </div>
        )}

        {/* Selected checkmark */}
        {isSelected && (
          <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-secondary-500 flex items-center justify-center shadow-md">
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

      {/* Name */}
      <span
        className={[
          'font-display text-xl leading-tight text-center',
          isSelected ? 'text-secondary-700' : 'text-gray-700',
        ].join(' ')}
      >
        {destination.name}
      </span>
    </button>
  );
}
