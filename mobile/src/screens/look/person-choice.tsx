import { Choices } from '@/components/choices';
import { useI18n } from '@/i18n';
import { people, setPerson, useLook } from '@/theme';

/** Sets the colour and the officer together. Not an answer about the worker: it stays on the phone. */
export function PersonChoice() {
  const { t } = useI18n();
  const person = useLook((look) => look.person);
  return (
    <Choices
      label={t('youAre')}
      hint={t('youAreHint')}
      value={person}
      onChange={setPerson}
      options={people.map((value) => ({ value, label: t(value) }))}
    />
  );
}
