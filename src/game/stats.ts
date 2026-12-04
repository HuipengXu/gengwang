import type { Difficulty, GameMode, GameState } from './types';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  seal: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_win',
    title: '初登热搜',
    desc: '赢得你的第 1 场梗王对局',
    seal: '首胜',
  },
  {
    id: 'legend_win',
    title: '传说降世',
    desc: '发动过传说牌并赢得整场胜利',
    seal: '传说',
  },
  {
    id: 'clutch_1hp',
    title: '丝血翻盘',
    desc: '在口碑仅剩 1 点时险胜加冕梗王',
    seal: '绝境',
  },
  {
    id: 'flawless',
    title: '口碑无瑕',
    desc: '以满口碑状态赢下整场对局',
    seal: '无瑕',
  },
  {
    id: 'duo_master',
    title: '双璧合鸣',
    desc: '在「双将国战」模式中赢得胜利',
    seal: '国战',
  },
  {
    id: 'blitz_king',
    title: '风暴之主',
    desc: '在「热搜风暴」模式中赢得胜利',
    seal: '风暴',
  },
  {
    id: 'master_slayer',
    title: '登顶博弈',
    desc: '在「高手博弈」难度下击败电脑夺冠',
    seal: '高手',
  },
  {
    id: 'streak_3',
    title: '三连霸榜',
    desc: '达成 3 连胜霸榜纪录',
    seal: '连胜',
  },
];

export interface CareerStats {
  matches: number;
  wins: number;
  streak: number;
  bestStreak: number;
  heroWins: Record<string, number>;
  modeWins: Record<GameMode, number>;
  difficultyWins: Record<Difficulty, number>;
  unlockedIds: string[];
}

export const CAREER_STORAGE_KEY = 'gengwang_career_stats_v1';

export function createEmptyCareerStats(): CareerStats {
  return {
    matches: 0,
    wins: 0,
    streak: 0,
    bestStreak: 0,
    heroWins: {},
    modeWins: { standard: 0, duo: 0, blitz: 0 },
    difficultyWins: { rookie: 0, normal: 0, master: 0 },
    unlockedIds: [],
  };
}

export function loadCareerStats(): CareerStats {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyCareerStats();
  }
  try {
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return createEmptyCareerStats();
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    const base = createEmptyCareerStats();
    return {
      matches: typeof parsed.matches === 'number' ? parsed.matches : 0,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      heroWins: parsed.heroWins && typeof parsed.heroWins === 'object' ? parsed.heroWins : {},
      modeWins: { ...base.modeWins, ...(parsed.modeWins ?? {}) },
      difficultyWins: { ...base.difficultyWins, ...(parsed.difficultyWins ?? {}) },
      unlockedIds: Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds : [],
    };
  } catch {
    return createEmptyCareerStats();
  }
}

export function saveCareerStats(stats: CareerStats): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore quota/private-mode storage failures gracefully
  }
}

export function evaluateMatchRecord(
  current: CareerStats,
  state: GameState
): { next: CareerStats; newlyUnlocked: AchievementDef[] } {
  const human = state.players.find((p) => p.human) ?? state.players[0];
  const won = Boolean(human && state.winnerId === human.id);

  const next: CareerStats = {
    matches: current.matches + 1,
    wins: current.wins + (won ? 1 : 0),
    streak: won ? current.streak + 1 : 0,
    bestStreak: won ? Math.max(current.bestStreak, current.streak + 1) : current.bestStreak,
    heroWins: { ...current.heroWins },
    modeWins: { ...current.modeWins },
    difficultyWins: { ...current.difficultyWins },
    unlockedIds: [...current.unlockedIds],
  };

  if (won && human) {
    next.heroWins[human.characterId] = (next.heroWins[human.characterId] ?? 0) + 1;
    if (human.secondaryCharacterId) {
      next.heroWins[human.secondaryCharacterId] =
        (next.heroWins[human.secondaryCharacterId] ?? 0) + 1;
    }
    next.modeWins[state.mode] = (next.modeWins[state.mode] ?? 0) + 1;
    next.difficultyWins[state.difficulty] = (next.difficultyWins[state.difficulty] ?? 0) + 1;
  }

  const newlyUnlocked: AchievementDef[] = [];
  const tryUnlock = (id: string, condition: boolean) => {
    if (!condition || next.unlockedIds.includes(id)) return;
    next.unlockedIds.push(id);
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (def) newlyUnlocked.push(def);
  };

  if (won && human) {
    tryUnlock('first_win', next.wins >= 1);
    tryUnlock('legend_win', Boolean(human.legendUsed));
    tryUnlock('clutch_1hp', human.koubei === 1);
    tryUnlock('flawless', human.koubei >= human.maxKoubei);
    tryUnlock('duo_master', state.mode === 'duo');
    tryUnlock('blitz_king', state.mode === 'blitz');
    tryUnlock('master_slayer', state.difficulty === 'master');
    tryUnlock('streak_3', next.streak >= 3);
  }

  return { next, newlyUnlocked };
}
