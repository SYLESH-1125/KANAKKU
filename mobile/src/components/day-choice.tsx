import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { View } from 'react-native';

import { useI18n } from '@/i18n';
import { daysBefore, fromDay, toDay, type Day } from '@/utils/dates';

import { Choices } from './choices';

type Common = {
  label?: string;
  error?: string | null;
  /** For a promise: days still to come instead of days gone by. */
  ahead?: boolean;
};
type Props = Common &
  (
    | { optional?: false; value: Day; onChange: (day: Day) => void }
    /** Adds "Not sure", which leaves the day empty. */
    | { optional: true; value: Day | null; onChange: (day: Day | null) => void }
  );

type Choice = 'none' | 'today' | 'yesterday' | 'other';

/** Most entries are for today or yesterday, so the calendar opens only when it is needed. */
export function DayChoice(props: Props) {
  const { t, formatDay } = useI18n();
  const [picking, setPicking] = useState(false);
  const { value } = props;
  const today = toDay(new Date());
  const yesterday = daysBefore(today, 1);
  const choice: Choice =
    value === null
      ? 'none'
      : value === today
        ? 'today'
        : value === yesterday && !props.ahead
          ? 'yesterday'
          : 'other';

  function choose(next: Choice) {
    setPicking(next === 'other');
    if (next === 'none' && props.optional) props.onChange(null);
    if (next === 'today') props.onChange(today);
    if (next === 'yesterday') props.onChange(yesterday);
  }

  return (
    <View>
      <Choices<Choice>
        label={props.label ?? t('whichDay')}
        hint={value ? formatDay(value) : undefined}
        error={props.error}
        value={choice}
        onChange={choose}
        options={[
          ...(props.optional ? [{ value: 'none' as const, label: t('notSure') }] : []),
          { value: 'today', label: t('today') },
          ...(props.ahead ? [] : [{ value: 'yesterday' as const, label: t('yesterday') }]),
          { value: 'other', label: t('otherDay') },
        ]}
      />
      {picking ? (
        <DateTimePicker
          value={value ? fromDay(value) : new Date()}
          mode="date"
          minimumDate={props.ahead ? new Date() : undefined}
          maximumDate={props.ahead ? undefined : new Date()}
          onValueChange={(_, date) => {
            setPicking(false);
            props.onChange(toDay(date));
          }}
          onDismiss={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}
