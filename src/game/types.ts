export type CardCategory =
  | 'attack'
  | 'defense'
  | 'heal'
  | 'trick'
  | 'reaction'
  | 'delayed'
  | 'equip'
  | 'legend';

export type FactionId = 'tech' | 'commerce' | 'internet' | 'drink' | 'security';

export interface PipSpec {
  suit: string;
  rank: number;
}

export interface HeroDef {
  id: string;
  file: string;
  customArt?: boolean;
  brand: string;
  name: string;
  faction: FactionId;
  factionLabel: string;
  skillName: string;
  effect: string;
  note: string;
  flavor: string;
  hp: number;
}

export interface CardDef {
  id: string;
  file: string;
  customArt?: boolean;
  name: string;
  brand: string;
  category: CardCategory;
  basic?: boolean;
  effect: string;
  hint: string;
  flavor: string;
  pips: PipSpec[];
}

export interface CardInstance {
  uid: string;
  defId: string;
  suit: string;
  rank: number;
}

export interface WindowCardView extends CardInstance {
  ownerId: string;
}

export interface DelayedEntry {
  card: CardInstance;
  ownerId: string;
  wait: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  human: boolean;
  characterId: string;
  secondaryCharacterId?: string;
  duoSynergy?: boolean;
  koubei: number;
  maxKoubei: number;
  heat: number;
  hand: CardInstance[];
  equips: CardInstance[];
  delayed: DelayedEntry[];
  alive: boolean;
  attacksLeft: number;
  attacksUsedThisTurn: number;
  playedActive: number;
  playsThisTurn: number;
  brandPlaysThisTurn: number;
  drawMod: number;
  bonusDraw: number;
  skipDraw: boolean;
  attackBonus: number;
  extraDmgTurn: number;
  noBasicDefenseTurn: boolean;
  pierce: boolean;
  noAttack: boolean;
  surcharge: boolean;
  emo: 0 | 1 | 2;
  tight: boolean;
  heatGained: number;
  legendUsed: boolean;
  mulligansLeft: number;
  recastUsedThisTurn: boolean;
  heatDrawUsedThisTurn: boolean;
  marks: string[];
  used: Record<string, boolean>;
  endStep: number;
  damageDealt: number;
  cardsPlayed: number;
}

export type WindowKind = 'respond' | 'confirm' | 'pickCard' | 'pickPlayer';

export interface PromptWindow {
  kind: WindowKind;
  actorId: string;
  prompt: string;
  allowPass: boolean;
  cards: WindowCardView[];
  playerIds: string[];
  tag: string;
  yesLabel: string;
  noLabel: string;
  canApple?: boolean;
  canCloth?: boolean;
}

export interface StackEntry {
  kind:
    | 'attack'
    | 'trick'
    | 'yaoyao'
    | 'nvidia'
    | 'cent'
    | 'rescue'
    | 'epic'
    | 'wisdom'
    | 'choice'
    | 'discard1'
    | 'beat'
    | 'nanman'
    | 'duel'
    | 'wanjian'
    | 'harvest';
  sourceId: string;
  targetId: string;
  amount: number;
  defId: string;
  got: number;
  index: number;
  consecutive: number;
  responders: string[];
  targets: string[];
  stage: string;
  copied: boolean;
  redirected: boolean;
  gave: number;
  card?: CardInstance;
  cards?: CardInstance[];
}

export type FxType =
  | 'play'
  | 'damage'
  | 'block'
  | 'heal'
  | 'skill'
  | 'combo'
  | 'legend'
  | 'out';

export interface FxEvent {
  n: number;
  type: FxType;
  sourceId: string;
  targetId: string;
  defId: string;
  amount: number;
  label?: string;
  quote?: string;
  characterId?: string;
}

export interface LogEntry {
  id: number;
  round: number;
  text: string;
  kind?: 'turn' | 'damage' | 'heal' | 'skill' | 'legend' | 'combo' | 'system';
}

export interface MatchMoment {
  kind: 'skill' | 'combo' | 'legendary' | 'heat' | 'kill' | 'win';
  text: string;
}

export type GamePhase = 'start' | 'play' | 'end' | 'discard' | 'over';
export type Difficulty = 'rookie' | 'normal' | 'master';
export type GameMode = 'standard' | 'duo' | 'blitz';
export type Pace = 'slow' | 'fast';

export type WorldEventId =
  | '315_night'
  | 'double_11'
  | 'traffic_cap'
  | 'layoff_winter'
  | 'melon_drop'
  | 'lie_flat';

export interface WorldEventDef {
  id: WorldEventId;
  title: string;
  tag: string;
  summary: string;
  detail: string;
  accent: 'crimson' | 'gold' | 'jade' | 'azure';
}

export interface AttackPreview {
  expectedDamage: number;
  unblockable: boolean;
  ignoresArmor: boolean;
  breaksEquip: boolean;
  notes: string[];
}

export interface GameState {
  rng: number;
  mode: GameMode;
  difficulty: Difficulty;
  heatMax: number;
  worldEvent?: WorldEventId;
  worldEventUsed?: boolean;
  players: PlayerState[];
  current: number;
  deck: CardInstance[];
  discard: CardInstance[];
  legends: CardInstance[];
  phase: GamePhase;
  stack: StackEntry[];
  window?: PromptWindow;
  log: LogEntry[];
  logSeq: number;
  moments: MatchMoment[];
  round: number;
  turns: number;
  over: boolean;
  winnerId?: string;
  winReason?: string;
  uidSeq: number;
  tutorial: boolean;
  choices: string[];
  anchor: number;
  lastTrick: string;
  offered: CardInstance[];
  fx: FxEvent[];
  recentPlayed: { uid: string; defId: string; suit: string; rank: number; actorId: string; targetId?: string; n: number }[];
  cardFame: Record<string, number>;
}

export type GameAction =
  | { type: 'end' }
  | { type: 'heat' }
  | { type: 'mulligan' }
  | { type: 'recast'; uid: string }
  | { type: 'heatDraw' }
  | { type: 'discard'; uids: string[] }
  | { type: 'play'; uid: string; targetId?: string; extraUids?: string[] }
  | {
      type: 'window';
      pass?: boolean;
      option?: 'yes' | 'no' | 'apple' | 'cloth';
      uids?: string[];
      targetId?: string;
    };
