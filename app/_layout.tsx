import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import {
  configurePushNotifications,
  proposalIdFromResponse,
  registerPushToken,
} from '../lib/pushNotifications';
import { supabase } from '../lib/supabase';

/** Push: canal Android, toque na notificação abre a proposta, token atualizado no login. */
function usePushNotifications() {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    configurePushNotifications();

    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      const id = proposalIdFromResponse(response);
      if (id) router.push(`/proposal/${id}` as any);
    };

    // App aberto pelo toque na notificação (estava fechado).
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        openFromResponse(response);
        if (response) Notifications.clearLastNotificationResponse();
      })
      .catch(() => {});

    // Toque com o app aberto ou em segundo plano.
    const responseSub = Notifications.addNotificationResponseReceivedListener(openFromResponse);

    // Token pode mudar: reenvia quando há sessão (só se a permissão já foi dada).
    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) registerPushToken();
    });

    return () => {
      responseSub.remove();
      authSub.subscription.unsubscribe();
    };
  }, []);
}

export default function Layout() {
  usePushNotifications();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="home" options={{ animation: 'fade' }} />
      <Stack.Screen name="proposals" options={{ animation: 'fade' }} />
      <Stack.Screen name="services" options={{ animation: 'fade' }} />
      <Stack.Screen name="profile" options={{ animation: 'fade' }} />
      <Stack.Screen name="new-proposal" />
      <Stack.Screen name="proposal/[id]" />
      <Stack.Screen name="edit-proposal/[id]" />
      <Stack.Screen name="view/[shareId]" />
      <Stack.Screen name="archived" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="upgrade" options={{ presentation: 'modal' }} />
      <Stack.Screen name="onboarding/areas" />
      <Stack.Screen name="onboarding/setup-services" />
    </Stack>
  );
}
