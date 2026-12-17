import { useNavigation } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';

import type { Direction, RecordDetails } from '@/db/records';

/**
 * Closes the entry screens, so Back never returns to a saved entry, and opens what comes next:
 * for cash earned from work, the customer's answer; otherwise the confirmation. It is one move,
 * because closing and then opening can cross over and leave the worker on Home.
 */
export function useOpenAfterSave() {
  const navigation = useNavigation();
  return (id: string, direction: Direction, details: RecordDetails) => {
    const askCustomer =
      direction === 'IN' && details.paymentMethod === 'CASH' && details.category === 'WORK_INCOME';
    const next = askCustomer
      ? { name: 'transaction/[id]/acknowledge', params: { id, after: 'save' } }
      : { name: 'transaction/[id]/saved', params: { id } };
    const state = navigation.getState();
    if (!state) return;
    // The tabs are kept as they are, so Back returns to the tab the worker came from. A route
    // without a key is given one by the router, though its types ask for it here.
    const tabs = state.routes.find(({ name }) => name === '(tabs)') ?? { name: '(tabs)' };
    const routes = [tabs, next] as typeof state.routes;
    navigation.dispatch(CommonActions.reset({ ...state, index: 1, routes }));
  };
}
