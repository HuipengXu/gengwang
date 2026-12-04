import {
  baseCardCost,
  DECK_CARDS,
  formatRank,
  getCardDef,
  getHeroDef,
  HEROES,
  isDiscardTrick,
  LEGEND_CARDS,
  needsTarget,
} from './cards';
import { getWorldEventDef, pickNextWorldEvent } from './events';
import type {
  AttackPreview,
  CardInstance,
  Difficulty,
  FxEvent,
  GameAction,
  GameMode,
  GameState,
  LogEntry,
  PlayerState,
  StackEntry,
  WindowCardView,
} from './types';

function nextRand(rng: number): { rng: number; value: number } {
  let x = rng | 0;
  if (x === 0) x = 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  const u = x >>> 0;
  return { rng: u, value: u / 4294967296 };
}

function randFloat(state: GameState): number {
  const res = nextRand(state.rng);
  state.rng = res.rng;
  return res.value;
}

function shuffle<T>(state: GameState, arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(randFloat(state) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

export function draftHeroChoices(seed: number): string[] {
  const ids = HEROES.map((h) => h.id);
  let r = seed || 1;
  for (let i = ids.length - 1; i > 0; i--) {
    const step = nextRand(r);
    r = step.rng;
    const j = Math.floor(step.value * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  return ids.slice(0, 3);
}

function createCard(state: GameState, defId: string, suit = '', rank = 0): CardInstance {
  state.uidSeq += 1;
  return { uid: `${defId}-${state.uidSeq}`, defId, suit, rank };
}

function createStack(kind: StackEntry['kind'], partial: Partial<StackEntry> = {}): StackEntry {
  return {
    kind,
    sourceId: '',
    targetId: '',
    amount: 0,
    defId: '',
    got: 0,
    index: 0,
    consecutive: 0,
    responders: [],
    targets: [],
    stage: '',
    copied: false,
    redirected: false,
    gave: 0,
    ...partial,
  };
}

export function currentPlayer(state: GameState): PlayerState {
  return state.players[state.current];
}

export function getPlayer(state: GameState, id: string): PlayerState {
  const p = state.players.find((pl) => pl.id === id);
  if (!p) throw new Error(`找不到玩家 ${id}`);
  return p;
}

export function activeActorId(state: GameState): string {
  return state.window?.actorId ?? currentPlayer(state).id;
}

export function alivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => p.alive);
}

export function aliveOthers(state: GameState, id: string): PlayerState[] {
  return alivePlayers(state).filter((p) => p.id !== id);
}

export function hasHero(player: PlayerState, heroId: string): boolean {
  return player.characterId === heroId || player.secondaryCharacterId === heroId;
}

export function hasEquip(player: PlayerState, defId: string): boolean {
  return player.equips.some((c) => c.defId === defId);
}

export function countEquip(player: PlayerState, defId: string): number {
  return player.equips.filter((c) => c.defId === defId).length;
}

export function handLimit(player: PlayerState, state?: GameState): number {
  const eventMod =
    state?.worldEvent === 'double_11'
      ? 1
      : state?.worldEvent === 'layoff_winter'
        ? -1
        : 0;
  return Math.max(
    0,
    player.koubei +
      (hasHero(player, 'moutai') ? 1 : 0) +
      countEquip(player, '42') * 2 +
      countEquip(player, '75') -
      countEquip(player, '38') -
      (player.tight ? 1 : 0) +
      eventMod
  );
}

export function discardNeeded(player: PlayerState, state?: GameState): number {
  return Math.max(0, player.hand.length - handLimit(player, state));
}

export function getCardPlayCost(player: PlayerState, defId: string): number {
  const def = getCardDef(defId);
  const shakyExtra = hasMark(player, 'shaky') && def.category === 'attack' ? 1 : 0;
  const surchargeExtra = player.surcharge && (def.category === 'trick' || def.category === 'delayed') ? 1 : 0;
  return baseCardCost(defId) + surchargeExtra + shakyExtra;
}

function addLog(state: GameState, text: string, kind: LogEntry['kind'] = 'system'): void {
  state.logSeq += 1;
  state.log.push({ id: state.logSeq, round: Math.max(1, state.round), text, kind });
  if (state.log.length > 200) state.log.shift();
}

function emitFx(state: GameState, event: Omit<FxEvent, 'n'>): void {
  const n = (state.fx[state.fx.length - 1]?.n ?? 0) + 1;
  state.fx.push({ n, ...event });
  if (state.fx.length > 80) state.fx.shift();
}

function pushPlayedShowcase(
  state: GameState,
  card: CardInstance,
  actorId: string,
  targetId?: string
): void {
  const n = (state.recentPlayed[state.recentPlayed.length - 1]?.n ?? 0) + 1;
  state.recentPlayed.push({
    uid: card.uid,
    defId: card.defId,
    suit: card.suit,
    rank: card.rank,
    actorId,
    targetId,
    n,
  });
  if (state.recentPlayed.length > 6) state.recentPlayed.shift();
}

function addMoment(state: GameState, kind: GameState['moments'][number]['kind'], text: string): void {
  state.moments.push({ kind, text });
}

function toWindowCards(cards: CardInstance[], ownerId: string): WindowCardView[] {
  return cards.map((c) => ({ uid: c.uid, defId: c.defId, suit: c.suit, rank: c.rank, ownerId }));
}

function ensureDeck(state: GameState): void {
  if (!state.deck.length && state.discard.length) {
    state.deck = state.discard;
    state.discard = [];
    shuffle(state, state.deck);
    addLog(state, '弃牌堆重洗，归入牌库。', 'system');
  }
}

function drawCards(state: GameState, player: PlayerState, count: number, silent = false): CardInstance[] {
  const drawn: CardInstance[] = [];
  if (!player.alive || count <= 0) return drawn;
  for (let i = 0; i < count; i++) {
    ensureDeck(state);
    const card = state.deck.pop();
    if (!card) break;
    player.hand.push(card);
    drawn.push(card);
  }
  if (!silent && drawn.length) {
    addLog(state, `${player.name} 摸了 ${drawn.length} 张牌。`);
  }
  return drawn;
}

function popDeck(state: GameState): CardInstance | undefined {
  ensureDeck(state);
  return state.deck.pop();
}

function sendToDiscard(state: GameState, card?: CardInstance): void {
  if (card) state.discard.push(card);
}

function removeFromHand(player: PlayerState, uid: string): CardInstance | undefined {
  const idx = player.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return undefined;
  return player.hand.splice(idx, 1)[0];
}

function minAliveKoubei(state: GameState): number {
  const alive = alivePlayers(state);
  return alive.length ? Math.min(...alive.map((p) => p.koubei)) : 0;
}

function addMark(player: PlayerState, mark: string): void {
  if (!player.marks.includes(mark)) player.marks.push(mark);
}

function hasMark(player: PlayerState, mark: string): boolean {
  return player.marks.includes(mark);
}

function gainHeat(state: GameState, player: PlayerState, amount: number, reason: string): void {
  const cap = state.heatMax || 6;
  const actual = Math.min(2 - player.heatGained, cap - player.heat, amount);
  if (actual <= 0) return;
  player.heat += actual;
  player.heatGained += actual;
  addLog(state, `${player.name} 热度 +${actual}（${reason}），当前 ${player.heat}/${cap}。`, 'skill');
}

function triggerSkillFx(
  state: GameState,
  player: PlayerState,
  skillName?: string,
  heroId?: string
): void {
  const resolvedHeroId = heroId ?? player.characterId;
  const hero = getHeroDef(resolvedHeroId);
  emitFx(state, {
    type: 'skill',
    sourceId: player.id,
    targetId: player.id,
    defId: '',
    amount: 0,
    label: skillName ?? hero.skillName,
    quote: hero.flavor,
    characterId: resolvedHeroId,
  });
}

function triggerCombo(state: GameState, player: PlayerState, comboKey: string, comboLabel: string): void {
  if (hasMark(player, `done:${comboKey}`)) return;
  addMark(player, `done:${comboKey}`);
  addLog(state, `${player.name} 触发连携「${comboLabel}」：额外摸 1 张牌！`, 'combo');
  addMoment(state, 'combo', `${player.name} 触发连携「${comboLabel}」`);
  emitFx(state, {
    type: 'combo',
    sourceId: player.id,
    targetId: player.id,
    defId: '',
    amount: 1,
    label: `连携·${comboLabel}`,
    characterId: player.characterId,
  });
  drawCards(state, player, 1);
}

function triggerBydSkill(state: GameState, actor: PlayerState, reason: string): void {
  if (!actor.alive || !hasHero(actor, 'byd') || actor.used.byd) return;
  actor.used.byd = true;
  actor.attacksLeft += 1;
  triggerSkillFx(state, actor, '掀桌卷王', 'byd');
  addMoment(state, 'skill', `${actor.name} 发动「掀桌卷王」`);
  addLog(state, `${actor.name} 发动「掀桌卷王」（${reason}）：摸 1 张牌且本回合攻击次数 +1！`, 'skill');
  drawCards(state, actor, 1);
}

function triggerStarbucksSkill(state: GameState, source: PlayerState | undefined, reason: string): void {
  if (!source || !source.alive || !hasHero(source, 'starbucks') || source.used.starbucks) return;
  source.used.starbucks = true;
  source.attackBonus += 1;
  triggerSkillFx(state, source, '中杯是大杯', 'starbucks');
  addMoment(state, 'skill', `${source.name} 发动「中杯是大杯」`);
  addLog(state, `${source.name} 发动「中杯是大杯」（${reason}）：摸 1 张牌且下次攻击伤害 +1！`, 'skill');
  drawCards(state, source, 1);
}

function checkNeteaseEmptyHand(state: GameState): void {
  for (const p of state.players) {
    if (p.alive && hasHero(p, 'netease') && !p.used.netease && p.hand.length === 0) {
      p.used.netease = true;
      triggerSkillFx(state, p, '深夜网抑', 'netease');
      addMoment(state, 'skill', `${p.name} 发动「深夜网抑」`);
      addLog(state, `${p.name} 空城触发「深夜网抑」：立刻摸 2 张牌！`, 'skill');
      drawCards(state, p, 2);
      if (p.koubei <= 2) {
        gainHeat(state, p, 1, '深夜网抑');
      }
    }
  }
}

function giveHandCard(
  state: GameState,
  _from: PlayerState,
  to: PlayerState,
  card: CardInstance
): void {
  to.hand.push(card);
  const cur = currentPlayer(state);
  if (to.id === cur.id && hasHero(to, 'pdd') && !to.used.pdd) {
    to.used.pdd = true;
    addLog(state, `${to.name} 发动「帮我砍一刀」：额外摸 1 张牌！`, 'skill');
    addMoment(state, 'skill', `${to.name} 发动「帮我砍一刀」`);
    triggerSkillFx(state, to, '帮我砍一刀', 'pdd');
    drawCards(state, to, 1);
  }
}

function turnOrderFrom(state: GameState, startId: string): string[] {
  const alive = alivePlayers(state);
  const idx = Math.max(0, alive.findIndex((p) => p.id === startId));
  return alive.map((_, offset) => alive[(idx + offset) % alive.length].id);
}

function checkGameOver(state: GameState): void {
  if (state.over) return;
  const alive = alivePlayers(state);
  if (alive.length <= 1) {
    const winner = alive[0];
    state.over = true;
    state.phase = 'over';
    state.window = undefined;
    state.stack = [];
    state.winnerId = winner?.id;
    state.winReason = winner ? `${winner.name} 笑到最后，加冕梗王！` : '全场同归于尽';
    addMoment(state, 'win', state.winReason);
    addLog(state, state.winReason, 'legend');
  }
}

function eliminatePlayer(state: GameState, targetId: string): void {
  const target = getPlayer(state, targetId);
  if (!target.alive) return;
  target.alive = false;
  target.koubei = 0;
  while (target.hand.length) sendToDiscard(state, target.hand.pop());
  while (target.equips.length) sendToDiscard(state, target.equips.pop());
  while (target.delayed.length) sendToDiscard(state, target.delayed.pop()?.card);
  addLog(state, `${target.name} 口碑崩塌，黯然退场！`, 'damage');
  emitFx(state, {
    type: 'out',
    sourceId: '',
    targetId: target.id,
    defId: '',
    amount: 0,
    label: '退场',
    characterId: target.characterId,
  });
  addMoment(state, 'kill', `${target.name} 口碑归零退场`);
  checkGameOver(state);
}

function checkMelonDropEvent(state: GameState, source?: PlayerState): void {
  if (state.worldEvent !== 'melon_drop' || state.worldEventUsed || !source || !source.alive) return;
  state.worldEventUsed = true;
  addLog(state, `【热搜·明星塌房大瓜】${source.name} 抢先吃瓜：立刻摸 2 张牌并 +1 热度！`, 'combo');
  addMoment(state, 'combo', `${source.name} 抢先吃瓜摸 2 牌`);
  drawCards(state, source, 2);
  gainHeat(state, source, 1, '明星塌房大瓜');
}

function onDamageTaken(state: GameState, victim: PlayerState, sourceId: string, actual: number): void {
  if (!victim.alive || victim.koubei <= 0 || actual <= 0) return;
  const source = state.players.find((p) => p.id === sourceId);

  // 百度【竞价排名】：受伤害时顺走来源 1 张随机手牌（三国杀·反馈）
  if (hasHero(victim, 'baidu') && !victim.used.baidu && source && source.id !== victim.id) {
    victim.used.baidu = true;
    triggerSkillFx(state, victim, '竞价排名', 'baidu');
    addMoment(state, 'skill', `${victim.name} 发动「竞价排名」`);
    if (source.alive && source.hand.length > 0) {
      const idx = Math.floor(randFloat(state) * source.hand.length);
      const [stolen] = source.hand.splice(idx, 1);
      if (stolen) {
        victim.hand.push(stolen);
        addLog(
          state,
          `${victim.name} 发动「竞价排名」，从 ${source.name} 顺走「${getCardDef(stolen.defId).name}」！`,
          'skill'
        );
      }
    } else {
      drawCards(state, victim, 1);
      addLog(state, `${victim.name} 发动「竞价排名」，对方空城改为摸 1 张牌！`, 'skill');
    }
  }

  // 蜜雪【隔夜柠檬】：受伤卖血补牌
  if (hasHero(victim, 'mixue') && !victim.used.mixue) {
    victim.used.mixue = true;
    triggerSkillFx(state, victim, '隔夜柠檬', 'mixue');
    addMoment(state, 'skill', `${victim.name} 发动「隔夜柠檬」`);
    if (victim.hand.length >= 4) {
      drawCards(state, victim, 1);
      gainHeat(state, victim, 1, '隔夜柠檬');
      addLog(state, `${victim.name} 发动「隔夜柠檬」：摸 1 张并 +1 热度！`, 'skill');
    } else {
      drawCards(state, victim, 2);
      addLog(state, `${victim.name} 发动「隔夜柠檬」：卖血摸 2 张牌！`, 'skill');
    }
  }
}

function onCardsDiscarded(state: GameState, player: PlayerState, count: number): void {
  if (count <= 0 || !player.alive) return;
  // 阿里【向社会输送】：每轮首次弃牌阶段弃牌或被对手迫弃后，摸 1 张并 +1 热度
  if (hasHero(player, 'alibaba') && !player.used.alibaba) {
    player.used.alibaba = true;
    triggerSkillFx(state, player, '向社会输送', 'alibaba');
    addMoment(state, 'skill', `${player.name} 发动「向社会输送」`);
    drawCards(state, player, 1);
    gainHeat(state, player, 1, '向社会输送');
    addLog(state, `${player.name} 发动「向社会输送」：变废为宝摸 1 张并 +1 热度！`, 'skill');
  }
}

function dismantleOneEquip(state: GameState, target: PlayerState): CardInstance | undefined {
  if (!target.equips.length) return undefined;
  // Prioritize dismantling high-impact armor / sofa / crossbow / family bucket
  const priority = ['61', '60', '42', '41', '38', '39', '43', '40'];
  let idx = -1;
  for (const id of priority) {
    idx = target.equips.findIndex((e) => e.defId === id);
    if (idx >= 0) break;
  }
  if (idx < 0) idx = 0;
  const [removed] = target.equips.splice(idx, 1);
  if (removed) sendToDiscard(state, removed);
  return removed;
}

function dealDirectDamage(state: GameState, target: PlayerState, amount: number, sourceId: string): void {
  if (!target.alive || amount <= 0) return;
  const before = target.koubei;
  target.koubei = Math.max(0, target.koubei - amount);
  const actual = before - target.koubei;
  const src = state.players.find((p) => p.id === sourceId);
  if (src) src.damageDealt += actual;
  if (actual > 0 && src && src.id !== target.id) {
    checkMelonDropEvent(state, src);
  }
  addLog(state, `${target.name} 掉了 ${actual} 点口碑，剩余 ${target.koubei}。`, 'damage');
  emitFx(state, {
    type: 'damage',
    sourceId,
    targetId: target.id,
    defId: '',
    amount: actual,
  });
  if (target.koubei <= 0) {
    state.stack.push(
      createStack('rescue', {
        targetId: target.id,
        sourceId,
        responders: turnOrderFrom(state, currentPlayer(state).id),
      })
    );
  } else {
    onDamageTaken(state, target, sourceId, actual);
  }
}

function healKoubei(
  state: GameState,
  target: PlayerState,
  amount: number,
  fromHealCard: boolean
): number {
  if (!target.alive || amount <= 0) return 0;
  const lieFlatBonus = fromHealCard && state.worldEvent === 'lie_flat' ? 1 : 0;
  const effectiveAmount = amount + lieFlatBonus;
  const before = target.koubei;
  target.koubei = Math.min(target.maxKoubei, target.koubei + effectiveAmount);
  const gained = target.koubei - before;
  if (gained > 0) {
    addLog(state, `${target.name} 回复了 ${gained} 点口碑（当前 ${target.koubei}）。`, 'heal');
    emitFx(state, {
      type: 'heal',
      sourceId: target.id,
      targetId: target.id,
      defId: '',
      amount: gained,
    });
    if (fromHealCard && hasHero(target, 'luckin') && !target.used.luckin) {
      target.used.luckin = true;
      addLog(state, `${target.name} 发动「9块9」：额外摸 1 张牌！`, 'skill');
      addMoment(state, 'skill', `${target.name} 发动「9块9」`);
      triggerSkillFx(state, target, '9块9', 'luckin');
      drawCards(state, target, 1);
    }
  }
  if (lieFlatBonus > 0 && before + effectiveAmount > target.maxKoubei) {
    addLog(state, `【热搜·佛系躺平】溢出回复化作灵感：${target.name} 额外摸 1 张牌！`, 'skill');
    drawCards(state, target, 1);
  }
  return gained;
}

function checkJdSkill(state: GameState, source: PlayerState, beneficiary: PlayerState): void {
  if (source.alive && source.id !== beneficiary.id && hasHero(source, 'jd') && !source.used.jd) {
    source.used.jd = true;
    addLog(state, `${source.name} 发动「兄弟，有你」：额外摸 1 张牌！`, 'skill');
    addMoment(state, 'skill', `${source.name} 发动「兄弟，有你」`);
    triggerSkillFx(state, source, '兄弟，有你', 'jd');
    drawCards(state, source, 1);
  }
}

function onTrickResolved(
  state: GameState,
  actor: PlayerState,
  defId: string,
  copied: boolean,
  target?: PlayerState
): void {
  if (copied) return;
  const def = getCardDef(defId);
  if (!['reaction', 'equip', 'legend', 'delayed'].includes(def.category) && !actor.used.trickHeat) {
    actor.used.trickHeat = true;
    gainHeat(state, actor, 1, '打出锦囊');
    if (state.worldEvent === 'traffic_cap') {
      gainHeat(state, actor, 1, '全网限流降热');
    }
  }
  if (def.category === 'trick' || def.category === 'delayed') {
    state.lastTrick = defId;
    if (hasEquip(actor, '40') && !actor.used.wisdom) {
      actor.used.wisdom = true;
      const top2 = [popDeck(state), popDeck(state)].filter((c): c is CardInstance => Boolean(c));
      if (top2.length >= 2) {
        state.stack.push(createStack('wisdom', { sourceId: actor.id, cards: top2 }));
      } else {
        for (const c of top2.reverse()) state.deck.push(c);
      }
    }
    // 字节【信息茧房】：对口碑不低于自己的对手成功打出锦囊/延时牌，摸 1 张且令其下回合上限 -1
    if (
      actor.alive &&
      hasHero(actor, 'bytedance') &&
      !actor.used.bytedance &&
      target &&
      target.alive &&
      target.id !== actor.id &&
      target.koubei >= actor.koubei
    ) {
      actor.used.bytedance = true;
      target.tight = true;
      triggerSkillFx(state, actor, '信息茧房', 'bytedance');
      addMoment(state, 'skill', `${actor.name} 发动「信息茧房」`);
      addLog(
        state,
        `${actor.name} 发动「信息茧房」：摸 1 张牌，并令 ${target.name} 下回合手牌上限 -1！`,
        'skill'
      );
      drawCards(state, actor, 1);
    }
  }
  if (isDiscardTrick(defId) && hasHero(actor, 'tencent') && !actor.used.tencent) {
    actor.used.tencent = true;
    addLog(state, `${actor.name} 发动「氪金变强」：额外摸 1 张牌！`, 'skill');
    addMoment(state, 'skill', `${actor.name} 发动「氪金变强」`);
    triggerSkillFx(state, actor, '氪金变强', 'tencent');
    drawCards(state, actor, 1);
  }
  if (defId === '21') addMark(actor, 'late');
  if (defId === '23') addMark(actor, 'kfc');
  if (defId === '20' && hasMark(actor, 'kfc')) triggerCombo(state, actor, 'v50', 'V我50，帮我砍一刀');
  if (defId === '29') addMark(actor, 'choice');
  if (defId === '35' && hasMark(actor, 'late')) triggerCombo(state, actor, 'chase', '总有机会 / 追不上');
  if (defId === '37' && hasMark(actor, 'choice')) triggerCombo(state, actor, 'ult', '二选一·终极');
  if (defId === '54') addMark(actor, 'expose');
  if (defId === '55' && hasMark(actor, 'expose')) triggerCombo(state, actor, 'pr', '公关危机');
  if (defId === '56') {
    addMark(actor, 'live');
    if (hasMark(actor, 'wanjian')) triggerCombo(state, actor, 'aoe2', '南北双杀');
  }
  if (defId === '70') {
    addMark(actor, 'wanjian');
    if (hasMark(actor, 'live')) triggerCombo(state, actor, 'aoe2', '南北双杀');
  }
  if (defId === '57' && hasMark(actor, 'live')) triggerCombo(state, actor, 'anchor', '主播大乱斗');
  if (defId === '59') {
    addMark(actor, 'pie');
    if (hasMark(actor, 'tiaoxiu')) triggerCombo(state, actor, 'delay2', '双延时折磨');
  }
  if (defId === '73') {
    addMark(actor, 'tiaoxiu');
    if (hasMark(actor, 'pie')) triggerCombo(state, actor, 'delay2', '双延时折磨');
  }
  if (defId === '24') {
    addMark(actor, 'pay');
    if (actor.attackBonus < 1) actor.attackBonus = 1;
  }
}

function getDefenseCards(player: PlayerState, allowBasic = false): CardInstance[] {
  return player.hand.filter((c) => {
    const def = getCardDef(c.defId);
    return def.category === 'defense' && (!def.basic || allowBasic);
  });
}

function getTrickReactionOptions(
  state: GameState,
  target: PlayerState,
  sourceId: string,
  singleTarget: boolean,
  alreadyRedirected: boolean
) {
  const cards = target.hand.filter((c) => {
    if (c.defId === '32' || c.defId === '52' || c.defId === '68') return true;
    if (c.defId === '33' && !alreadyRedirected) {
      return aliveOthers(state, sourceId).some((p) => p.id !== target.id);
    }
    if (c.defId === '34') return target.hand.length >= 2;
    return false;
  });
  const apple = singleTarget && hasHero(target, 'apple') && !target.used.apple && target.hand.length >= 1;
  const cloth = singleTarget && hasEquip(target, '39') && !target.used.cloth && target.hand.length >= 1;
  return { cards, apple, cloth };
}

function resolveAttackStack(state: GameState, entry: StackEntry): void {
  const target = getPlayer(state, entry.targetId);
  const source = getPlayer(state, entry.sourceId);
  if (!target.alive) {
    state.stack.pop();
    return;
  }
  if (entry.stage !== 'hit' && !entry.stage) {
    // 鸿星尔克·野性护甲（八卦阵）：每轮 1 次红牌自动闪避（雷军·连夜说服高管可无视）
    if (hasEquip(target, '61') && !target.used.erkeArmor && !hasEquip(source, '74')) {
      target.used.erkeArmor = true;
      const judge = popDeck(state);
      sendToDiscard(state, judge);
      const isRed = Boolean(judge && (judge.suit === '♥' || judge.suit === '♦'));
      if (isRed && judge) {
        addLog(
          state,
          `${target.name}「鸿星尔克·野性护甲」判定翻出 ${judge.suit}${formatRank(judge.rank)}（红牌），野性闪避成功！`,
          'skill'
        );
        emitFx(state, {
          type: 'block',
          sourceId: target.id,
          targetId: target.id,
          defId: '61',
          amount: 0,
          label: '野性护甲',
        });
        if (source.alive && hasEquip(source, '41') && !source.used.knife) {
          source.used.knife = true;
          source.attacksLeft += 1;
          addLog(state, `${source.name} 的「刀法精准」触发：本回合可再出 1 张攻击！`, 'skill');
        }
        if (hasHero(target, 's360') && !target.used.s360) {
          target.used.s360 = true;
          triggerSkillFx(state, target, '高危预警', 's360');
          drawCards(state, target, 1);
        }
        if (state.worldEvent === '315_night' && target.alive) {
          addLog(state, `【热搜·315维权夜】${target.name} 成功闪避攻击，反手摸 1 张牌！`, 'skill');
          drawCards(state, target, 1);
        }
        triggerStarbucksSkill(state, source, '攻击被野性护甲闪避');
        state.stack.pop();
        return;
      } else {
        addLog(
          state,
          `${target.name}「野性护甲」判定翻出 ${judge ? `${judge.suit}${formatRank(judge.rank)}` : '空'}（黑牌），未触发自动闪避。`
        );
      }
    } else if (hasEquip(target, '61') && hasEquip(source, '74')) {
      addLog(state, `${source.name} 的「连夜说服高管」无视了 ${target.name} 的野性护甲！`, 'skill');
    }

    const isBasic = Boolean(entry.defId && getCardDef(entry.defId).basic && !source.noBasicDefenseTurn);
    const defs = getDefenseCards(target, isBasic);
    if (!defs.length) {
      entry.stage = 'hit';
    } else {
      entry.stage = 'ask';
      state.window = {
        kind: 'respond',
        actorId: target.id,
        prompt: isBasic
          ? `${target.name} 遭到「开喷」，可出「已读不回」或防御牌抵挡`
          : `${target.name} 遭到品牌攻击「${getCardDef(entry.defId).name}」，可出品牌防御牌抵挡`,
        allowPass: true,
        cards: toWindowCards(defs, target.id),
        playerIds: [],
        tag: 'defense',
        yesLabel: isBasic ? '出牌抵挡' : '打出防御',
        noLabel: '硬扛',
      };
      return;
    }
  }
  if (entry.stage === 'ask') return;

  let dmg = entry.amount;
  state.stack.pop();

  // 美团【大数据杀熟】：攻击命中手牌严格多于自己的对手时伤害 +1
  if (
    dmg > 0 &&
    target.alive &&
    source.alive &&
    hasHero(source, 'meituan') &&
    !source.used.meituan &&
    target.hand.length > source.hand.length
  ) {
    source.used.meituan = true;
    dmg += 1;
    triggerSkillFx(state, source, '大数据杀熟', 'meituan');
    addMoment(state, 'skill', `${source.name} 发动「大数据杀熟」`);
    addLog(state, `${source.name} 发动「大数据杀熟」：目标手牌更多，本次伤害 +1！`, 'skill');
  }

  if (dmg > 0 && target.alive) {
    const before = target.koubei;
    target.koubei = Math.max(0, target.koubei - dmg);
    const actual = before - target.koubei;
    addLog(state, `${target.name} 受到 ${actual} 点伤害，口碑降至 ${target.koubei}！`, 'damage');

    if (actual > 0) {
      source.damageDealt += actual;
      if (source.id !== target.id) {
        checkMelonDropEvent(state, source);
      }
      if (entry.defId) state.cardFame[entry.defId] = (state.cardFame[entry.defId] ?? 0) + actual;
      emitFx(state, {
        type: 'damage',
        sourceId: source.id,
        targetId: target.id,
        defId: entry.defId,
        amount: actual,
      });

      if (entry.defId === '09' && target.koubei > 0) {
        addLog(state, `${source.name} 问了句 Are You OK，对方仍在场，摸 1 张牌。`);
        drawCards(state, source, 1);
      }
      if (entry.defId === '10') {
        gainHeat(state, source, 1, '一千万以内最好的');
      }
      if (entry.defId === '65' && source.alive) {
        const judge = popDeck(state);
        sendToDiscard(state, judge);
        const isRed = Boolean(judge && (judge.suit === '♥' || judge.suit === '♦'));
        if (isRed) {
          addLog(state, `「盲盒隐藏款」开出红牌 ${judge?.suit}${formatRank(judge?.rank ?? 0)}：抽中隐藏！${source.name} 摸 2 张牌！`, 'combo');
          drawCards(state, source, 2);
        } else {
          addLog(state, `「盲盒隐藏款」开出黑牌 ${judge ? `${judge.suit}${formatRank(judge.rank)}` : '空'}：端盒踩雷！${target.name} 须弃 1 张手牌！`, 'damage');
          if (target.alive && target.hand.length > 0 && target.koubei > 0) {
            state.stack.push(createStack('discard1', { sourceId: target.id, stage: 'blindbox' }));
          }
        }
      }
      if (entry.defId === '66' && target.heat > 0) {
        target.heat = Math.max(0, target.heat - 1);
        addLog(state, `「科目三社死」社死现场：${target.name} 热度 -1（当前 ${target.heat}/${state.heatMax}）！`, 'combo');
      }

      if (source.alive && currentPlayer(state).id === source.id) {
        if (!source.used.attackHeat) {
          source.used.attackHeat = true;
          gainHeat(state, source, 1, '攻击命中');
        }
        if (hasEquip(source, '74') && !source.used.leijunSword) {
          source.used.leijunSword = true;
          gainHeat(state, source, 1, '连夜说服高管');
        }
        if (hasHero(source, 'huawei') && !source.used.huawei) {
          source.used.huawei = true;
          gainHeat(state, source, 1, '哇声一片');
          addMoment(state, 'skill', `${source.name} 发动「哇声一片」`);
          triggerSkillFx(state, source, '哇声一片', 'huawei');
        }
        if (hasHero(source, 'xiaomi') && !source.used.xiaomi) {
          source.used.xiaomi = true;
          const cnt = source.koubei <= minAliveKoubei(state) ? 2 : 1;
          addLog(state, `${source.name} 发动「不服就干」：摸 ${cnt} 张牌！`, 'skill');
          addMoment(state, 'skill', `${source.name} 发动「不服就干」`);
          triggerSkillFx(state, source, '不服就干', 'xiaomi');
          drawCards(state, source, cnt);
        }
        if (
          hasHero(source, 'nvidia') &&
          !source.used.nvidia &&
          (before >= target.maxKoubei || target.hand.length >= 3)
        ) {
          source.used.nvidia = true;
          target.tight = true;
          triggerSkillFx(state, source, '老黄刀法', 'nvidia');
          addMoment(state, 'skill', `${source.name} 发动「老黄刀法」`);
          addLog(state, `${source.name} 发动「老黄刀法」：精准阉割，摸 1 张牌且令 ${target.name} 下回合手牌上限 -1！`, 'skill');
          drawCards(state, source, 1);
        }
        if (hasMark(source, 'pay')) {
          gainHeat(state, source, 1, '不充钱，怎么变强');
        }
      }
    }

    if (target.koubei <= 0) {
      state.stack.push(
        createStack('rescue', {
          targetId: target.id,
          sourceId: source.id,
          responders: turnOrderFrom(state, currentPlayer(state).id),
        })
      );
    } else {
      onDamageTaken(state, target, source.id, actual);
      if (entry.defId === '11' && target.hand.length > 0) {
        state.stack.push(createStack('choice', { sourceId: source.id, targetId: target.id, defId: '11' }));
        state.window = {
          kind: 'confirm',
          actorId: target.id,
          prompt: `${target.name} 被划清界限：弃 1 张手牌，或交给 ${source.name} 1 张`,
          allowPass: false,
          cards: [],
          playerIds: [],
          tag: 'unbrother',
          yesLabel: '弃 1 张',
          noLabel: '交给对方',
        };
      }
    }
  }
}

function resolveYaoyaoStack(state: GameState, entry: StackEntry): void {
  if (entry.got >= 2 || entry.index >= entry.responders.length) {
    state.stack.pop();
    const source = getPlayer(state, entry.sourceId);
    if (entry.got >= 2) {
      addLog(state, `两张防御牌合力拦住了「华为·遥遥领先」！`, 'legend');
      addMoment(state, 'legendary', `${source.name} 的「遥遥领先」被拦住`);
    } else {
      state.over = true;
      state.phase = 'over';
      state.window = undefined;
      state.stack = [];
      state.winnerId = source.id;
      state.winReason = `${source.name} 发动传说「华为·遥遥领先」，直接一举夺魁！`;
      addMoment(state, 'win', state.winReason);
      addLog(state, state.winReason, 'legend');
    }
    return;
  }

  const responder = getPlayer(state, entry.responders[entry.index]);
  const defs = responder.alive ? getDefenseCards(responder, false) : [];
  if (!responder.alive || !defs.length) {
    entry.index += 1;
    return;
  }

  state.window = {
    kind: 'respond',
    actorId: responder.id,
    prompt: `「遥遥领先」即将直接获胜！已阻拦 ${entry.got}/2，${responder.name} 可打出品牌防御牌拦截`,
    allowPass: true,
    cards: toWindowCards(defs, responder.id),
    playerIds: [],
    tag: 'yaoyao',
    yesLabel: '拦截',
    noLabel: '放弃',
  };
}

function resolveNvidiaStack(state: GameState, entry: StackEntry): void {
  if (entry.index >= entry.targets.length) {
    state.stack.pop();
    return;
  }
  const target = getPlayer(state, entry.targets[entry.index]);
  if (!target.alive) {
    entry.index += 1;
    return;
  }
  if (!entry.stage) {
    const defs = getDefenseCards(target, false);
    if (defs.length) {
      entry.stage = 'ask';
      state.window = {
        kind: 'respond',
        actorId: target.id,
        prompt: `${target.name} 可打出 1 张品牌防御牌，挡住「${getCardDef(entry.defId || '47').name}」`,
        allowPass: true,
        cards: toWindowCards(defs, target.id),
        playerIds: [],
        tag: 'nvidia',
        yesLabel: '挡住',
        noLabel: '硬扛',
      };
      return;
    }
    entry.stage = 'hit';
  }
  if (entry.stage !== 'ask') {
    entry.index += 1;
    entry.stage = '';
    dealDirectDamage(state, target, 1, entry.sourceId);
  }
}

function resolveCentStack(state: GameState, entry: StackEntry): void {
  if (entry.stage === 'wait') return;
  if (entry.index >= entry.targets.length) {
    state.stack.pop();
    const src = state.players.find((p) => p.id === entry.sourceId && p.alive);
    if (src) drawCards(state, src, 1);
    addLog(state, '「就差0.01元」结算完毕，发动者再摸 1 张牌。', 'legend');
    return;
  }
  const target = getPlayer(state, entry.targets[entry.index]);
  if (!target.alive) {
    entry.index += 1;
    return;
  }
  if (!target.hand.length) {
    addLog(state, `${target.name} 没有手牌可交，掉 1 点口碑。`, 'damage');
    entry.index += 1;
    dealDirectDamage(state, target, 1, entry.sourceId);
    return;
  }
  entry.stage = 'wait';
  state.window = {
    kind: 'confirm',
    actorId: target.id,
    prompt: `${target.name} 面临「就差0.01元」：交给 ${getPlayer(state, entry.sourceId).name} 1 张手牌，或掉 1 点口碑`,
    allowPass: false,
    cards: toWindowCards(target.hand, target.id),
    playerIds: [],
    tag: 'cent',
    yesLabel: '交 1 张牌',
    noLabel: '掉 1 点口碑',
  };
}

function resolveRescueStack(state: GameState, entry: StackEntry): void {
  const target = getPlayer(state, entry.targetId);
  if (!target.alive || target.koubei > 0) {
    state.stack.pop();
    return;
  }
  if (entry.consecutive >= entry.responders.length) {
    state.stack.pop();
    eliminatePlayer(state, target.id);
    return;
  }
  const responderId = entry.responders[entry.index % entry.responders.length];
  const responder = getPlayer(state, responderId);
  const heals = responder.alive
    ? responder.hand.filter((c) => getCardDef(c.defId).category === 'heal')
    : [];
  if (!heals.length) {
    entry.consecutive += 1;
    entry.index += 1;
    return;
  }
  state.window = {
    kind: 'respond',
    actorId: responder.id,
    prompt: `${target.name} 濒危！${responder.name} 可打出回复牌救援（回 1 点口碑）`,
    allowPass: true,
    cards: toWindowCards(heals, responder.id),
    playerIds: [],
    tag: 'rescue',
    yesLabel: '出手相救',
    noLabel: '见死不救',
  };
}

function resolveEpicStack(state: GameState, entry: StackEntry): void {
  if (entry.stage === 'wait') return;
  const source = getPlayer(state, entry.sourceId);
  if (!source.alive || entry.got >= 2) {
    state.stack.pop();
    return;
  }
  if (!needsTarget(entry.defId)) {
    entry.got += 1;
    executeTrickEffect(state, entry.defId, source, undefined, true);
    return;
  }
  const targets = aliveOthers(state, source.id);
  if (!targets.length) {
    state.stack.pop();
    return;
  }
  entry.stage = 'wait';
  state.window = {
    kind: 'pickPlayer',
    actorId: source.id,
    prompt: `史诗级升级（第 ${entry.got + 1}/2 次）：为复制的「${getCardDef(entry.defId).name}」选择目标`,
    allowPass: false,
    cards: [],
    playerIds: targets.map((t) => t.id),
    tag: 'epic',
    yesLabel: '指定目标',
    noLabel: '',
  };
}

function resolveWisdomStack(state: GameState, entry: StackEntry): void {
  const source = getPlayer(state, entry.sourceId);
  const cards = entry.cards ?? [];
  if (!source.alive || !cards.length) {
    state.stack.pop();
    return;
  }
  state.window = {
    kind: 'pickCard',
    actorId: source.id,
    prompt: '华为·给我增智慧：选择 1 张放回牌堆顶，另一张沉底',
    allowPass: false,
    cards: toWindowCards(cards, 'deck'),
    playerIds: [],
    tag: 'wisdom',
    yesLabel: '放回牌堆顶',
    noLabel: '',
  };
}

function resolveNanmanStack(state: GameState, entry: StackEntry): void {
  if (entry.index >= entry.targets.length) {
    state.stack.pop();
    return;
  }
  const target = getPlayer(state, entry.targets[entry.index]);
  if (!target.alive) {
    entry.index += 1;
    entry.stage = '';
    return;
  }
  if (!entry.stage) {
    const attacks = target.hand.filter((c) => getCardDef(c.defId).category === 'attack');
    if (attacks.length) {
      entry.stage = 'ask';
      state.window = {
        kind: 'respond',
        actorId: target.id,
        prompt: `「全网最低价」群攻：${target.name} 须打出 1 张攻击牌，否则掉 1 点口碑`,
        allowPass: true,
        cards: toWindowCards(attacks, target.id),
        playerIds: [],
        tag: 'nanman',
        yesLabel: '出攻击抵挡',
        noLabel: '掉 1 口碑',
      };
      return;
    }
    entry.stage = 'hit';
  }
  if (entry.stage !== 'ask') {
    entry.index += 1;
    entry.stage = '';
    dealDirectDamage(state, target, 1, entry.sourceId);
  }
}

function resolveDuelStack(state: GameState, entry: StackEntry): void {
  if (entry.stage === 'ask-target' || entry.stage === 'ask-source') return;
  const source = getPlayer(state, entry.sourceId);
  const target = getPlayer(state, entry.targetId);
  if (!source.alive || !target.alive) {
    state.stack.pop();
    return;
  }
  const isTargetTurn = entry.stage !== 'source';
  const responder = isTargetTurn ? target : source;
  const opponent = isTargetTurn ? source : target;
  const attacks = responder.hand.filter((c) => getCardDef(c.defId).category === 'attack');
  if (!attacks.length) {
    state.stack.pop();
    addLog(state, `${responder.name} 无攻击牌可出，决斗落败！`, 'damage');
    dealDirectDamage(state, responder, 1, opponent.id);
    return;
  }
  entry.stage = isTargetTurn ? 'ask-target' : 'ask-source';
  state.window = {
    kind: 'respond',
    actorId: responder.id,
    prompt: `「真还传约架」决斗：${responder.name} 须打出 1 张攻击牌继续对线，否则掉 1 点口碑`,
    allowPass: true,
    cards: toWindowCards(attacks, responder.id),
    playerIds: [],
    tag: 'duel',
    yesLabel: '出攻击对线',
    noLabel: '认怂掉血',
  };
}

function resolveWanjianStack(state: GameState, entry: StackEntry): void {
  if (entry.index >= entry.targets.length) {
    state.stack.pop();
    return;
  }
  const target = getPlayer(state, entry.targets[entry.index]);
  if (!target.alive) {
    entry.index += 1;
    entry.stage = '';
    return;
  }
  if (!entry.stage) {
    // 八卦阵（野性护甲）同样可判定闪避万箭齐发
    if (hasEquip(target, '61') && !target.used.erkeArmor) {
      target.used.erkeArmor = true;
      const judge = popDeck(state);
      sendToDiscard(state, judge);
      const isRed = Boolean(judge && (judge.suit === '♥' || judge.suit === '♦'));
      if (isRed && judge) {
        addLog(state, `${target.name}「野性护甲」判定红牌 ${judge.suit}${formatRank(judge.rank)}，闪过水军万箭齐发！`, 'skill');
        emitFx(state, { type: 'block', sourceId: target.id, targetId: target.id, defId: '61', amount: 0, label: '野性护甲' });
        if (hasHero(target, 's360') && !target.used.s360) {
          target.used.s360 = true;
          triggerSkillFx(state, target, '高危预警', 's360');
          drawCards(state, target, 1);
        }
        entry.index += 1;
        entry.stage = '';
        return;
      }
    }
    const defs = getDefenseCards(target, true);
    if (defs.length) {
      entry.stage = 'ask';
      state.window = {
        kind: 'respond',
        actorId: target.id,
        prompt: `「热搜水军·万箭齐发」：${target.name} 须打出 1 张防御牌（含已读不回），否则掉 1 点口碑`,
        allowPass: true,
        cards: toWindowCards(defs, target.id),
        playerIds: [],
        tag: 'wanjian',
        yesLabel: '出防抵挡',
        noLabel: '掉 1 口碑',
      };
      return;
    }
    entry.stage = 'hit';
  }
  if (entry.stage !== 'ask') {
    entry.index += 1;
    entry.stage = '';
    dealDirectDamage(state, target, 1, entry.sourceId);
  }
}

function resolveHarvestStack(state: GameState, entry: StackEntry): void {
  const pool = entry.cards ?? [];
  if (entry.index >= entry.targets.length || !pool.length) {
    for (const leftover of pool) sendToDiscard(state, leftover);
    entry.cards = [];
    state.stack.pop();
    return;
  }
  const picker = getPlayer(state, entry.targets[entry.index]);
  if (!picker.alive) {
    entry.index += 1;
    return;
  }
  state.window = {
    kind: 'pickCard',
    actorId: picker.id,
    prompt: `「拼多多·五谷丰登拼单」：${picker.name} 请从亮出的牌堆中挑选 1 张收入手牌`,
    allowPass: false,
    cards: toWindowCards(pool, 'deck'),
    playerIds: [],
    tag: 'harvest',
    yesLabel: '收入手牌',
    noLabel: '',
  };
}

function resolveDiscard1Stack(state: GameState, entry: StackEntry): void {
  const actor = getPlayer(state, entry.sourceId);
  if (!actor.alive || !actor.hand.length) {
    state.stack.pop();
    return;
  }
  const isCola = entry.stage === 'cola';
  state.window = {
    kind: 'pickCard',
    actorId: actor.id,
    prompt: isCola
      ? '肥宅快乐水：选择 1 张手牌丢弃'
      : entry.stage === 'wolf'
      ? '狼性内卷：手牌多于施放者，须选择 1 张手牌弃置'
      : entry.stage === 'blindbox'
      ? '盲盒踩雷：选择 1 张手牌弃置'
      : '被迫弃牌：选择 1 张手牌弃置',
    allowPass: false,
    cards: toWindowCards(actor.hand, actor.id),
    playerIds: [],
    tag: isCola ? 'cola' : 'forcedDrop',
    yesLabel: '弃置此牌',
    noLabel: '',
  };
}

function executeHealEffect(
  state: GameState,
  actor: PlayerState,
  defId: string,
  target: PlayerState | undefined,
  isRescue: boolean
): void {
  if (isRescue) {
    healKoubei(state, target ?? actor, 1, true);
    return;
  }
  switch (defId) {
    case 'b3':
      healKoubei(state, actor, 1, true);
      break;
    case '15':
      healKoubei(state, actor, 1, true);
      addMark(actor, 'shaky');
      addMark(actor, 'maotai');
      addLog(state, `${actor.name} 微醺了：本回合再出攻击需先另弃 1 张牌。`);
      break;
    case '16':
      healKoubei(state, actor, 1, true);
      actor.drawMod += 1;
      addMark(actor, 'meituan');
      addLog(state, `${actor.name} 下回合将少摸 1 张牌。`);
      if (hasMark(actor, 'maotai')) triggerCombo(state, actor, 'subsidy', '补贴大战');
      break;
    case '17':
      healKoubei(state, actor, 1, true);
      if (target && healKoubei(state, target, 1, true) > 0) {
        checkJdSkill(state, actor, target);
      }
      break;
    case '18':
      healKoubei(state, actor, 1, true);
      if (actor.attackBonus < 1) actor.attackBonus = 1;
      actor.drawMod += 1;
      addLog(state, `${actor.name} 雪王黑化：下次攻击伤害 +1，下回合少摸 1 张。`);
      break;
    case '19':
      healKoubei(state, actor, 1, true);
      drawCards(state, actor, 1);
      if (actor.hand.length > 0) {
        state.stack.push(createStack('discard1', { sourceId: actor.id, stage: 'cola' }));
      }
      break;
    case '53': {
      healKoubei(state, actor, 1, true);
      const removedNames: string[] = [];
      actor.delayed = actor.delayed.filter((dl) => {
        if (dl.card.defId === '35' || dl.card.defId === '37' || dl.card.defId === '59' || dl.card.defId === '73') {
          removedNames.push(getCardDef(dl.card.defId).name);
          sendToDiscard(state, dl.card);
          return false;
        }
        return true;
      });
      if (removedNames.length) {
        addLog(state, `${actor.name} 以真诚化解危机，清除了判定区「${removedNames.join('、')}」！`, 'heal');
      }
      break;
    }
    case '69': {
      let bonusDraw = 0;
      for (const plId of turnOrderFrom(state, actor.id)) {
        const pl = getPlayer(state, plId);
        if (!pl.alive) continue;
        if (pl.koubei < pl.maxKoubei) {
          const healed = healKoubei(state, pl, 1, pl.id === actor.id);
          if (healed > 0 && pl.id !== actor.id) {
            bonusDraw += 1;
            checkJdSkill(state, actor, pl);
          }
        } else {
          gainHeat(state, pl, 1, '四元续命水');
        }
      }
      if (bonusDraw > 0) {
        addLog(state, `${actor.name} 请全场喝蜜雪，顺手摸了 ${bonusDraw} 张牌！`, 'heal');
        drawCards(state, actor, bonusDraw);
      }
      break;
    }
  }
}

function executeTrickEffect(
  state: GameState,
  defId: string,
  actor: PlayerState,
  target: PlayerState | undefined,
  copied: boolean
): void {
  const finish = () => onTrickResolved(state, actor, defId, copied, target);

  switch (defId) {
    case '20': {
      if (!target) return;
      if (!target.hand.length) {
        addLog(state, `${target.name} 没有手牌，${actor.name} 直接摸 2 张。`);
        drawCards(state, actor, 2);
        finish();
        return;
      }
      state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
      state.window = {
        kind: 'confirm',
        actorId: target.id,
        prompt: `${target.name} 被砍一刀：给 1 张手牌（双方各摸 1），或不给（对方摸 2）`,
        allowPass: false,
        cards: toWindowCards(target.hand, target.id),
        playerIds: [],
        tag: 'cut',
        yesLabel: '给 1 张牌',
        noLabel: '不给',
      };
      return;
    }
    case '21': {
      const isLowest = actor.koubei <= minAliveKoubei(state);
      drawCards(state, actor, isLowest ? 3 : 1);
      addLog(state, isLowest ? `${actor.name} 口碑垫底，后来者摸 3 张！` : `${actor.name} 并非垫底，只摸 1 张。`);
      finish();
      return;
    }
    case '22': {
      if (!target) return;
      const top3 = [popDeck(state), popDeck(state), popDeck(state)].filter((c): c is CardInstance => Boolean(c));
      if (!top3.length) {
        finish();
        return;
      }
      const [first, ...rest] = top3;
      target.hand.push(first);
      for (const c of rest) actor.hand.push(c);
      addLog(state, `第一条广告塞给了 ${target.name}，其余 ${rest.length} 张归 ${actor.name}。`);
      finish();
      return;
    }
    case '23': {
      if (!target) return;
      drawCards(state, target, 2);
      checkJdSkill(state, actor, target);
      addLog(state, `${target.name} 被请了疯狂星期四，摸 2 张牌。`);
      if (!target.hand.length) {
        finish();
        return;
      }
      state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
      state.window = {
        kind: 'pickCard',
        actorId: target.id,
        prompt: `${target.name} 可自愿回请 ${actor.name} 1 张手牌（对方再摸 1 张），也可不回请`,
        allowPass: true,
        cards: toWindowCards(target.hand, target.id),
        playerIds: [],
        tag: 'treat',
        yesLabel: '回请此牌',
        noLabel: '不回请',
      };
      return;
    }
    case '24': {
      finish();
      addLog(state, `${actor.name} 氪金强化：下次攻击伤害 +1！`, 'skill');
      return;
    }
    case '25': {
      if (!target) return;
      const c1 = popDeck(state);
      const c2 = popDeck(state);
      const r1 = c1?.rank ?? 0;
      const r2 = c2?.rank ?? 0;
      sendToDiscard(state, c1);
      sendToDiscard(state, c2);
      addLog(state, `十亿赌约拼点：${actor.name} 翻出 ${r1 || '空'}，${target.name} 翻出 ${r2 || '空'}！`, 'combo');
      if (r1 > r2) dealDirectDamage(state, target, 1, actor.id);
      else if (r2 > r1) dealDirectDamage(state, actor, 1, target.id);
      else addLog(state, '拼点平手，相安无事。');
      finish();
      return;
    }
    case '26': {
      if (!target || !target.hand.length) {
        addLog(state, '目标无手牌可白嫖。');
        actor.drawMod += 1;
        finish();
        return;
      }
      state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
      state.window = {
        kind: 'pickCard',
        actorId: actor.id,
        prompt: `白嫖：查看 ${target.name} 的手牌并拿走 1 张`,
        allowPass: false,
        cards: toWindowCards(target.hand, target.id),
        playerIds: [],
        tag: 'free',
        yesLabel: '白嫖此牌',
        noLabel: '',
      };
      return;
    }
    case '27': {
      if (!target) return;
      const nonAttack = target.hand.filter((c) => getCardDef(c.defId).category !== 'attack');
      if (!nonAttack.length) {
        target.tight = true;
        addLog(state, `${target.name} 无非攻击牌，下回合手牌上限 -1。`);
        finish();
        return;
      }
      state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
      state.window = {
        kind: 'confirm',
        actorId: actor.id,
        prompt: `再刷五分钟：令 ${target.name} 下回合手牌上限 -1，或弃掉其 1 张非攻击牌`,
        allowPass: false,
        cards: [],
        playerIds: [],
        tag: 'scroll',
        yesLabel: '上限 -1',
        noLabel: '弃非攻击牌',
      };
      return;
    }
    case '28': {
      if (target) {
        target.emo = 1;
        addLog(state, `${target.name} 进入网抑云：下回合少摸 1 张且禁止主动出锦囊。`);
      }
      finish();
      return;
    }
    case '29': {
      if (!target) return;
      if (target.hand.length < 2) {
        addLog(state, `${target.name} 手牌不足 2 张，被迫掉 1 点口碑。`, 'damage');
        dealDirectDamage(state, target, 1, actor.id);
        finish();
        return;
      }
      state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
      state.window = {
        kind: 'confirm',
        actorId: target.id,
        prompt: `${target.name} 面临二选一：弃 2 张手牌，或掉 1 点口碑`,
        allowPass: false,
        cards: toWindowCards(target.hand, target.id),
        playerIds: [],
        tag: 'either',
        yesLabel: '弃 2 张牌',
        noLabel: '掉 1 点口碑',
      };
      return;
    }
    case '30': {
      drawCards(state, actor, 3);
      finish();
      return;
    }
    case '31': {
      actor.pierce = true;
      addLog(state, `${actor.name} 锁定必中：本回合下一张攻击不可防御！`, 'skill');
      finish();
      return;
    }
    case '35': {
      if (!target) return;
      target.delayed.push({ card: createCard(state, '35', '♦', 1), ownerId: actor.id, wait: true });
      addLog(state, `延时锦囊「永远追不上」挂入 ${target.name} 判定区。`);
      finish();
      return;
    }
    case '36': {
      actor.delayed.push({ card: createCard(state, '36', '♥', 9), ownerId: actor.id, wait: true });
      addLog(state, `${actor.name} 挂上延时锦囊「嘴上嫌弃，下单真香」。`);
      finish();
      return;
    }
    case '37': {
      if (!target) return;
      target.delayed.push({ card: createCard(state, '37', '♦', 12), ownerId: actor.id, wait: true });
      addLog(state, `延时锦囊「996是福报」挂入 ${target.name} 判定区。`);
      finish();
      return;
    }
    case '54': {
      if (!target) return;
      if (target.heat > 0) {
        target.heat = Math.max(0, target.heat - 1);
        addLog(state, `315晚会曝光：${target.name} 热度 -1（当前 ${target.heat}/6）！`, 'damage');
      }
      const eq = dismantleOneEquip(state, target);
      if (eq) {
        addLog(state, `315晚会拆毁了 ${target.name} 的装备「${getCardDef(eq.defId).name}」！`, 'combo');
        triggerBydSkill(state, actor, '拆毁装备');
        finish();
        return;
      }
      const goodIdx = target.delayed.findIndex((d) => d.card.defId === '36');
      if (goodIdx >= 0) {
        const [removedDl] = target.delayed.splice(goodIdx, 1);
        if (removedDl) sendToDiscard(state, removedDl.card);
        addLog(state, `315晚会拆毁了 ${target.name} 的「嘴上嫌弃，下单真香」！`, 'combo');
        triggerBydSkill(state, actor, '拆毁延时牌');
        finish();
        return;
      }
      if (target.hand.length > 0) {
        state.stack.push(createStack('choice', { sourceId: actor.id, targetId: target.id, defId, copied }));
        state.window = {
          kind: 'pickCard',
          actorId: actor.id,
          prompt: `315晚会曝光：选择 ${target.name} 的 1 张手牌弃置`,
          allowPass: false,
          cards: toWindowCards(target.hand, target.id),
          playerIds: [],
          tag: 'exposeDrop',
          yesLabel: '曝光弃置',
          noLabel: '',
        };
        return;
      }
      finish();
      return;
    }
    case '55': {
      if (!target) return;
      if (target.heat > 0) {
        const lost = Math.min(2, target.heat);
        target.heat -= lost;
        drawCards(state, actor, 1);
        addLog(state, `${actor.name} 花钱撤热搜：${target.name} 热度 -${lost}，${actor.name} 摸 1 张。`, 'skill');
      } else {
        drawCards(state, actor, 2);
        addLog(state, `${target.name} 原本热度为 0，${actor.name} 顺手摸 2 张牌！`, 'skill');
      }
      finish();
      return;
    }
    case '56': {
      finish();
      state.stack.push(
        createStack('nanman', {
          sourceId: actor.id,
          targets: aliveOthers(state, actor.id).map((p) => p.id),
          defId: '56',
        })
      );
      return;
    }
    case '57': {
      if (!target) return;
      finish();
      state.stack.push(
        createStack('duel', {
          sourceId: actor.id,
          targetId: target.id,
          defId: '57',
          stage: 'target',
        })
      );
      return;
    }
    case '58': {
      for (const pl of alivePlayers(state)) {
        drawCards(state, pl, 1);
        if (pl.id !== actor.id) checkJdSkill(state, actor, pl);
      }
      actor.attacksLeft += 1;
      addLog(state, `${actor.name} 发动「狼性内卷」：全员摸 1 张，${actor.name} 本回合攻击次数 +1！`, 'combo');
      const victims = aliveOthers(state, actor.id).filter((p) => p.hand.length > actor.hand.length);
      for (const v of victims.reverse()) {
        state.stack.push(createStack('discard1', { sourceId: v.id, stage: 'wolf' }));
      }
      finish();
      return;
    }
    case '59': {
      if (!target) return;
      target.delayed.push({ card: createCard(state, '59', '♣', 4), ownerId: actor.id, wait: true });
      addLog(state, `延时锦囊「老板·画大饼」挂入 ${target.name} 判定区。`);
      finish();
      return;
    }
    case '70': {
      finish();
      state.stack.push(
        createStack('wanjian', {
          sourceId: actor.id,
          targets: aliveOthers(state, actor.id).map((p) => p.id),
          defId: '70',
        })
      );
      return;
    }
    case '71': {
      if (!target) return;
      if (target.equips.length > 0) {
        const stolenEq = target.equips.shift()!;
        actor.hand.push(stolenEq);
        addLog(state, `${actor.name} 发动「山姆·顺手牵羊」：顺走了 ${target.name} 的装备「${getCardDef(stolenEq.defId).name}」！`, 'combo');
        triggerBydSkill(state, actor, '顺走装备');
      } else if (target.hand.length > 0) {
        const idx = Math.floor(randFloat(state) * target.hand.length);
        const [stolen] = target.hand.splice(idx, 1);
        if (stolen) {
          giveHandCard(state, target, actor, stolen);
          addLog(state, `${actor.name} 发动「山姆·顺手牵羊」：从 ${target.name} 顺走了「${getCardDef(stolen.defId).name}」！`, 'combo');
        }
      } else {
        addLog(state, `${target.name} 两手空空，山姆没顺到东西。`);
      }
      finish();
      return;
    }
    case '72': {
      const order = turnOrderFrom(state, actor.id);
      const revealCount = order.length + 1;
      const revealed: CardInstance[] = [];
      for (let i = 0; i < revealCount; i++) {
        const c = popDeck(state);
        if (c) revealed.push(c);
      }
      addLog(state, `${actor.name} 发起「五谷丰登拼单」：亮出 ${revealed.length} 张牌依次挑选！`, 'combo');
      finish();
      if (revealed.length) {
        state.stack.push(
          createStack('harvest', {
            sourceId: actor.id,
            targets: order,
            cards: revealed,
            defId: '72',
          })
        );
      }
      return;
    }
    case '73': {
      if (!target) return;
      target.delayed.push({ card: createCard(state, '73', '♣', 7), ownerId: actor.id, wait: true });
      addLog(state, `延时锦囊「调休通知·兵粮寸断」挂入 ${target.name} 判定区。`);
      finish();
      return;
    }
    default:
      finish();
  }
}

function activateLegend(state: GameState, actor: PlayerState, card: CardInstance): void {
  const def = getCardDef(card.defId);
  addLog(state, `${actor.name} 发动传说「${def.name}」！`, 'legend');
  emitFx(state, {
    type: 'legend',
    sourceId: actor.id,
    targetId: '',
    defId: card.defId,
    amount: 0,
    label: def.name,
    quote: def.flavor,
    characterId: actor.characterId,
  });
  pushPlayedShowcase(state, card, actor.id);
  addMoment(state, 'legendary', `${actor.name} 发动传说「${def.name}」`);
  actor.playedActive += 1;
  sendToDiscard(state, card);

  if (card.defId === '44') {
    state.stack.push(
      createStack('yaoyao', {
        sourceId: actor.id,
        responders: aliveOthers(state, actor.id).map((p) => p.id),
        defId: '44',
      })
    );
  } else if (card.defId === '45') {
    state.stack.push(
      createStack('cent', {
        sourceId: actor.id,
        targets: aliveOthers(state, actor.id).map((p) => p.id),
        defId: '45',
      })
    );
  } else if (card.defId === '47') {
    state.stack.push(
      createStack('nvidia', {
        sourceId: actor.id,
        targets: aliveOthers(state, actor.id).map((p) => p.id),
        defId: '47',
      })
    );
  } else if (card.defId === '46') {
    if (state.lastTrick) {
      state.stack.push(createStack('epic', { sourceId: actor.id, defId: state.lastTrick }));
    } else {
      drawCards(state, actor, 4);
      addLog(state, '本轮尚无成功主动锦囊，直接摸 4 张牌！', 'legend');
    }
  } else if (card.defId === '62') {
    let stripped = 0;
    for (const opp of aliveOthers(state, actor.id)) {
      const eq = dismantleOneEquip(state, opp);
      if (eq) {
        stripped += 1;
        triggerBydSkill(state, actor, '裁员拆甲');
      }
      const dropCount = opp.hand.length > 0 ? Math.max(1, Math.floor(opp.hand.length / 2)) : 0;
      if (dropCount > 0) {
        const sorted = [...opp.hand].sort((a, b) => a.rank - b.rank).slice(0, dropCount);
        for (const c of sorted) {
          removeFromHand(opp, c.uid);
          sendToDiscard(state, c);
        }
        stripped += dropCount;
        onCardsDiscarded(state, opp, dropCount);
      }
      addLog(
        state,
        `「裁员潮」席卷 ${opp.name}：弃置 ${dropCount} 张手牌${eq ? `并拆毁「${getCardDef(eq.defId).name}」` : ''}！`,
        'damage'
      );
    }
    const rewards = Math.floor(stripped / 2);
    for (let i = 0; i < rewards; i++) {
      if (actor.koubei < actor.maxKoubei) healKoubei(state, actor, 1, false);
      else drawCards(state, actor, 1);
    }
  } else if (card.defId === '63') {
    drawCards(state, actor, 3);
    actor.attacksLeft += 2;
    actor.extraDmgTurn += 1;
    actor.noBasicDefenseTurn = true;
    addLog(
      state,
      `${actor.name} 发动「马斯克·星舰大饼」：摸 3 张牌，本回合攻击次数 +2、伤害 +1 且无视「已读不回」！`,
      'legend'
    );
  } else if (card.defId === '76') {
    let totalHeatCleared = 0;
    const opps = aliveOthers(state, actor.id);
    for (const opp of opps) {
      totalHeatCleared += opp.heat;
      opp.heat = 0;
      if (opp.hand.length > 0) {
        const idx = Math.floor(randFloat(state) * opp.hand.length);
        const [stolen] = opp.hand.splice(idx, 1);
        if (stolen) giveHandCard(state, opp, actor, stolen);
      }
    }
    const extraDmg = Math.min(2, Math.floor(totalHeatCleared / 2));
    addLog(
      state,
      `${actor.name} 发动「缅北电诈·全网清空」：清零对手共 ${totalHeatCleared} 点热度并顺走手牌${extraDmg > 0 ? `，附带全场 ${extraDmg} 点重创` : ''}！`,
      'legend'
    );
    if (extraDmg > 0) {
      for (const opp of opps) {
        if (opp.alive) dealDirectDamage(state, opp, extraDmg, actor.id);
      }
    }
  } else if (card.defId === '77') {
    const missing = Math.max(0, actor.maxKoubei - actor.koubei);
    if (missing > 0) healKoubei(state, actor, missing, false);
    drawCards(state, actor, 2);
    addLog(state, `${actor.name} 发动「国足·退钱终极爆破」：口碑回满、摸 2 张，并向全场轰出品牌群攻！`, 'legend');
    state.stack.push(
      createStack('nvidia', {
        sourceId: actor.id,
        targets: aliveOthers(state, actor.id).map((p) => p.id),
        defId: '77',
      })
    );
  }
}

function resolveTopStack(state: GameState): void {
  const entry = state.stack[state.stack.length - 1];
  if (!entry || state.over) return;

  switch (entry.kind) {
    case 'attack':
      resolveAttackStack(state, entry);
      return;
    case 'yaoyao':
      resolveYaoyaoStack(state, entry);
      return;
    case 'nvidia':
      resolveNvidiaStack(state, entry);
      return;
    case 'cent':
      resolveCentStack(state, entry);
      return;
    case 'rescue':
      resolveRescueStack(state, entry);
      return;
    case 'epic':
      resolveEpicStack(state, entry);
      return;
    case 'wisdom':
      resolveWisdomStack(state, entry);
      return;
    case 'nanman':
      resolveNanmanStack(state, entry);
      return;
    case 'duel':
      resolveDuelStack(state, entry);
      return;
    case 'wanjian':
      resolveWanjianStack(state, entry);
      return;
    case 'harvest':
      resolveHarvestStack(state, entry);
      return;
    case 'discard1':
      resolveDiscard1Stack(state, entry);
      return;
    case 'trick': {
      if (!entry.stage) {
        const target = getPlayer(state, entry.targetId);
        const opts = getTrickReactionOptions(state, target, entry.sourceId, true, entry.redirected);
        if (target.alive && (opts.cards.length || opts.apple || opts.cloth)) {
          entry.stage = 'ask';
          state.window = {
            kind: 'respond',
            actorId: target.id,
            prompt: `${target.name} 被锦囊「${getCardDef(entry.defId).name}」指定，可响应反制`,
            allowPass: true,
            cards: toWindowCards(opts.cards, target.id),
            playerIds: [],
            tag: 'react',
            yesLabel: '响应反制',
            noLabel: '不响应',
            canApple: opts.apple,
            canCloth: opts.cloth,
          };
          return;
        }
      }
      if (entry.stage === 'ask') return;
      const src = getPlayer(state, entry.sourceId);
      const tgt = state.players.find((p) => p.id === entry.targetId);
      state.stack.pop();
      executeTrickEffect(state, entry.defId, src, tgt, entry.copied);
      return;
    }
    default:
      state.stack.pop();
  }
}

function resolveWindowAction(state: GameState, action: Extract<GameAction, { type: 'window' }>): void {
  const win = state.window;
  if (!win) throw new Error('当前无响应窗口');
  state.window = undefined;
  const actor = getPlayer(state, win.actorId);
  const top = state.stack[state.stack.length - 1];

  if (win.tag === 'defense' && top?.kind === 'attack') {
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少防御牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, top.sourceId);
      addLog(state, `${actor.name} 打出「${getCardDef(card.defId).name}」，化解攻势！`);
      const attacker = top.sourceId ? getPlayer(state, top.sourceId) : undefined;
      if (attacker && hasEquip(attacker, '41') && !attacker.used.knife) {
        attacker.used.knife = true;
        attacker.attacksLeft += 1;
        addLog(state, `${attacker.name} 的「刀法精准」触发：本回合可再出 1 张攻击！`, 'skill');
      }
      emitFx(state, {
        type: 'block',
        sourceId: actor.id,
        targetId: top.targetId || actor.id,
        defId: card.defId,
        amount: 0,
        label: card.defId === 'b2' ? '已读不回' : card.defId === '51' ? '临时工背锅' : '闪避',
      });
      // 公关部·临时工干的：攻击者口碑更高时顺手摸 1 张
      if (card.defId === '51' && attacker && attacker.koubei > actor.koubei) {
        addLog(state, `${actor.name} 甩锅「临时工干的」：逆风顺带摸 1 张牌！`, 'skill');
        drawCards(state, actor, 1);
      }
      // 老干妈·国民下饭神盾：口碑 <= 2 时额外回复 1 点口碑
      if (card.defId === '67' && actor.koubei <= 2) {
        addLog(state, `${actor.name} 掏出「老干妈·国民下饭神盾」：两勺辣酱回 1 点口碑！`, 'heal');
        healKoubei(state, actor, 1, false);
      }
      if (hasHero(actor, 's360') && !actor.used.s360) {
        actor.used.s360 = true;
        addLog(state, `${actor.name} 发动「高危预警」：防御成功摸 1 张牌！`, 'skill');
        addMoment(state, 'skill', `${actor.name} 发动「高危预警」`);
        triggerSkillFx(state, actor, '高危预警', 's360');
        drawCards(state, actor, 1);
      }
      if (state.worldEvent === '315_night' && actor.alive) {
        addLog(state, `【热搜·315维权夜】${actor.name} 挡住攻击反手摸 1 张牌！`, 'skill');
        drawCards(state, actor, 1);
      }
      triggerStarbucksSkill(state, attacker, '攻击被闪避');
      const attackDefId = top.defId;
      state.stack.pop();

      // 特斯拉·单踏板狂飙：被挡仍须弃 1 牌
      if (attackDefId === '49' && actor.alive && actor.hand.length > 0) {
        addLog(state, `「单踏板狂飙」余威未歇：${actor.name} 仍须弃置 1 张手牌！`, 'combo');
        state.stack.push(createStack('discard1', { sourceId: actor.id, stage: 'forced' }));
      }
      // 特斯拉【刹车失灵】：被防御牌挡住时，令对方弃 1 牌或无牌掉 1 口碑
      if (attacker && attacker.alive && hasHero(attacker, 'tesla') && !attacker.used.tesla) {
        attacker.used.tesla = true;
        triggerSkillFx(state, attacker, '刹车失灵', 'tesla');
        addMoment(state, 'skill', `${attacker.name} 发动「刹车失灵」`);
        if (actor.alive && actor.hand.length > 0) {
          addLog(state, `${attacker.name} 发动「刹车失灵」：${actor.name} 须再弃 1 张手牌！`, 'skill');
          state.stack.push(createStack('discard1', { sourceId: actor.id, stage: 'forced' }));
        } else if (actor.alive) {
          addLog(state, `${actor.name} 无牌可弃，「刹车失灵」直接撞掉 1 点口碑！`, 'damage');
          dealDirectDamage(state, actor, 1, attacker.id);
        }
      }
      return;
    }
    top.stage = 'hit';
    return;
  }

  if (win.tag === 'yaoyao' && top?.kind === 'yaoyao') {
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少防御牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, top.sourceId);
      top.got += 1;
      addLog(state, `${actor.name} 打出「${getCardDef(card.defId).name}」拦截遥遥领先（${top.got}/2）！`, 'legend');
      emitFx(state, {
        type: 'block',
        sourceId: actor.id,
        targetId: top.sourceId,
        defId: card.defId,
        amount: 0,
        label: `拦截 ${top.got}/2`,
      });
      return;
    }
    top.index += 1;
    return;
  }

  if (win.tag === 'nvidia' && top?.kind === 'nvidia') {
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少防御牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, top.sourceId);
      addLog(state, `${actor.name} 打出防御牌，挡住全场群攻。`);
      emitFx(state, {
        type: 'block',
        sourceId: actor.id,
        targetId: actor.id,
        defId: card.defId,
        amount: 0,
        label: '挡住',
      });
      const src = top.sourceId ? getPlayer(state, top.sourceId) : undefined;
      if (card.defId === '51' && src && src.koubei > actor.koubei) {
        drawCards(state, actor, 1);
      }
      if (card.defId === '67' && actor.koubei <= 2) {
        healKoubei(state, actor, 1, false);
      }
      if (hasHero(actor, 's360') && !actor.used.s360) {
        actor.used.s360 = true;
        triggerSkillFx(state, actor, '高危预警', 's360');
        drawCards(state, actor, 1);
      }
      top.index += 1;
      top.stage = '';
      return;
    }
    top.stage = 'hit';
    return;
  }

  if (win.tag === 'wanjian' && top?.kind === 'wanjian') {
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少防御牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, top.sourceId);
      addLog(state, `${actor.name} 打出「${getCardDef(card.defId).name}」，挡住了水军万箭齐发！`);
      emitFx(state, {
        type: 'block',
        sourceId: actor.id,
        targetId: actor.id,
        defId: card.defId,
        amount: 0,
        label: card.defId === '67' ? '老干妈神盾' : '挡住水军',
      });
      const src = top.sourceId ? getPlayer(state, top.sourceId) : undefined;
      if (card.defId === '51' && src && src.koubei > actor.koubei) {
        drawCards(state, actor, 1);
      }
      if (card.defId === '67' && actor.koubei <= 2) {
        healKoubei(state, actor, 1, false);
      }
      if (hasHero(actor, 's360') && !actor.used.s360) {
        actor.used.s360 = true;
        triggerSkillFx(state, actor, '高危预警', 's360');
        drawCards(state, actor, 1);
      }
      top.index += 1;
      top.stage = '';
      return;
    }
    top.stage = 'hit';
    return;
  }

  if (win.tag === 'nanman' && top?.kind === 'nanman') {
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少攻击牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, top.sourceId);
      addLog(state, `${actor.name} 打出「${getCardDef(card.defId).name}」，顶住了全网最低价！`);
      emitFx(state, {
        type: 'block',
        sourceId: actor.id,
        targetId: actor.id,
        defId: card.defId,
        amount: 0,
        label: '硬刚抵挡',
      });
      top.index += 1;
      top.stage = '';
      return;
    }
    top.stage = 'hit';
    return;
  }

  if (win.tag === 'duel' && top?.kind === 'duel') {
    const otherId = actor.id === top.targetId ? top.sourceId : top.targetId;
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('缺少攻击牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, otherId);
      addLog(state, `${actor.name} 甩出「${getCardDef(card.defId).name}」继续约架对线！`, 'combo');
      emitFx(state, {
        type: 'play',
        sourceId: actor.id,
        targetId: otherId,
        defId: card.defId,
        amount: 0,
        label: '对线',
      });
      top.stage = top.stage === 'ask-target' ? 'source' : 'target';
      return;
    }
    state.stack.pop();
    addLog(state, `${actor.name} 放弃对线，决斗落败！`, 'damage');
    dealDirectDamage(state, actor, 1, otherId);
    return;
  }

  if (win.tag === 'react' && top?.kind === 'trick') {
    const source = getPlayer(state, top.sourceId);
    if (action.option === 'apple') {
      const uid = action.uids?.[0] ?? actor.hand[0]?.uid;
      const discarded = uid ? removeFromHand(actor, uid) : undefined;
      if (!discarded) throw new Error('信仰护体需要丢弃 1 张手牌');
      sendToDiscard(state, discarded);
      actor.used.apple = true;
      addLog(state, `${actor.name} 发动「信仰护体」，弃牌令锦囊无效！`, 'skill');
      addMoment(state, 'skill', `${actor.name} 发动「信仰护体」`);
      triggerSkillFx(state, actor, '信仰护体', 'apple');
      emitFx(state, { type: 'block', sourceId: actor.id, targetId: actor.id, defId: '03', amount: 0, label: '信仰护体' });
      triggerStarbucksSkill(state, source, '锦囊被信仰护体无效');
      state.stack.pop();
      return;
    }
    if (action.option === 'cloth') {
      const uid = action.uids?.[0] ?? actor.hand[0]?.uid;
      const discarded = uid ? removeFromHand(actor, uid) : undefined;
      if (!discarded) throw new Error('抛光布需要丢弃 1 张手牌');
      sendToDiscard(state, discarded);
      actor.used.cloth = true;
      addLog(state, `${actor.name} 使用「145元抛光布」，令锦囊无效！`, 'skill');
      emitFx(state, { type: 'block', sourceId: actor.id, targetId: actor.id, defId: '39', amount: 0, label: '抛光布' });
      triggerStarbucksSkill(state, source, '锦囊被抛光布无效');
      state.stack.pop();
      return;
    }
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('没有响应牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, source.id);

      if (card.defId === '68') {
        addLog(state, `${actor.name} 弹出「国家反诈中心·拦截警告」，锦囊失效且摸 1 张牌并 +1 热度！`, 'combo');
        emitFx(state, {
          type: 'block',
          sourceId: actor.id,
          targetId: source.id,
          defId: '68',
          amount: 0,
          label: '反诈拦截',
        });
        addMoment(state, 'combo', `${actor.name} 反诈中心拦截`);
        drawCards(state, actor, 1);
        gainHeat(state, actor, 1, '反诈拦截');
        triggerStarbucksSkill(state, source, '锦囊被反诈拦截');
        state.stack.pop();
        return;
      }
      if (card.defId === '52') {
        if (source.heat > 0) source.heat -= 1;
        let droppedText = '';
        if (source.alive && source.hand.length > 0) {
          const idx = Math.floor(randFloat(state) * source.hand.length);
          const [dropped] = source.hand.splice(idx, 1);
          if (dropped) {
            sendToDiscard(state, dropped);
            droppedText = `并弃置「${getCardDef(dropped.defId).name}」`;
            onCardsDiscarded(state, source, 1);
          }
        }
        addLog(
          state,
          `${actor.name} 寄出「律师函·南山必胜客」，锦囊失效且令 ${source.name} 热度 -1${droppedText}！`,
          'combo'
        );
        emitFx(state, {
          type: 'block',
          sourceId: actor.id,
          targetId: source.id,
          defId: '52',
          amount: 0,
          label: '南山必胜客',
        });
        addMoment(state, 'combo', `${actor.name} 律师函反制`);
        triggerStarbucksSkill(state, source, '锦囊被律师函反制');
        state.stack.pop();
        return;
      }
      if (card.defId === '32') {
        drawCards(state, source, 1);
        drawCards(state, actor, 1);
        addLog(state, `${actor.name} 打出「竹知了」，锦囊失效且双方各摸 1 张！`, 'combo');
        emitFx(state, { type: 'block', sourceId: actor.id, targetId: actor.id, defId: '32', amount: 0, label: '竹知了' });
        addMoment(state, 'combo', `${actor.name} 竹知了反制`);
        triggerStarbucksSkill(state, source, '锦囊被竹知了无效');
        state.stack.pop();
        return;
      }
      if (card.defId === '33') {
        const redirectTarget =
          action.targetId && action.targetId !== source.id
            ? action.targetId
            : aliveOthers(state, source.id).find((p) => p.id !== actor.id)?.id;
        if (!redirectTarget) throw new Error('友商必须转向其他玩家');
        top.targetId = redirectTarget;
        top.redirected = true;
        top.stage = '';
        addMark(actor, 'ys');
        addLog(state, `${actor.name} 打出「友商」，将锦囊甩锅给 ${getPlayer(state, redirectTarget).name}！`, 'combo');
        emitFx(state, { type: 'block', sourceId: actor.id, targetId: redirectTarget, defId: '33', amount: 0, label: '友商甩锅' });
        addMoment(state, 'combo', `${actor.name} 友商甩锅`);
        if (hasMark(actor, 'bored')) triggerCombo(state, actor, 'yb', '友商不感兴趣');
        return;
      }
      if (card.defId === '34') {
        const costUid = action.uids?.[1];
        const costCard = costUid ? removeFromHand(actor, costUid) : undefined;
        if (!costCard) {
          actor.hand.push(card);
          state.discard.pop();
          state.window = {
            kind: 'pickCard',
            actorId: actor.id,
            prompt: '腾讯·不感兴趣：再选择 1 张手牌丢弃',
            allowPass: true,
            cards: toWindowCards(actor.hand.filter((c) => c.uid !== card.uid), actor.id),
            playerIds: [],
            tag: 'boredCost',
            yesLabel: '丢弃反制',
            noLabel: '取消',
          };
          top.card = card;
          return;
        }
        sendToDiscard(state, costCard);
        actor.bonusDraw += 1;
        addMark(actor, 'bored');
        addLog(state, `${actor.name} 打出「不感兴趣」，锦囊失效且下回合多摸 1 张！`);
        emitFx(state, { type: 'block', sourceId: actor.id, targetId: actor.id, defId: '34', amount: 0, label: '不感兴趣' });
        if (hasMark(actor, 'ys')) triggerCombo(state, actor, 'yb', '友商不感兴趣');
        state.stack.pop();
        return;
      }
    }
    top.stage = 'go';
    return;
  }

  if (win.tag === 'boredCost' && top?.kind === 'trick') {
    if (action.pass || !action.uids?.[0]) {
      if (top.card) {
        if (!actor.hand.some((c) => c.uid === top.card!.uid)) actor.hand.push(top.card);
      }
      top.card = undefined;
      top.stage = 'go';
      return;
    }
    const costCard = removeFromHand(actor, action.uids[0]);
    if (!costCard) throw new Error('没有这张牌');
    if (top.card) {
      removeFromHand(actor, top.card.uid);
      sendToDiscard(state, top.card);
    }
    sendToDiscard(state, costCard);
    top.card = undefined;
    actor.bonusDraw += 1;
    addMark(actor, 'bored');
    addLog(state, `${actor.name} 打出「不感兴趣」，锦囊失效且下回合多摸 1 张！`);
    emitFx(state, { type: 'block', sourceId: actor.id, targetId: actor.id, defId: '34', amount: 0, label: '不感兴趣' });
    if (hasMark(actor, 'ys')) triggerCombo(state, actor, 'yb', '友商不感兴趣');
    state.stack.pop();
    return;
  }

  if (win.tag === 'rescue' && top?.kind === 'rescue') {
    const dying = getPlayer(state, top.targetId);
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(actor, action.uids[0]);
      if (!card) throw new Error('没有回复牌');
      sendToDiscard(state, card);
      pushPlayedShowcase(state, card, actor.id, dying.id);
      addLog(state, `${actor.name} 打出「${getCardDef(card.defId).name}」救回 ${dying.name}！`, 'heal');
      healKoubei(state, dying, 1, true);
      if (actor.id !== dying.id) checkJdSkill(state, actor, dying);
      top.consecutive = 0;
      if (dying.koubei > 0) state.stack.pop();
      return;
    }
    top.consecutive += 1;
    top.index += 1;
    return;
  }

  if (win.tag === 'cut' && top?.kind === 'choice') {
    const src = getPlayer(state, top.sourceId);
    const tgt = getPlayer(state, top.targetId);
    if (action.option === 'yes' && !action.uids?.[0]) {
      state.window = {
        ...win,
        kind: 'pickCard',
        tag: 'cutCard',
        prompt: `选 1 张手牌交给 ${src.name}（双方各摸 1 张）`,
        cards: toWindowCards(tgt.hand, tgt.id),
        yesLabel: '交出此牌',
        noLabel: '',
      };
      return;
    }
    drawCards(state, src, 2);
    addLog(state, `${tgt.name} 拒绝给牌，${src.name} 直接摸 2 张。`);
    state.stack.pop();
    onTrickResolved(state, src, '20', top.copied);
    return;
  }

  if (win.tag === 'cutCard' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const card = action.uids?.[0] ? removeFromHand(tgt, action.uids[0]) : undefined;
    if (!card) throw new Error('请选择要交出的牌');
    giveHandCard(state, tgt, src, card);
    drawCards(state, src, 1);
    drawCards(state, tgt, 1);
    checkJdSkill(state, src, tgt);
    addLog(state, `${tgt.name} 交出 1 张牌，双方各摸 1 张。`);
    state.stack.pop();
    onTrickResolved(state, src, '20', top.copied);
    return;
  }

  if (win.tag === 'treat' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    if (!action.pass && action.uids?.[0]) {
      const card = removeFromHand(tgt, action.uids[0]);
      if (!card) throw new Error('没有这张牌');
      giveHandCard(state, tgt, src, card);
      drawCards(state, src, 1);
      addLog(state, `${tgt.name} 回请 1 张牌，${src.name} 再摸 1 张。`);
    } else {
      addLog(state, `${tgt.name} 没有回请。`);
    }
    state.stack.pop();
    onTrickResolved(state, src, '23', top.copied);
    return;
  }

  if (win.tag === 'unbrother' && top) {
    const tgt = getPlayer(state, top.targetId);
    state.window = {
      kind: 'pickCard',
      actorId: tgt.id,
      prompt: action.option === 'no' ? '选择 1 张手牌交给对方' : '选择 1 张手牌弃置',
      allowPass: false,
      cards: toWindowCards(tgt.hand, tgt.id),
      playerIds: [],
      tag: action.option === 'no' ? 'unbrotherGive' : 'unbrotherDrop',
      yesLabel: '确认',
      noLabel: '',
    };
    return;
  }

  if ((win.tag === 'unbrotherDrop' || win.tag === 'unbrotherGive') && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const card = action.uids?.[0] ? removeFromHand(tgt, action.uids[0]) : undefined;
    if (!card) throw new Error('要选择 1 张牌');
    if (win.tag === 'unbrotherGive') {
      giveHandCard(state, tgt, src, card);
      addLog(state, `${tgt.name} 将「${getCardDef(card.defId).name}」交给 ${src.name}。`);
    } else {
      sendToDiscard(state, card);
      addLog(state, `${tgt.name} 弃置了「${getCardDef(card.defId).name}」。`);
      onCardsDiscarded(state, tgt, 1);
    }
    state.stack.pop();
    return;
  }

  if (win.tag === 'scroll' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    if (action.option === 'no') {
      const nonAttacks = tgt.hand.filter((c) => getCardDef(c.defId).category !== 'attack');
      state.window = {
        kind: 'pickCard',
        actorId: src.id,
        prompt: `选择 ${tgt.name} 的 1 张非攻击牌弃置`,
        allowPass: false,
        cards: toWindowCards(nonAttacks, tgt.id),
        playerIds: [],
        tag: 'scrollDrop',
        yesLabel: '弃置',
        noLabel: '',
      };
      return;
    }
    tgt.tight = true;
    addLog(state, `${tgt.name} 下回合手牌上限 -1。`);
    state.stack.pop();
    onTrickResolved(state, src, '27', top.copied, tgt);
    return;
  }

  if (win.tag === 'scrollDrop' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const targetCard = tgt.hand.find((c) => c.uid === action.uids?.[0]);
    if (!targetCard || getCardDef(targetCard.defId).category === 'attack') {
      throw new Error('只能弃置非攻击牌');
    }
    removeFromHand(tgt, targetCard.uid);
    sendToDiscard(state, targetCard);
    addLog(state, `${tgt.name} 弃置了「${getCardDef(targetCard.defId).name}」。`);
    onCardsDiscarded(state, tgt, 1);
    state.stack.pop();
    onTrickResolved(state, src, '27', top.copied, tgt);
    return;
  }

  if (win.tag === 'exposeDrop' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const targetCard = action.uids?.[0] ? removeFromHand(tgt, action.uids[0]) : undefined;
    if (!targetCard) throw new Error('请选择要曝光弃置的牌');
    sendToDiscard(state, targetCard);
    addLog(state, `315晚会曝光弃置了 ${tgt.name} 的「${getCardDef(targetCard.defId).name}」！`, 'combo');
    onCardsDiscarded(state, tgt, 1);
    state.stack.pop();
    onTrickResolved(state, src, '54', top.copied, tgt);
    return;
  }

  if (win.tag === 'beat99' && top) {
    const src = getPlayer(state, top.sourceId);
    if (action.option === 'no' && top.targets.length) {
      if (top.targets.length > 1 && !action.targetId) {
        state.window = {
          kind: 'pickPlayer',
          actorId: src.id,
          prompt: '对手手牌数并列最少，选择 1 人令其弃 1 张牌',
          allowPass: false,
          cards: [],
          playerIds: top.targets,
          tag: 'beat99',
          yesLabel: '令其弃牌',
          noLabel: '',
        };
        return;
      }
      const victim = getPlayer(state, action.targetId || top.targets[0]);
      if (victim.hand.length) {
        const smallest = [...victim.hand].sort((a, b) => a.rank - b.rank)[0];
        removeFromHand(victim, smallest.uid);
        sendToDiscard(state, smallest);
        addLog(state, `${victim.name} 被击败 99% 迫弃「${getCardDef(smallest.defId).name}」。`);
        onCardsDiscarded(state, victim, 1);
      }
    } else {
      drawCards(state, src, 1);
      addLog(state, `${src.name} 击败全国 99%，摸 1 张牌。`);
    }
    state.stack.pop();
    return;
  }

  if (win.tag === 'free' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const stolen = action.uids?.[0] ? removeFromHand(tgt, action.uids[0]) : undefined;
    if (!stolen) throw new Error('请选择要白嫖的牌');
    giveHandCard(state, tgt, src, stolen);
    src.drawMod += 1;
    addLog(state, `${src.name} 白嫖了 ${tgt.name} 1 张手牌，下回合少摸 1 张。`);
    state.stack.pop();
    onTrickResolved(state, src, '26', top.copied, tgt);
    return;
  }

  if (win.tag === 'either' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    if (action.option === 'no') {
      dealDirectDamage(state, tgt, 1, src.id);
      state.stack.pop();
      onTrickResolved(state, src, '29', top.copied, tgt);
      return;
    }
    state.window = {
      kind: 'pickCard',
      actorId: tgt.id,
      prompt: '二选一弃牌（1/2）：选择第一张要弃置的手牌',
      allowPass: false,
      cards: toWindowCards(tgt.hand, tgt.id),
      playerIds: [],
      tag: 'eitherDiscard',
      yesLabel: '弃置',
      noLabel: '',
    };
    return;
  }

  if (win.tag === 'eitherDiscard' && top) {
    const tgt = getPlayer(state, top.targetId);
    const src = getPlayer(state, top.sourceId);
    const discarded = action.uids?.[0] ? removeFromHand(tgt, action.uids[0]) : undefined;
    if (!discarded) throw new Error('请选择要弃置的手牌');
    sendToDiscard(state, discarded);
    top.got += 1;
    if (top.got < 2 && tgt.hand.length > 0) {
      state.window = {
        kind: 'pickCard',
        actorId: tgt.id,
        prompt: '二选一弃牌（2/2）：再选择 1 张手牌弃置',
        allowPass: false,
        cards: toWindowCards(tgt.hand, tgt.id),
        playerIds: [],
        tag: 'eitherDiscard',
        yesLabel: '弃置',
        noLabel: '',
      };
      return;
    }
    addLog(state, `${tgt.name} 弃置了 2 张牌，保住口碑。`);
    onCardsDiscarded(state, tgt, top.got);
    state.stack.pop();
    onTrickResolved(state, src, '29', top.copied, tgt);
    return;
  }

  if (win.tag === 'cent' && top?.kind === 'cent') {
    if (action.option === 'no') {
      dealDirectDamage(state, getPlayer(state, top.targets[top.index]), 1, top.sourceId);
      top.index += 1;
      top.stage = '';
      return;
    }
    state.window = {
      kind: 'pickCard',
      actorId: actor.id,
      prompt: '选 1 张手牌交出去',
      allowPass: false,
      cards: toWindowCards(actor.hand, actor.id),
      playerIds: [],
      tag: 'centCard',
      yesLabel: '交出',
      noLabel: '',
    };
    return;
  }

  if (win.tag === 'centCard' && top?.kind === 'cent') {
    const card = action.uids?.[0] ? removeFromHand(actor, action.uids[0]) : undefined;
    if (!card) throw new Error('要交出 1 张牌');
    const src = getPlayer(state, top.sourceId);
    giveHandCard(state, actor, src, card);
    drawCards(state, src, 1);
    top.index += 1;
    top.stage = '';
    return;
  }

  if (win.tag === 'cola' || win.tag === 'forcedDrop') {
    const card = action.uids?.[0] ? removeFromHand(actor, action.uids[0]) : undefined;
    if (!card) throw new Error('需要弃置 1 张牌');
    sendToDiscard(state, card);
    addLog(state, `${actor.name} 弃置了「${getCardDef(card.defId).name}」。`);
    state.stack.pop();
    if (win.tag === 'forcedDrop') {
      onCardsDiscarded(state, actor, 1);
    }
    return;
  }

  if (win.tag === 'wisdom' && top?.kind === 'wisdom') {
    const cards = top.cards ?? [];
    const chosenTop = cards.find((c) => c.uid === action.uids?.[0]) ?? cards[0];
    const otherBottom = cards.find((c) => c !== chosenTop);
    if (otherBottom) state.deck.unshift(otherBottom);
    if (chosenTop) state.deck.push(chosenTop);
    addLog(state, `${actor.name} 发动增智慧：1 张放回牌堆顶，1 张沉底。`);
    state.stack.pop();
    return;
  }

  if (win.tag === 'epic' && top?.kind === 'epic') {
    top.stage = '';
    top.got += 1;
    if (!action.pass && action.targetId) {
      executeTrickEffect(state, top.defId, getPlayer(state, top.sourceId), getPlayer(state, action.targetId), true);
    }
    return;
  }

  if (win.tag === 'harvest' && top?.kind === 'harvest') {
    const pool = top.cards ?? [];
    const idx = pool.findIndex((c) => c.uid === action.uids?.[0]);
    const pickIdx = idx >= 0 ? idx : 0;
    const [picked] = pool.splice(pickIdx, 1);
    if (picked) {
      actor.hand.push(picked);
      addLog(state, `${actor.name} 在拼单中挑走了「${getCardDef(picked.defId).name}」。`);
      const src = state.players.find((p) => p.id === top.sourceId && p.alive);
      if (src && src.id !== actor.id) checkJdSkill(state, src, actor);
    }
    top.index += 1;
    return;
  }

  if (win.tag === 'heatPick') {
    const idx = state.offered.findIndex((c) => c.uid === action.uids?.[0]);
    if (idx < 0) throw new Error('没有这张传说牌');
    const [picked] = state.offered.splice(idx, 1);
    for (const rest of state.offered) state.legends.unshift(rest);
    state.offered = [];
    if (picked) activateLegend(state, actor, picked);
    return;
  }

  throw new Error(`未处理的响应窗口: ${win.tag}`);
}

function resolveStartDelayedAndDraw(state: GameState, player: PlayerState): void {
  let delayedDrawBonus = 0;
  const remaining = [];
  for (const item of player.delayed) {
    if (item.card.defId === '35') {
      delayedDrawBonus -= 1;
      const owner = state.players.find((p) => p.id === item.ownerId && p.alive);
      addLog(state, `判定「永远追不上」：${player.name} 少摸 1 张，${owner ? owner.name + ' 摸 1 张' : ''}。`);
      if (owner) drawCards(state, owner, 1);
      sendToDiscard(state, item.card);
    } else if (item.card.defId === '36') {
      delayedDrawBonus += 2;
      addLog(state, `判定「嘴上嫌弃，下单真香」：${player.name} 多摸 2 张！`, 'skill');
      sendToDiscard(state, item.card);
    } else if (item.card.defId === '59') {
      const judge = popDeck(state);
      sendToDiscard(state, judge);
      if (judge && judge.suit === '♥') {
        addLog(
          state,
          `判定「老板·画大饼」翻出红桃 ${judge.suit}${formatRank(judge.rank)}，${player.name} 识破大饼安然无恙！`,
          'skill'
        );
      } else {
        player.noAttack = true;
        delayedDrawBonus -= 1;
        addLog(
          state,
          `判定「老板·画大饼」翻出 ${judge ? `${judge.suit}${formatRank(judge.rank)}` : '空'}（非红桃）：${player.name} 本回合禁止出攻击牌且少摸 1 张！`,
          'damage'
        );
      }
      sendToDiscard(state, item.card);
    } else if (item.card.defId === '73') {
      const judge = popDeck(state);
      sendToDiscard(state, judge);
      if (judge && judge.suit === '♣') {
        addLog(
          state,
          `判定「调休通知·兵粮寸断」翻出梅花 ${judge.suit}${formatRank(judge.rank)}，${player.name} 成功带薪休假，摸牌不受影响！`,
          'skill'
        );
      } else {
        player.skipDraw = true;
        addLog(
          state,
          `判定「调休通知·兵粮寸断」翻出 ${judge ? `${judge.suit}${formatRank(judge.rank)}` : '空'}（非梅花）：${player.name} 被迫调休，跳过本回合基础摸牌！`,
          'damage'
        );
      }
      sendToDiscard(state, item.card);
    } else {
      remaining.push(item);
    }
  }
  player.delayed = remaining;

  const modeBaseDraw = state.mode === 'blitz' ? 3 : 2;
  const eventDrawBonus = state.worldEvent === 'double_11' ? 1 : 0;
  const baseDraw = player.skipDraw ? 0 : Math.max(0, modeBaseDraw + eventDrawBonus - player.drawMod);
  const drawCount = Math.max(0, baseDraw + countEquip(player, '38') + delayedDrawBonus);
  player.drawMod = 0;
  if (player.bonusDraw > 0) {
    drawCards(state, player, player.bonusDraw);
    player.bonusDraw = 0;
  }
  if (drawCount > 0) drawCards(state, player, drawCount);
  else addLog(state, `${player.name} 本回合基础摸牌为 0。`);
}

function resolveEndDelayed(state: GameState, player: PlayerState): void {
  const remaining = [];
  for (const item of player.delayed) {
    if (item.card.defId === '37') {
      if (item.wait) {
        item.wait = false;
        remaining.push(item);
        continue;
      }
      if (player.playedActive < 3) {
        addLog(state, `判定「996是福报」：${player.name} 出牌不足 3 张，掉 1 点口碑！`, 'damage');
        dealDirectDamage(state, player, 1, item.ownerId);
      } else {
        addLog(state, `判定「996是福报」：${player.name} 已打满 3 张牌，安然度过。`);
      }
      sendToDiscard(state, item.card);
    } else {
      if (item.wait) item.wait = false;
      remaining.push(item);
    }
  }
  player.delayed = remaining;
}

function resolveBeat99(state: GameState, player: PlayerState): void {
  if (!hasEquip(player, '43') || player.used.beat) return;
  player.used.beat = true;
  const counts = alivePlayers(state)
    .map((p) => p.hand.length)
    .sort((a, b) => b - a);
  const secondHighest = counts[1] ?? counts[0] ?? 0;
  if (player.hand.length < secondHighest) return;
  const others = aliveOthers(state, player.id);
  const minOthers = others.length ? Math.min(...others.map((p) => p.hand.length)) : 0;
  const minTargets = others.filter((p) => p.hand.length === minOthers && p.hand.length > 0);
  state.stack.push(createStack('beat', { sourceId: player.id, targets: minTargets.map((p) => p.id) }));
  state.window = {
    kind: 'confirm',
    actorId: player.id,
    prompt: minTargets.length
      ? '击败全国99%：摸 1 张牌，或令手牌最少的对手弃 1 张'
      : '击败全国99%：对手无牌可弃，摸 1 张牌',
    allowPass: false,
    cards: [],
    playerIds: [],
    tag: 'beat99',
    yesLabel: '摸 1 张牌',
    noLabel: minTargets.length ? '令其弃牌' : '摸 1 张',
  };
}

function startNewRound(state: GameState): void {
  state.round += 1;
  state.lastTrick = '';
  state.worldEventUsed = false;
  for (const p of state.players) {
    p.heatGained = 0;
    p.used = {};
  }
  const shouldTriggerEvent =
    state.mode === 'blitz' ? state.round >= 1 : state.round >= 2 && state.round % 2 === 0;
  if (shouldTriggerEvent) {
    const nextEvent = pickNextWorldEvent(randFloat(state), state.worldEvent);
    state.worldEvent = nextEvent;
    const ev = getWorldEventDef(nextEvent);
    if (ev) {
      addLog(state, `【全网热搜·${ev.title}】${ev.summary}`, 'combo');
      addMoment(state, 'combo', `全网热搜：${ev.title}`);
      emitFx(state, {
        type: 'combo',
        sourceId: currentPlayer(state).id,
        targetId: currentPlayer(state).id,
        defId: '',
        amount: 0,
        label: `热搜·${ev.title}`,
      });
    }
  }
}

function startTurn(state: GameState): void {
  const player = currentPlayer(state);
  if (!player.alive) {
    advanceNextTurn(state);
    return;
  }
  if (player.id === state.players[state.anchor]?.id) {
    startNewRound(state);
  }
  player.playedActive = 0;
  player.playsThisTurn = 0;
  player.brandPlaysThisTurn = 0;
  player.attacksUsedThisTurn = 0;
  player.extraDmgTurn = 0;
  player.noBasicDefenseTurn = false;
  player.skipDraw = false;
  player.noAttack = false;
  player.pierce = false;
  player.recastUsedThisTurn = false;
  player.heatDrawUsedThisTurn = false;
  player.used.knife = false;
  player.used.crossbowEquip = false;
  if (player.emo === 1) {
    player.emo = 2;
    player.drawMod += 1;
    addLog(state, `${player.name} 陷入网抑云：少摸 1 张且本回合不能主动出锦囊。`);
  }
  player.marks = player.marks.filter((m) => m.startsWith('done:'));
  player.attacksLeft =
    1 +
    (hasEquip(player, '60') ? 1 : 0) +
    (state.worldEvent === 'layoff_winter' ? 1 : 0);
  player.used.xiaomi = false;
  player.used.pdd = false;
  player.used.attackHeat = false;
  player.used.trickHeat = false;
  addLog(state, `第 ${Math.max(1, state.round)} 轮 · ${player.name} 的回合`, 'turn');
  resolveStartDelayedAndDraw(state, player);
  state.phase = 'play';
}

function beginEndPhase(state: GameState): void {
  const player = currentPlayer(state);
  state.phase = 'end';
  player.endStep = 1;
}

function advanceNextTurn(state: GameState): void {
  const player = currentPlayer(state);
  if (player.emo === 2) player.emo = 0;
  player.tight = false;
  state.turns += 1;
  if (state.turns > 72) {
    const winner = [...alivePlayers(state)].sort(
      (a, b) => b.koubei - a.koubei || b.hand.length - a.hand.length
    )[0];
    state.over = true;
    state.phase = 'over';
    state.window = undefined;
    state.stack = [];
    state.winnerId = winner?.id;
    state.winReason = winner ? `鏖战已久，${winner.name} 口碑领先夺冠！` : '无人存活';
    addMoment(state, 'win', state.winReason);
    addLog(state, state.winReason, 'legend');
    return;
  }
  let guard = 0;
  do {
    state.current = (state.current + 1) % state.players.length;
    guard += 1;
  } while (!currentPlayer(state).alive && guard <= state.players.length);
  state.phase = 'start';
  checkGameOver(state);
}

export function getValidTargets(state: GameState, cardUid: string): string[] {
  if (state.window || state.phase !== 'play') return [];
  const player = currentPlayer(state);
  const card = player.hand.find((c) => c.uid === cardUid);
  if (!card) return [];
  if (!needsTarget(card.defId)) return [];
  return aliveOthers(state, player.id).map((p) => p.id);
}

export function canPlayCard(state: GameState, cardUid: string): boolean {
  if (state.over || state.window || state.phase !== 'play') return false;
  const player = currentPlayer(state);
  if (!player.alive || player.playsThisTurn >= 12) return false;
  const card = player.hand.find((c) => c.uid === cardUid);
  if (!card) return false;
  const def = getCardDef(card.defId);
  if (def.category === 'defense' || def.category === 'reaction') return false;
  if (def.category === 'attack' && (player.attacksLeft <= 0 || player.noAttack)) return false;
  if (player.emo === 2 && (def.category === 'trick' || def.category === 'delayed')) return false;
  if (def.basic && def.category === 'heal' && player.koubei >= player.maxKoubei && state.worldEvent !== 'lie_flat') return false;
  const cost = getCardPlayCost(player, def.id);
  if (player.hand.length < cost + 1) return false;
  if (needsTarget(def.id) && getValidTargets(state, cardUid).length === 0) return false;
  return true;
}

export function canExchangeLegend(state: GameState): boolean {
  if (state.over || state.window || state.phase !== 'play') return false;
  const player = currentPlayer(state);
  return (
    player.alive &&
    player.heat >= (state.heatMax || 6) &&
    !player.legendUsed &&
    state.legends.length > 0 &&
    player.playsThisTurn < 12
  );
}

export function canMulligan(state: GameState): boolean {
  if (state.over || state.window || state.phase !== 'play') return false;
  const player = currentPlayer(state);
  return (
    player.alive &&
    player.human &&
    state.round === 1 &&
    player.mulligansLeft > 0 &&
    player.playsThisTurn === 0 &&
    !player.recastUsedThisTurn &&
    !player.heatDrawUsedThisTurn &&
    player.hand.length > 0
  );
}

export function canRecast(state: GameState, uid?: string): boolean {
  if (state.over || state.window || state.phase !== 'play') return false;
  const player = currentPlayer(state);
  if (!player.alive || player.recastUsedThisTurn || player.playsThisTurn >= 12) return false;
  if (uid) {
    const card = player.hand.find((c) => c.uid === uid);
    if (!card) return false;
    return getCardDef(card.defId).category !== 'legend';
  }
  return player.hand.some((c) => getCardDef(c.defId).category !== 'legend');
}

export function canHeatDraw(state: GameState): boolean {
  if (state.over || state.window || state.phase !== 'play') return false;
  const player = currentPlayer(state);
  return (
    player.alive &&
    !player.heatDrawUsedThisTurn &&
    player.heat >= 2 &&
    player.playsThisTurn < 12
  );
}

export function previewAttackOutcome(
  state: GameState,
  attackerId: string,
  targetId: string,
  defId: string
): AttackPreview | null {
  const def = getCardDef(defId);
  if (def.category !== 'attack') return null;
  const attacker = state.players.find((p) => p.id === attackerId);
  const target = state.players.find((p) => p.id === targetId);
  if (!attacker || !target || !target.alive) return null;

  let dmg = def.id === '12' ? 2 : 1;
  const notes: string[] = [];

  if (def.id === '50' && target.hand.length >= 4) {
    dmg = 2;
    notes.push('富哥背刺');
  }
  if (def.id === '64' && (target.equips.length > 0 || target.koubei >= target.maxKoubei)) {
    dmg = 2;
    notes.push('酱香重击');
  }
  if (attacker.attackBonus > 0) {
    dmg += attacker.attackBonus;
    notes.push(`蓄力+${attacker.attackBonus}`);
  }
  if (attacker.extraDmgTurn > 0) {
    dmg += attacker.extraDmgTurn;
  }
  if (hasHero(attacker, 'meituan') && !attacker.used.meituan && target.hand.length > attacker.hand.length) {
    dmg += 1;
    notes.push('杀熟+1');
  }
  if (state.worldEvent === '315_night') {
    dmg += 1;
    notes.push('315+1');
  }
  if (state.worldEvent === 'traffic_cap') {
    const maxHeat = Math.max(0, ...alivePlayers(state).map((p) => p.heat));
    if (maxHeat > 0 && target.heat === maxHeat) {
      dmg += 1;
      notes.push('限流+1');
    }
  }

  const unblockable =
    attacker.pierce || (def.id === '66' && attacker.koubei < target.koubei);
  const ignoresArmor = hasEquip(attacker, '74') && hasEquip(target, '61');
  const breaksEquip = def.id === '48' && target.equips.length > 0;

  if (unblockable) notes.push('不可防御');
  if (breaksEquip) notes.push('先拆装备');
  if (ignoresArmor) notes.push('无视护甲');

  return {
    expectedDamage: dmg,
    unblockable,
    ignoresArmor,
    breaksEquip,
    notes,
  };
}

function combinations(items: string[], k: number): (string[] | undefined)[] {
  if (k <= 0) return [undefined];
  if (items.length < k) return [];
  const res: string[][] = [];
  const rec = (start: number, acc: string[]) => {
    if (res.length > 24) return;
    if (acc.length === k) {
      res.push([...acc]);
      return;
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return res;
}

export function getLegalActions(state: GameState): GameAction[] {
  if (state.over) return [];

  if (state.window) {
    const win = state.window;
    const actions: GameAction[] = [];
    if (win.allowPass) actions.push({ type: 'window', pass: true, uids: [] });
    if (win.kind === 'confirm') {
      actions.push({ type: 'window', option: 'yes', uids: [] });
      actions.push({ type: 'window', option: 'no', uids: [] });
      return actions;
    }
    if (win.kind === 'pickPlayer') {
      for (const pid of win.playerIds) {
        actions.push({ type: 'window', targetId: pid, uids: [] });
      }
      return actions;
    }
    if (win.tag === 'react') {
      const actor = getPlayer(state, win.actorId);
      const top = state.stack[state.stack.length - 1];
      for (const card of win.cards) {
        if (card.defId === '33' && top) {
          for (const other of aliveOthers(state, top.sourceId)) {
            if (other.id !== actor.id) {
              actions.push({ type: 'window', uids: [card.uid], targetId: other.id });
            }
          }
        } else if (card.defId === '34') {
          for (const extra of actor.hand.filter((c) => c.uid !== card.uid)) {
            actions.push({ type: 'window', uids: [card.uid, extra.uid] });
          }
        } else {
          actions.push({ type: 'window', uids: [card.uid] });
        }
      }
      if (win.canApple) {
        for (const extra of actor.hand) {
          actions.push({ type: 'window', option: 'apple', uids: [extra.uid] });
        }
      }
      if (win.canCloth) {
        for (const extra of actor.hand) {
          actions.push({ type: 'window', option: 'cloth', uids: [extra.uid] });
        }
      }
      return actions;
    }
    for (const card of win.cards) {
      actions.push({ type: 'window', uids: [card.uid] });
    }
    return actions;
  }

  const player = currentPlayer(state);
  if (!player.alive) return [];

  if (state.phase === 'discard') {
    const need = discardNeeded(player, state);
    if (need <= 0) return [];
    return [{ type: 'discard', uids: player.hand.slice(0, need).map((c) => c.uid) }];
  }

  if (state.phase !== 'play') return [];

  const actions: GameAction[] = [{ type: 'end' }];
  if (canExchangeLegend(state)) actions.push({ type: 'heat' });
  if (canMulligan(state)) actions.push({ type: 'mulligan' });
  if (canHeatDraw(state)) actions.push({ type: 'heatDraw' });
  if (canRecast(state)) {
    for (const card of player.hand) {
      if (getCardDef(card.defId).category !== 'legend') {
        actions.push({ type: 'recast', uid: card.uid });
      }
    }
  }
  if (player.playsThisTurn >= 12) return actions;

  for (const card of player.hand) {
    if (!canPlayCard(state, card.uid)) continue;
    const cost = getCardPlayCost(player, card.defId);
    const targets = needsTarget(card.defId) ? getValidTargets(state, card.uid) : [undefined];
    const extras = combinations(
      player.hand.filter((c) => c.uid !== card.uid).map((c) => c.uid),
      cost
    );
    for (const extraUids of extras) {
      for (const targetId of targets) {
        actions.push({ type: 'play', uid: card.uid, targetId, extraUids });
      }
    }
  }
  return actions;
}

function executeCardPlay(
  state: GameState,
  actor: PlayerState,
  card: CardInstance,
  targetId?: string
): void {
  const def = getCardDef(card.defId);
  actor.playsThisTurn += 1;
  actor.playedActive += 1;
  actor.cardsPlayed += 1;
  if (!def.basic && def.category !== 'legend') {
    actor.brandPlaysThisTurn += 1;
  }
  state.cardFame[def.id] = (state.cardFame[def.id] ?? 0) + 1;
  addLog(
    state,
    targetId
      ? `${actor.name} 对 ${getPlayer(state, targetId).name} 打出「${def.name}」。`
      : `${actor.name} 打出「${def.name}」。`
  );

  // 肯德基【V我五十】：每轮 1 次，出牌阶段打出第 2 张非基础品牌牌时摸 1 张，并令手牌最多对手弃 1 牌（多 >=2 张改为顺走）
  if (hasHero(actor, 'kfc') && !actor.used.kfc && actor.brandPlaysThisTurn === 2 && def.category !== 'legend') {
    actor.used.kfc = true;
    triggerSkillFx(state, actor, 'V我五十', 'kfc');
    addMoment(state, 'skill', `${actor.name} 发动「V我五十」`);
    drawCards(state, actor, 1);
    const richOpps = aliveOthers(state, actor.id)
      .filter((p) => p.hand.length > 0)
      .sort((a, b) => b.hand.length - a.hand.length);
    const victim = richOpps[0];
    if (victim) {
      const idx = Math.floor(randFloat(state) * victim.hand.length);
      const [taken] = victim.hand.splice(idx, 1);
      if (taken) {
        if (victim.hand.length + 1 >= actor.hand.length + 2) {
          giveHandCard(state, victim, actor, taken);
          addLog(state, `${actor.name} 发动「V我五十」：摸 1 张并顺走大户 ${victim.name} 的「${getCardDef(taken.defId).name}」！`, 'skill');
        } else {
          sendToDiscard(state, taken);
          addLog(state, `${actor.name} 发动「V我五十」：摸 1 张并迫使 ${victim.name} 弃置「${getCardDef(taken.defId).name}」！`, 'skill');
          onCardsDiscarded(state, victim, 1);
        }
      }
    } else {
      addLog(state, `${actor.name} 发动「V我五十」：摸 1 张牌！`, 'skill');
    }
  }

  if (def.category !== 'legend') {
    pushPlayedShowcase(state, card, actor.id, targetId);
    emitFx(state, {
      type: 'play',
      sourceId: actor.id,
      targetId: targetId || actor.id,
      defId: def.id,
      amount: 0,
      label: def.name,
    });
  }

  if (def.category === 'attack') {
    actor.attacksLeft -= 1;
    actor.attacksUsedThisTurn += 1;
    if (actor.attacksUsedThisTurn === 2 && hasEquip(actor, '60')) {
      actor.drawMod += 1;
      addLog(state, `${actor.name} 触发「百亿补贴连弩」连射代价：下回合少摸 1 张牌。`);
    }
    const targetPlayer = targetId ? getPlayer(state, targetId) : undefined;
    // 比亚迪·电比油低：先拆毁目标 1 张装备再结算伤害
    if (def.id === '48' && targetPlayer && targetPlayer.equips.length > 0) {
      const brokenEq = dismantleOneEquip(state, targetPlayer);
      if (brokenEq) {
        addLog(
          state,
          `「电比油低」破甲：强行拆毁了 ${targetPlayer.name} 的装备「${getCardDef(brokenEq.defId).name}」！`,
          'combo'
        );
        triggerBydSkill(state, actor, '电比油低破甲');
      }
    }
    let dmg = def.id === '12' ? 2 : 1;
    // 钟薛高·雪糕刺客：目标手牌 >= 4 时造成 2 点重击伤害
    if (def.id === '50' && targetPlayer && targetPlayer.hand.length >= 4) {
      dmg = 2;
      addLog(state, `「雪糕刺客」背刺富哥（手牌 ${targetPlayer.hand.length} 张）：伤害提升至 2 点！`, 'combo');
    }
    // 瑞幸×茅台·酱香拿铁：目标有装备或满口碑时造成 2 点烈火重击
    if (def.id === '64' && targetPlayer && (targetPlayer.equips.length > 0 || targetPlayer.koubei >= targetPlayer.maxKoubei)) {
      dmg = 2;
      addLog(state, `「酱香拿铁」烈火重击：目标满口碑或身披装备，伤害提升至 2 点！`, 'combo');
    }
    if (actor.attackBonus > 0) {
      dmg += actor.attackBonus;
      actor.attackBonus = 0;
    }
    if (actor.extraDmgTurn > 0) {
      dmg += actor.extraDmgTurn;
    }
    if (state.worldEvent === '315_night') {
      dmg += 1;
      addLog(state, `【热搜·315维权夜】火药味升级：本次攻击伤害 +1！`, 'combo');
    }
    if (state.worldEvent === 'traffic_cap' && targetPlayer) {
      const maxHeat = Math.max(0, ...alivePlayers(state).map((p) => p.heat));
      if (maxHeat > 0 && targetPlayer.heat === maxHeat) {
        dmg += 1;
        addLog(state, `【热搜·全网限流】枪打出头鸟（热度最高）：对 ${targetPlayer.name} 伤害 +1！`, 'combo');
      }
    }
    let pierce = actor.pierce;
    actor.pierce = false;
    // 海底捞·科目三社死：口碑严格低于目标时不可防御
    if (def.id === '66' && targetPlayer && actor.koubei < targetPlayer.koubei) {
      pierce = true;
      addLog(state, `「科目三社死」逆风强命：口碑低于 ${targetPlayer.name}，本次攻击不可被防御！`, 'combo');
    }
    state.stack.push(
      createStack('attack', {
        sourceId: actor.id,
        targetId: targetId || '',
        amount: dmg,
        defId: def.id,
        stage: pierce ? 'hit' : '',
      })
    );
    if (pierce && def.id !== '66') addLog(state, '「没有之一」生效：此次攻击不可防御！', 'skill');
  } else if (def.category === 'heal') {
    executeHealEffect(state, actor, def.id, targetId ? getPlayer(state, targetId) : undefined, false);
  } else if (def.category === 'equip') {
    actor.equips.push(card);
    if (def.id === '60' && !actor.used.crossbowEquip) {
      actor.used.crossbowEquip = true;
      actor.attacksLeft += 1;
    }
    addLog(state, `${actor.name} 装备了「${def.name}」。`, 'skill');
    triggerBydSkill(state, actor, '穿戴装备');
  } else if (def.category === 'legend') {
    activateLegend(state, actor, card);
  } else if (needsTarget(def.id)) {
    state.stack.push(
      createStack('trick', {
        sourceId: actor.id,
        targetId: targetId || '',
        defId: def.id,
      })
    );
  } else {
    executeTrickEffect(state, def.id, actor, undefined, false);
  }
}

function applyActionMut(state: GameState, action: GameAction): void {
  if (state.over) throw new Error('对局已结束');
  if (state.window) {
    if (action.type !== 'window') throw new Error('请先响应当前窗口');
    resolveWindowAction(state, action);
    return;
  }

  const player = currentPlayer(state);
  if (action.type === 'end') {
    if (state.phase !== 'play') throw new Error('当前无法结束回合');
    beginEndPhase(state);
    return;
  }

  if (action.type === 'discard') {
    if (state.phase !== 'discard') throw new Error('当前无需弃牌');
    const need = discardNeeded(player, state);
    if (action.uids.length !== need) throw new Error(`需要弃置 ${need} 张牌`);
    for (const uid of action.uids) {
      const removed = removeFromHand(player, uid);
      if (!removed) throw new Error('弃牌不在手牌中');
      sendToDiscard(state, removed);
    }
    addLog(state, `${player.name} 弃置了 ${action.uids.length} 张牌。`);
    onCardsDiscarded(state, player, action.uids.length);
    return;
  }

  if (action.type === 'mulligan') {
    if (!canMulligan(state)) throw new Error('当前无法使用手气卡');
    const count = player.hand.length;
    while (player.hand.length) {
      const c = player.hand.pop();
      if (c) state.deck.push(c);
    }
    shuffle(state, state.deck);
    player.mulligansLeft -= 1;
    drawCards(state, player, count, true);
    addLog(
      state,
      `${player.name} 动用「手气卡」重换 ${count} 张起手牌（剩余 ${player.mulligansLeft} 次）！`,
      'skill'
    );
    return;
  }

  if (action.type === 'recast') {
    if (!canRecast(state, action.uid)) throw new Error('当前无法重铸该卡牌');
    const removed = removeFromHand(player, action.uid);
    if (!removed) throw new Error('手里没有这张牌');
    player.recastUsedThisTurn = true;
    sendToDiscard(state, removed);
    addLog(state, `${player.name} 重铸「${getCardDef(removed.defId).name}」，换摸 1 张新牌。`, 'skill');
    onCardsDiscarded(state, player, 1);
    drawCards(state, player, 1, true);
    return;
  }

  if (action.type === 'heatDraw') {
    if (!canHeatDraw(state)) throw new Error('当前无法买热搜急抽');
    player.heat -= 2;
    player.heatDrawUsedThisTurn = true;
    addLog(state, `${player.name} 消耗 2 点热度「买热搜急抽」，立刻摸 2 张牌！`, 'combo');
    drawCards(state, player, 2);
    return;
  }

  if (action.type === 'heat') {
    if (!canExchangeLegend(state)) throw new Error('当前无法兑换传说');
    const heatCost = state.heatMax || 6;
    player.heat -= heatCost;
    player.legendUsed = true;
    const offered = [state.legends.pop(), state.legends.pop()].filter(
      (c): c is CardInstance => Boolean(c)
    );
    addLog(state, `${player.name} 消耗 ${heatCost} 点热度兑换传说牌！`, 'legend');
    addMoment(state, 'heat', `${player.name} 热度满 ${heatCost} 兑换传说`);
    if (offered.length === 1) {
      activateLegend(state, player, offered[0]);
      return;
    }
    state.offered = offered;
    state.window = {
      kind: 'pickCard',
      actorId: player.id,
      prompt: '翻出 2 张传说牌，选 1 张立刻发动，另一张沉底',
      allowPass: false,
      cards: toWindowCards(offered, 'legend'),
      playerIds: [],
      tag: 'heatPick',
      yesLabel: '发动传说',
      noLabel: '',
    };
    return;
  }

  if (action.type === 'play') {
    if (state.phase !== 'play') throw new Error('当前不在出牌阶段');
    const card = player.hand.find((c) => c.uid === action.uid);
    if (!card) throw new Error('手里没有这张牌');
    if (!canPlayCard(state, card.uid)) throw new Error('当前无法打出这张牌');
    const def = getCardDef(card.defId);
    const cost = getCardPlayCost(player, def.id);
    const extras = [...(action.extraUids ?? [])];
    if (extras.length < cost) throw new Error(`还需要额外弃置 ${cost} 张手牌`);
    if (player.surcharge && (def.category === 'trick' || def.category === 'delayed')) {
      const surchargeUid = extras.shift();
      const sCard = surchargeUid ? removeFromHand(player, surchargeUid) : undefined;
      if (!sCard) throw new Error('额外代价牌不在手牌中');
      sendToDiscard(state, sCard);
      player.surcharge = false;
    }
    for (const uid of extras) {
      const removed = removeFromHand(player, uid);
      if (!removed) throw new Error('弃牌不在手牌中');
      sendToDiscard(state, removed);
    }
    const played = removeFromHand(player, card.uid);
    if (!played) throw new Error('出牌失败');
    if (def.category !== 'equip' && def.category !== 'legend') {
      sendToDiscard(state, played);
    }
    if (needsTarget(def.id)) {
      if (!action.targetId || !aliveOthers(state, player.id).some((p) => p.id === action.targetId)) {
        throw new Error('请选择合法目标');
      }
    }
    executeCardPlay(state, player, played, action.targetId);
  }
}

function advanceAutoSteps(state: GameState): void {
  let guard = 0;
  while (!state.over && guard++ < 2000) {
    checkNeteaseEmptyHand(state);
    if (state.window) {
      const legal = getLegalActions(state);
      if (!legal.some((a) => !(a.type === 'window' && a.pass))) {
        resolveWindowAction(state, { type: 'window', pass: true, uids: [] });
        continue;
      }
      return;
    }
    if (state.stack.length) {
      resolveTopStack(state);
      continue;
    }
    if (state.phase === 'start') {
      startTurn(state);
      continue;
    }
    if (state.phase === 'end') {
      const player = currentPlayer(state);
      if (player.endStep === 1) {
        resolveEndDelayed(state, player);
        player.endStep = 2;
        continue;
      }
      if (player.endStep === 2) {
        // 茅台【酱香护城河】：回合结束未出攻击牌则回 1 口碑（满血改为摸 1 牌并 +1 热度）
        if (player.alive && hasHero(player, 'moutai') && !player.used.moutai && player.attacksUsedThisTurn === 0) {
          player.used.moutai = true;
          triggerSkillFx(state, player, '酱香护城河', 'moutai');
          addMoment(state, 'skill', `${player.name} 发动「酱香护城河」`);
          if (player.koubei < player.maxKoubei) {
            addLog(state, `${player.name} 发动「酱香护城河」：本回合未出攻击，回复 1 点口碑！`, 'heal');
            healKoubei(state, player, 1, false);
          } else {
            addLog(state, `${player.name} 发动「酱香护城河」：满口碑未出攻击，摸 1 张牌并 +1 热度！`, 'skill');
            drawCards(state, player, 1);
            gainHeat(state, player, 1, '酱香护城河');
          }
        }
        // 佛系躺平周末：满口碑结束回合 +1 热度
        if (player.alive && state.worldEvent === 'lie_flat' && player.koubei >= player.maxKoubei) {
          gainHeat(state, player, 1, '佛系躺平周末');
        }
        // 顺丰·次日达铁骑：回合结束摸 1 张牌
        if (player.alive && hasEquip(player, '75') && !player.used.sfExpress) {
          player.used.sfExpress = true;
          addLog(state, `${player.name} 的「顺丰·次日达铁骑」生效：回合结束额外摸 1 张牌！`, 'skill');
          drawCards(state, player, 1);
        }
        resolveBeat99(state, player);
        player.endStep = 3;
        continue;
      }
      player.pierce = false;
      player.noAttack = false;
      player.endStep = 0;
      state.phase = 'discard';
      continue;
    }
    if (state.phase === 'play' && currentPlayer(state).playsThisTurn >= 12) {
      beginEndPhase(state);
      continue;
    }
    if (state.phase === 'discard') {
      const player = currentPlayer(state);
      if (!player.alive || discardNeeded(player, state) <= 0) {
        advanceNextTurn(state);
        continue;
      }
      return;
    }
    if (state.phase === 'play' || state.phase === 'over') return;
  }
}

export function stepGame(state: GameState, action: GameAction): GameState {
  const next = structuredClone(state);
  applyActionMut(next, action);
  advanceAutoSteps(next);
  return next;
}

function ensureOpeningCard(state: GameState, player: PlayerState, defId: string): void {
  if (player.hand.some((c) => c.defId === defId)) return;
  const idx = state.deck.findIndex((c) => c.defId === defId);
  if (idx < 0) return;
  const [card] = state.deck.splice(idx, 1);
  const swapOut = player.hand.pop();
  if (swapOut) state.deck.push(swapOut);
  if (card) player.hand.push(card);
}

function createPlayer(
  id: string,
  characterId: string,
  human: boolean,
  options: { secondaryCharacterId?: string; maxKoubeiOverride?: number } = {}
): PlayerState {
  const hero = getHeroDef(characterId);
  const secondary = options.secondaryCharacterId
    ? getHeroDef(options.secondaryCharacterId)
    : undefined;
  const duoSynergy = Boolean(secondary && secondary.faction === hero.faction);
  const maxHp = options.maxKoubeiOverride ?? hero.hp;
  return {
    id,
    name: secondary ? `${hero.name}·${secondary.name}` : hero.name,
    human,
    characterId,
    secondaryCharacterId: secondary?.id,
    duoSynergy,
    koubei: maxHp,
    maxKoubei: maxHp,
    heat: duoSynergy ? 1 : 0,
    hand: [],
    equips: [],
    delayed: [],
    alive: true,
    attacksLeft: 1,
    attacksUsedThisTurn: 0,
    playedActive: 0,
    playsThisTurn: 0,
    brandPlaysThisTurn: 0,
    drawMod: 0,
    bonusDraw: 0,
    skipDraw: false,
    attackBonus: 0,
    extraDmgTurn: 0,
    noBasicDefenseTurn: false,
    pierce: false,
    noAttack: false,
    surcharge: false,
    emo: 0,
    tight: false,
    heatGained: 0,
    legendUsed: false,
    mulligansLeft: human ? 2 : 0,
    recastUsedThisTurn: false,
    heatDrawUsedThisTurn: false,
    marks: [],
    used: {},
    endStep: 0,
    damageDealt: 0,
    cardsPlayed: 0,
  };
}

export interface CreateGameOptions {
  seed?: number;
  mode?: GameMode;
  difficulty?: Difficulty;
  humanCharacterId?: string;
  humanSecondaryCharacterId?: string;
  characterIds?: string[];
  secondaryCharacterIds?: string[];
  tutorial?: boolean;
  aiOnly?: boolean;
}

export function createGame(options: CreateGameOptions = {}): GameState {
  const seed = options.seed ?? Math.floor(Date.now() % 1_000_000) + 7;
  const mode: GameMode = options.mode ?? 'standard';
  const heatMax = mode === 'blitz' ? 4 : 6;

  let picked = (options.characterIds ?? []).slice(0, 3);
  if (picked.length < 3) picked = draftHeroChoices(seed);
  if (options.humanCharacterId) {
    const others = picked.filter((id) => id !== options.humanCharacterId);
    const pool = HEROES.map((h) => h.id).filter(
      (id) => id !== options.humanCharacterId && !others.includes(id)
    );
    picked = [options.humanCharacterId, ...others, ...pool].slice(0, 3);
  }

  let secondaryPicked: (string | undefined)[] = [undefined, undefined, undefined];
  if (mode === 'duo') {
    const taken = new Set<string>(picked);
    const presetSecondaries = options.secondaryCharacterIds ?? [];
    const remainingPool = HEROES.map((h) => h.id).filter((id) => !taken.has(id));
    // Deterministically shuffle remaining pool for AI secondary generals
    let r = (seed ^ 0x5f3759df) || 1;
    for (let i = remainingPool.length - 1; i > 0; i--) {
      const step = nextRand(r);
      r = step.rng;
      const j = Math.floor(step.value * (i + 1));
      const tmp = remainingPool[i];
      remainingPool[i] = remainingPool[j];
      remainingPool[j] = tmp;
    }

    const pickSecondary = (idx: number, preferred?: string): string => {
      if (preferred && !taken.has(preferred) && HEROES.some((h) => h.id === preferred)) {
        taken.add(preferred);
        return preferred;
      }
      const nextId = remainingPool.find((id) => !taken.has(id)) ?? HEROES[0].id;
      taken.add(nextId);
      return nextId;
    };

    secondaryPicked = [
      pickSecondary(0, options.humanSecondaryCharacterId ?? presetSecondaries[0]),
      pickSecondary(1, presetSecondaries[1]),
      pickSecondary(2, presetSecondaries[2]),
    ];
  }

  const state: GameState = {
    rng: seed || 1,
    mode,
    difficulty: options.difficulty ?? 'normal',
    heatMax,
    players: [],
    current: 0,
    deck: [],
    discard: [],
    legends: [],
    phase: 'start',
    stack: [],
    log: [],
    logSeq: 0,
    moments: [],
    round: 0,
    turns: 0,
    over: false,
    uidSeq: 0,
    tutorial: Boolean(options.tutorial && !options.aiOnly),
    choices: picked,
    anchor: 0,
    lastTrick: '',
    offered: [],
    fx: [],
    recentPlayed: [],
    cardFame: {},
  };

  for (const def of DECK_CARDS) {
    for (const pip of def.pips) {
      state.deck.push(createCard(state, def.id, pip.suit, pip.rank));
    }
  }
  shuffle(state, state.deck);

  for (const def of LEGEND_CARDS) {
    state.legends.push(createCard(state, def.id, '', 0));
  }
  shuffle(state, state.legends);

  picked.forEach((heroId, idx) => {
    state.players.push(
      createPlayer(`p${idx}`, heroId, !options.aiOnly && idx === 0, {
        secondaryCharacterId: secondaryPicked[idx],
        maxKoubeiOverride: mode === 'blitz' ? 3 : undefined,
      })
    );
  });

  const openingHandSize = mode === 'blitz' ? 5 : 4;
  for (let i = 0; i < openingHandSize; i++) {
    for (const pl of state.players) {
      drawCards(state, pl, 1, true);
    }
  }
  // 珠联璧合：双将同势力额外多摸 1 张起手牌
  for (const pl of state.players) {
    if (pl.duoSynergy) {
      drawCards(state, pl, 1, true);
    }
  }

  if (state.tutorial) {
    ensureOpeningCard(state, state.players[0], '09');
    ensureOpeningCard(state, state.players[0], '21');
  }

  if (mode === 'duo') {
    addLog(state, '【双将国战】主副双将同时生效！同势力触发「珠联璧合」（初始热度 +1、多摸 1 起手牌）。', 'system');
    for (const pl of state.players) {
      if (pl.duoSynergy) {
        addLog(state, `${pl.name} 触发「珠联璧合」：初始热度 +1 且多摸 1 张起手牌！`, 'combo');
      }
    }
  } else if (mode === 'blitz') {
    addLog(state, '【热搜风暴】初始口碑 3 · 起手 5 牌 · 每回合摸 3 · 热度满 4 即可兑换传说！', 'system');
  } else {
    addLog(state, '三人开局，初始口碑 4 点。最后留存者加冕梗王！', 'system');
  }

  advanceAutoSteps(state);
  return state;
}
