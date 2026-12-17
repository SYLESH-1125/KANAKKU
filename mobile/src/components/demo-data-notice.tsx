import { useEffect, useState } from 'react';

import { getAccountStatus } from '@/api/account';
import { useSession } from '@/account/session';

import { Card } from './card';
import { ThemedText } from './themed-text';

/** Server-owned marker; never guess from a phone number or local fake data. */
export function DemoDataNotice() {
  const token = useSession((state) => state.session)?.token;
  const [isDemo, setIsDemo] = useState(false);
  useEffect(() => {
    if (!token) return;
    let alive = true;
    getAccountStatus(token).then((account) => alive && setIsDemo(account.demoSynthetic)).catch(() => {});
    return () => { alive = false; };
  }, [token]);
  if (!isDemo) return null;
  return (
    <Card tone="yellow">
      <ThemedText variant="bodyStrong">DEMO DATA — fictional worker and financial records</ThemedText>
      <ThemedText variant="small">Demonstration only. These records are not real income evidence.</ThemedText>
    </Card>
  );
}
