import React, { useEffect, useState } from 'react';
import {
  CATEGORY_META,
  FACTION_META,
  formatRank,
  getCardDef,
  getCardImageUrl,
  getHeroDef,
} from '../game/cards';
import type { CardDef, FactionId, HeroDef } from '../game/types';
import {
  Clock,
  Crown,
  Heart,
  Lock,
  ScrollText,
  Shield,
  Swords,
  X,
  Zap,
} from 'lucide-react';

export interface CardBackDesign {
  id: 'hero' | 'basic' | 'attack' | 'defense' | 'heal' | 'trick' | 'delayed' | 'equip' | 'legend';
  title: string;
  categoryLabel: string;
  image: string;
  borderColor: string;
  glowColor: string;
  sampleDefId?: string;
  sampleHeroId?: string;
  description: string;
}

export const ASSETS = {
  titleBackdrop: '/src/assets/images/sgs_title_backdrop_1796280288246.jpg',
  battleTable: '/src/assets/images/sgs_battle_table_1796280289139.jpg',
  cardBack: '/src/assets/images/sgs_card_back_1796280289051.jpg',
  cardBackHero: '/src/assets/images/cardback_hero.jpg',
  cardBackAttack: '/src/assets/images/cardback_attack.jpg',
  cardBackDefense: '/src/assets/images/cardback_defense.jpg',
  cardBackHeal: '/src/assets/images/cardback_heal.jpg',
  cardBackTrick: '/src/assets/images/cardback_trick.jpg',
  cardBackDelayed: '/src/assets/images/cardback_delayed.jpg',
  cardBackEquip: '/src/assets/images/cardback_equip.jpg',
  cardBackLegend: '/src/assets/images/cardback_legend.jpg',
};

export const CARD_BACK_DESIGNS: CardBackDesign[] = [
  {
    id: 'hero',
    title: '青玉盘龙 · 名将背',
    categoryLabel: '名将角色牌',
    image: ASSETS.cardBackHero,
    borderColor: '#66b588',
    glowColor: 'rgba(62, 168, 114, 0.35)',
    sampleHeroId: 'nvidia',
    description: '玄青古玉与乌木大漆为胎，中央铸双龙戏凤鎏金圆徽，四角铆青铜卷云纹，专供 20 位品牌名将牌使用。',
  },
  {
    id: 'basic',
    title: '鎏金铜镜 · 基础背',
    categoryLabel: '基础牌 · 公共牌库',
    image: ASSETS.cardBack,
    borderColor: '#e0b35c',
    glowColor: 'rgba(224, 179, 92, 0.35)',
    sampleDefId: 'b1',
    description: '古法暗朱漆面嵌汉代龙凤鎏金铜镜与朱砂玉芯，沉稳典雅，专供公共牌库及基础开喷、已读不回、公关声明牌。',
  },
  {
    id: 'attack',
    title: '赤焰画戟 · 攻击背',
    categoryLabel: '品牌攻击牌',
    image: ASSETS.cardBackAttack,
    borderColor: '#d95345',
    glowColor: 'rgba(217, 83, 69, 0.38)',
    sampleDefId: '64',
    description: '血朱大漆交错铸青铜方天画戟与赤金烈焰浮雕，边缘饰锋锐戈矛暗纹，彰显凌厉进攻与爆裂破甲之势。',
  },
  {
    id: 'defense',
    title: '玄武青盾 · 防御背',
    categoryLabel: '品牌防御牌',
    image: ASSETS.cardBackDefense,
    borderColor: '#56a8d6',
    glowColor: 'rgba(86, 168, 214, 0.38)',
    sampleDefId: '67',
    description: '深邃靛蓝漆底托起八角松石玄武龟甲金盾，四隅盘绕沧澜云水青铜卷纹，寓意不动如山的防御护盾。',
  },
  {
    id: 'heal',
    title: '翠玉仙桃 · 回复背',
    categoryLabel: '品牌回复牌',
    image: ASSETS.cardBackHeal,
    borderColor: '#76c28e',
    glowColor: 'rgba(118, 194, 142, 0.35)',
    sampleDefId: '69',
    description: '温润青瓷玉漆雕琢鎏金仙桃莲花与古铜丹葫芦，金丝缠枝莲瓣勾边，象征妙手回春与口碑续命。',
  },
  {
    id: 'trick',
    title: '玄蓝八卦 · 锦囊背',
    categoryLabel: '主动锦囊牌',
    image: ASSETS.cardBackTrick,
    borderColor: '#8d7ae0',
    glowColor: 'rgba(141, 122, 224, 0.38)',
    sampleDefId: '70',
    description: '子夜玄紫靛蓝大漆嵌鎏金先天八卦星象云盘，四角饰如意金卷云，专为诡谲多变的主动锦囊妙计定制。',
  },
  {
    id: 'delayed',
    title: '鎏金沙漏 · 时变背',
    categoryLabel: '响应反制 · 延时牌',
    image: ASSETS.cardBackDelayed,
    borderColor: '#cf9655',
    glowColor: 'rgba(207, 150, 85, 0.36)',
    sampleDefId: '73',
    description: '古铜琥珀暗褐漆面浮雕天机鎏金沙漏、蚀月星盘与雷云暗印，象征伺机反制的响应牌与悬顶延时天命。',
  },
  {
    id: 'equip',
    title: '玄铁宝甲 · 装备背',
    categoryLabel: '常驻装备牌',
    image: ASSETS.cardBackEquip,
    borderColor: '#9eb8b0',
    glowColor: 'rgba(158, 184, 176, 0.34)',
    sampleDefId: '74',
    description: '锻打玄铁黑钢与古铜铆钉构筑兵械暗格，中嵌鎏金龙纹战甲、双剑与云纹机关轮，尽显神兵宝甲质感。',
  },
  {
    id: 'legend',
    title: '黑金帝龙 · 传说背',
    categoryLabel: '传说核弹牌',
    image: ASSETS.cardBackLegend,
    borderColor: '#f5cb5c',
    glowColor: 'rgba(245, 203, 92, 0.48)',
    sampleDefId: '76',
    description: '乌金黑漆为底，五爪赤金帝龙盘踞四周并拱卫炽焰朱砂宝珠，唯热度满 6 兑换的 8 张传说核弹独享此尊荣。',
  },
];

const CARD_BACK_MAP: Record<CardBackDesign['id'], CardBackDesign> = Object.fromEntries(
  CARD_BACK_DESIGNS.map((b) => [b.id, b]),
) as Record<CardBackDesign['id'], CardBackDesign>;

export function getCardBackForItem(
  item: { type: 'card'; def: CardDef } | { type: 'hero'; hero: HeroDef },
): CardBackDesign {
  if (item.type === 'hero') return CARD_BACK_MAP.hero;
  const def = item.def;
  if (def.basic) return CARD_BACK_MAP.basic;
  switch (def.category) {
    case 'attack':
      return CARD_BACK_MAP.attack;
    case 'defense':
      return CARD_BACK_MAP.defense;
    case 'heal':
      return CARD_BACK_MAP.heal;
    case 'trick':
      return CARD_BACK_MAP.trick;
    case 'reaction':
    case 'delayed':
      return CARD_BACK_MAP.delayed;
    case 'equip':
      return CARD_BACK_MAP.equip;
    case 'legend':
      return CARD_BACK_MAP.legend;
    default:
      return CARD_BACK_MAP.basic;
  }
}

/** Authentic curved Three Kingdoms Kill Jade Magatama (勾玉) HP Bar */
export const GouyuBar: React.FC<{
  current: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  vertical?: boolean;
}> = ({ current, max = 4, size = 'md', vertical = false }) => {
  const dim = size === 'sm' ? 18 : size === 'lg' ? 26 : 22;
  const fillColor =
    current <= 1 ? '#e03a2e' : current === 2 ? '#e8a82e' : '#3ec97c';
  const strokeColor =
    current <= 1 ? '#ffb3a8' : current === 2 ? '#ffe49e' : '#b7ffd4';

  return (
    <div
      className={`flex items-center gap-1 ${vertical ? 'flex-col' : 'flex-row'}`}
      aria-label={`口碑 ${current}/${max}`}
      title={`口碑 ${current}/${max}`}
    >
      {Array.from({ length: max }, (_, idx) => {
        const filled = idx < current;
        return (
          <svg
            key={idx}
            width={dim}
            height={dim}
            viewBox="0 0 28 28"
            className={`shrink-0 transition-transform duration-200 ${
              filled && current === 1 ? 'animate-pulse' : ''
            }`}
          >
            {/* Outer dark bronze socket */}
            <path
              d="M15.2 2.4C9 2.4 4.2 7.2 4.2 13.5c0 6.5 5.4 11.7 11.7 11.7 3.8 0 6.8-1.9 7.5-4.3.5-1.8-.9-3.5-2.8-3.3-1.6.2-2.6-.7-2.6-2.1 0-1.6 1.5-2.7 3.1-3.8 2.1-1.5 2.7-4.5.9-6.8-1.5-1.8-4-2.5-6.8-2.5z"
              fill={filled ? fillColor : '#211912'}
              stroke={filled ? strokeColor : '#6e5735'}
              strokeWidth="1.8"
            />
            {/* Inner gouyu eye highlight */}
            <circle
              cx="12.2"
              cy="10.2"
              r={filled ? 2.6 : 1.9}
              fill={filled ? '#fff9e6' : '#3a2c1d'}
              opacity={filled ? 0.9 : 0.7}
            />
            {!filled && (
              <path
                d="M8 18L19 9"
                stroke="#4f3d26"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            )}
          </svg>
        );
      })}
      <span className="font-mono-num text-[11px] font-bold text-[#e5d2ad] ml-0.5 whitespace-nowrap">
        {current}/{max}
      </span>
    </div>
  );
};

/** Dynamic orb bronze & ember Heat Gauge (热度槽) */
export const HeatGauge: React.FC<{ heat: number; max?: number; compact?: boolean }> = ({
  heat,
  max = 6,
  compact = false,
}) => {
  const ready = heat >= max;
  return (
    <div
      className="flex items-center gap-1"
      aria-label={`热度 ${heat}/${max}`}
      title={`热度 ${heat}/${max}（满 ${max} 点可兑换传说牌）`}
    >
      <span className="text-[11px] text-[#c9ae7e] whitespace-nowrap mr-0.5">热度</span>
      <div className="flex items-center gap-1">
        {Array.from({ length: max }, (_, i) => {
          const lit = i < heat;
          return (
            <span
              key={i}
              className={`block rounded-full border transition-all duration-200 ${
                compact ? 'w-2 h-2' : 'w-2.5 h-2.5'
              } ${
                lit
                  ? ready
                    ? 'bg-[#ffd35c] border-[#fff4cc] shadow-[0_0_8px_#f5b82e]'
                    : 'bg-[#e3692b] border-[#ffbe73] shadow-[0_0_6px_rgba(227,105,43,0.75)]'
                  : 'bg-[#1f1610] border-[#664e2c]'
              }`}
            />
          );
        })}
      </div>
      <span
        className={`font-mono-num text-[11px] font-bold ml-0.5 whitespace-nowrap ${
          ready ? 'text-[#ffd96b]' : 'text-[#d8be8f]'
        }`}
      >
        {heat}/{max}
      </span>
    </div>
  );
};

/** Traditional Han lacquer circular Faction Crest (势力印记) */
export const FactionCrest: React.FC<{ faction: FactionId; size?: 'sm' | 'md' }> = ({
  faction,
  size = 'md',
}) => {
  const meta = FACTION_META[faction];
  const dim = size === 'sm' ? 'w-6 h-6 text-xs' : 'w-8 h-8 text-sm';
  return (
    <div
      className={`${dim} rounded-full flex items-center justify-center font-calligraphy shrink-0 select-none`}
      style={{
        background: meta.badgeBg,
        border: `1.5px solid ${meta.border}`,
        color: meta.text,
        boxShadow: `0 2px 8px rgba(0,0,0,0.7), 0 0 10px ${meta.glow}`,
      }}
      title={meta.label}
    >
      {meta.label}
    </div>
  );
};

/** Renders either a legacy pre-baked card image OR an authentic Three Kingdoms Kill framed custom-art card */
export const SgsCardFace: React.FC<{
  item: { type: 'card'; def: CardDef } | { type: 'hero'; hero: HeroDef };
  compact?: boolean;
  hideFooter?: boolean;
  hasPip?: boolean;
}> = ({ item, compact = false, hideFooter = false, hasPip = false }) => {
  const [imgErr, setImgErr] = useState(false);
  const isHero = item.type === 'hero';
  const customArt = isHero ? Boolean(item.hero.customArt) : Boolean(item.def.customArt);
  const file = isHero ? item.hero.file : item.def.file;
  const name = isHero ? item.hero.name : item.def.name;

  if (!customArt) {
    return !imgErr ? (
      <img
        src={getCardImageUrl(file)}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-full h-full object-cover pointer-events-none"
        draggable={false}
      />
    ) : (
      <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-gradient-to-b from-[#332417] to-[#1a120c]">
        <span className="text-[11px] font-bold text-[#f2dfba] leading-snug">{name}</span>
      </div>
    );
  }

  // Unified warm Song-Dynasty Xuan-paper scroll patina matching the original 1-47 pre-baked deck
  const scrollArtFilter = 'sepia(0.24) saturate(0.82) contrast(0.94) brightness(1.03)';

  // 1. HERO CARD TEMPLATE — exact match to original pre-baked Hero cards (华为 / 小米 / 苹果 / 360)
  if (isHero) {
    const hero = item.hero;
    const fMeta = FACTION_META[hero.faction];
    const factionRibbonBg: Record<FactionId, string> = {
      tech: '#3c628a',
      commerce: '#4b5a68',
      internet: '#3b5778',
      drink: '#3e5e56',
      security: '#544a66',
    };

    return (
      <div
        className="relative w-full h-full overflow-hidden select-none pointer-events-none flex flex-col p-[5px]"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #f1e4c6 0%, #e4d3af 68%, #cfb98e 100%)',
        }}
      >
        {/* Outer Double Antique Hairline Frame */}
        <div className="relative w-full h-full rounded-[3px] border border-[#6e5432] p-[2px] flex flex-col bg-[#efe2c4]/60">
          <div className="relative w-full h-full rounded-[2px] border border-[#9d7f51]/80 flex flex-col overflow-hidden bg-[#efe3c6]">
            {/* Top Tiny Faction Vertical Ribbon + 品牌人物 Kicker */}
            <div className="relative z-10 flex items-center gap-1.5 px-1.5 pt-[3px] pb-[2px] shrink-0">
              <span
                className="px-[3px] py-[1px] rounded-[2px] text-[7px] font-bold leading-none text-[#f7eed8] border border-[#2c2115]/40 shrink-0"
                style={{ backgroundColor: factionRibbonBg[hero.faction] }}
              >
                {hero.factionLabel}
              </span>
              <span className="text-[7.5px] font-medium tracking-wider text-[#6e5638] truncate">
                品牌人物
              </span>
            </div>

            {/* Central Portrait Window (~60% height) */}
            <div className="relative flex-[1.55] min-h-0 mx-[4px] rounded-[2px] overflow-hidden border border-[#7e633c] bg-[#e2d2b0]">
              <img
                src={getCardImageUrl(hero.file)}
                alt={hero.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top"
                style={{ filter: scrollArtFilter }}
                draggable={false}
              />
              {/* Warm Xuan-paper mineral glaze */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle at 50% 45%, rgba(244,230,196,0.06) 45%, rgba(168,136,86,0.24) 100%)',
                }}
              />

              {/* Classic Cream Vertical Calligraphy Name Cartouche (top-left inside portrait) */}
              <div
                className="absolute top-[5px] left-[5px] px-[3px] py-[4px] rounded-[3px] border border-[#6d512c] shadow-sm flex items-center justify-center"
                style={{
                  background: 'linear-gradient(180deg, #f7edd6 0%, #ead9b4 100%)',
                  boxShadow: 'inset 0 0 0 1px rgba(255,250,235,0.65), 0 1px 4px rgba(34,22,10,0.28)',
                }}
              >
                <span
                  className={`font-calligraphy leading-none text-[#24170c] tracking-[0.08em] ${
                    compact ? 'text-[13px]' : 'text-[16px]'
                  }`}
                  style={{ writingMode: 'vertical-rl' }}
                >
                  {hero.name}
                </span>
              </div>

              {/* Bottom-Center Flavor Quote Ribbon inside Portrait */}
              {!hideFooter && (
                <div className="absolute inset-x-[6px] bottom-[3px] flex justify-center">
                  <div className="px-1.5 py-[1px] rounded-[2px] bg-[#f4e8cd]/92 border border-[#8e6f42]/80 text-[7px] text-[#4c371d] truncate max-w-full shadow-xs">
                    「{hero.flavor}」
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Parchment Skill Box (~34% height, matching Gouyu + Red Calligraphic Skill Name) */}
            {!hideFooter && (
              <div className="relative z-10 flex-[0.95] min-h-0 m-[4px] px-[5px] py-[3px] rounded-[2px] border border-[#8f7144] bg-[#f5ebd4] flex flex-col justify-between text-left overflow-hidden">
                {/* Top Row: 4 Tiny Gouyu Pips + 口碑=血量 + Red-Brown Calligraphic Skill Name */}
                <div className="flex items-center justify-between gap-1 pb-[2px] border-b border-[#cbb283]/75 shrink-0">
                  <div className="flex items-center gap-[2px] min-w-0">
                    {Array.from({ length: hero.hp }, (_, i) => (
                      <span
                        key={i}
                        className="w-[7px] h-[7px] rounded-full border border-[#2d5d40] shrink-0"
                        style={{
                          background: 'radial-gradient(circle at 35% 35%, #8ef0b0 0%, #3aa362 65%, #1d5734 100%)',
                        }}
                      />
                    ))}
                    <span className="text-[6.5px] text-[#7a613d] ml-[2px] truncate hidden sm:inline">
                      口碑=血量
                    </span>
                  </div>
                  <span
                    className={`font-calligraphy text-[#8d2419] leading-none shrink-0 ${
                      compact ? 'text-[10.5px]' : 'text-[12px]'
                    }`}
                  >
                    {hero.skillName}
                  </span>
                </div>

                {/* Skill Body */}
                <div
                  className={`${
                    compact ? 'text-[7.5px] line-clamp-3' : 'text-[8.5px] line-clamp-3'
                  } leading-[1.28] font-semibold text-[#26190d] mt-[2px]`}
                >
                  {hero.effect}
                </div>

                {/* Tiny Rule Note */}
                {!compact && (
                  <div className="text-[7px] text-[#785c37] truncate mt-[1px]">
                    {hero.note || `${fMeta.label}势力专属技`}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const def = item.def;
  const cat = CATEGORY_META[def.category];
  const isLegend = def.category === 'legend';
  const [brandPart, ...restParts] = def.name.split('·');
  const displayTitle = restParts.length > 0 ? `${brandPart} ◆ ${restParts.join('·')}` : def.name;
  const previewPip = !hasPip && !isLegend && def.pips.length > 0 ? def.pips[0] : null;
  const isPreviewRed = previewPip ? previewPip.suit === '♥' || previewPip.suit === '♦' : false;

  const timingLabel: Record<CardDef['category'], string> = {
    attack: '出牌阶段打出',
    defense: '有人打你时打出',
    heal: '回血或救危',
    trick: '出牌阶段打出',
    reaction: '被指定时打出',
    delayed: '挂在判定区',
    equip: '装上后一直有效',
    legend: '热度 6 点可换',
  };

  const renderCategoryMedallion = () => {
    const iconCls = compact ? 'w-[9px] h-[9px]' : 'w-[11px] h-[11px]';
    const bgMap: Record<CardDef['category'], string> = {
      attack: '#473320',
      defense: '#2d4559',
      heal: '#2d573e',
      trick: '#4f3a1c',
      reaction: '#493159',
      delayed: '#593c1e',
      equip: '#433523',
      legend: '#9c2218',
    };
    const Icon =
      def.category === 'attack'
        ? Swords
        : def.category === 'defense'
        ? Shield
        : def.category === 'heal'
        ? Heart
        : def.category === 'trick'
        ? ScrollText
        : def.category === 'reaction'
        ? Zap
        : def.category === 'delayed'
        ? Clock
        : def.category === 'equip'
        ? Lock
        : Crown;
    return (
      <span
        className={`${
          compact ? 'w-[16px] h-[16px]' : 'w-[19px] h-[19px]'
        } rounded-full flex items-center justify-center border border-[#d7b56b] shadow-xs shrink-0`}
        style={{ backgroundColor: bgMap[def.category], color: '#f9ebc9' }}
      >
        <Icon className={iconCls} />
      </span>
    );
  };

  // 2. LEGEND CARD TEMPLATE — exact match to original pre-baked Legends (华为·遥遥领先 / 拼多多·就差0.01元)
  if (isLegend) {
    return (
      <div
        className="relative w-full h-full overflow-hidden select-none pointer-events-none flex flex-col p-[5px]"
        style={{
          background:
            'linear-gradient(148deg, #ecd38c 0%, #c19540 34%, #f4e1a1 66%, #9d7227 100%)',
        }}
      >
        <div
          className="relative w-full h-full rounded-[4px] border border-[#724a17] p-[2px] flex flex-col"
          style={{
            background:
              'radial-gradient(circle at 50% 40%, #f7ebd0 0%, #eddcb4 72%, #dfca96 100%)',
          }}
        >
          <div className="relative w-full h-full rounded-[2px] border border-[#a9813a] flex flex-col overflow-hidden">
            {/* Centered Bronze Scroll Title Plaque + Vertical Cinnabar 「传说」 Chop Seal */}
            <div className="relative z-10 px-[6px] pt-[5px] pb-[3px] flex items-center justify-center shrink-0">
              <div
                className="w-full px-2 py-[2.5px] rounded-[3px] border border-[#d4aa57] flex items-center justify-center shadow-xs"
                style={{
                  background: 'linear-gradient(180deg, #6b4924 0%, #482e14 100%)',
                }}
              >
                <span
                  className={`font-calligraphy text-[#ffebb8] tracking-wide truncate ${
                    compact ? 'text-[10px]' : 'text-[11.5px]'
                  }`}
                >
                  {displayTitle}
                </span>
              </div>
              {/* Vertical Cinnabar 「传说」 Seal overlapping top-right corner */}
              <span
                className="absolute right-[4px] top-[3px] px-[2px] py-[2px] rounded-[2px] bg-[#a32318] border border-[#f2cb72] text-[#fff2cc] text-[7px] font-bold leading-none shadow"
                style={{ writingMode: 'vertical-rl' }}
              >
                传说
              </span>
            </div>

            {/* Central Legend Artwork (~48% height) with unified Xuan-paper scroll patina */}
            <div className="relative flex-[1.25] min-h-0 mx-[6px] rounded-[2px] overflow-hidden border border-[#8e6830] bg-[#dfd0a8]">
              <img
                src={getCardImageUrl(def.file)}
                alt={def.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center"
                style={{ filter: 'sepia(0.20) saturate(0.86) contrast(0.95) brightness(1.02)' }}
                draggable={false}
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  boxShadow: 'inset 0 0 12px rgba(48,29,10,0.34)',
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(250,236,198,0.04) 55%, rgba(145,108,52,0.22) 100%)',
                }}
              />
            </div>

            {/* Bottom Champagne-Parchment Effect Box (~37% height) */}
            {!hideFooter && (
              <div className="relative z-10 flex-[1] min-h-0 mx-[6px] my-[4px] px-[5px] py-[3px] rounded-[2px] border border-[#b38b43] bg-[#f7ecd2] flex flex-col justify-between text-left overflow-hidden">
                <div className="flex items-center justify-between gap-1 pb-[2px] border-b border-[#ceb070]/80 shrink-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="w-[5px] h-[5px] rounded-full bg-[#b5261a] shrink-0" />
                    <span className="text-[7px] font-bold text-[#754f22] truncate">
                      传说牌 | 热度 6 点可换
                    </span>
                  </div>
                  {renderCategoryMedallion()}
                </div>

                <div
                  className={`${
                    compact ? 'text-[7.5px] line-clamp-3' : 'text-[8.5px] line-clamp-4'
                  } leading-[1.28] font-semibold text-[#26180b] my-[2px]`}
                >
                  {def.effect}
                </div>

                <div className="px-1 py-[1.5px] rounded-[2px] bg-[#ead9b1]/85 border-t border-[#c7a96c] text-[7px] italic text-[#6d4f29] text-center truncate shrink-0">
                  「{def.flavor}」
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. REGULAR BRAND CARD TEMPLATE — exact match to original pre-baked Deck cards (360·全家桶 / 小米·Are You OK?)
  return (
    <div
      className="relative w-full h-full overflow-hidden select-none pointer-events-none flex flex-col p-[5px]"
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #f1e4c6 0%, #e4d3af 70%, #ceb88c 100%)',
      }}
    >
      {/* Outer Double Antique Hairline Frame */}
      <div className="relative w-full h-full rounded-[3px] border border-[#735733] p-[2px] flex flex-col bg-[#efe2c4]/70">
        <div className="relative w-full h-full rounded-[2px] border border-[#a18254]/85 flex flex-col overflow-hidden bg-[#f1e5ca]">
          {/* Top Row: Printed Suit/Rank Corner Pip (when not live-overlaid) + Centered Scroll Cartouche Title */}
          <div className="relative z-10 px-[4px] pt-[4px] pb-[3px] flex items-center justify-center shrink-0">
            {previewPip && (
              <div
                className="absolute left-[4px] top-[3px] flex flex-col items-center leading-[0.95] font-mono-num font-bold"
                style={{ color: isPreviewRed ? '#a82218' : '#24190f' }}
              >
                <span className="text-[8.5px]">{formatRank(previewPip.rank)}</span>
                <span className="text-[8px]">{previewPip.suit}</span>
              </div>
            )}

            <div
              className={`px-2 py-[1.5px] rounded-[3px] border border-[#8c6e42] bg-[#f5ead0] shadow-2xs flex items-center justify-center max-w-full ${
                previewPip || hasPip ? 'ml-[16px] mr-[2px] flex-1' : 'w-full'
              }`}
            >
              <span
                className={`font-calligraphy text-[#2b1b0e] truncate leading-tight ${
                  compact ? 'text-[10px]' : 'text-[11.5px]'
                }`}
              >
                {displayTitle}
              </span>
            </div>
          </div>

          {/* Central Gongbi Ink-Wash Illustration (~48% height) with Unified Xuan-Paper Scroll Color Grading */}
          <div className="relative flex-[1.25] min-h-0 mx-[5px] rounded-[2px] overflow-hidden border border-[#82643b] bg-[#dfd0b0]">
            <img
              src={getCardImageUrl(def.file)}
              alt={def.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
              style={{ filter: scrollArtFilter }}
              draggable={false}
            />
            {/* Warm aged silk-scroll paper wash & edge vignette */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                boxShadow: 'inset 0 0 12px rgba(45,28,12,0.32)',
                background:
                  'radial-gradient(circle at 50% 46%, rgba(245,232,198,0.06) 45%, rgba(162,129,78,0.24) 100%)',
              }}
            />
            {/* Subtle Cinnabar Artist Chop Seal (bottom-left inside artwork, matching originals) */}
            <span className="absolute left-[4px] bottom-[4px] w-[11px] h-[11px] rounded-[1.5px] bg-[#9c241b]/88 border border-[#e7c58a]/70 text-[#fae9c8] text-[7px] font-serif leading-none flex items-center justify-center">
              印
            </span>
          </div>

          {/* Bottom Aged Xuan-Paper Effect Box (~37% height) with Circular Antique Medallion */}
          {!hideFooter && (
            <div className="relative z-10 flex-[1] min-h-0 mx-[5px] my-[4px] px-[5px] py-[3px] rounded-[2px] border border-[#9c7e4e] bg-[#f6ecd6] flex flex-col justify-between text-left overflow-hidden">
              <div className="flex items-center justify-between gap-1 pb-[2px] border-b border-[#cab07f]/80 shrink-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span
                    className="w-[5px] h-[5px] rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="text-[7px] font-bold text-[#664b29] truncate">
                    {cat.label}牌 | {timingLabel[def.category]}
                  </span>
                </div>
                {renderCategoryMedallion()}
              </div>

              <div
                className={`${
                  compact ? 'text-[7.5px] line-clamp-3' : 'text-[8.5px] line-clamp-4'
                } leading-[1.28] font-semibold text-[#24160b] my-[2px]`}
              >
                {def.effect}
              </div>

              <div className="px-1 py-[1.5px] rounded-[2px] bg-[#eadcb9]/80 border-t border-[#c5ab7a] text-[7px] italic text-[#6d522f] text-center truncate shrink-0">
                「{def.flavor}」
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/** Reusable Card Illustration Tile with authentic Three Kingdoms states & fallback */
export const SgsCardTile: React.FC<{
  defId: string;
  suit?: string;
  rank?: number;
  selected?: boolean;
  costSelected?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
  ariaLabel?: string;
}> = ({
  defId,
  suit,
  rank,
  selected = false,
  costSelected = false,
  playable = false,
  dimmed = false,
  size = 'md',
  onClick,
  onMouseEnter,
  onMouseLeave,
  className = '',
  ariaLabel,
}) => {
  const def = getCardDef(defId);
  const isRedSuit = suit === '♥' || suit === '♦';
  const rankLabel = rank ? formatRank(rank) : '';
  const sizeClass =
    size === 'xs'
      ? 'w-[68px] h-[95px]'
      : size === 'sm'
      ? 'w-[96px] h-[134px]'
      : size === 'lg'
      ? 'w-[176px] h-[246px]'
      : 'w-[126px] h-[176px]';

  const borderStyle = selected
    ? 'ring-2 ring-[#ffcf56] border-[#ffe38a] shadow-[0_12px_28px_rgba(0,0,0,0.85),0_0_24px_rgba(245,192,66,0.78)] -translate-y-5 scale-[1.06] z-30'
    : costSelected
    ? 'ring-2 ring-[#ef4444] border-[#fca5a5] shadow-[0_10px_22px_rgba(0,0,0,0.8),0_0_20px_rgba(239,68,68,0.75)] -translate-y-3.5 z-20'
    : playable
    ? 'border-[#d6ab56] shadow-[0_6px_18px_rgba(0,0,0,0.75),0_0_12px_rgba(232,184,78,0.3)] hover:-translate-y-4 hover:scale-[1.04] hover:z-30 hover:border-[#ffe08a]'
    : 'border-[#5a462c] shadow-[0_4px_12px_rgba(0,0,0,0.65)]';

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={ariaLabel ?? `${def.name}${suit ? ` ${suit}${rankLabel}` : ''}`}
      className={`relative ${sizeClass} rounded-lg overflow-hidden border-[1.5px] bg-[#241a12] transition-all duration-150 ease-out select-none shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffd56b] ${borderStyle} ${
        dimmed ? 'brightness-[0.52] saturate-[0.65]' : ''
      } ${onClick ? 'cursor-pointer' : 'cursor-default'} ${className}`}
    >
      <SgsCardFace
        item={{ type: 'card', def }}
        compact={size === 'sm' || size === 'xs'}
        hideFooter={size === 'xs'}
        hasPip={Boolean(suit && rankLabel && size !== 'xs')}
      />

      {/* Live suit/rank seal overlay when playing from deck */}
      {suit && rankLabel && size !== 'xs' && (
        <div
          className="absolute top-[3px] left-[3px] z-20 min-w-[18px] px-[3px] py-[2px] rounded-[4px] bg-[#f4ead5]/95 border border-[#8c6b39] shadow flex flex-col items-center leading-[1.05] pointer-events-none"
          style={{ color: isRedSuit ? '#b91c1c' : '#181411' }}
        >
          <span className="font-mono-num text-[9px] font-bold">{rankLabel}</span>
          <span className="text-[9px]">{suit}</span>
        </div>
      )}

      {selected && (
        <div className="absolute top-[3px] right-[3px] px-1.5 py-0.5 rounded bg-[#9c201b]/95 border border-[#ffdf85] text-[#fff2d4] text-[9px] font-bold tracking-wider shadow pointer-events-none">
          已选
        </div>
      )}

      {costSelected && (
        <div className="absolute top-[3px] right-[3px] px-1.5 py-0.5 rounded bg-[#7f1d1d]/95 border border-[#fca5a5] text-[#fecaca] text-[9px] font-bold tracking-wider shadow pointer-events-none">
          弃牌
        </div>
      )}
    </button>
  );
};

/** Enlarged Card or Hero Inspection Modal with 3D Card Back Flip */
export const CardInspectModal: React.FC<{
  item: { type: 'card'; def: CardDef } | { type: 'hero'; hero: HeroDef } | null;
  onClose: () => void;
}> = ({ item, onClose }) => {
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    setFlipped(false);
  }, [item]);

  if (!item) return null;

  const isHero = item.type === 'hero';
  const cardBack = getCardBackForItem(item);
  const title = isHero ? `${item.hero.name} · ${item.hero.skillName}` : item.def.name;
  const subtitle = isHero
    ? `${item.hero.factionLabel}势力 · 初始口碑 ${item.hero.hp}`
    : `${item.def.brand} · ${CATEGORY_META[item.def.category].label}牌`;
  const effect = isHero ? item.hero.effect : item.def.effect;
  const note = isHero ? item.hero.note : item.def.hint;
  const flavor = isHero ? item.hero.flavor : item.def.flavor;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`查看卡牌 ${title}`}
    >
      <div
        className="sgs-frame rounded-xl max-w-2xl w-full p-6 flex flex-col sm:flex-row gap-6 relative animate-sgs-card-slam"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭详览"
          className="sgs-bronze-btn absolute top-3.5 right-3.5 w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Interactive 3D Flippable Card Column */}
        <div className="flex flex-col items-center gap-2.5 shrink-0 mx-auto">
          <button
            type="button"
            onClick={() => setFlipped((v) => !v)}
            aria-label={flipped ? '翻回卡牌正面' : `翻转查看${cardBack.title}`}
            className="sgs-flip-scene w-56 sm:w-64 aspect-[5/7] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffd56b] rounded-lg"
          >
            <div className={`sgs-flip-inner ${flipped ? 'is-flipped' : ''}`}>
              {/* Front Face */}
              <div className="sgs-flip-face rounded-lg overflow-hidden border-2 border-[#d6ae5a] shadow-[0_12px_36px_rgba(0,0,0,0.85)] bg-[#1a120c]">
                <SgsCardFace item={item} />
              </div>
              {/* Category-Specific Exquisite Embossed Card Back */}
              <div
                className="sgs-flip-face sgs-flip-back rounded-lg overflow-hidden border-2 bg-[#1a120c]"
                style={{
                  borderColor: cardBack.borderColor,
                  boxShadow: `0 12px 36px rgba(0,0,0,0.9), 0 0 24px ${cardBack.glowColor}`,
                }}
              >
                <img
                  src={cardBack.image}
                  alt={cardBack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFlipped((v) => !v)}
            className="sgs-bronze-btn px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            {flipped ? '翻回卡牌正面' : `翻看卡背 · ${cardBack.title.split(' · ')[0]}`}
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-between gap-4 pr-2">
          <div>
            <div className="text-xs text-[#caa86a] tracking-wide mb-1">{subtitle}</div>
            <h3 className="font-calligraphy text-3xl text-[#ffebbd] tracking-wide mb-4">{title}</h3>

            <div className="p-3.5 rounded-lg bg-[#160f0a] border border-[#614a2b] mb-3">
              <div className="text-xs text-[#b79a66] mb-1.5">
                {flipped ? `专属卡背工艺 · ${cardBack.title}` : '牌面效果'}
              </div>
              <p className="text-sm text-[#f4e7ce] leading-relaxed">
                {flipped ? cardBack.description : effect}
              </p>
            </div>

            {!flipped && note && (
              <p className="text-xs text-[#c7b088] leading-relaxed mb-3">注：{note}</p>
            )}

            {!flipped && !isHero && item.def.pips.length > 0 && item.def.pips.length <= 10 && (
              <div className="text-xs text-[#b79d70] font-mono-num">
                牌库花色：
                {item.def.pips.map((p) => `${p.suit}${formatRank(p.rank)}`).join(' · ')}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#4a3720] text-sm italic text-[#d9bd89]">
            「{flavor}」
          </div>
        </div>
      </div>
    </div>
  );
};

export function getHeroByIdSafe(id: string): HeroDef {
  return getHeroDef(id);
}
