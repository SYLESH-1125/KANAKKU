import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react';
import { Modal, useWindowDimensions, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Button } from '@/components/button';
import { Character } from '@/components/character';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';

import { endTour } from './state';

/** The places on Home the officer points at, in the order he does. */
const stops = [
  'hello',
  'scan',
  'score',
  'check',
  'tax',
  'flow',
  'dues',
  'ready',
  'ask',
  'bell',
  'tabs',
] as const;
export type Stop = (typeof stops)[number];
export type Places = Partial<Record<Stop | 'top', ViewInstance | null>>;

type Box = { x: number; y: number; width: number; height: number };

const FRAME = 460;
const TAB_BAR = 72;
const EDGE = 6;

const measure = (view: ViewInstance) =>
  new Promise<Box>((done) =>
    view.measureInWindow((x, y, width, height) => done({ x, y, width, height }))
  );
const settle = () => new Promise((done) => setTimeout(done, 60));

/** The whole screen with a rounded window cut out of it. */
function shade(width: number, height: number, box: Box | null): string {
  const all = `M0 0H${width}V${height}H0Z`;
  if (!box) return all;
  const x = Math.max(2, box.x - EDGE);
  const y = Math.max(2, box.y - EDGE);
  const right = Math.min(width - 2, box.x + box.width + EDGE);
  const bottom = Math.min(height - 2, box.y + box.height + EDGE);
  const r = Math.min(radius.md + EDGE, (right - x) / 2, (bottom - y) / 2);
  return `${all}M${x + r} ${y}H${right - r}a${r} ${r} 0 0 1 ${r} ${r}V${bottom - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
}

type Props = { places: RefObject<Places>; scroller: RefObject<ScrollViewInstance | null> };

/** The first minute in the app: the officer lights up one thing on Home at a time and explains it. */
export function Tour({ places, scroller }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  const window = useWindowDimensions();
  // The tour's own screen: what is measured is placed relative to it, whatever the phone adds above.
  const page = useRef<ViewInstance>(null);
  const [{ width, height }, setSize] = useState({ width: window.width, height: window.height });
  const insets = useSafeAreaInsets();
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const stop = stops[at];
  const last = at === stops.length - 1;
  const side = Math.max(0, (width - FRAME) / 2);

  const find = useEffectEvent(async (): Promise<Box | null> => {
    if (stop === 'tabs') {
      // The phone draws its own tab bar, which cannot be measured.
      const tall = TAB_BAR + insets.bottom;
      return { x: side, y: height - tall, width: width - side * 2, height: tall };
    }
    const place = places.current?.[stop];
    const top = places.current?.top;
    if (!place || !top || !page.current) return null;
    const down = (await measure(place)).y - (await measure(top)).y;
    scroller.current?.scrollTo({ y: Math.max(0, down - height * 0.18), animated: false });
    await settle();
    const [found, origin] = [await measure(place), await measure(page.current)];
    return { ...found, x: found.x - origin.x, y: found.y - origin.y };
  });

  useEffect(() => {
    let current = true;
    find().then((found) => {
      if (current) setBox(found);
    });
    return () => {
      current = false;
    };
  }, [at, width, height]);

  function end() {
    scroller.current?.scrollTo({ y: 0, animated: false });
    endTour();
  }

  const above = box !== null && box.y + box.height / 2 > height / 2;
  const place = box === null
    ? { top: 0, bottom: 0, justifyContent: 'center' as const }
    : above
      ? { bottom: height - box.y + spacing.md + EDGE }
      : { top: box.y + box.height + spacing.md + EDGE };

  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={end}>
      <View
        ref={page}
        style={styles.page}
        onLayout={({ nativeEvent }) =>
          setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
        }>
        <Svg width={width} height={height} style={styles.shade} aria-hidden>
          <Path d={shade(width, height, box)} fill="#0D1526" fillOpacity={0.74} fillRule="evenodd" />
        </Svg>
        <View style={[styles.place, place, { left: side + spacing.md, right: side + spacing.md }]}>
          <View style={styles.card}>
            <View style={styles.top}>
              <Character pose={last ? 'cheer' : 'point'} width={84} height={112} />
              <View aria-live="polite" style={styles.words}>
                <ThemedText variant="heading" role="heading">
                  {t(`tour_${stop}`)}
                </ThemedText>
                <ThemedText>{t(`tour_${stop}_hint`)}</ThemedText>
              </View>
            </View>
            <View style={styles.foot}>
              <ThemedText variant="small" style={styles.count}>
                {t('tourCount')
                  .replace('{n}', String(at + 1))
                  .replace('{all}', String(stops.length))}
              </ThemedText>
              {last ? null : <Button variant="quiet" title={t('tourSkip')} onPress={end} />}
              <Button
                title={t(last ? 'tourEnd' : 'next')}
                onPress={() => (last ? end() : setAt(at + 1))}
              />
            </View>
            {at > 0 ? (
              <Button variant="quiet" title={t('goBack')} onPress={() => setAt(at - 1)} />
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  page: { flex: 1 },
  shade: { position: 'absolute', top: 0, left: 0 },
  place: { position: 'absolute' },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.paper },
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  words: { flex: 1, alignSelf: 'center', gap: spacing.xs },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  count: { flex: 1 },
}));
