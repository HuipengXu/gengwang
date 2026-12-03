import { useCallback, useEffect, useState } from 'react';
import { BattleTable } from './components/BattleTable';
import { CodexModal } from './components/CodexModal';
import { HeroDraftScreen } from './components/HeroDraftScreen';
import { TitleScreen } from './components/TitleScreen';
import { chooseAiAction } from './game/ai';
import { activeActorId, createGame, draftHeroChoices, stepGame } from './game/engine';
import { soundEngine } from './game/sound';
import type { Difficulty, GameAction, GameState, Pace } from './game/types';

type ScreenMode = 'title' | 'draft' | 'playing';

function isAutostartRequested(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export default function App() {
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [pace, setPace] = useState<Pace>('slow');
  const [muted, setMuted] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [draftSeed, setDraftSeed] = useState(() => Math.floor(Date.now() % 100000) + 17);
  const [draftChoices, setDraftChoices] = useState<string[]>(() => draftHeroChoices(draftSeed));

  const [screen, setScreen] = useState<ScreenMode>(() =>
    isAutostartRequested() ? 'playing' : 'title'
  );
  const [gameState, setGameState] = useState<GameState | null>(() =>
    isAutostartRequested()
      ? createGame({
          seed: 202604,
          difficulty: 'normal',
          humanCharacterId: 'huawei',
          tutorial: false,
        })
      : null
  );

  // Mirror game state machine to document.body.dataset.state
  useEffect(() => {
    const bodyState =
      screen === 'playing'
        ? gameState?.over
          ? 'gameover'
          : paused
          ? 'paused'
          : 'playing'
        : 'title';
    document.body.dataset.state = bodyState;
  }, [screen, paused, gameState?.over]);

  const handleEnterDraft = useCallback(() => {
    const nextSeed = Math.floor(Date.now() % 1_000_000) + Math.floor(Math.random() * 997) + 1;
    setDraftSeed(nextSeed);
    setDraftChoices(draftHeroChoices(nextSeed));
    setPaused(false);
    setScreen('draft');
  }, []);

  const handleRerollDraft = useCallback(() => {
    const nextSeed = draftSeed + 137;
    setDraftSeed(nextSeed);
    setDraftChoices(draftHeroChoices(nextSeed));
  }, [draftSeed]);

  const handleSelectHero = useCallback(
    (heroId: string) => {
      const seed = Math.floor(Date.now() % 1_000_000) + 31;
      const fresh = createGame({
        seed,
        difficulty,
        humanCharacterId: heroId,
        characterIds: draftChoices,
        tutorial: difficulty === 'rookie',
      });
      setGameState(fresh);
      setPaused(false);
      setScreen('playing');
    },
    [difficulty, draftChoices]
  );

  const handleAction = useCallback((action: GameAction) => {
    setGameState((prev) => {
      if (!prev || prev.over) return prev;
      try {
        return stepGame(prev, action);
      } catch (err) {
        console.error('Action error:', err);
        return prev;
      }
    });
  }, []);

  const handleRestart = useCallback(() => {
    handleEnterDraft();
  }, [handleEnterDraft]);

  const handleReturnTitle = useCallback(() => {
    setPaused(false);
    setScreen('title');
    setGameState(null);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.muted = next;
      return next;
    });
  }, []);

  const handleDismissTutorial = useCallback(() => {
    setGameState((prev) => (prev ? { ...prev, tutorial: false } : prev));
  }, []);

  // Keyboard shortcuts: Enter/Space on Title starts; Esc/P pauses in Playing; M mutes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (codexOpen) {
        if (e.key === 'Escape') setCodexOpen(false);
        return;
      }
      if (screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        if (document.activeElement?.tagName !== 'BUTTON') {
          e.preventDefault();
          handleEnterDraft();
        }
        return;
      }
      if (screen === 'playing' && gameState && !gameState.over) {
        if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          setPaused((p) => !p);
        } else if (e.key === 'm' || e.key === 'M') {
          handleToggleMute();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, codexOpen, gameState, handleEnterDraft, handleToggleMute]);

  // AI Turn Stepper — deliberately paced so players clearly see every opponent play & response
  useEffect(() => {
    if (screen !== 'playing' || !gameState || gameState.over || paused || codexOpen) return;
    const actor = activeActorId(gameState);
    if (actor === 'p0') return;

    const isResponseWindow = Boolean(gameState.window);
    const delayMs =
      pace === 'fast'
        ? isResponseWindow
          ? 950
          : 1100
        : isResponseWindow
        ? 1650
        : 1950;

    const timer = window.setTimeout(() => {
      const aiAction = chooseAiAction(gameState);
      if (aiAction) {
        setGameState((prev) => {
          if (!prev || prev.over || activeActorId(prev) === 'p0') return prev;
          try {
            return stepGame(prev, aiAction);
          } catch (err) {
            console.error('AI action error:', err);
            return prev;
          }
        });
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [screen, gameState, paused, codexOpen, pace]);

  return (
    <>
      {screen === 'title' && (
        <TitleScreen
          difficulty={difficulty}
          pace={pace}
          onChangeDifficulty={setDifficulty}
          onChangePace={setPace}
          onStart={handleEnterDraft}
          onOpenCodex={() => setCodexOpen(true)}
        />
      )}

      {screen === 'draft' && (
        <HeroDraftScreen
          heroIds={draftChoices}
          onSelectHero={handleSelectHero}
          onReroll={handleRerollDraft}
          onBack={handleReturnTitle}
        />
      )}

      {screen === 'playing' && gameState && (
        <BattleTable
          state={gameState}
          pace={pace}
          paused={paused}
          muted={muted}
          onAction={handleAction}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={handleToggleMute}
          onTogglePace={() => setPace((p) => (p === 'fast' ? 'slow' : 'fast'))}
          onOpenCodex={() => setCodexOpen(true)}
          onDismissTutorial={handleDismissTutorial}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {codexOpen && (
        <CodexModal
          onClose={() => setCodexOpen(false)}
          closeLabel={screen === 'playing' ? '返回牌桌' : '返回首页'}
        />
      )}
    </>
  );
}
