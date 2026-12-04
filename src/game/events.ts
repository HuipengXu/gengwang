import type { GameMode, WorldEventDef, WorldEventId } from './types';

export interface GameModeMeta {
  id: GameMode;
  title: string;
  subtitle: string;
  badge: string;
  rules: string;
}

export const GAME_MODES: GameModeMeta[] = [
  {
    id: 'standard',
    title: '标准混战',
    subtitle: '三人经典 · 稳扎稳打',
    badge: '经典',
    rules: '初始口碑 4 · 每回合摸 2 · 热度满 6 换传说 · 第 2 轮起每 2 轮触发全网热搜事件',
  },
  {
    id: 'duo',
    title: '双将国战',
    subtitle: '主副双将 · 珠联璧合',
    badge: '双技',
    rules: '自选主将 + 副将，双技能同时生效；同势力触发「珠联璧合」（+1 初始热度、多摸 1 起手牌）',
  },
  {
    id: 'blitz',
    title: '热搜风暴',
    subtitle: '高能快打 · 每轮热搜',
    badge: '极速',
    rules: '初始口碑 3 · 起手 5 牌 · 每回合摸 3 · 热度满 4 换传说 · 每轮必刷全网热搜事件',
  },
];

export const WORLD_EVENTS: WorldEventDef[] = [
  {
    id: '315_night',
    title: '315 消费维权夜',
    tag: '攻防博弈',
    summary: '所有攻击伤害 +1；成功挡住攻击则防御者摸 1 牌',
    detail: '本轮全员攻击伤害 +1，但凡打出防御牌或护甲成功闪避攻击时，防御者立刻摸 1 张牌反打。',
    accent: 'crimson',
  },
  {
    id: 'double_11',
    title: '双十一剁手狂欢',
    tag: '海量资源',
    summary: '本轮基础摸牌 +1，手牌上限 +1',
    detail: '本轮全员摸牌阶段额外多摸 1 张牌，弃牌阶段手牌上限 +1，尽情蓄爆打连携。',
    accent: 'gold',
  },
  {
    id: 'traffic_cap',
    title: '全网限流降热',
    tag: '枪打出头鸟',
    summary: '打锦囊额外 +1 热度；打热度最高者伤害 +1',
    detail: '本轮每名角色首次打出锦囊时额外 +1 热度；攻击当前热度最高（且 >0）的对手时伤害 +1。',
    accent: 'azure',
  },
  {
    id: 'layoff_winter',
    title: '资本寒冬裁员潮',
    tag: '双杀快攻',
    summary: '每回合可出攻击次数 +1，手牌上限 -1',
    detail: '本轮全员基础出攻击次数 +1（默认可双杀），但手牌上限 -1，逼迫大家倾泻火力。',
    accent: 'crimson',
  },
  {
    id: 'melon_drop',
    title: '明星塌房大瓜',
    tag: '抢先吃瓜',
    summary: '本轮首位造成伤害者立刻摸 2 牌并 +1 热度',
    detail: '谁能抢先打响本轮第一枪造成伤害，立刻吃瓜获益：摸 2 张牌且热度 +1（每轮仅触发 1 次）。',
    accent: 'gold',
  },
  {
    id: 'lie_flat',
    title: '佛系躺平周末',
    tag: '回血蓄势',
    summary: '回复牌多回 1 口碑（满血摸 1）；满口碑结束 +1 热度',
    detail: '本轮使用回复牌额外多回 1 点口碑（若已满则改摸 1 张牌）；回合结束时满口碑者热度 +1。',
    accent: 'jade',
  },
];

export const WORLD_EVENT_MAP: Record<WorldEventId, WorldEventDef> = Object.fromEntries(
  WORLD_EVENTS.map((e) => [e.id, e])
) as Record<WorldEventId, WorldEventDef>;

export function getWorldEventDef(id?: WorldEventId): WorldEventDef | undefined {
  return id ? WORLD_EVENT_MAP[id] : undefined;
}

export function pickNextWorldEvent(
  randVal: number,
  previous?: WorldEventId
): WorldEventId {
  const pool = previous
    ? WORLD_EVENTS.filter((e) => e.id !== previous)
    : WORLD_EVENTS;
  const idx = Math.floor(Math.abs(randVal) * pool.length) % pool.length;
  return pool[idx].id;
}
