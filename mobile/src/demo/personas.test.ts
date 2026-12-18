import { demoPersonaForPhone } from './personas';

describe('synthetic demo portraits', () => {
  it('uses the intended bundled portrait for each explicit demo account', () => {
    expect(demoPersonaForPhone('+919000000001')?.portrait).toBe('woman');
    expect(demoPersonaForPhone('+919000000002')?.portrait).toBe('man');
    expect(demoPersonaForPhone('+919000000003')?.portrait).toBe('man');
  });

  it('does not assign a portrait to other workers', () => {
    expect(demoPersonaForPhone('+919876543210')).toBeUndefined();
    expect(demoPersonaForPhone(null)).toBeUndefined();
  });
});
