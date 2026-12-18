/** Explicit identities for the synthetic development accounts only. */
export const demoPersonas = [
  {
    id: 'meena', phone: '+919000000001', name: 'Meena',
    work: 'Tailoring and tuition', shows: 'Split payments and evidence', portrait: 'woman',
  },
  {
    id: 'arun', phone: '+919000000002', name: 'Arun',
    work: 'Delivery rider', shows: 'Platform earnings and deductions', portrait: 'man',
  },
  {
    id: 'ramesh', phone: '+919000000003', name: 'Ramesh',
    work: 'Dairy worker', shows: 'Quantity and pending settlement', portrait: 'man',
  },
  {
    id: 'nila', phone: '+919000000004', name: 'Nila',
    work: 'Two-year multi-occupation history', shows: 'Income patterns and collection opportunities', portrait: 'woman',
  },
  {
    id: 'analysis', phone: '+919000000005', name: 'Analysis Demo',
    work: 'Synthetic transaction assurance examples', shows: '12 documented checks across varied work records', portrait: 'woman',
  },
] as const;

export type DemoPersona = (typeof demoPersonas)[number];

export function demoPersonaForPhone(phone: string | null | undefined): DemoPersona | undefined {
  return demoPersonas.find((persona) => persona.phone === phone);
}
