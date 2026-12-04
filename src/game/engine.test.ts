import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canHeatDraw,
  canMulligan,
  canPlayCard,
  canRecast,
  createGame,
  handLimit,
  previewAttackOutcome,
  stepGame,
} from './engine';
import { chooseAiAction } from './ai';
import { createEmptyCareerStats, evaluateMatchRecord } from './stats';

test('initializes 3-player game with 4 HP, 4 starting cards, and first player draws 2', () => {
  const state = createGame({ seed: 42, humanCharacterId: 'huawei', tutorial: false });
  assert.equal(state.players.length, 3);
  assert.equal(state.players[0].characterId, 'huawei');
  assert.equal(state.players[0].koubei, 4);
  assert.equal(state.players[0].hand.length, 6); // 4 starting + 2 draw on turn 1
  assert.equal(state.players[1].hand.length, 4);
  assert.equal(state.players[2].hand.length, 4);
  assert.equal(state.phase, 'play');
  assert.equal(state.round, 1);
});

test('handLimit respects 360 Family Bucket (-1) and Li Auto Big Sofa (+2)', () => {
  const state = createGame({ seed: 11, humanCharacterId: 'xiaomi' });
  const p = state.players[0];
  assert.equal(handLimit(p), 4);
  p.equips.push({ uid: 'eq-42', defId: '42', suit: '♦', rank: 3 });
  assert.equal(handLimit(p), 6);
  p.equips.push({ uid: 'eq-38', defId: '38', suit: '♦', rank: 4 });
  assert.equal(handLimit(p), 5);
  p.tight = true;
  assert.equal(handLimit(p), 4);
});

test('attack hits target, triggers Huawei Wow skill (+1 extra heat) capped at 2/round', () => {
  const state = createGame({ seed: 99, humanCharacterId: 'huawei', tutorial: false });
  const p0 = state.players[0];
  const p1 = state.players[1];
  // Clear opponent defense cards so attack hits cleanly
  p1.hand = [{ uid: 'dummy-1', defId: 'b1', suit: '♠', rank: 5 }];
  const atkCard = { uid: 'test-atk-10', defId: '10', suit: '♠', rank: 8 };
  p0.hand = [atkCard];

  assert.equal(canPlayCard(state, atkCard.uid), true);
  const next = stepGame(state, { type: 'play', uid: atkCard.uid, targetId: p1.id });
  assert.equal(next.players[1].koubei, 3);
  // 10 gives +1, attack hit gives +1, Huawei passive gives +1 -> capped at 2 per round
  assert.equal(next.players[0].heat, 2);
  assert.equal(next.players[0].heatGained, 2);
  assert.ok(next.fx.some((f) => f.type === 'damage' && f.targetId === p1.id));
  assert.ok(next.fx.some((f) => f.type === 'skill' && f.label === '哇声一片'));
});

test('defense blocks attack and triggers 360 High Risk Alert draw + Nvidia Knife follow-up', () => {
  const state = createGame({ seed: 105, humanCharacterId: 'xiaomi', characterIds: ['xiaomi', 's360', 'apple'] });
  const p0 = state.players[0];
  const p1 = state.players[1];
  p0.equips.push({ uid: 'eq-knife', defId: '41', suit: '♥', rank: 5 });
  const atk = { uid: 'atk-b1', defId: 'b1', suit: '♠', rank: 7 };
  p0.hand = [atk];
  const def = { uid: 'def-b2', defId: 'b2', suit: '♦', rank: 2 };
  p1.hand = [def];

  const afterPlay = stepGame(state, { type: 'play', uid: atk.uid, targetId: p1.id });
  assert.equal(afterPlay.window?.tag, 'defense');
  assert.equal(afterPlay.window?.actorId, p1.id);

  const afterDef = stepGame(afterPlay, { type: 'window', uids: [def.uid] });
  assert.equal(afterDef.players[1].koubei, 4); // blocked!
  assert.equal(afterDef.players[1].hand.length, 1); // 360 drew 1 card on successful defense!
  assert.equal(afterDef.players[0].attacksLeft, 1); // Nvidia knife granted 1 extra attack!
});

test('6 heat exchanges into legend and Huawei Yaoyao Lingxian wins when unblocked', () => {
  const state = createGame({ seed: 77, humanCharacterId: 'huawei' });
  state.players[0].heat = 6;
  state.legends = [{ uid: 'leg-44', defId: '44', suit: '', rank: 0 }];
  // Remove defenses from opponents
  state.players[1].hand = [];
  state.players[2].hand = [];

  const next = stepGame(state, { type: 'heat' });
  assert.equal(next.over, true);
  assert.equal(next.winnerId, 'p0');
  assert.ok(next.winReason?.includes('遥遥领先'));
});

test('full 3-AI simulated match completes cleanly without throwing', () => {
  let state = createGame({ seed: 2026, aiOnly: true, difficulty: 'normal' });
  let steps = 0;
  while (!state.over && steps < 600) {
    const action = chooseAiAction(state);
    assert.ok(action, `AI must return a legal action at step ${steps}`);
    state = stepGame(state, action);
    steps += 1;
  }
  assert.equal(state.over, true, 'Game should conclude within 600 AI actions');
  assert.ok(state.winnerId, 'Game should have a winner');
});

test('new hero passives: Meituan (+1 dmg vs rich hand), Mixue (draw 2 on dmg), Baidu (feedback steal)', () => {
  const state = createGame({
    seed: 315,
    humanCharacterId: 'meituan',
    characterIds: ['meituan', 'mixue', 'baidu'],
    tutorial: false,
  });
  const meituan = state.players[0];
  const mixue = state.players[1];
  const baidu = state.players[2];

  // Meituan has 1 card, Mixue has 5 non-defense cards -> Meituan deals +1 extra damage (2 total)
  // Mixue has >= 4 cards -> triggers 隔夜柠檬 high-hand branch: draws 1 card & gains +1 heat
  meituan.hand = [{ uid: 'm-atk', defId: 'b1', suit: '♠', rank: 9 }];
  mixue.hand = [
    { uid: 'x1', defId: 'b1', suit: '♠', rank: 2 },
    { uid: 'x2', defId: 'b1', suit: '♣', rank: 3 },
    { uid: 'x3', defId: 'b1', suit: '♠', rank: 4 },
    { uid: 'x4', defId: 'b1', suit: '♣', rank: 5 },
    { uid: 'x5', defId: 'b1', suit: '♠', rank: 6 },
  ];
  const afterMeituan = stepGame(state, { type: 'play', uid: 'm-atk', targetId: mixue.id });
  assert.equal(afterMeituan.players[1].koubei, 2, 'Meituan should deal 2 dmg vs higher hand count');
  assert.equal(afterMeituan.players[1].hand.length, 6, 'Mixue with >=4 cards should draw 1');
  assert.equal(afterMeituan.players[1].heat, 1, 'Mixue with >=4 cards should gain +1 heat');

  // Baidu feedback: when damaged by attacker with hand cards, steals 1 card from attacker
  // Also verify Mixue low-hand (<4 cards) draws 2 cards
  const state2 = createGame({
    seed: 316,
    humanCharacterId: 'huawei',
    characterIds: ['huawei', 'baidu', 'mixue'],
    tutorial: false,
  });
  state2.players[0].hand = [
    { uid: 'h-atk', defId: 'b1', suit: '♠', rank: 9 },
    { uid: 'h-loot', defId: '10', suit: '♥', rank: 10 },
  ];
  state2.players[1].hand = [];
  const afterBaidu = stepGame(state2, { type: 'play', uid: 'h-atk', targetId: 'p1' });
  assert.equal(afterBaidu.players[1].koubei, 3);
  assert.equal(afterBaidu.players[1].hand.length, 1, 'Baidu should steal 1 card from attacker');
  assert.equal(afterBaidu.players[0].hand.length, 0);

  const state3 = createGame({
    seed: 317,
    humanCharacterId: 'huawei',
    characterIds: ['huawei', 'mixue', 'baidu'],
    tutorial: false,
  });
  state3.players[0].hand = [{ uid: 'h-atk2', defId: 'b1', suit: '♠', rank: 9 }];
  state3.players[1].hand = [{ uid: 'm-1', defId: 'b1', suit: '♠', rank: 2 }];
  const afterMixueLow = stepGame(state3, { type: 'play', uid: 'h-atk2', targetId: 'p1' });
  assert.equal(afterMixueLow.players[1].hand.length, 3, 'Mixue with <4 cards should draw 2');
});

test('Tesla shield-break & 52 Nanshan Lawsuit counterplay & 54 315 Expose equip dismantle', () => {
  const state = createGame({
    seed: 404,
    humanCharacterId: 'tesla',
    characterIds: ['tesla', 'alibaba', 'bytedance'],
    tutorial: false,
  });
  // Tesla attacks Alibaba; Alibaba blocks -> Tesla passive forces Alibaba to discard 1 card -> Alibaba passive triggers!
  state.players[0].hand = [{ uid: 't-atk', defId: 'b1', suit: '♠', rank: 10 }];
  state.players[1].hand = [
    { uid: 'a-def', defId: 'b2', suit: '♦', rank: 4 },
    { uid: 'a-spare', defId: 'b1', suit: '♣', rank: 5 },
  ];
  const s1 = stepGame(state, { type: 'play', uid: 't-atk', targetId: 'p1' });
  assert.equal(s1.window?.tag, 'defense');
  const s2 = stepGame(s1, { type: 'window', uids: ['a-def'] });
  assert.equal(s2.window?.tag, 'forcedDrop', 'Tesla passive should force blocked target to discard 1');
  const s3 = stepGame(s2, { type: 'window', uids: ['a-spare'] });
  assert.equal(s3.players[1].hand.length, 1, 'Alibaba should draw 1 card upon being forced to discard');
  assert.equal(s3.players[1].heat, 1, 'Alibaba should gain +1 heat upon forced discard');

  // 54 315 Expose dismantles target equip & reduces target heat by 1; 52 Nanshan Lawsuit cancels it and drains caster heat
  const stateExpose = createGame({
    seed: 405,
    humanCharacterId: 'xiaomi',
    characterIds: ['xiaomi', 'huawei', 'apple'],
    tutorial: false,
  });
  stateExpose.players[0].hand = [{ uid: 'c-54', defId: '54', suit: '♣', rank: 3 }];
  stateExpose.players[0].heat = 2;
  stateExpose.players[1].equips = [{ uid: 'eq-61', defId: '61', suit: '♥', rank: 2 }];
  stateExpose.players[1].heat = 3;
  stateExpose.players[1].hand = [];
  const afterExpose = stepGame(stateExpose, { type: 'play', uid: 'c-54', targetId: 'p1' });
  assert.equal(afterExpose.players[1].equips.length, 0, '315 Expose should dismantle target equip');
  assert.equal(afterExpose.players[1].heat, 2, '315 Expose should reduce target heat by 1');

  // Now test WITH 52 Nanshan Lawsuit countering 54
  const stateCounter = createGame({
    seed: 406,
    humanCharacterId: 'xiaomi',
    characterIds: ['xiaomi', 'huawei', 'apple'],
    tutorial: false,
  });
  stateCounter.players[0].hand = [
    { uid: 'c-54', defId: '54', suit: '♣', rank: 3 },
    { uid: 'c-extra', defId: 'b1', suit: '♠', rank: 2 },
  ];
  stateCounter.players[0].heat = 2;
  stateCounter.players[1].equips = [{ uid: 'eq-61', defId: '61', suit: '♥', rank: 2 }];
  stateCounter.players[1].hand = [{ uid: 'c-52', defId: '52', suit: '♠', rank: 12 }];
  const r1 = stepGame(stateCounter, { type: 'play', uid: 'c-54', targetId: 'p1' });
  assert.equal(r1.window?.tag, 'react');
  const r2 = stepGame(r1, { type: 'window', uids: ['c-52'] });
  assert.equal(r2.players[1].equips.length, 1, 'Nanshan Lawsuit should cancel 315 Expose');
  assert.equal(r2.players[0].heat, 1, 'Nanshan Lawsuit should penalize caster heat -1');
  assert.equal(r2.players[0].hand.length, 0, 'Nanshan Lawsuit should randomly discard 1 card from caster');
});

test('56 Livestream Nanman AOE & 57 Luoyonghao Duel resolve cleanly', () => {
  const state = createGame({
    seed: 512,
    humanCharacterId: 'xiaomi',
    characterIds: ['xiaomi', 'apple', 'luckin'],
    tutorial: false,
  });
  state.players[0].hand = [
    { uid: 'c-56', defId: '56', suit: '♠', rank: 7 },
    { uid: 'c-57', defId: '57', suit: '♣', rank: 1 },
    { uid: 'p0-atk', defId: 'b1', suit: '♠', rank: 8 },
  ];
  state.players[1].hand = [{ uid: 'p1-atk', defId: 'b1', suit: '♣', rank: 6 }];
  state.players[2].hand = [];

  // Play 56 Nanman: p1 has attack, p2 has none
  const s1 = stepGame(state, { type: 'play', uid: 'c-56' });
  assert.equal(s1.window?.tag, 'nanman');
  assert.equal(s1.window?.actorId, 'p1');
  const s2 = stepGame(s1, { type: 'window', uids: ['p1-atk'] });
  // p2 had no attack so automatically loses 1 HP
  assert.equal(s2.players[1].koubei, 4, 'p1 played attack to survive Nanman');
  assert.equal(s2.players[2].koubei, 3, 'p2 took 1 dmg from Nanman');

  // Play 57 Duel against p2 (who has 0 attacks) -> p2 loses 1 HP immediately
  const s3 = stepGame(s2, { type: 'play', uid: 'c-57', targetId: 'p2' });
  assert.equal(s3.players[2].koubei, 2, 'p2 lost Duel with no attack card');
});

test('Wave 3 heroes: Nvidia, BYD, NetEase empty-hand, Starbucks anti-dodge, Moutai, KFC', () => {
  // 1) Nvidia attacks full-HP target -> draws 1 & sets target.tight = true
  const sNvidia = createGame({
    seed: 601,
    humanCharacterId: 'nvidia',
    characterIds: ['nvidia', 'moutai', 'kfc'],
    tutorial: false,
  });
  sNvidia.players[0].hand = [{ uid: 'nv-atk', defId: 'b1', suit: '♠', rank: 9 }];
  sNvidia.players[1].hand = [];
  const afterNv = stepGame(sNvidia, { type: 'play', uid: 'nv-atk', targetId: 'p1' });
  assert.equal(afterNv.players[0].hand.length, 1, 'Nvidia should draw 1 on hitting full-HP target');
  assert.equal(afterNv.players[1].tight, true, 'Nvidia should shrink target next-turn hand limit');
  assert.equal(handLimit(afterNv.players[1]), 3, 'Moutai (3 HP + 1 moat - 1 tight) should have hand limit 3');

  // 2) BYD plays equip -> triggers 掀桌卷王 (+1 draw, +1 attacksLeft)
  const sByd = createGame({
    seed: 602,
    humanCharacterId: 'byd',
    characterIds: ['byd', 'starbucks', 'netease'],
    tutorial: false,
  });
  sByd.players[0].hand = [{ uid: 'eq-74', defId: '74', suit: '♦', rank: 1 }];
  const afterByd = stepGame(sByd, { type: 'play', uid: 'eq-74' });
  assert.equal(afterByd.players[0].attacksLeft, 2, 'BYD equip should grant +1 attack');
  assert.equal(afterByd.players[0].hand.length, 1, 'BYD equip should draw 1 card');

  // 3) NetEase empty-hand (陆逊·连营) triggers immediately when hand reaches 0
  const sNetease = createGame({
    seed: 603,
    humanCharacterId: 'netease',
    characterIds: ['netease', 'huawei', 'xiaomi'],
    tutorial: false,
  });
  sNetease.players[0].koubei = 2;
  sNetease.players[0].hand = [{ uid: 'ne-atk', defId: 'b1', suit: '♠', rank: 8 }];
  sNetease.players[1].hand = [];
  const afterNe = stepGame(sNetease, { type: 'play', uid: 'ne-atk', targetId: 'p1' });
  assert.equal(afterNe.players[0].hand.length, 2, 'NetEase empty hand should immediately draw 2 cards');
  assert.equal(afterNe.players[0].heat, 2, 'NetEase at <=2 HP gains +1 attack heat +1 empty-hand heat');

  // 4) Starbucks attack dodged -> draws 1 & +1 attackBonus
  const sSbux = createGame({
    seed: 604,
    humanCharacterId: 'starbucks',
    characterIds: ['starbucks', 's360', 'huawei'],
    tutorial: false,
  });
  sSbux.players[0].hand = [{ uid: 'sb-atk', defId: 'b1', suit: '♠', rank: 7 }];
  sSbux.players[1].hand = [{ uid: 'def-67', defId: '67', suit: '♥', rank: 6 }];
  sSbux.players[1].koubei = 2;
  const sb1 = stepGame(sSbux, { type: 'play', uid: 'sb-atk', targetId: 'p1' });
  const sb2 = stepGame(sb1, { type: 'window', uids: ['def-67'] });
  assert.equal(sb2.players[0].hand.length, 1, 'Starbucks should draw 1 when attack is blocked');
  assert.equal(sb2.players[0].attackBonus, 1, 'Starbucks should gain +1 next attack bonus');
  assert.equal(sb2.players[1].koubei, 3, 'Lao Gan Ma defense (67) should heal 1 HP when at <=2 HP');

  // 5) KFC plays 2nd brand card -> triggers V我五十
  const sKfc = createGame({
    seed: 605,
    humanCharacterId: 'kfc',
    characterIds: ['kfc', 'moutai', 'huawei'],
    tutorial: false,
  });
  sKfc.players[0].hand = [
    { uid: 'k-1', defId: '75', suit: '♥', rank: 12 },
    { uid: 'k-2', defId: '74', suit: '♦', rank: 1 },
  ];
  sKfc.players[1].hand = [
    { uid: 'm1', defId: 'b1', suit: '♠', rank: 2 },
    { uid: 'm2', defId: 'b1', suit: '♠', rank: 3 },
    { uid: 'm3', defId: 'b1', suit: '♠', rank: 4 },
    { uid: 'm4', defId: 'b1', suit: '♠', rank: 5 },
  ];
  const k1 = stepGame(sKfc, { type: 'play', uid: 'k-1' });
  const k2 = stepGame(k1, { type: 'play', uid: 'k-2' });
  assert.equal(k2.players[0].hand.length, 2, 'KFC should draw 1 + steal 1 from rich opponent');
  assert.equal(k2.players[1].hand.length, 3);
});

test('Wave 3 cards: 64 Fire Attack, 68 Anti-Fraud, 70 Wanjian, 71 Steal, 72 Harvest, 76 & 77 Legends', () => {
  const s = createGame({
    seed: 701,
    humanCharacterId: 'xiaomi',
    characterIds: ['xiaomi', 'huawei', 'apple'],
    tutorial: false,
  });
  // 70 万箭齐发: p1 defends with b2, p2 has no defense and loses 1 HP
  s.players[0].hand = [
    { uid: 'c-70', defId: '70', suit: '♥', rank: 1 },
    { uid: 'c-71', defId: '71', suit: '♦', rank: 4 },
    { uid: 'c-72', defId: '72', suit: '♥', rank: 2 },
  ];
  s.players[1].hand = [{ uid: 'p1-b2', defId: 'b2', suit: '♦', rank: 5 }];
  s.players[1].equips = [{ uid: 'p1-eq', defId: '61', suit: '♠', rank: 2 }];
  s.players[2].hand = [];
  // Remove p1's erkeArmor auto-dodge interference for deterministic test
  s.players[1].used.erkeArmor = true;

  const w1 = stepGame(s, { type: 'play', uid: 'c-70' });
  assert.equal(w1.window?.tag, 'wanjian');
  const w2 = stepGame(w1, { type: 'window', uids: ['p1-b2'] });
  assert.equal(w2.players[1].koubei, 4, 'p1 blocked Wanjian with b2');
  assert.equal(w2.players[2].koubei, 3, 'p2 took 1 dmg from Wanjian');

  // 71 山姆·顺手牵羊 steals p1's equip into p0's hand
  const w3 = stepGame(w2, { type: 'play', uid: 'c-71', targetId: 'p1' });
  assert.equal(w3.players[1].equips.length, 0, '71 should steal target equip');
  assert.ok(w3.players[0].hand.some((c) => c.defId === '61'), 'p0 should receive stolen equip in hand');

  // 72 拼多多·五谷丰登 opens harvest pickCard for p0 -> p1 -> p2
  const w4 = stepGame(w3, { type: 'play', uid: 'c-72' });
  assert.equal(w4.window?.tag, 'harvest');
  assert.equal(w4.window?.actorId, 'p0');
  assert.equal(w4.window?.cards.length, 4, '3 alive players should reveal 4 cards');

  // 76 缅北电诈 legend drains all opponent heat and deals extra damage
  const sLeg = createGame({
    seed: 702,
    humanCharacterId: 'xiaomi',
    characterIds: ['xiaomi', 'huawei', 'apple'],
    tutorial: false,
  });
  sLeg.players[0].heat = 6;
  sLeg.players[1].heat = 4;
  sLeg.players[2].heat = 2;
  sLeg.legends = [{ uid: 'leg-76', defId: '76', suit: '', rank: 0 }];
  const after76 = stepGame(sLeg, { type: 'heat' });
  assert.equal(after76.players[1].heat, 0, '76 should wipe opponent heat');
  assert.equal(after76.players[2].heat, 0, '76 should wipe opponent heat');
  assert.equal(after76.players[1].koubei, 2, '6 total heat cleared -> max 2 AOE damage');
});

test('20 multi-seed AI matches covering all 20 brand heroes complete without deadlock or crash', () => {
  const heroPools: [string, string, string][] = [
    ['huawei', 'baidu', 'tesla'],
    ['alibaba', 'bytedance', 'meituan'],
    ['mixue', 'xiaomi', 'apple'],
    ['tencent', 's360', 'jd'],
    ['pdd', 'luckin', 'nvidia'],
    ['byd', 'netease', 'starbucks'],
    ['moutai', 'kfc', 'nvidia'],
    ['byd', 'moutai', 'meituan'],
    ['netease', 'tesla', 'kfc'],
    ['starbucks', 'apple', 's360'],
  ];

  for (let i = 0; i < 20; i++) {
    const heroes = heroPools[i % heroPools.length];
    let state = createGame({
      seed: 2000 + i * 41,
      aiOnly: true,
      difficulty: 'normal',
      characterIds: heroes,
    });
    let steps = 0;
    while (!state.over && steps < 800) {
      const action = chooseAiAction(state);
      assert.ok(action, `AI returned null at seed=${2000 + i * 41} step=${steps}`);
      state = stepGame(state, action);
      steps += 1;
    }
    assert.equal(state.over, true, `Match seed=${2000 + i * 41} did not finish within 800 steps`);
    assert.ok(state.winnerId, `Match seed=${2000 + i * 41} missing winner`);
  }
});

test('Duo mode (双将国战): same-faction 珠联璧合 bonus and dual passives fire simultaneously', () => {
  const s = createGame({
    seed: 901,
    mode: 'duo',
    humanCharacterId: 'huawei',
    humanSecondaryCharacterId: 'xiaomi',
    characterIds: ['huawei', 'baidu', 'mixue'],
    tutorial: false,
  });

  // All 6 general slots must be distinct
  const allHeroIds = s.players.flatMap((p) => [p.characterId, p.secondaryCharacterId]);
  assert.equal(new Set(allHeroIds).size, 6, 'All 6 primary/secondary heroes must be unique');

  // Huawei + Xiaomi are both tech faction -> 珠联璧合 (+1 initial heat, 5 opening + 2 draw = 7 cards)
  assert.equal(s.players[0].duoSynergy, true);
  assert.equal(s.players[0].heat, 1);
  assert.equal(s.players[0].hand.length, 7);

  // Clear p1's secondary hero to a non-stealing hero so Baidu/steal doesn't take Xiaomi's drawn card
  s.players[1].characterId = 'tesla';
  s.players[1].secondaryCharacterId = 'li';
  // Attack hits opponent -> BOTH Huawei (+1 heat) and Xiaomi (+1 draw) trigger!
  s.players[0].hand = [{ uid: 'duo-atk', defId: 'b1', suit: '♠', rank: 9 }];
  s.players[1].hand = [];
  const after = stepGame(s, { type: 'play', uid: 'duo-atk', targetId: 'p1' });
  assert.equal(after.players[0].used.huawei, true, 'Primary general Huawei passive should trigger');
  assert.equal(after.players[0].used.xiaomi, true, 'Secondary general Xiaomi passive should trigger');
  assert.ok(after.players[0].hand.length >= 1, 'Xiaomi secondary passive should draw card(s)');
  assert.equal(after.players[0].heat, 3, 'Initial 1 + attackHit 1 + Huawei 1 = 3 heat');
});

test('Blitz mode (热搜风暴): 3 HP, heatMax 4, round-1 world event, and 5+3 opening cards', () => {
  const s = createGame({
    seed: 902,
    mode: 'blitz',
    humanCharacterId: 'nvidia',
    tutorial: false,
  });
  assert.equal(s.mode, 'blitz');
  assert.equal(s.heatMax, 4);
  assert.equal(s.players[0].koubei, 3);
  assert.equal(s.players[0].maxKoubei, 3);
  assert.ok(s.worldEvent, 'Blitz mode must activate a world event on Round 1');
  const expectedBase = s.worldEvent === 'double_11' ? 9 : 8;
  assert.equal(s.players[0].hand.length, expectedBase);
});

test('Hand controls: mulligan (手气卡), recast (重铸), and heatDraw (买热搜摸2)', () => {
  const s = createGame({
    seed: 903,
    humanCharacterId: 'alibaba',
    tutorial: false,
  });
  assert.equal(canMulligan(s), true);
  const beforeCount = s.players[0].hand.length;
  const s1 = stepGame(s, { type: 'mulligan' });
  assert.equal(s1.players[0].mulligansLeft, 1);
  assert.equal(s1.players[0].hand.length, beforeCount);

  // Recast triggers discard + draw 1, and synergizes with Alibaba (+1 draw, +1 heat)
  const recastTarget = s1.players[0].hand[0];
  assert.equal(canRecast(s1, recastTarget.uid), true);
  const s2 = stepGame(s1, { type: 'recast', uid: recastTarget.uid });
  assert.equal(s2.players[0].recastUsedThisTurn, true);
  assert.equal(canRecast(s2), false, 'Recast is once per turn');
  assert.equal(canMulligan(s2), false, 'Mulligan disables after taking turn action');
  assert.equal(s2.players[0].used.alibaba, true, 'Recast should trigger Alibaba discard synergy');
  assert.equal(s2.players[0].hand.length, beforeCount + 1, 'Alibaba draws 1 extra on top of recast');

  // heatDraw spends 2 heat to draw 2 cards (once per turn)
  s2.players[0].heat = 3;
  assert.equal(canHeatDraw(s2), true);
  const beforeHeatDraw = s2.players[0].hand.length;
  const s3 = stepGame(s2, { type: 'heatDraw' });
  assert.equal(s3.players[0].heat, 1);
  assert.equal(s3.players[0].hand.length, beforeHeatDraw + 2);
  assert.equal(canHeatDraw(s3), false, 'heatDraw is once per turn');
});

test('World events and previewAttackOutcome calculate bonuses accurately', () => {
  const s = createGame({
    seed: 904,
    humanCharacterId: 'meituan',
    characterIds: ['meituan', 'huawei', 'xiaomi'],
    tutorial: false,
  });
  s.worldEvent = '315_night';
  s.players[0].hand = [{ uid: 'atk-50', defId: '50', suit: '♠', rank: 10 }];
  s.players[1].hand = [
    { uid: 'h1', defId: 'b1', suit: '♠', rank: 2 },
    { uid: 'h2', defId: 'b1', suit: '♠', rank: 3 },
    { uid: 'h3', defId: 'b1', suit: '♠', rank: 4 },
    { uid: 'h4', defId: 'b1', suit: '♠', rank: 5 },
  ];

  // 雪糕刺客 (2 vs >=4 hand) + 美团杀熟 (+1 vs larger hand) + 315维权夜 (+1) = 4 dmg!
  const preview = previewAttackOutcome(s, 'p0', 'p1', '50');
  assert.ok(preview);
  assert.equal(preview.expectedDamage, 4);
  assert.ok(preview.notes.includes('富哥背刺'));
  assert.ok(preview.notes.includes('杀熟+1'));
  assert.ok(preview.notes.includes('315+1'));

  // Test melon_drop first damage bonus
  s.worldEvent = 'melon_drop';
  s.worldEventUsed = false;
  s.players[1].hand = [];
  const afterMelon = stepGame(s, { type: 'play', uid: 'atk-50', targetId: 'p1' });
  assert.equal(afterMelon.worldEventUsed, true);
  assert.equal(afterMelon.players[0].hand.length, 2, 'Melon drop grants 2 cards on first damage');

  // Test double_11 & layoff_winter handLimit modifiers
  const sLimit = createGame({ seed: 905, humanCharacterId: 'huawei', tutorial: false });
  sLimit.worldEvent = 'double_11';
  assert.equal(handLimit(sLimit.players[0], sLimit), 5);
  sLimit.worldEvent = 'layoff_winter';
  assert.equal(handLimit(sLimit.players[0], sLimit), 3);
});

test('Career stats & achievements evaluate unlocked badges cleanly', () => {
  const s = createGame({
    seed: 906,
    mode: 'duo',
    difficulty: 'master',
    humanCharacterId: 'huawei',
    humanSecondaryCharacterId: 'xiaomi',
    tutorial: false,
  });
  s.over = true;
  s.winnerId = 'p0';
  s.players[0].legendUsed = true;
  s.players[0].koubei = s.players[0].maxKoubei;

  const base = createEmptyCareerStats();
  base.streak = 2;
  const { next, newlyUnlocked } = evaluateMatchRecord(base, s);
  const ids = newlyUnlocked.map((a) => a.id);
  assert.equal(next.wins, 1);
  assert.equal(next.streak, 3);
  assert.equal(next.modeWins.duo, 1);
  assert.equal(next.difficultyWins.master, 1);
  assert.ok(ids.includes('first_win'));
  assert.ok(ids.includes('legend_win'));
  assert.ok(ids.includes('flawless'));
  assert.ok(ids.includes('duo_master'));
  assert.ok(ids.includes('master_slayer'));
  assert.ok(ids.includes('streak_3'));
});

test('Master AI stress tests across Duo and Blitz modes complete cleanly without crash or deadlock', () => {
  const configs: Array<{ mode: 'duo' | 'blitz'; seed: number }> = [
    { mode: 'duo', seed: 3101 },
    { mode: 'duo', seed: 3102 },
    { mode: 'duo', seed: 3103 },
    { mode: 'duo', seed: 3104 },
    { mode: 'blitz', seed: 3201 },
    { mode: 'blitz', seed: 3202 },
    { mode: 'blitz', seed: 3203 },
    { mode: 'blitz', seed: 3204 },
  ];

  for (const cfg of configs) {
    let state = createGame({
      seed: cfg.seed,
      mode: cfg.mode,
      difficulty: 'master',
      aiOnly: true,
    });
    let steps = 0;
    while (!state.over && steps < 900) {
      const action = chooseAiAction(state);
      assert.ok(action, `Master AI returned null in ${cfg.mode} seed=${cfg.seed} step=${steps}`);
      state = stepGame(state, action);
      steps += 1;
    }
    assert.equal(state.over, true, `${cfg.mode} seed=${cfg.seed} did not finish within 900 steps`);
    assert.ok(state.winnerId);
  }
});


