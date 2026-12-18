import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { WhatsAppDraftsSection } from '@/screens/whatsapp-drafts-section';

export default function WhatsAppDrafts() {
  return <StackScreen>
    <ThemedText variant="title" role="heading">WhatsApp drafts</ThemedText>
    <WhatsAppDraftsSection all />
  </StackScreen>;
}
