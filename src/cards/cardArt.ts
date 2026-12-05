import { DECK, type Card, type Rank } from '../game/cards'

export type Character = {
  name: string
  title: string
  artUrl?: string
  rarity: 'N' | 'R' | 'SR' | 'SSR' | 'UR'
}

const ranks: Record<Rank, Character> = {
  '3': { name: 'リオ', title: '風の見習い', rarity: 'N' },
  '4': { name: 'ノア', title: '森の案内人', rarity: 'N' },
  '5': { name: 'ミラ', title: '潮の語り部', rarity: 'N' },
  '6': { name: 'ザック', title: '岩壁の盾', rarity: 'N' },
  '7': { name: 'ユナ', title: '銀の狩人', rarity: 'R' },
  '8': { name: 'カイ', title: '炎を断つ剣', rarity: 'SR' },
  '9': { name: 'セナ', title: '星の占術師', rarity: 'R' },
  '10': { name: 'ルカ', title: '白嶺の竜騎士', rarity: 'R' },
  J: { name: 'ヴァル', title: '黄昏の騎士', rarity: 'SR' },
  Q: { name: 'エリス', title: '氷晶の魔導士', rarity: 'SR' },
  K: { name: 'オルド', title: '雷鳴の覇王', rarity: 'SSR' },
  A: { name: 'アイラ', title: '夜明けの守護者', rarity: 'SSR' },
  '2': { name: 'レオン', title: '天輪の皇帝', rarity: 'UR' },
}

const jokers: Record<'JOKER-1' | 'JOKER-2', Character> = {
  'JOKER-1': { name: 'クロウ', title: '仮面の幻術師', rarity: 'UR' },
  'JOKER-2': { name: 'ルナ', title: '月影の道化師', rarity: 'UR' },
}

export const cardArt = Object.fromEntries(DECK.map(card => [
  card.id, card.suit === null ? jokers[card.id] : { ...ranks[card.rank] },
])) as Record<Card['id'], Character>
