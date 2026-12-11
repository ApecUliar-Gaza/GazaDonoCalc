// Shared by /api/parse and /api/chat: the shape of the rows the AI fills in, and the clean-up
// applied before they reach the page. The AI only extracts; every ruling is in zakat-engine.js.

export const detail = (values) => ({ type: 'string', enum: [...values, 'n/a'] });

export const ASSETS = {
  type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['cash', 'gold', 'silver', 'shares', 'pension', 'business_stock', 'receivable', 'crypto', 'property', 'other'] },
          description: { type: 'string' },
          amount: { type: ['number', 'null'] },
          currency: { type: ['string', 'null'] },
          grams: { type: ['number', 'null'] },
          karat: { type: ['number', 'null'] },
          use: detail(['investment', 'personal_jewellery', 'unknown']),
          intent: detail(['long_term', 'trading', 'unknown']),
          pension_type: detail(['defined_contribution', 'defined_benefit', 'state', 'unknown']),
          property_use: detail(['for_resale', 'own_home', 'rental', 'unknown']),
          strength: detail(['strong', 'weak', 'unknown']),
        },
        required: ['category', 'description', 'amount', 'currency', 'grams', 'karat', 'use', 'intent', 'pension_type', 'property_use', 'strength'],
        additionalProperties: false,
      },
};

export const LIABILITIES = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          description: { type: 'string' },
          amount: { type: ['number', 'null'] },
          currency: { type: ['string', 'null'] },
          kind: { type: 'string', enum: ['due_within_12_months', 'instalments_next_12_months', 'long_term_total', 'unknown'] },
        },
        required: ['description', 'amount', 'currency', 'kind'],
        additionalProperties: false,
      },
    }

export const SCHEMA = {
  type: 'object',
  properties: {
    assets: ASSETS,
    liabilities: LIABILITIES,
    ignored: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'string' } },
  },
  required: ['assets', 'liabilities', 'ignored', 'questions'],
  additionalProperties: false,
};
export function normalise(data) {
  const na = (v) => (v === 'n/a' ? undefined : v);
  return {
    assets: (data.assets ?? []).slice(0, 30).map((a) => ({
      category: a.category,
      description: String(a.description ?? '').slice(0, 120),
      amount: a.amount ?? null,
      currency: a.currency ?? null,
      grams: a.grams ?? null,
      karat: [9, 10, 14, 18, 21, 22, 24].includes(Number(a.karat)) ? Number(a.karat) : null,
      use: na(a.use),
      intent: na(a.intent),
      pensionType: na(a.pension_type),
      propertyUse: na(a.property_use),
      strength: na(a.strength),
    })),
    liabilities: (data.liabilities ?? []).slice(0, 20).map((l) => ({
      description: String(l.description ?? '').slice(0, 120),
      amount: l.amount ?? null,
      currency: l.currency ?? null,
      kind: l.kind,
    })),
    ignored: (data.ignored ?? []).slice(0, 10).map((s) => String(s).slice(0, 120)),
    questions: (data.questions ?? []).slice(0, 5).map((s) => String(s).slice(0, 200)),
  };
}
