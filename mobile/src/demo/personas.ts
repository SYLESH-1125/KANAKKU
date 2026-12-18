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
] as const;

export type DemoPersona = (typeof demoPersonas)[number];

export function demoPersonaForPhone(phone: string | null | undefined): DemoPersona | undefined {
  return demoPersonas.find((persona) => persona.phone === phone);
}
