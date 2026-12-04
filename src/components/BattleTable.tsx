import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_META,
  formatRank,
  getCardDef,
  getCardImageUrl,
  getHeroDef,
  needsTarget,
  shortEquipName,
} from '../game/cards';
import {
  activeActorId,
  aliveOthers,
  canExchangeLegend,
  canHeatDraw,
  canMulligan,
  canPlayCard,
  canRecast,
  currentPlayer,
  discardNeeded,
  getCardPlayCost,
  getPlayer,
  getValidTargets,
  handLimit,
  previewAttackOutcome,
} from '../game/engine';
import { GAME_MODES, getWorldEventDef } from '../game/events';
import { soundEngine } from '../game/sound';
import type { AchievementDef } from '../game/stats';
import type {
  CardDef,
  GameAction,
  GameState,
  HeroDef,
  Pace,
} from '../game/types';
import {
  ActiveLegendFlash,
  ActiveSeatEffect,
  ActiveSkillBanner,
  fxToTrajectoryColor,
  LegendFlashOverlay,
  SeatVfxOverlay,
  SkillCutInBanner,
  TargetingArcLayer,
  TrajectoryLine,
} from './BattleFxLayer';
import { OpponentSeat } from './OpponentSeat';
import {
  ASSETS,
  CardInspectModal,
  FactionCrest,
  GouyuBar,
  HeatGauge,
  SgsCardFace,
  SgsCardTile,
} from './SgsWidgets';
import {
  Award,
  BookOpen,
  Clock,
  Dices,
  Flame,
  Home,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';

const PHASE_STEPS: { key: string; label: string }[] = [
  { key: 'start', label: '判定' },
  { key: 'draw', label: '摸牌' },
  { key: 'play', label: '出牌' },
  { key: 'discard', label: '弃牌' },
  { key: 'end', label: '结束' },
];

export const BattleTable: React.FC<{
  state: GameState;
  pace: Pace;
  paused: boolean;
  muted: boolean;
  newlyUnlockedAchievements?: AchievementDef[];
  onAction: (action: GameAction) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onTogglePace: () => void;
  onOpenCodex: () => void;
  onDismissTutorial: () => void;
  onRematch?: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}> = ({
  state,
  pace,
  paused,
  muted,
  newlyUnlockedAchievements = [],
  onAction,
  onTogglePause,
  onToggleMute,
  onTogglePace,
  onOpenCodex,
  onDismissTutorial,
  onRematch,
  onRestart,
  onReturnTitle,
}) => {
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [costUids, setCostUids] = useState<string[]>([]);
  const [discardUids, setDiscardUids] = useState<string[]>([]);
  const [reactSubMode, setReactSubMode] = useState<'apple' | 'cloth' | null>(null);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [hoveredCard, setHoveredCard] = useState<{ def: CardDef; suit?: string; rank?: number } | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [eventDetailOpen, setEventDetailOpen] = useState(false);
  const [inspectItem, setInspectItem] = useState<
    { type: 'card'; def: CardDef } | { type: 'hero'; hero: HeroDef } | null
  >(null);

  // Live VFX state
  const lastFxNumRef = useRef(0);
  const lastRecentNumRef = useRef(0);
  const spotlightTimerRef = useRef<number | null>(null);
  const [opponentSpotlight, setOpponentSpotlight] = useState<{
    id: number;
    defId: string;
    suit?: string;
    rank?: number;
    actorName: string;
    targetName?: string;
    actionTag: string;
  } | null>(null);
  const [seatEffects, setSeatEffects] = useState<Record<string, ActiveSeatEffect | null>>({});
  const [shakingSeat, setShakingSeat] = useState<Record<string, boolean>>({});
  const [skillBanner, setSkillBanner] = useState<ActiveSkillBanner | null>(null);
  const [legendFlash, setLegendFlash] = useState<ActiveLegendFlash | null>(null);
  const [centerStamp, setCenterStamp] = useState<{ id: number; text: string; tone: 'crimson' | 'azure' | 'jade' | 'gold' } | null>(null);
  const [activeLines, setActiveLines] = useState<TrajectoryLine[]>([]);

  const human = state.players[0];
  const oppLeft = state.players[1];
  const oppRight = state.players[2];
  const humanHero = getHeroDef(human.characterId);
  const humanSecondaryHero = human.secondaryCharacterId
    ? getHeroDef(human.secondaryCharacterId)
    : null;
  const activeWorldEvent = getWorldEventDef(state.worldEvent);
  const modeMeta = GAME_MODES.find((m) => m.id === state.mode) ?? GAME_MODES[0];
  const cur = currentPlayer(state);
  const actorId = activeActorId(state);
  const isHumanTurn = cur.id === human.id && !state.window && !state.over;
  const isHumanWindow = Boolean(state.window && state.window.actorId === human.id && !state.over);
  const isHumanDiscard = isHumanTurn && state.phase === 'discard';
  const needDiscard = isHumanDiscard ? discardNeeded(human, state) : 0;

  // Reset transient selections when state advances
  useEffect(() => {
    setSelectedUid(null);
    setCostUids([]);
    setDiscardUids([]);
    setReactSubMode(null);
    setHoveredTargetId(null);
  }, [state.turns, state.phase, state.window?.tag, state.window?.actorId, human.hand.length]);

  // Process newly emitted VFX events & trigger Three Kingdoms animations + sounds
  useEffect(() => {
    const fresh = state.fx.filter((f) => f.n > lastFxNumRef.current);
    if (!fresh.length) return;
    lastFxNumRef.current = fresh[fresh.length - 1].n;

    const timers: number[] = [];

    fresh.forEach((fx, idx) => {
      const delay = idx * 140;
      const t = window.setTimeout(() => {
        if (fx.type === 'play') {
          soundEngine.playCardFlick();
          if (fx.sourceId && fx.targetId && fx.sourceId !== fx.targetId) {
            const lineId = fx.n * 10 + 1;
            setActiveLines((prev) => [
              ...prev.slice(-3),
              {
                id: lineId,
                from: fx.sourceId as 'p0' | 'p1' | 'p2',
                to: fx.targetId as 'p0' | 'p1' | 'p2',
                color: fxToTrajectoryColor(fx),
              },
            ]);
            timers.push(
              window.setTimeout(() => {
                setActiveLines((prev) => prev.filter((l) => l.id !== lineId));
              }, 850)
            );
          }
          if (fx.defId) {
            const cat = getCardDef(fx.defId).category;
            if (cat === 'attack') {
              soundEngine.playSlash();
              setCenterStamp({ id: fx.n, text: fx.defId === 'b1' ? '开喷' : '杀', tone: 'crimson' });
            } else if (cat === 'heal') {
              setCenterStamp({ id: fx.n, text: '回', tone: 'jade' });
            } else if (cat === 'trick' || cat === 'delayed') {
              setCenterStamp({ id: fx.n, text: '锦囊', tone: 'gold' });
            } else if (cat === 'equip') {
              setCenterStamp({ id: fx.n, text: '装备', tone: 'azure' });
            }
            timers.push(
              window.setTimeout(() => {
                setCenterStamp((curStamp) => (curStamp?.id === fx.n ? null : curStamp));
              }, 850)
            );
          }
        } else if (fx.type === 'damage') {
          soundEngine.playDamage();
          setSeatEffects((prev) => ({
            ...prev,
            [fx.targetId]: { id: fx.n, kind: 'damage', text: `-${fx.amount}`, amount: fx.amount },
          }));
          setShakingSeat((prev) => ({ ...prev, [fx.targetId]: true }));
          timers.push(
            window.setTimeout(() => {
              setShakingSeat((prev) => ({ ...prev, [fx.targetId]: false }));
            }, 460)
          );
          timers.push(
            window.setTimeout(() => {
              setSeatEffects((prev) =>
                prev[fx.targetId]?.id === fx.n ? { ...prev, [fx.targetId]: null } : prev
              );
            }, 1050)
          );
        } else if (fx.type === 'block') {
          soundEngine.playBlock();
          const seatId = fx.targetId || fx.sourceId;
          setSeatEffects((prev) => ({
            ...prev,
            [seatId]: { id: fx.n, kind: 'block', text: fx.label || '闪' },
          }));
          timers.push(
            window.setTimeout(() => {
              setSeatEffects((prev) =>
                prev[seatId]?.id === fx.n ? { ...prev, [seatId]: null } : prev
              );
            }, 900)
          );
        } else if (fx.type === 'heal') {
          soundEngine.playHeal();
          setSeatEffects((prev) => ({
            ...prev,
            [fx.targetId]: { id: fx.n, kind: 'heal', text: `+${fx.amount}`, amount: fx.amount },
          }));
          timers.push(
            window.setTimeout(() => {
              setSeatEffects((prev) =>
                prev[fx.targetId]?.id === fx.n ? { ...prev, [fx.targetId]: null } : prev
              );
            }, 1050)
          );
        } else if (fx.type === 'skill' || fx.type === 'combo') {
          soundEngine.playSkill();
          setSkillBanner({
            id: fx.n,
            title: fx.label || '武将技',
            quote: fx.quote,
            characterId: fx.characterId,
            isCombo: fx.type === 'combo',
          });
          timers.push(
            window.setTimeout(() => {
              setSkillBanner((curBanner) => (curBanner?.id === fx.n ? null : curBanner));
            }, 1650)
          );
        } else if (fx.type === 'legend') {
          soundEngine.playLegend();
          const src = state.players.find((p) => p.id === fx.sourceId);
          setLegendFlash({
            id: fx.n,
            defId: fx.defId,
            actorName: src?.name ?? '',
          });
          timers.push(
            window.setTimeout(() => {
              setLegendFlash((curFlash) => (curFlash?.id === fx.n ? null : curFlash));
            }, 1900)
          );
        }
      }, delay);
      timers.push(t);
    });

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [state.fx, state.players]);

  // Surface every opponent card play or response in an unmissable spotlight card
  useEffect(() => {
    if (state.recentPlayed.length === 0) {
      lastRecentNumRef.current = 0;
      setOpponentSpotlight(null);
      return;
    }
    const freshPlayed = state.recentPlayed.filter((r) => r.n > lastRecentNumRef.current);
    if (!freshPlayed.length) return;
    lastRecentNumRef.current = freshPlayed[freshPlayed.length - 1].n;

    const latestOpp = [...freshPlayed].reverse().find((r) => r.actorId !== human.id);
    if (!latestOpp) return;

    const def = getCardDef(latestOpp.defId);
    const actorName = state.players.find((p) => p.id === latestOpp.actorId)?.name ?? '对手';
    const targetName =
      latestOpp.targetId && latestOpp.targetId !== latestOpp.actorId
        ? state.players.find((p) => p.id === latestOpp.targetId)?.name
        : undefined;

    const actionTag =
      def.category === 'defense'
        ? '响应防御'
        : def.category === 'reaction'
        ? '响应反制'
        : def.category === 'legend'
        ? '发动传说'
        : def.category === 'equip'
        ? '装备防具'
        : def.category === 'heal'
        ? '回复救援'
        : def.category === 'attack'
        ? '发动攻击'
        : '打出锦囊';

    setOpponentSpotlight({
      id: latestOpp.n,
      defId: latestOpp.defId,
      suit: latestOpp.suit,
      rank: latestOpp.rank,
      actorName,
      targetName,
      actionTag,
    });

    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    const duration = pace === 'fast' ? 2300 : 3500;
    spotlightTimerRef.current = window.setTimeout(() => {
      setOpponentSpotlight((curSpot) => (curSpot?.id === latestOpp.n ? null : curSpot));
      spotlightTimerRef.current = null;
    }, duration);
  }, [state.recentPlayed, state.players, human.id, pace]);

  useEffect(() => {
    return () => {
      if (spotlightTimerRef.current !== null) {
        window.clearTimeout(spotlightTimerRef.current);
      }
    };
  }, []);

  // Victory/defeat audio sting
  useEffect(() => {
    if (!state.over) return;
    if (state.winnerId === human.id) soundEngine.playVictory();
    else soundEngine.playDefeat();
  }, [state.over, state.winnerId, human.id]);

  const selectedCard = useMemo(
    () => (selectedUid ? human.hand.find((c) => c.uid === selectedUid) ?? null : null),
    [selectedUid, human.hand]
  );

  const selectedCardPlayable = Boolean(
    selectedCard && isHumanTurn && state.phase === 'play' && canPlayCard(state, selectedCard.uid)
  );
  const selectedCardRecastable = Boolean(
    selectedCard && isHumanTurn && state.phase === 'play' && canRecast(state, selectedCard.uid)
  );
  const selectedCost = selectedCard ? getCardPlayCost(human, selectedCard.defId) : 0;
  const selectedNeedsTarget = selectedCard ? needsTarget(selectedCard.defId) : false;
  const validTargets = useMemo(() => {
    if (isHumanWindow && state.window?.kind === 'pickPlayer') {
      return state.window.playerIds;
    }
    if (!selectedCard || !selectedCardPlayable) return [];
    if (costUids.length < selectedCost) return [];
    return getValidTargets(state, selectedCard.uid);
  }, [isHumanWindow, state, selectedCard, selectedCardPlayable, costUids.length, selectedCost]);

  const canConfirmPlay =
    Boolean(selectedCard) &&
    selectedCardPlayable &&
    costUids.length === selectedCost &&
    !selectedNeedsTarget;

  const leftPreview = useMemo(() => {
    if (!selectedCard || !selectedCardPlayable || !validTargets.includes(oppLeft.id)) return null;
    return previewAttackOutcome(state, human.id, oppLeft.id, selectedCard.defId);
  }, [selectedCard, selectedCardPlayable, validTargets, state, human.id, oppLeft.id]);

  const rightPreview = useMemo(() => {
    if (!selectedCard || !selectedCardPlayable || !validTargets.includes(oppRight.id)) return null;
    return previewAttackOutcome(state, human.id, oppRight.id, selectedCard.defId);
  }, [selectedCard, selectedCardPlayable, validTargets, state, human.id, oppRight.id]);

  const hoverLine: TrajectoryLine | null =
    hoveredTargetId && validTargets.includes(hoveredTargetId)
      ? {
          id: 999999,
          from: 'p0',
          to: hoveredTargetId as 'p1' | 'p2',
          color:
            selectedCard && getCardDef(selectedCard.defId).category === 'attack'
              ? 'crimson'
              : 'gold',
        }
      : null;

  const handleHandCardClick = (uid: string) => {
    if (paused || state.over) return;

    // 1. Discard phase selection
    if (isHumanDiscard) {
      setDiscardUids((prev) => {
        if (prev.includes(uid)) return prev.filter((id) => id !== uid);
        if (prev.length >= needDiscard) return [...prev.slice(1), uid];
        return [...prev, uid];
      });
      return;
    }

    // 2. React sub-mode (Apple Faith Shield or 145 Cloth discard pick)
    if (isHumanWindow && state.window?.tag === 'react' && reactSubMode) {
      onAction({ type: 'window', option: reactSubMode, uids: [uid] });
      setReactSubMode(null);
      return;
    }

    // 3. Normal Play Phase
    if (!isHumanTurn || state.phase !== 'play') {
      const card = human.hand.find((c) => c.uid === uid);
      if (card) setInspectItem({ type: 'card', def: getCardDef(card.defId) });
      return;
    }

    // If a playable card requiring cost is already selected, clicking another card toggles cost discard
    if (selectedCard && selectedCardPlayable && selectedCard.uid !== uid && selectedCost > 0) {
      if (costUids.includes(uid)) {
        setCostUids((prev) => prev.filter((id) => id !== uid));
        return;
      }
      if (costUids.length < selectedCost) {
        setCostUids((prev) => [...prev, uid]);
        return;
      }
    }

    // Clicking the already-selected card: quick-play if no target needed & cost paid, else deselect
    if (selectedUid === uid) {
      if (canConfirmPlay) {
        onAction({ type: 'play', uid, extraUids: costUids });
      } else {
        setSelectedUid(null);
        setCostUids([]);
      }
      return;
    }

    if (canPlayCard(state, uid) || canRecast(state, uid)) {
      soundEngine.playCardFlick();
      setSelectedUid(uid);
      setCostUids([]);
    } else {
      const card = human.hand.find((c) => c.uid === uid);
      if (card) setInspectItem({ type: 'card', def: getCardDef(card.defId) });
    }
  };

  const handleSelectTarget = (targetId: string) => {
    if (isHumanWindow && state.window?.kind === 'pickPlayer') {
      onAction({ type: 'window', targetId, uids: [] });
      return;
    }
    if (!selectedCard || !selectedCardPlayable || costUids.length < selectedCost) return;
    onAction({ type: 'play', uid: selectedCard.uid, targetId, extraUids: costUids });
  };

  const handleWindowCardClick = (uid: string, defId: string) => {
    if (!state.window) return;
    if (state.window.tag === 'react' && defId === '33') {
      const top = state.stack[state.stack.length - 1];
      const alt = top
        ? aliveOthers(state, top.sourceId).find((p) => p.id !== human.id)?.id
        : undefined;
      onAction({ type: 'window', uids: [uid], targetId: alt });
      return;
    }
    onAction({ type: 'window', uids: [uid] });
  };

  const tutorialHint = useMemo(() => {
    if (!state.tutorial || !isHumanTurn || state.phase !== 'play') return null;
    if (selectedCard && !selectedCardPlayable && selectedCardRecastable) {
      return `「${getCardDef(selectedCard.defId).name}」当前不可直接打出，但可点右侧「重铸」弃 1 摸 1 换新牌！`;
    }
    if (selectedCard && selectedCost > costUids.length) {
      return `「${getCardDef(selectedCard.defId).name}」需先另选 ${selectedCost - costUids.length} 张手牌作为弃牌代价。`;
    }
    if (selectedCard && selectedNeedsTarget) {
      return `已选中「${getCardDef(selectedCard.defId).name}」，点击上方任意对手牌座即可发动攻击！`;
    }
    if (selectedCard && !selectedNeedsTarget) {
      return `已选中「${getCardDef(selectedCard.defId).name}」，点击右侧「打出」或再次点击此牌即可生效。`;
    }
    if (human.attacksLeft > 0) {
      return '新手指引：先点手牌里带金边的高亮攻击牌（如 Are You OK?），再点击上方对手即可出牌。';
    }
    return '本回合攻击已出过，可继续打出锦囊/装备牌，或点击「结束回合」。';
  }, [state.tutorial, isHumanTurn, state.phase, selectedCard, selectedCardPlayable, selectedCardRecastable, selectedCost, costUids.length, selectedNeedsTarget, human.attacksLeft]);

  const exchangeReady = isHumanTurn && canExchangeLegend(state);
  const mulliganReady = isHumanTurn && canMulligan(state);
  const heatDrawReady = isHumanTurn && canHeatDraw(state);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#120d09] flex flex-col select-none">
      {/* Authentic Three Kingdoms Mahogany & Silk Map Battle Table */}
      <div
        className="absolute inset-0 bg-cover bg-center pointer-events-none"
        style={{ backgroundImage: `url(${ASSETS.battleTable})` }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, rgba(25,18,12,0.22) 0%, rgba(14,10,7,0.68) 78%, rgba(10,7,5,0.88) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Dynamic SVG Targeting Arrow Layer */}
      <TargetingArcLayer lines={activeLines} hoverLine={hoverLine} />

      {/* Horizontal Skill / Combo Cut-In Banner */}
      <SkillCutInBanner banner={skillBanner} />

      {/* Full-Screen Legendary Decree Animation */}
      <LegendFlashOverlay flash={legendFlash} />

      {/* Center Calligraphy Impact Stamp (杀 / 开喷 / 锦囊 / 回 / 装备) */}
      {centerStamp && (
        <div
          key={centerStamp.id}
          className="fixed inset-0 z-35 pointer-events-none flex items-center justify-center"
        >
          <div
            className="animate-sgs-stamp font-calligraphy text-7xl sm:text-8xl tracking-widest select-none"
            style={{
              color:
                centerStamp.tone === 'crimson'
                  ? '#ff4d42'
                  : centerStamp.tone === 'jade'
                  ? '#4ade80'
                  : centerStamp.tone === 'azure'
                  ? '#63b3ed'
                  : '#ffd45c',
              textShadow: '0 6px 24px rgba(0,0,0,0.95), 0 0 28px rgba(0,0,0,0.85)',
            }}
          >
            {centerStamp.text}
          </div>
        </div>
      )}

      {/* TOP WOODEN UTILITY BAR */}
      <header className="relative z-20 sgs-wood-bar px-4 py-2 flex items-center justify-between gap-4 shrink-0">
        {/* Left: Brand & Round / Deck Counters */}
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-7 h-7 rounded bg-[#9c201b] border border-[#f0c563] font-calligraphy text-lg text-[#fff2d4] flex items-center justify-center shadow">
              梗
            </span>
            <span className="font-calligraphy text-xl text-[#ffebc2] tracking-wider whitespace-nowrap">
              梗王争霸
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-[#d6be92] border-l border-[#523d22] pl-4 whitespace-nowrap">
            <span className="px-1.5 py-0.5 rounded bg-[#2a1a10] border border-[#8e6d39] text-[#ffdf8a] font-semibold">
              {modeMeta.title}
            </span>
            <span className="font-mono-num font-bold text-[#ffd670]">
              第 {Math.max(1, state.round)} 轮
            </span>
            <span aria-hidden="true">·</span>
            <span>当前：{cur.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">牌库 {state.deck.length}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-[#f0c563]">传说余 {state.legends.length}</span>
          </div>
        </div>

        {/* Right: Compact Utility Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePace();
            }}
            className="sgs-bronze-btn px-2.5 py-1.5 rounded-md text-xs whitespace-nowrap cursor-pointer hidden md:inline-flex items-center gap-1"
            title="切换电脑出牌节奏"
          >
            <span>{pace === 'fast' ? '疾风' : '从容'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setLogOpen((v) => !v);
            }}
            aria-label="展开或收起战报卷轴"
            className={`px-2.5 py-1.5 rounded-md text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              logOpen
                ? 'bg-[#8f1f1a] border border-[#f0c563] text-[#fff2d4]'
                : 'sgs-bronze-btn'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5 text-[#e6be6c]" />
            <span>战报</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenCodex();
            }}
            aria-label="打开典藏图鉴"
            className="sgs-bronze-btn px-2.5 py-1.5 rounded-md text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#e6be6c]" />
            <span>图鉴</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? '开启音效' : '静音'}
            title={muted ? '开启音效 [M]' : '静音 [M]'}
            className="sgs-bronze-btn w-8 h-8 rounded-md flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-[#a89068]" /> : <Volume2 className="w-4 h-4 text-[#e6be6c]" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label="暂停对局"
            title="暂停 [Esc / P]"
            className="sgs-bronze-btn w-8 h-8 rounded-md flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4 text-[#e6be6c]" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnTitle();
            }}
            aria-label="返回首页"
            title="返回首页"
            className="sgs-bronze-btn w-8 h-8 rounded-md flex items-center justify-center cursor-pointer"
          >
            <Home className="w-4 h-4 text-[#e6be6c]" />
          </button>
        </div>
      </header>

      {/* UPPER BATTLEFIELD: 2 AI Opponents + Turn Phase Ribbon */}
      <section className="relative z-10 px-4 pt-3 pb-2 flex flex-col items-center gap-2.5 shrink-0">
        <div className="w-full max-w-6xl grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-start gap-3">
          {/* Left Opponent */}
          <div className="flex justify-center md:justify-start">
            <OpponentSeat
              player={oppLeft}
              heatMax={state.heatMax}
              isActiveTurn={actorId === oppLeft.id && !state.over}
              isTargetable={validTargets.includes(oppLeft.id)}
              isTargetSelected={hoveredTargetId === oppLeft.id}
              attackPreview={leftPreview}
              shaking={Boolean(shakingSeat[oppLeft.id])}
              seatEffect={seatEffects[oppLeft.id]}
              onSelectTarget={() => handleSelectTarget(oppLeft.id)}
              onHoverTarget={(h) => setHoveredTargetId(h ? oppLeft.id : null)}
              onInspectHero={(hero) => setInspectItem({ type: 'hero', hero })}
              onInspectCard={(def) => setInspectItem({ type: 'card', def })}
            />
          </div>

          {/* Center Deck Stack + Turn Phase Seal Ribbon + World Event Plaque */}
          <div className="hidden md:flex flex-col items-center gap-2 pt-1 relative">
            {/* Phase Ribbon */}
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1b120c]/92 border border-[#7d6033] shadow-lg">
              {PHASE_STEPS.map((step) => {
                const active =
                  (step.key === 'play' && state.phase === 'play') ||
                  (step.key === 'discard' && state.phase === 'discard') ||
                  (step.key === 'end' && state.phase === 'end') ||
                  (step.key === 'start' && state.phase === 'start');
                return (
                  <span
                    key={step.key}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#9c201b] text-[#fff2d4] border border-[#f0c563]'
                        : 'text-[#8e764e]'
                    }`}
                  >
                    {step.label}
                  </span>
                );
              })}
            </div>

            {/* Physical Draw Pile & Legend Pool Visuals */}
            <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#18100a]/88 border border-[#6e542c] shadow-lg">
              <div
                className="relative w-11 h-15 rounded-md overflow-hidden border border-[#b99352] shadow-[2px_3px_0_#382617,4px_6px_12px_rgba(0,0,0,0.8)] shrink-0"
                title={`公共牌库余 ${state.deck.length} 张`}
              >
                <img
                  src={ASSETS.cardBack}
                  alt="公共牌库"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center font-mono-num text-xs font-bold text-[#ffebc2] bg-black/45">
                  {state.deck.length}
                </span>
              </div>
              <div
                className="relative w-11 h-15 rounded-md overflow-hidden border border-[#f5cb5c] shadow-[2px_3px_0_#3a2709,0_0_12px_rgba(245,203,92,0.35)] shrink-0"
                title={`传说牌池余 ${state.legends.length} 张（热度满 ${state.heatMax} 可换）`}
              >
                <img
                  src={ASSETS.cardBackLegend}
                  alt="传说牌池"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 leading-none">
                  <span className="text-[9px] text-[#ffe18c] font-bold">传</span>
                  <span className="font-mono-num text-xs font-bold text-[#fff3cc] mt-0.5">
                    {state.legends.length}
                  </span>
                </span>
              </div>
              <div className="text-[11px] text-[#e2cba1] leading-snug">
                <div className="font-bold text-[#ffdf8a] whitespace-nowrap">
                  {state.window
                    ? `等待 ${getPlayer(state, state.window.actorId).name}`
                    : cur.id === human.id
                    ? '轮到你出牌'
                    : `${cur.name} 思考中`}
                </div>
                <div className="text-[#c9b084] font-mono-num whitespace-nowrap">
                  已进行 {state.turns + 1} 回合
                </div>
              </div>
            </div>

            {/* Active World Event Plaque (全网热搜事件) */}
            {activeWorldEvent && (
              <div className="relative">
                <button
                  type="button"
                  data-testid="world-event-plaque"
                  onClick={() => setEventDetailOpen((v) => !v)}
                  className="px-3 py-1 rounded-md bg-[#26140d]/95 border border-[#e6a944] text-xs text-[#ffefca] flex items-center gap-1.5 shadow-[0_0_14px_rgba(230,169,68,0.28)] hover:border-[#ffd45c] transition-colors whitespace-nowrap cursor-pointer"
                  title={activeWorldEvent.detail}
                >
                  <Zap className="w-3.5 h-3.5 text-[#ffd45c] shrink-0" />
                  <span className="font-bold text-[#ffd670]">热搜·{activeWorldEvent.title}</span>
                  <span className="text-[10px] text-[#d9c196] hidden xl:inline">
                    {activeWorldEvent.tag}
                  </span>
                </button>
                {eventDetailOpen && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-30 w-68 p-3 rounded-lg bg-[#1a110b]/98 border border-[#d6ab56] shadow-2xl text-left">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-bold text-[#ffd670]">
                        【全网热搜 · {activeWorldEvent.title}】
                      </span>
                      <button
                        type="button"
                        onClick={() => setEventDetailOpen(false)}
                        aria-label="关闭热搜详情"
                        className="text-[#bda374] hover:text-[#ffefca] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#f0e0c0] leading-relaxed">
                      {activeWorldEvent.detail}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Opponent */}
          <div className="flex justify-center md:justify-end">
            <OpponentSeat
              player={oppRight}
              heatMax={state.heatMax}
              isActiveTurn={actorId === oppRight.id && !state.over}
              isTargetable={validTargets.includes(oppRight.id)}
              isTargetSelected={hoveredTargetId === oppRight.id}
              attackPreview={rightPreview}
              shaking={Boolean(shakingSeat[oppRight.id])}
              seatEffect={seatEffects[oppRight.id]}
              onSelectTarget={() => handleSelectTarget(oppRight.id)}
              onHoverTarget={(h) => setHoveredTargetId(h ? oppRight.id : null)}
              onInspectHero={(hero) => setInspectItem({ type: 'hero', hero })}
              onInspectCard={(def) => setInspectItem({ type: 'card', def })}
            />
          </div>
        </div>
      </section>

      {/* CENTER PLAY ARENA (出牌区 & 响应诏令栏) */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 min-h-0">
        {/* Played Card Showcase Stack */}
        <div className="flex-1 flex flex-col items-center justify-center w-full max-w-4xl min-h-0">
          {state.recentPlayed.length === 0 ? (
            <div className="px-6 py-3 rounded-lg bg-[#18100a]/65 border border-[#5e4728]/70 text-center">
              <div className="font-calligraphy text-2xl text-[#d9bc88]/85 tracking-widest">
                战鼓已响 · 牌桌待启
              </div>
              <div className="text-xs text-[#a58c62] mt-1">
                从下方手牌出梗交锋，率先令对手口碑归零或凑满热度换传说获胜
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2">
              <div className="flex items-center justify-center">
                {state.recentPlayed.map((item, idx) => {
                  const isLatest = idx === state.recentPlayed.length - 1;
                  const isOppPlay = item.actorId !== human.id;
                  const def = getCardDef(item.defId);
                  const rot = (idx - (state.recentPlayed.length - 1) / 2) * 3.5;

                  return (
                    <div
                      key={`${item.uid}-${item.n}`}
                      style={{
                        transform: `rotate(${isLatest ? 0 : rot}deg) scale(${isLatest ? 1 : 0.88})`,
                        zIndex: idx + 1,
                      }}
                      className={`relative -mx-4 sm:-mx-3 transition-all duration-200 ${
                        isLatest ? 'animate-sgs-card-slam' : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      <SgsCardTile
                        defId={item.defId}
                        suit={item.suit}
                        rank={item.rank}
                        size={isLatest ? 'md' : 'sm'}
                        playable={isLatest && isOppPlay}
                        onClick={() => setInspectItem({ type: 'card', def })}
                        onMouseEnter={() =>
                          setHoveredCard({ def, suit: item.suit, rank: item.rank })
                        }
                        onMouseLeave={() => setHoveredCard(null)}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Latest Played Card Clear Caption Plaque */}
              {(() => {
                const latest = state.recentPlayed[state.recentPlayed.length - 1];
                if (!latest) return null;
                const latestDef = getCardDef(latest.defId);
                const actorName = state.players.find((p) => p.id === latest.actorId)?.name ?? '';
                const targetName =
                  latest.targetId && latest.targetId !== latest.actorId
                    ? state.players.find((p) => p.id === latest.targetId)?.name
                    : '';
                const isOpp = latest.actorId !== human.id;
                return (
                  <div
                    data-testid="latest-played-caption"
                    className={`max-w-md px-3.5 py-1.5 rounded-lg bg-[#1a110b]/92 border text-center shadow-lg ${
                      isOpp ? 'border-[#e6b85c]' : 'border-[#7d6033]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#ffebb8] flex items-center justify-center gap-1.5 flex-wrap">
                      <span className={isOpp ? 'text-[#ffd466]' : 'text-[#e8d5ad]'}>
                        {actorName}
                        {targetName ? ` → ${targetName}` : ''}
                      </span>
                      <span className="text-[#8d744d]">·</span>
                      <span className="text-[#fff5dc]">{latestDef.name}</span>
                    </div>
                    <div className="text-[11px] text-[#d5be95] line-clamp-1 mt-0.5">
                      {latestDef.effect}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Inline Contextual Prompts: Human Response Window OR Discard Phase OR Tutorial Hint */}
        {isHumanWindow && state.window && (
          <div className="w-full max-w-4xl mb-2 sgs-frame sgs-frame-active rounded-xl px-4 py-3 animate-sgs-card-slam">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#ffd45c] shrink-0" />
                <span className="text-sm font-bold text-[#ffefca]">
                  {reactSubMode
                    ? `请从下方手牌点击 1 张牌丢弃，发动「${reactSubMode === 'apple' ? '信仰护体' : '145元抛光布'}」`
                    : state.window.prompt}
                </span>
              </div>
              {reactSubMode && (
                <button
                  type="button"
                  onClick={() => setReactSubMode(null)}
                  className="sgs-bronze-btn px-3 py-1 rounded text-xs whitespace-nowrap cursor-pointer"
                >
                  取消技能
                </button>
              )}
            </div>

            {!reactSubMode && (
              <div className="flex flex-wrap items-center gap-3">
                {/* Candidate Cards (Respond / PickCard / HeatPick / Wisdom / Free / Treat / etc.) */}
                {state.window.cards.length > 0 && state.window.kind !== 'confirm' && (
                  <div className="flex items-center gap-2 overflow-x-auto py-1">
                    {state.window.cards.map((card) => (
                      <SgsCardTile
                        key={card.uid}
                        defId={card.defId}
                        suit={card.suit}
                        rank={card.rank}
                        size="sm"
                        playable
                        onClick={() => handleWindowCardClick(card.uid, card.defId)}
                        onMouseEnter={() =>
                          setHoveredCard({ def: getCardDef(card.defId), suit: card.suit, rank: card.rank })
                        }
                        onMouseLeave={() => setHoveredCard(null)}
                      />
                    ))}
                  </div>
                )}

                {/* Confirm Choice Seals */}
                {state.window.kind === 'confirm' && (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'window', option: 'yes', uids: [] })}
                      className="sgs-seal-btn px-5 py-2 rounded-lg text-sm font-bold whitespace-nowrap cursor-pointer"
                    >
                      {state.window.yesLabel || '确认'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAction({ type: 'window', option: 'no', uids: [] })}
                      className="sgs-bronze-btn px-5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {state.window.noLabel || '拒绝'}
                    </button>
                  </div>
                )}

                {/* Pick Player Seals */}
                {state.window.kind === 'pickPlayer' && (
                  <div className="flex items-center gap-2.5">
                    {state.window.playerIds.map((pid) => {
                      const target = getPlayer(state, pid);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => onAction({ type: 'window', targetId: pid, uids: [] })}
                          className="sgs-seal-btn px-4 py-2 rounded-lg text-sm font-bold whitespace-nowrap cursor-pointer"
                        >
                          指定 {target.name}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Apple Faith Shield & 145 Polishing Cloth Skill Buttons in Reaction Window */}
                {state.window.tag === 'react' && state.window.canApple && (
                  <button
                    type="button"
                    onClick={() => setReactSubMode('apple')}
                    className="sgs-gold-btn px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    发动·信仰护体（弃1牌）
                  </button>
                )}
                {state.window.tag === 'react' && state.window.canCloth && (
                  <button
                    type="button"
                    onClick={() => setReactSubMode('cloth')}
                    className="sgs-gold-btn px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    发动·抛光布（弃1牌）
                  </button>
                )}

                {/* Pass Button */}
                {state.window.allowPass && (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'window', pass: true, uids: [] })}
                    className="sgs-bronze-btn px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer ml-auto"
                  >
                    {state.window.noLabel || '不出'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {isHumanDiscard && (
          <div className="w-full max-w-3xl mb-2 sgs-frame sgs-frame-active rounded-xl px-4 py-2.5 flex items-center justify-between gap-4">
            <span className="text-sm font-bold text-[#ffdf85]">
              弃牌阶段：手牌超出上限（上限 {handLimit(human, state)}），请从下方手牌选择 {needDiscard} 张弃置（已选 {discardUids.length}/{needDiscard}）
            </span>
            <button
              type="button"
              disabled={discardUids.length !== needDiscard}
              onClick={() => onAction({ type: 'discard', uids: discardUids })}
              className="sgs-seal-btn px-5 py-2 rounded-lg text-sm font-bold whitespace-nowrap cursor-pointer"
            >
              确认弃牌
            </button>
          </div>
        )}

        {!isHumanWindow && !isHumanDiscard && tutorialHint && (
          <div className="w-full max-w-3xl mb-2 px-4 py-2 rounded-lg bg-[#1d140d]/92 border border-[#967744] flex items-center justify-between gap-3">
            <span className="text-xs text-[#f5dfb3]">{tutorialHint}</span>
            <button
              type="button"
              onClick={onDismissTutorial}
              className="text-xs text-[#c7ab7c] hover:text-[#ffebb8] whitespace-nowrap cursor-pointer underline"
            >
              跳过教学
            </button>
          </div>
        )}
      </main>

      {/* FLOATING ENLARGED CARD PREVIEW (VISIBLE ON HOVER OR SELECTION) */}
      {(() => {
        const preview =
          hoveredCard ??
          (selectedCard
            ? {
                def: getCardDef(selectedCard.defId),
                suit: selectedCard.suit,
                rank: selectedCard.rank,
              }
            : null);
        if (!preview) return null;
        const { def, suit, rank } = preview;
        const isRed = suit === '♥' || suit === '♦';
        const rankStr = rank ? formatRank(rank) : '';
        return (
          <div
            data-testid="card-preview-dock"
            className="fixed left-4 bottom-[228px] z-35 sgs-frame sgs-frame-active rounded-xl p-3 flex items-stretch gap-3.5 max-w-[430px] pointer-events-none hidden md:flex animate-sgs-card-slam"
          >
            {/* Enlarged Razor-Sharp Card Artwork */}
            <div className="relative w-[166px] aspect-[5/7] rounded-lg overflow-hidden border-[1.5px] border-[#e6be6c] bg-[#1a120c] shrink-0 shadow-[0_8px_22px_rgba(0,0,0,0.85)]">
              <SgsCardFace item={{ type: 'card', def }} hasPip={Boolean(suit && rankStr)} />
              {suit && rankStr && (
                <div
                  className="absolute top-1 left-1 z-20 min-w-[20px] px-1 py-0.5 rounded bg-[#f4ead5]/95 border border-[#8c6b39] shadow flex flex-col items-center leading-[1.05]"
                  style={{ color: isRed ? '#b91c1c' : '#181411' }}
                >
                  <span className="font-mono-num text-[10px] font-bold">{rankStr}</span>
                  <span className="text-[10px]">{suit}</span>
                </div>
              )}
            </div>

            {/* Crisp Readable Text Breakdown */}
            <div className="w-[210px] flex flex-col justify-between gap-2 py-0.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold" style={{ color: CATEGORY_META[def.category].color }}>
                    {def.brand} · {CATEGORY_META[def.category].label}牌
                  </span>
                  {selectedCard && selectedCard.defId === def.id && !hoveredCard && (
                    <span className="text-[10px] font-bold text-[#ffd66b]">当前已选</span>
                  )}
                </div>
                <div className="font-calligraphy text-xl text-[#ffefca] leading-tight mb-2">
                  {def.name}
                </div>
                <p className="text-xs text-[#f2e4c7] leading-relaxed">{def.effect}</p>
                {def.hint && (
                  <p className="text-[11px] text-[#c2a778] leading-snug mt-2">注：{def.hint}</p>
                )}
              </div>
              <p className="text-[11px] italic text-[#dbb978] pt-2 border-t border-[#4b3820]">
                「{def.flavor}」
              </p>
            </div>
          </div>
        );
      })()}

      {/* OPPONENT PLAY / RESPONSE SPOTLIGHT (CRYSTAL-CLEAR ENLARGED OPPONENT CARD) */}
      {opponentSpotlight && (() => {
        const def = getCardDef(opponentSpotlight.defId);
        const isRed = opponentSpotlight.suit === '♥' || opponentSpotlight.suit === '♦';
        const rankStr = opponentSpotlight.rank ? formatRank(opponentSpotlight.rank) : '';
        return (
          <div
            key={opponentSpotlight.id}
            data-testid="opponent-play-spotlight"
            className={`fixed bottom-[228px] z-35 sgs-frame sgs-frame-active rounded-xl p-3 flex items-stretch gap-3.5 max-w-[430px] animate-sgs-card-slam transition-all ${
              logOpen ? 'right-[336px]' : 'right-4'
            }`}
          >
            <button
              type="button"
              onClick={() => setOpponentSpotlight(null)}
              aria-label="关闭敌方出牌特写"
              className="absolute top-2 right-2 w-6 h-6 rounded bg-[#231810]/90 border border-[#6e542c] text-[#d9bc88] hover:text-[#fff3d6] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            {/* Enlarged Crisp Card Artwork (click to inspect & flip) */}
            <button
              type="button"
              onClick={() => setInspectItem({ type: 'card', def })}
              aria-label={`详览对手打出的 ${def.name}`}
              className="relative w-[144px] sm:w-[156px] aspect-[5/7] rounded-lg overflow-hidden border-[1.5px] border-[#f0c563] bg-[#1a120c] shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.9)] cursor-pointer group"
            >
              <SgsCardFace item={{ type: 'card', def }} hasPip={Boolean(opponentSpotlight.suit && rankStr)} />
              {opponentSpotlight.suit && rankStr && (
                <div
                  className="absolute top-1 left-1 z-20 min-w-[20px] px-1 py-0.5 rounded bg-[#f4ead5]/95 border border-[#8c6b39] shadow flex flex-col items-center leading-[1.05]"
                  style={{ color: isRed ? '#b91c1c' : '#181411' }}
                >
                  <span className="font-mono-num text-[10px] font-bold">{rankStr}</span>
                  <span className="text-[10px]">{opponentSpotlight.suit}</span>
                </div>
              )}
            </button>

            {/* Clear Action & Effect Breakdown */}
            <div className="w-[205px] flex flex-col justify-between gap-2 py-0.5 pr-5">
              <div>
                <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded bg-[#9c201b] border border-[#f0c563] text-[10px] font-bold text-[#fff2d4] whitespace-nowrap">
                    {opponentSpotlight.actionTag}
                  </span>
                  <span className="text-xs font-bold text-[#ffdf85] truncate">
                    {opponentSpotlight.actorName}
                    {opponentSpotlight.targetName ? ` → ${opponentSpotlight.targetName}` : ''}
                  </span>
                </div>
                <div className="font-calligraphy text-xl text-[#ffefca] leading-tight mb-1.5">
                  {def.name}
                </div>
                <div className="text-[11px] font-semibold mb-1.5" style={{ color: CATEGORY_META[def.category].color }}>
                  {def.brand} · {CATEGORY_META[def.category].label}牌
                </div>
                <p className="text-xs text-[#f2e4c7] leading-relaxed">{def.effect}</p>
              </div>
              <div className="text-[11px] text-[#c7ad7c] pt-1.5 border-t border-[#4b3820] flex items-center justify-between gap-2">
                <span className="italic truncate">「{def.flavor}」</span>
                <span className="text-[10px] text-[#f0c563] whitespace-nowrap shrink-0">点牌详览</span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* BOTTOM PLAYER DASHBOARD (主将牌座 + 手牌扇面 + 出牌印章) */}
      <footer
        data-testid="seat-p0"
        className={`relative z-20 bg-gradient-to-t from-[#110b07] via-[#1c130d]/97 to-[#241911]/94 border-t-[1.5px] border-[#967744] px-4 py-3 shrink-0 shadow-[0_-10px_30px_rgba(0,0,0,0.85)] ${
          shakingSeat[human.id] ? 'animate-sgs-shake' : ''
        }`}
      >
        <div className="max-w-[1400px] mx-auto flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3">
          {/* LEFT: Human General Portrait Plaque */}
          <div
            className={`relative sgs-frame rounded-xl p-2.5 flex items-stretch gap-3 w-full lg:w-[320px] shrink-0 ${
              actorId === human.id && !state.over ? 'sgs-frame-active' : ''
            }`}
          >
            <SeatVfxOverlay effect={seatEffects[human.id]} />

            <div className="relative w-[86px] h-[120px] shrink-0">
              <button
                type="button"
                onClick={() => setInspectItem({ type: 'hero', hero: humanHero })}
                aria-label={`查看主将 ${humanHero.name} 技能`}
                className="relative w-full h-full rounded-lg overflow-hidden border-[1.5px] border-[#d6ab56] bg-[#1a120c] cursor-pointer group"
              >
                <img
                  src={getCardImageUrl(humanHero.file)}
                  alt={humanHero.name}
                  referrerPolicy="no-referrer"
                  className={
                    humanHero.customArt
                      ? 'w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.06]'
                      : 'w-full h-full object-cover object-[56%_22%] scale-[1.58] transition-transform duration-200 group-hover:scale-[1.68]'
                  }
                />
                <div className="absolute top-1 left-1">
                  <FactionCrest faction={humanHero.faction} size="sm" />
                </div>
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-1.5 pt-4 pb-1 text-left">
                  <div className="font-calligraphy text-lg text-[#ffefca] leading-none truncate">
                    {humanHero.name}
                  </div>
                </div>
              </button>

              {humanSecondaryHero && (
                <button
                  type="button"
                  onClick={() => setInspectItem({ type: 'hero', hero: humanSecondaryHero })}
                  aria-label={`查看副将 ${humanSecondaryHero.name} 技能`}
                  title={`副将 ${humanSecondaryHero.name}【${humanSecondaryHero.skillName}】：${humanSecondaryHero.effect}`}
                  className="absolute -right-1.5 -top-1.5 w-9 h-9 rounded-md overflow-hidden border-[1.5px] border-[#ffd45c] bg-[#1a120c] shadow-lg cursor-pointer hover:scale-110 transition-transform z-10"
                >
                  <img
                    src={getCardImageUrl(humanSecondaryHero.file)}
                    alt={humanSecondaryHero.name}
                    referrerPolicy="no-referrer"
                    className={
                      humanSecondaryHero.customArt
                        ? 'w-full h-full object-cover object-top'
                        : 'w-full h-full object-cover object-[56%_22%] scale-[1.5]'
                    }
                  />
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setInspectItem({ type: 'hero', hero: humanHero })}
                  className="text-xs font-bold text-[#f2c462] hover:text-[#fff2d4] whitespace-nowrap cursor-pointer"
                >
                  【{humanHero.skillName}】
                </button>
                {humanSecondaryHero && (
                  <button
                    type="button"
                    onClick={() => setInspectItem({ type: 'hero', hero: humanSecondaryHero })}
                    className="text-[11px] font-bold text-[#ffd670] hover:text-[#fff2d4] whitespace-nowrap cursor-pointer"
                  >
                    【{humanSecondaryHero.skillName}】
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <GouyuBar current={human.koubei} max={human.maxKoubei} size="sm" />
                <span className="font-mono-num text-[11px] text-[#bda374] whitespace-nowrap shrink-0">
                  上限 {handLimit(human, state)} · 攻 {human.attacksLeft}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <HeatGauge heat={human.heat} max={state.heatMax} compact />
                {exchangeReady && (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'heat' })}
                    className="sgs-gold-btn animate-sgs-legend-glow px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Flame className="w-3 h-3" />
                    <span>换传说</span>
                  </button>
                )}
              </div>

              {/* Active Buffs / Equips / Delayed */}
              <div className="flex flex-wrap items-center gap-1 text-[10px] min-h-[20px]">
                {human.duoSynergy && (
                  <span className="px-1.5 py-0.5 rounded bg-[#78350f] border border-[#ffd45c] text-[#fef3c7] font-bold flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5 text-[#ffd45c]" />
                    珠联璧合
                  </span>
                )}
                {human.attackBonus > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#7f1d1d] border border-[#f87171] text-[#fee2e2] font-semibold">
                    伤害+{human.attackBonus}
                  </span>
                )}
                {human.extraDmgTurn > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#7c2d12] border border-[#fb923c] text-[#ffedd5] font-semibold">
                    星舰伤+{human.extraDmgTurn}
                  </span>
                )}
                {human.pierce && (
                  <span className="px-1.5 py-0.5 rounded bg-[#78350f] border border-[#fbbf24] text-[#fef3c7] font-semibold">
                    不可防御
                  </span>
                )}
                {human.noAttack && (
                  <span className="px-1.5 py-0.5 rounded bg-[#4c1d1d] border border-[#f87171] text-[#fecaca] font-semibold">
                    大饼禁攻
                  </span>
                )}
                {human.emo === 2 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#1e3a5f] border border-[#60a5fa] text-[#dbeafe]">
                    网抑云
                  </span>
                )}
                {human.equips.map((eq) => (
                  <button
                    key={eq.uid}
                    type="button"
                    onClick={() => setInspectItem({ type: 'card', def: getCardDef(eq.defId) })}
                    className="px-1.5 py-0.5 rounded bg-[#272017] border border-[#8e7448] text-[#e8d5ad] flex items-center gap-0.5 hover:border-[#f0c563] cursor-pointer"
                  >
                    <Shield className="w-2.5 h-2.5 text-[#9bc4b6]" />
                    <span>{shortEquipName(eq.defId)}</span>
                  </button>
                ))}
                {human.delayed.map((dl) => (
                  <button
                    key={dl.card.uid}
                    type="button"
                    onClick={() => setInspectItem({ type: 'card', def: getCardDef(dl.card.defId) })}
                    className="px-1.5 py-0.5 rounded bg-[#361c14] border border-[#c96f40] text-[#ffd6ba] flex items-center gap-0.5 cursor-pointer"
                  >
                    <Clock className="w-2.5 h-2.5 text-[#f59e0b]" />
                    <span>{shortEquipName(dl.card.defId)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CENTER: Interactive Player Hand Fan */}
          <div className="flex-1 min-w-0 flex items-end justify-center overflow-x-auto pt-6 pb-1 px-2">
            {human.hand.length === 0 ? (
              <div className="h-[176px] flex items-center justify-center text-sm text-[#8a7554]">
                当前无手牌
              </div>
            ) : (
              <div className="flex items-end justify-center">
                {human.hand.map((card, idx) => {
                  const isPlayable =
                    isHumanDiscard ||
                    Boolean(reactSubMode) ||
                    (isHumanTurn &&
                      state.phase === 'play' &&
                      (canPlayCard(state, card.uid) ||
                        Boolean(
                          selectedCard &&
                            selectedCardPlayable &&
                            selectedCard.uid !== card.uid &&
                            selectedCost > 0
                        )));
                  const isRecastOnly =
                    !isPlayable &&
                    isHumanTurn &&
                    state.phase === 'play' &&
                    canRecast(state, card.uid);
                  const isSelected = selectedUid === card.uid;
                  const isCostSelected =
                    costUids.includes(card.uid) || discardUids.includes(card.uid);
                  const overlap = human.hand.length > 7 ? '-mx-3.5' : human.hand.length > 5 ? '-mx-2' : 'mx-1';

                  return (
                    <div
                      key={card.uid}
                      className={`${overlap} transition-all duration-150`}
                      style={{ zIndex: isSelected ? 40 : idx + 1 }}
                    >
                      <SgsCardTile
                        defId={card.defId}
                        suit={card.suit}
                        rank={card.rank}
                        selected={isSelected}
                        costSelected={isCostSelected}
                        playable={isPlayable}
                        dimmed={!isPlayable && !isSelected && !isCostSelected && !isRecastOnly}
                        size="md"
                        onClick={() => handleHandCardClick(card.uid)}
                        onMouseEnter={() =>
                          setHoveredCard({ def: getCardDef(card.defId), suit: card.suit, rank: card.rank })
                        }
                        onMouseLeave={() => setHoveredCard(null)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Action Seals + Three Kingdoms Hand Controls (手气卡 / 重铸 / 买热搜) */}
          <div className="flex flex-wrap lg:flex-col items-stretch justify-end gap-1.5 w-full lg:w-[152px] shrink-0 pb-1">
            {selectedCard && isHumanTurn && state.phase === 'play' && (
              <>
                {selectedCardPlayable ? (
                  canConfirmPlay ? (
                    <button
                      type="button"
                      onClick={() =>
                        onAction({ type: 'play', uid: selectedCard.uid, extraUids: costUids })
                      }
                      className="sgs-gold-btn flex-1 lg:flex-none py-2 px-3 rounded-lg text-sm font-bold tracking-widest flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Swords className="w-4 h-4" />
                      <span>打出此牌</span>
                    </button>
                  ) : (
                    <div className="px-2.5 py-1.5 rounded-lg bg-[#231710] border border-[#8e6d39] text-[11px] text-[#f5da9d] text-center leading-snug">
                      {selectedCost > costUids.length
                        ? `请再选 ${selectedCost - costUids.length} 张弃牌`
                        : '请点击上方对手'}
                    </div>
                  )
                ) : null}

                {selectedCardRecastable && (
                  <button
                    type="button"
                    onClick={() => onAction({ type: 'recast', uid: selectedCard.uid })}
                    title="每回合限 1 次：弃置此牌并重摸 1 张新牌"
                    className="sgs-bronze-btn py-1.5 px-3 rounded-lg text-xs font-bold text-[#ffd670] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border-[#c99b49]"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#f0c563]" />
                    <span>重铸换1牌</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedUid(null);
                    setCostUids([]);
                  }}
                  className="sgs-bronze-btn py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  取消选择
                </button>
              </>
            )}

            {mulliganReady && !selectedCard && (
              <button
                type="button"
                onClick={() => onAction({ type: 'mulligan' })}
                title="首轮出牌前免费重换全部起手手牌"
                className="sgs-bronze-btn py-2 px-3 rounded-lg text-xs font-bold text-[#ffdf85] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border-[#c99b49]"
              >
                <Dices className="w-3.5 h-3.5 text-[#f0c563]" />
                <span>手气卡 ({human.mulligansLeft})</span>
              </button>
            )}

            {heatDrawReady && !selectedCard && (
              <button
                type="button"
                onClick={() => onAction({ type: 'heatDraw' })}
                title="每回合限 1 次：消耗 2 点热度，立刻摸 2 张牌"
                className="sgs-bronze-btn py-2 px-3 rounded-lg text-xs font-bold text-[#ffb86b] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border-[#b86730]"
              >
                <Flame className="w-3.5 h-3.5 text-[#fb923c]" />
                <span>买热搜摸2 (2热)</span>
              </button>
            )}

            <button
              type="button"
              disabled={!isHumanTurn || state.phase !== 'play'}
              onClick={() => onAction({ type: 'end' })}
              className="sgs-seal-btn flex-1 lg:flex-none py-2.5 px-4 rounded-lg text-sm font-bold tracking-[0.15em] whitespace-nowrap cursor-pointer"
            >
              结束回合
            </button>
          </div>
        </div>
      </footer>

      {/* SLIDE-OUT BATTLE SCROLL DRAWER (战报卷轴) */}
      {logOpen && (
        <aside
          aria-label="对局战报"
          className="fixed top-[53px] right-0 bottom-0 z-35 w-80 max-w-[90vw] bg-[#19120c]/96 border-l-[1.5px] border-[#8c6e3c] shadow-[-12px_0_32px_rgba(0,0,0,0.8)] flex flex-col"
        >
          <div className="px-4 py-3 border-b border-[#4f3b22] flex items-center justify-between">
            <h2 className="font-calligraphy text-2xl text-[#ffebc2] tracking-wider">战报卷轴</h2>
            <button
              type="button"
              onClick={() => setLogOpen(false)}
              aria-label="收起战报"
              className="sgs-bronze-btn w-8 h-8 rounded-md flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 text-xs">
            {[...state.log].reverse().map((entry) => (
              <div
                key={entry.id}
                className={`pb-2 border-b border-[#332516] leading-relaxed ${
                  entry.kind === 'turn'
                    ? 'text-[#ffd46b] font-bold pt-1'
                    : entry.kind === 'damage'
                    ? 'text-[#fca5a5]'
                    : entry.kind === 'heal'
                    ? 'text-[#86efac]'
                    : entry.kind === 'legend'
                    ? 'text-[#fde047] font-semibold'
                    : entry.kind === 'skill' || entry.kind === 'combo'
                    ? 'text-[#f6c572]'
                    : 'text-[#d8c49e]'
                }`}
              >
                <span className="font-mono-num text-[10px] text-[#876e47] mr-1.5">
                  R{entry.round}
                </span>
                {entry.text}
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* PAUSE MODAL */}
      {paused && !state.over && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="对局暂停"
        >
          <div className="sgs-frame rounded-xl w-full max-w-sm p-6 text-center animate-sgs-card-slam">
            <h2 className="font-calligraphy text-4xl text-[#ffebc2] tracking-[0.2em] mb-2">
              鸣金暂歇
            </h2>
            <p className="text-xs text-[#bfa577] mb-6">
              第 {Math.max(1, state.round)} 轮 · 当前行动：{cur.name}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="sgs-seal-btn py-3 rounded-lg text-sm font-bold tracking-widest flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>继续对局</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="sgs-bronze-btn py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-[#e6be6c]" />
                <span>重开一局</span>
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="sgs-bronze-btn py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4 text-[#e6be6c]" />
                <span>返回首页</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT SETTLEMENT MODAL */}
      {state.over && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="对局结算"
        >
          {(() => {
            const didWin = state.winnerId === human.id;
            const winner = state.players.find((p) => p.id === state.winnerId);
            const winnerHero = winner ? getHeroDef(winner.characterId) : humanHero;
            return (
              <div className="sgs-frame sgs-frame-active rounded-xl w-full max-w-lg p-7 text-center animate-sgs-card-slam">
                <div className="flex justify-center mb-3">
                  <div
                    className={`w-14 h-14 rounded-full flex items-center justify-center border-2 ${
                      didWin
                        ? 'bg-[#8f1f1a] border-[#ffd45c] text-[#ffd45c]'
                        : 'bg-[#2a221d] border-[#8c7450] text-[#c7b08a]'
                    }`}
                  >
                    <Trophy className="w-7 h-7" />
                  </div>
                </div>

                <h2 className="font-calligraphy text-5xl tracking-[0.22em] text-[#ffefca] mb-2">
                  {didWin ? '大获全胜' : '惜败离场'}
                </h2>
                <p className="text-sm text-[#e0c694] mb-5">{state.winReason}</p>

                {/* Winner Portrait + Match Stats */}
                <div className="flex items-center gap-4 p-3.5 rounded-lg bg-[#160f0a] border border-[#5e4727] mb-5 text-left">
                  <div className="w-16 h-22 rounded overflow-hidden border border-[#d6ab56] shrink-0">
                    <img
                      src={getCardImageUrl(winnerHero.file)}
                      alt={winnerHero.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex-1 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="font-mono-num text-xl font-bold text-[#ffd670]">
                        {Math.max(1, state.round)}
                      </div>
                      <div className="text-[11px] text-[#a89066]">总轮数</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-xl font-bold text-[#f87171]">
                        {human.damageDealt}
                      </div>
                      <div className="text-[11px] text-[#a89066]">你的伤害</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-xl font-bold text-[#86efac]">
                        {human.cardsPlayed}
                      </div>
                      <div className="text-[11px] text-[#a89066]">你的出牌</div>
                    </div>
                  </div>
                </div>

                {newlyUnlockedAchievements.length > 0 && (
                  <div className="text-left mb-4 px-3.5 py-2.5 rounded-lg bg-[#24160b] border border-[#f0c563]">
                    <div className="text-[11px] font-bold text-[#ffd670] mb-1.5 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5" />
                      <span>本局新解锁梗王勋章！</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {newlyUnlockedAchievements.map((ach) => (
                        <span
                          key={ach.id}
                          className="px-2 py-1 rounded bg-[#8f1f1a]/85 border border-[#ffd45c] text-xs font-bold text-[#fff2d4]"
                        >
                          【{ach.title}】{ach.desc}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {state.moments.length > 0 && (
                  <div className="text-left mb-5 px-3.5 py-2.5 rounded-lg bg-[#1a120c] border border-[#45331d]">
                    <div className="text-[11px] text-[#b39869] mb-1.5">本局名场面</div>
                    <div className="space-y-1 text-xs text-[#ecdab5]">
                      {state.moments.slice(-4).map((m, idx) => (
                        <div key={idx} className="truncate">
                          · {m.text}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  {onRematch && (
                    <button
                      type="button"
                      data-start="true"
                      onClick={onRematch}
                      className="sgs-seal-btn flex-1 py-3 px-4 rounded-lg text-sm font-bold tracking-widest whitespace-nowrap cursor-pointer"
                    >
                      原阵容再战
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRestart}
                    className="sgs-bronze-btn flex-1 py-3 px-4 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    重选武将
                  </button>
                  <button
                    type="button"
                    onClick={onReturnTitle}
                    className="sgs-bronze-btn py-3 px-4 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    返回首页
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Card / Hero Inspect Modal */}
      <CardInspectModal item={inspectItem} onClose={() => setInspectItem(null)} />
    </div>
  );
};
