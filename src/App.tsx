import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleTable } from './components/BattleTable';
import { CareerStatsModal } from './components/CareerStatsModal';
import { CodexModal } from './components/CodexModal';
import { HeroDraftScreen } from './components/HeroDraftScreen';
import { TitleScreen } from './components/TitleScreen';
import { chooseAiAction } from './game/ai';
import { activeActorId, createGame, draftHeroChoices, stepGame } from './game/engine';
import { soundEngine } from './game/sound';
import {
  evaluateMatchRecord,
  loadCareerStats,
  saveCareerStats,
  type AchievementDef,
  type CareerStats,
} from './game/stats';
import type { Difficulty, GameAction, GameMode, GameState, Pace } from './game/types';

type ScreenMode = 'title' | 'draft' | 'playing';

function parseUrlParams(): { autostart: boolean; mode: GameMode } {
  if (typeof window === 'undefined') return { autostart: false, mode: 'standard' };
  const params = new URLSearchParams(window.location.search);
  const rawMode = params.get('mode');
  const mode: GameMode =
    rawMode === 'duo' || rawMode === 'blitz' ? rawMode : 'standard';
  return {
    autostart: params.get('autostart') === '1',
    mode,
  };
}

export default function App() {
  const initialUrl = parseUrlParams();
  const [mode, setMode] = useState<GameMode>(initialUrl.mode);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [pace, setPace] = useState<Pace>('slow');
  const [muted, setMuted] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [draftSeed, setDraftSeed] = useState(() => Math.floor(Date.now() % 100000) + 17);
  const [draftChoices, setDraftChoices] = useState<string[]>(() => draftHeroChoices(draftSeed));

  const [careerStats, setCareerStats] = useState<CareerStats>(() => loadCareerStats());
  const [newlyUnlocked, setNewlyUnlocked] = useState<AchievementDef[]>([]);
  const lastRecordedMatchRef = useRef<number | null>(null);
  const [lastMatchSetup, setLastMatchSetup] = useState<{
    heroId: string;
    secondaryHeroId?: string;
    mode: GameMode;
    difficulty: Difficulty;
  } | null>(
    initialUrl.autostart
      ? {
          heroId: 'huawei',
          secondaryHeroId: initialUrl.mode === 'duo' ? 'xiaomi' : undefined,
          mode: initialUrl.mode,
          difficulty: 'normal',
        }
      : null
  );

  const [screen, setScreen] = useState<ScreenMode>(() =>
    initialUrl.autostart ? 'playing' : 'title'
  );
  const [gameState, setGameState] = useState<GameState | null>(() =>
    initialUrl.autostart
      ? createGame({
          seed: 202604,
          mode: initialUrl.mode,
          difficulty: 'normal',
          humanCharacterId: 'huawei',
          humanSecondaryCharacterId: initialUrl.mode === 'duo' ? 'xiaomi' : undefined,
          tutorial: false,
        })
      : null
  );

  // Record career stats & achievements once per finished match
  useEffect(() => {
    if (!gameState || !gameState.over) return;
    if (lastRecordedMatchRef.current === gameState.rng) return;
    lastRecordedMatchRef.current = gameState.rng;
    setCareerStats((prev) => {
      const { next, newlyUnlocked: unlocked } = evaluateMatchRecord(prev, gameState);
      saveCareerStats(next);
      setNewlyUnlocked(unlocked);
      return next;
    });
  }, [gameState]);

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
    setNewlyUnlocked([]);
    setScreen('draft');
  }, []);

  const handleRerollDraft = useCallback(() => {
    const nextSeed = draftSeed + 137;
    setDraftSeed(nextSeed);
    setDraftChoices(draftHeroChoices(nextSeed));
  }, [draftSeed]);

  const handleSelectHero = useCallback(
    (heroId: string, secondaryHeroId?: string) => {
      const seed = Math.floor(Date.now() % 1_000_000) + 31;
      const fresh = createGame({
        seed,
        mode,
        difficulty,
        humanCharacterId: heroId,
        humanSecondaryCharacterId: secondaryHeroId,
        characterIds: draftChoices,
        tutorial: difficulty === 'rookie',
      });
      setLastMatchSetup({ heroId, secondaryHeroId, mode, difficulty });
      setNewlyUnlocked([]);
      lastRecordedMatchRef.current = null;
      setGameState(fresh);
      setPaused(false);
      setScreen('playing');
    },
    [mode, difficulty, draftChoices]
  );

  const handleRematch = useCallback(() => {
    if (!lastMatchSetup) {
      handleEnterDraft();
      return;
    }
    const seed = Math.floor(Date.now() % 1_000_000) + Math.floor(Math.random() * 991) + 7;
    const fresh = createGame({
      seed,
      mode: lastMatchSetup.mode,
      difficulty: lastMatchSetup.difficulty,
      humanCharacterId: lastMatchSetup.heroId,
      humanSecondaryCharacterId: lastMatchSetup.secondaryHeroId,
      tutorial: lastMatchSetup.difficulty === 'rookie',
    });
    setNewlyUnlocked([]);
    lastRecordedMatchRef.current = null;
    setGameState(fresh);
    setPaused(false);
    setScreen('playing');
  }, [lastMatchSetup, handleEnterDraft]);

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
      if (statsOpen) {
        if (e.key === 'Escape') setStatsOpen(false);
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
  }, [screen, codexOpen, statsOpen, gameState, handleEnterDraft, handleToggleMute]);

  // AI Turn Stepper — deliberately paced so players clearly see every opponent play & response
  useEffect(() => {
    if (screen !== 'playing' || !gameState || gameState.over || paused || codexOpen || statsOpen) return;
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
  }, [screen, gameState, paused, codexOpen, statsOpen, pace]);

  return (
    <>
      {screen === 'title' && (
        <TitleScreen
          mode={mode}
          difficulty={difficulty}
          pace={pace}
          careerStats={careerStats}
          onChangeMode={setMode}
          onChangeDifficulty={setDifficulty}
          onChangePace={setPace}
          onStart={handleEnterDraft}
          onOpenCodex={() => setCodexOpen(true)}
          onOpenStats={() => setStatsOpen(true)}
        />
      )}

      {screen === 'draft' && (
        <HeroDraftScreen
          mode={mode}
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
          newlyUnlockedAchievements={newlyUnlocked}
          onAction={handleAction}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={handleToggleMute}
          onTogglePace={() => setPace((p) => (p === 'fast' ? 'slow' : 'fast'))}
          onOpenCodex={() => setCodexOpen(true)}
          onDismissTutorial={handleDismissTutorial}
          onRematch={handleRematch}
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

      {statsOpen && (
        <CareerStatsModal
          stats={careerStats}
          onClose={() => setStatsOpen(false)}
        />
      )}
    </>
  );
}
