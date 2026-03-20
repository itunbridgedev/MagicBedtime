import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import HTMLFlipBook from 'react-pageflip';
import { useStoryPages } from '@/hooks/useStoryPages';
import { useWizardStore } from '@/store/wizardStore';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import BookPage from './BookPage';

const ARTBOARD_W = 1024;
const ARTBOARD_H = 768;
const MIN_PAGE_W = 800;

/**
 * Calculate the page pixel dimensions that fill the viewport at 4:3 landscape.
 * Width is at least MIN_PAGE_W; height follows. The height is also constrained
 * so the controls bar (CONTROLS_H px) is always visible without scrolling.
 */
function calcPageDims(): { w: number; h: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const CONTROLS_H = 72;
  const availH = vh - CONTROLS_H;
  const RATIO = ARTBOARD_W / ARTBOARD_H; // 4/3

  // Fill width, clamp to available height
  let w = vw;
  let h = w / RATIO;
  if (h > availH) {
    h = availH;
    w = h * RATIO;
  }
  // Enforce minimum width
  w = Math.max(w, MIN_PAGE_W);
  h = w / RATIO;

  return { w: Math.round(w), h: Math.round(h) };
}

export default function StorybookPlayer() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const reset = useWizardStore((s) => s.reset);

  const { session, pages, character, characters, captureUrl, isLoading, isError, error } =
    useStoryPages(sessionId ?? '');

  const bookRef = useRef<typeof HTMLFlipBook>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageDims, setPageDims] = useState(() => calcPageDims());

  // Debounced resize so react-pageflip doesn't remount on every pixel
  const resizeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleResize = useCallback(() => {
    if (resizeTimer.current) clearTimeout(resizeTimer.current);
    resizeTimer.current = setTimeout(() => setPageDims(calcPageDims()), 150);
  }, []);

  useEffect(() => {
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeTimer.current) clearTimeout(resizeTimer.current);
    };
  }, [handleResize]);

  // scale factor: BookPage content is authored at 1024×768; this scales it to screen
  const pageScale = pageDims.w / ARTBOARD_W;

  function handleStartOver() {
    reset();
    navigate('/');
  }

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center storybook-bg gap-4">
        <LoadingSpinner size="lg" />
        <p className="font-display text-2xl text-purple-200">Opening your storybook…</p>
      </div>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────────
  if (isError || !session) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center storybook-bg gap-4 px-6">
        <div className="text-6xl">📕</div>
        <p className="font-display text-2xl text-red-300 text-center">
          {(error as Error)?.message ?? 'Story not found'}
        </p>
        <button
          onClick={handleStartOver}
          className="mt-4 px-6 py-3 bg-primary-500 text-white font-display text-lg rounded-2xl hover:bg-primary-600 transition-colors"
        >
          Start Over
        </button>
      </div>
    );
  }

  // ── Not ready ────────────────────────────────────────────────────────────────
  if (session.status !== 'ready' || !pages) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center storybook-bg gap-4">
        <LoadingSpinner size="lg" />
        <p className="font-display text-2xl text-purple-200">Your story is still being prepared…</p>
      </div>
    );
  }

  // ── Empty ────────────────────────────────────────────────────────────────────
  if (pages.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center storybook-bg gap-4">
        <div className="text-6xl">📭</div>
        <p className="font-display text-2xl text-purple-200">No story pages found.</p>
        <button
          onClick={handleStartOver}
          className="mt-4 px-6 py-3 bg-primary-500 text-white font-display text-lg rounded-2xl hover:bg-primary-600 transition-colors"
        >
          Start Over
        </button>
      </div>
    );
  }

  const totalPages = pages.length;

  return (
    <div className="h-screen flex flex-col storybook-bg overflow-x-auto">
      {/* Book fills all available height above the controls */}
      <div className="flex-1 flex items-center justify-center overflow-hidden">
        {/*
          react-pageflip gets the exact screen dimensions so its pointer/swipe
          events stay correct. Content inside BookPage is rendered at 1024×768
          and CSS-scaled by `pageScale`, so characters and paths scale for free.
          key forces a remount when the viewport size changes significantly.
        */}
        <HTMLFlipBook
          key={`${pageDims.w}x${pageDims.h}`}
          ref={bookRef}
          width={pageDims.w}
          height={pageDims.h}
          size="fixed"
          minWidth={MIN_PAGE_W}
          maxWidth={4096}
          minHeight={Math.round(MIN_PAGE_W / (ARTBOARD_W / ARTBOARD_H))}
          maxHeight={4096}
          showCover={false}
          flippingTime={700}
          usePortrait={true}
          drawShadow={true}
          maxShadowOpacity={0.5}
          showPageCorners={true}
          className=""
          style={{}}
          startPage={0}
          startZIndex={20}
          autoSize={false}
          mobileScrollSupport={true}
          clickEventForward={false}
          useMouseEvents={true}
          swipeDistance={30}
          disableFlipByClick={false}
          onFlip={(e) => setCurrentPage(e.data)}
        >
          {pages.map((page, idx) => (
            <BookPage
              key={page.page_number}
              page={page}
              character={character}
              characters={characters}
              captureUrl={captureUrl}
              pageScale={pageScale}
              isActive={idx === currentPage}
            />
          ))}
        </HTMLFlipBook>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-6 py-3 shrink-0">
        <button
          onClick={() => (bookRef.current as any)?.pageFlip().flipPrev()}
          disabled={currentPage === 0}
          className="w-12 h-12 rounded-full bg-white/20 text-white text-xl flex items-center justify-center hover:bg-white/30 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Previous page"
        >
          ‹
        </button>

        <span className="font-body text-purple-200 text-sm min-w-[80px] text-center">
          Page {currentPage + 1} of {totalPages}
        </span>

        <button
          onClick={() => (bookRef.current as any)?.pageFlip().flipNext()}
          disabled={currentPage >= totalPages - 1}
          className="w-12 h-12 rounded-full bg-white/20 text-white text-xl flex items-center justify-center hover:bg-white/30 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Next page"
        >
          ›
        </button>

        <button
          onClick={handleStartOver}
          className="text-purple-300 hover:text-white font-body text-sm underline transition-colors ml-6"
        >
          ← Start over
        </button>
      </div>
    </div>
  );
}
