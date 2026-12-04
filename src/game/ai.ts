import { getCardDef } from './cards';
import {
  activeActorId,
  aliveOthers,
  alivePlayers,
  currentPlayer,
  discardNeeded,
  getLegalActions,
  getPlayer,
  hasHero,
  previewAttackOutcome,
} from './engine';
import type { CardInstance, GameAction, GameState } from './types';

function cardKeepValue(card: CardInstance, state: GameState, playerId: string): number {
  const def = getCardDef(card.defId);
  const player = getPlayer(state, playerId);
  if (def.category === 'heal') {
    return player.koubei <= 2 ? 95 : def.id === '53' && player.delayed.length > 0 ? 88 : def.id === '69' ? 76 : 70;
  }
  if (def.category === 'defense') {
    if (def.id === '67') return player.koubei <= 2 ? 92 : 82;
    return def.basic ? 52 : def.id === '51' ? 80 : 76;
  }
  if (def.category === 'reaction') return def.id === '52' || def.id === '68' ? 84 : 68;
  if (def.category === 'equip') return ['61', '60', '74', '75'].includes(def.id) ? 82 : 72;
  if (def.category === 'attack') {
    if (def.id === '12' || def.id === '50' || def.id === '64') return 85;
    if (['48', '49', '65', '66', '09', '10', '11'].includes(def.id)) return 77;
    return 44;
  }
  if (def.category === 'trick') {
    if (['54', '56', '58', '70', '71', '72'].includes(def.id)) return 81;
    if (['30', '21', '20', '55', '57'].includes(def.id)) return 76;
    if (def.id === '26' || def.id === '29') return 72;
    return 58;
  }
  if (def.category === 'delayed') return def.id === '73' || def.id === '59' ? 72 : 55;
  return 50;
}

function chooseTargetScore(state: GameState, actorId: string, targetId: string): number {
  const target = getPlayer(state, targetId);
  const rookie = state.difficulty === 'rookie';
  const master = state.difficulty === 'master';
  let score = 0;
  // Prioritize threats with high heat or low HP (finish them off)
  score += target.heat * (master ? 11 : 8);
  score += (5 - target.koubei) * (rookie ? 4 : master ? 15 : 11);
  score += target.equips.length * (master ? 7 : 5);
  if (target.koubei === 1 && !rookie) score += master ? 40 : 25;
  if (state.worldEvent === 'traffic_cap') {
    const maxHeat = Math.max(0, ...alivePlayers(state).map((p) => p.heat));
    if (maxHeat > 0 && target.heat === maxHeat) score += master ? 22 : 12;
  }
  if (target.id === actorId) score -= 100;
  return score;
}

export function chooseAiAction(state: GameState): GameAction | null {
  const legal = getLegalActions(state);
  if (!legal.length) return null;

  const actor = getPlayer(state, activeActorId(state));

  // Discard phase: discard lowest-value cards
  if (!state.window && state.phase === 'discard') {
    const need = discardNeeded(actor, state);
    const sorted = [...actor.hand].sort(
      (a, b) => cardKeepValue(a, state, actor.id) - cardKeepValue(b, state, actor.id)
    );
    return { type: 'discard', uids: sorted.slice(0, need).map((c) => c.uid) };
  }

  // Response windows
  if (state.window) {
    const win = state.window;

    if (win.tag === 'defense') {
      // Prefer basic defense when legal, else cheapest non-basic defense
      const nonPass = legal.filter((a) => a.type === 'window' && !a.pass);
      if (nonPass.length) {
        if (state.difficulty === 'rookie' && actor.koubei >= 3 && state.rng % 3 === 0) {
          return { type: 'window', pass: true, uids: [] };
        }
        nonPass.sort((a, b) => {
          const ca = actor.hand.find((c) => c.uid === (a.type === 'window' ? a.uids?.[0] : ''));
          const cb = actor.hand.find((c) => c.uid === (b.type === 'window' ? b.uids?.[0] : ''));
          return (ca ? cardKeepValue(ca, state, actor.id) : 99) - (cb ? cardKeepValue(cb, state, actor.id) : 99);
        });
        return nonPass[0];
      }
      return legal[0];
    }

    if (win.tag === 'yaoyao') {
      const block = legal.find((a) => a.type === 'window' && !a.pass);
      return block ?? legal[0];
    }

    if (win.tag === 'nvidia') {
      const block = legal.find((a) => a.type === 'window' && !a.pass);
      if (block && (actor.koubei <= 2 || state.difficulty !== 'rookie')) return block;
      return legal.find((a) => a.type === 'window' && a.pass) ?? legal[0];
    }

    if (win.tag === 'rescue') {
      const top = state.stack[state.stack.length - 1];
      if (top && top.targetId === actor.id) {
        const heal = legal.find((a) => a.type === 'window' && !a.pass);
        if (heal) return heal;
      }
      // In 3-player free-for-all, don't rescue opponents
      return legal.find((a) => a.type === 'window' && a.pass) ?? legal[0];
    }

    if (win.tag === 'wanjian') {
      const nonPass = legal.filter((a) => a.type === 'window' && !a.pass);
      if (nonPass.length) {
        if (actor.koubei <= 2) {
          const lgm = nonPass.find(
            (a) => a.type === 'window' && actor.hand.find((c) => c.uid === a.uids?.[0])?.defId === '67'
          );
          if (lgm) return lgm;
        }
        nonPass.sort((a, b) => {
          const ca = actor.hand.find((c) => c.uid === (a.type === 'window' ? a.uids?.[0] : ''));
          const cb = actor.hand.find((c) => c.uid === (b.type === 'window' ? b.uids?.[0] : ''));
          return (ca ? cardKeepValue(ca, state, actor.id) : 99) - (cb ? cardKeepValue(cb, state, actor.id) : 99);
        });
        return nonPass[0];
      }
      return legal.find((a) => a.type === 'window' && a.pass) ?? legal[0];
    }

    if (win.tag === 'nanman' || win.tag === 'duel') {
      const nonPass = legal.filter((a) => a.type === 'window' && !a.pass);
      if (nonPass.length) {
        // Prefer spending cheapest attack card (basic 开喷 first) to avoid losing HP
        nonPass.sort((a, b) => {
          const ca = actor.hand.find((c) => c.uid === (a.type === 'window' ? a.uids?.[0] : ''));
          const cb = actor.hand.find((c) => c.uid === (b.type === 'window' ? b.uids?.[0] : ''));
          return (ca ? cardKeepValue(ca, state, actor.id) : 99) - (cb ? cardKeepValue(cb, state, actor.id) : 99);
        });
        return nonPass[0];
      }
      return legal.find((a) => a.type === 'window' && a.pass) ?? legal[0];
    }

    if (win.tag === 'react') {
      const nonPass = legal.filter((a) => a.type === 'window' && !a.pass);
      if (nonPass.length && state.difficulty !== 'rookie') {
        // Prefer Nanshan Lawsuit (52), Anti-Fraud (68), or free reaction 32/33 over discarding
        const freeReact = nonPass.find((a) => {
          if (a.type !== 'window' || a.option) return false;
          const card = actor.hand.find((c) => c.uid === a.uids?.[0]);
          return card && (card.defId === '52' || card.defId === '68' || card.defId === '32' || card.defId === '33');
        });
        if (freeReact) return freeReact;
        if (actor.hand.length >= (state.difficulty === 'master' ? 2 : 3)) return nonPass[0];
      }
      return legal.find((a) => a.type === 'window' && a.pass) ?? legal[0];
    }

    if (win.tag === 'heatPick') {
      const oppsHeat = aliveOthers(state, actor.id).reduce((s, p) => s + p.heat, 0);
      const priority =
        actor.koubei <= 2
          ? ['44', '77', '63', '76', '62', '45', '47', '46']
          : oppsHeat >= 4
          ? ['44', '76', '63', '62', '77', '45', '47', '46']
          : ['44', '63', '62', '77', '76', '45', '47', '46'];
      for (const id of priority) {
        const match = legal.find(
          (a) => a.type === 'window' && win.cards.find((c) => c.uid === a.uids?.[0])?.defId === id
        );
        if (match) return match;
      }
      return legal[0];
    }

    if (win.tag === 'either' || win.tag === 'cent') {
      if (actor.koubei <= 2 && actor.hand.length >= 2) {
        return { type: 'window', option: 'yes', uids: [] };
      }
      return { type: 'window', option: actor.hand.length >= 4 ? 'yes' : 'no', uids: [] };
    }

    if (win.tag === 'cut') {
      return { type: 'window', option: actor.hand.length >= 3 ? 'yes' : 'no', uids: [] };
    }

    if (win.tag === 'treat') {
      return { type: 'window', pass: true, uids: [] };
    }

    if (win.tag === 'unbrother') {
      return { type: 'window', option: 'yes', uids: [] };
    }

    if (win.tag === 'beat99') {
      return { type: 'window', option: 'yes', uids: [] };
    }

    if (win.tag === 'scroll') {
      return { type: 'window', option: 'no', uids: [] };
    }

    if (win.tag === 'free' || win.tag === 'scrollDrop' || win.tag === 'exposeDrop' || win.tag === 'harvest') {
      const evalOwner = win.tag === 'harvest' ? actor.id : win.cards[0]?.ownerId || actor.id;
      const best = [...win.cards].sort(
        (a, b) => cardKeepValue(b, state, evalOwner) - cardKeepValue(a, state, evalOwner)
      )[0];
      return { type: 'window', uids: [best.uid] };
    }

    if (
      win.tag === 'cola' ||
      win.tag === 'forcedDrop' ||
      win.tag === 'cutCard' ||
      win.tag === 'centCard' ||
      win.tag === 'unbrotherDrop' ||
      win.tag === 'unbrotherGive' ||
      win.tag === 'eitherDiscard' ||
      win.tag === 'boredCost'
    ) {
      const lowest = [...win.cards].sort(
        (a, b) => cardKeepValue(a, state, actor.id) - cardKeepValue(b, state, actor.id)
      )[0];
      if (lowest) return { type: 'window', uids: [lowest.uid] };
    }

    if (win.kind === 'pickPlayer') {
      const bestTarget = [...win.playerIds].sort(
        (a, b) => chooseTargetScore(state, actor.id, b) - chooseTargetScore(state, actor.id, a)
      )[0];
      return { type: 'window', targetId: bestTarget, uids: [] };
    }

    return legal[0];
  }

  // Main Play Phase
  const cur = currentPlayer(state);
  const master = state.difficulty === 'master';
  const heatAction = legal.find((a) => a.type === 'heat');
  if (heatAction) return heatAction;

  // Smart emergency heatDraw when low HP or empty-handed (save heat if near legend threshold)
  const heatDrawAction = legal.find((a) => a.type === 'heatDraw');
  if (
    heatDrawAction &&
    state.difficulty !== 'rookie' &&
    cur.heat < state.heatMax - 1 &&
    ((cur.koubei <= 2 && cur.hand.length <= 2) || (master && cur.hand.length <= 1))
  ) {
    return heatDrawAction;
  }

  const playActions = legal.filter((a): a is Extract<GameAction, { type: 'play' }> => a.type === 'play');
  const recastActions = legal.filter(
    (a): a is Extract<GameAction, { type: 'recast' }> => a.type === 'recast'
  );

  // Smart recast for master/normal when holding dead cards and no strong play
  const pickSmartRecast = (): GameAction | null => {
    if (!recastActions.length || state.difficulty === 'rookie') return null;
    const candidate = recastActions
      .map((a) => ({ action: a, card: cur.hand.find((c) => c.uid === a.uid) }))
      .filter((x): x is { action: Extract<GameAction, { type: 'recast' }>; card: CardInstance } => Boolean(x.card))
      .find(({ card }) => {
        const def = getCardDef(card.defId);
        if (def.basic && def.category === 'heal' && cur.koubei >= cur.maxKoubei && state.worldEvent !== 'lie_flat') {
          return true;
        }
        if (def.category === 'equip' && cur.equips.some((e) => e.defId === def.id)) {
          return true;
        }
        if (master && def.category === 'attack' && def.basic && cur.attacksLeft <= 0 && cur.hand.length >= 3) {
          return true;
        }
        return false;
      });
    return candidate ? candidate.action : null;
  };

  if (!playActions.length) {
    return pickSmartRecast() ?? { type: 'end' };
  }

  let bestAction: GameAction = { type: 'end' };
  let bestScore = 0;

  for (const act of playActions) {
    const card = cur.hand.find((c) => c.uid === act.uid);
    if (!card) continue;
    const def = getCardDef(card.defId);
    let score = 15;

    if (def.category === 'equip') {
      score = cur.equips.some((e) => e.defId === def.id)
        ? 10
        : ['61', '60', '74', '75'].includes(def.id)
        ? 85
        : 75;
    } else if (def.category === 'heal') {
      const hasNegDelayed = cur.delayed.some((d) =>
        ['35', '37', '59', '73'].includes(d.card.defId)
      );
      if (def.id === '69') {
        const woundedOpps = aliveOthers(state, cur.id).filter((o) => o.koubei < o.maxKoubei).length;
        score = cur.koubei < cur.maxKoubei ? 72 + woundedOpps * 10 : cur.heat < state.heatMax ? 44 : 18;
      } else if (cur.koubei < cur.maxKoubei) {
        score = (cur.maxKoubei - cur.koubei) * 35 + (def.id === '53' && hasNegDelayed ? 40 : 25);
        if (state.worldEvent === 'lie_flat') score += 12;
      } else {
        score =
          state.worldEvent === 'lie_flat'
            ? 38
            : def.id === '18'
              ? 28
              : def.id === '53' && hasNegDelayed
                ? 55
                : -10;
      }
    } else if (def.category === 'trick') {
      if (def.id === '56' || def.id === '70') score = 76;
      else if (def.id === '71') score = 74;
      else if (def.id === '72') score = 70;
      else if (def.id === '58') score = 72;
      else if (def.id === '54') score = 70;
      else if (def.id === '55') score = 66;
      else if (def.id === '57') {
        const myAttacks = cur.hand.filter((c) => getCardDef(c.defId).category === 'attack').length;
        score = myAttacks >= 1 ? 66 : 25;
      } else if (def.id === '30' || def.id === '21') score = 68;
      else if (def.id === '24') score = cur.attacksLeft > 0 ? 64 : 15;
      else if (def.id === '31') score = cur.attacksLeft > 0 && cur.hand.length >= 4 ? 62 : -5;
      else if (def.id === '23') score = 20;
      else score = 56;
      if (state.worldEvent === 'traffic_cap' && !cur.used.trickHeat) score += 12;
    } else if (def.category === 'delayed') {
      score = def.id === '36' ? 66 : def.id === '73' || def.id === '59' ? 66 : 54;
    } else if (def.category === 'attack') {
      score = def.id === '12' ? 78 : def.basic ? 46 : 68;
      if (cur.attackBonus > 0 || cur.extraDmgTurn > 0) score += 20;
      if (cur.pierce) score += 25;
      if (state.worldEvent === 'melon_drop' && !state.worldEventUsed) score += master ? 26 : 14;
      if (state.worldEvent === '315_night') score += 12;
      // Moutai prefers holding attack when injured if only weak basic attack is available
      if (hasHero(cur, 'moutai') && cur.koubei <= 2 && def.basic && cur.attacksUsedThisTurn === 0) {
        score -= 42;
      }
    }

    if (act.targetId) {
      const tgt = getPlayer(state, act.targetId);
      if (def.id === '17') {
        score += tgt.koubei >= tgt.maxKoubei ? 15 : -10;
      } else {
        score += chooseTargetScore(state, cur.id, act.targetId);
        // Smart counterplay targeting
        if ((def.id === '48' || def.id === '71') && tgt.equips.length > 0) score += 28;
        if (def.id === '50' && tgt.hand.length >= 4) score += 28;
        if (def.id === '64' && (tgt.equips.length > 0 || tgt.koubei >= tgt.maxKoubei)) score += 28;
        if (def.id === '66' && (cur.koubei < tgt.koubei || tgt.heat >= 3)) score += 26;
        if (def.id === '54' && (tgt.equips.length > 0 || tgt.heat >= 4)) score += 26;
        if (def.id === '55' && tgt.heat >= 4) score += 32;
        if (hasHero(cur, 'meituan') && def.category === 'attack' && tgt.hand.length > cur.hand.length) {
          score += 22;
        }
        if (
          hasHero(cur, 'nvidia') &&
          def.category === 'attack' &&
          (tgt.koubei >= tgt.maxKoubei || tgt.hand.length >= 3)
        ) {
          score += 20;
        }
        if (master && def.category === 'attack') {
          const preview = previewAttackOutcome(state, cur.id, act.targetId, def.id);
          if (preview) {
            if (preview.expectedDamage >= tgt.koubei) score += 45;
            if (preview.unblockable) score += 18;
            if (preview.ignoresArmor) score += 14;
          }
        }
      }
    }

    if (act.extraUids?.length) {
      const discardCostPenalty = act.extraUids.reduce((sum, uid) => {
        const c = cur.hand.find((x) => x.uid === uid);
        return sum + (c ? cardKeepValue(c, state, cur.id) * 0.45 : 20);
      }, 0);
      score -= discardCostPenalty;
    }

    if (aliveOthers(state, cur.id).length === 1 && def.category === 'attack') {
      score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = act;
    }
  }

  if (bestAction.type === 'end') {
    const recast = pickSmartRecast();
    if (recast) return recast;
  }

  return bestAction;
}
