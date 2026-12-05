export const DEFAULT_RULES = Object.freeze({
  shibari: true,
  eightCut: true,
  revolution: true,
  sequenceRevolution: true,
  elevenBack: true,
  spade3Return: true,
  queenBomber: true,
  tenDiscard: true,
  miyakoOchi: true,
  foulFinish: false,
  cardExchange: true,
})

export type RuleKey = keyof typeof DEFAULT_RULES
export type RuleSettings = Readonly<Record<RuleKey, boolean>>
export const RULE_KEYS = Object.keys(DEFAULT_RULES) as readonly RuleKey[]

export function isRuleKey(key: unknown): key is RuleKey {
  return typeof key === 'string' && Object.hasOwn(DEFAULT_RULES, key)
}

export function readRuleSettings(value: unknown): RuleSettings {
  const rules: Record<RuleKey, boolean> = { ...DEFAULT_RULES }
  if (typeof value === 'object' && value !== null) {
    const stored = value as Record<string, unknown>
    for (const key of RULE_KEYS) {
      const enabled = stored[key]
      if (Object.hasOwn(stored, key) && typeof enabled === 'boolean') rules[key] = enabled
    }
  }
  return Object.freeze(rules)
}
