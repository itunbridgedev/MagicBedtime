import { useQuery } from '@tanstack/react-query';
import { useWizardStore } from '@/store/wizardStore';
import { getCharacters } from '@/api/characters';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import CharacterCard from './CharacterCard';

export default function Step2_CharacterSelect() {
  const { selectedCharacterId, setSelectedCharacterId, nextStep, prevStep } =
    useWizardStore();

  const { data: characters, isLoading, isError, error } = useQuery({
    queryKey: ['characters'],
    queryFn:  getCharacters,
  });

  function handleSelect(id: string) {
    setSelectedCharacterId(id);
    // Auto-advance after a short delay so the selection animation is visible
    setTimeout(() => nextStep(), 300);
  }

  return (
    <div className="flex-1 flex flex-col px-4 py-6 gap-6 max-w-2xl mx-auto w-full">
      {/* Heading */}
      <div className="text-center">
        <h2 className="font-display text-4xl text-primary-700 leading-tight mb-1">
          Choose your character!
        </h2>
        <p className="text-gray-500 font-body text-lg">
          Who will join you on this adventure?
        </p>
      </div>

      {/* Content area */}
      {isLoading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <LoadingSpinner size="lg" color="primary" />
          <p className="font-body text-primary-500 text-lg font-semibold animate-pulse">
            Summoning characters…
          </p>
        </div>
      )}

      {isError && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4">
          <div className="text-5xl">😔</div>
          <p className="font-body text-red-500 text-center text-lg">
            {(error as Error)?.message ?? 'Could not load characters. Please try again.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="text-primary-600 underline font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && characters && characters.filter((c) => c.player_gender == null).length === 0 && (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-gray-400 font-body text-lg">No characters available yet.</p>
        </div>
      )}

      {!isLoading && !isError && characters && characters.length > 0 && (
        <div className="flex-1 overflow-y-auto pb-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {characters.filter((c) => c.player_gender == null).map((character) => (
              <CharacterCard
                key={character.id}
                character={character}
                isSelected={selectedCharacterId === character.id}
                onClick={() => handleSelect(character.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Back button */}
      <button
        onClick={prevStep}
        className="self-start text-primary-400 hover:text-primary-600 font-semibold flex items-center gap-1 transition-colors"
      >
        ← Back
      </button>
    </div>
  );
}
