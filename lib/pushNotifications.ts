/**
 * Push "o cliente abriu / aprovou" (Tarefa 2).
 * Só Android/iOS (exige EAS Build). No web tudo aqui vira no-op.
 * Quem decide se o push é enviado é o servidor (edge function notify-proposal):
 * só Pro ativo recebe. O app apenas registra o token do aparelho.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Alert, Platform } from 'react-native';
import { reportAppError } from './logger';
import { supabase } from './supabase';

const ASKED_KEY = 'propoz_push_permission_asked_v1';
const TOKEN_KEY = 'propoz_push_token_v1';
export const PUSH_CHANNEL_ID = 'propostas';

const isNative = Platform.OS === 'android' || Platform.OS === 'ios';

let configured = false;

/** Handler de exibição + canal Android "propostas" (importância alta). Chamar uma vez no layout raiz. */
export async function configurePushNotifications(): Promise<void> {
  if (!isNative || configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
      name: 'Propostas',
      description: 'Aviso quando o cliente abre ou aprova uma proposta',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1A56DB',
    });
  }
}

function getProjectId(): string | undefined {
  return (
    (Constants.expoConfig as any)?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId ??
    undefined
  );
}

/** Pega o token Expo do aparelho e salva em push_tokens (via RPC register_push_token). */
export async function registerPushToken(): Promise<boolean> {
  if (!isNative) return false;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') return false;

    const projectId = getProjectId();
    if (!projectId) {
      reportAppError('push.registerPushToken', new Error('EAS projectId ausente no app.json'));
      return false;
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return false;

    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch (e) {
    reportAppError('push.registerPushToken', e);
    return false;
  }
}

/**
 * Depois do envio de uma proposta: explica o porquê e só então pede a permissão do sistema.
 * Pergunta uma vez só. Para quem não é Pro não pergunta (Free não recebe push) e
 * deixa para perguntar quando virar Pro.
 */
export async function maybeAskPushPermission(isPro: boolean): Promise<void> {
  if (!isNative || !isPro) return;
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status === 'granted') {
      await registerPushToken();
      return;
    }
    if ((await AsyncStorage.getItem(ASKED_KEY)) === '1' || !perm.canAskAgain) return;
    await AsyncStorage.setItem(ASKED_KEY, '1');

    Alert.alert(
      'Saber na hora que o cliente abriu?',
      'O Propoz avisa no seu celular quando o cliente abrir ou aprovar a proposta — mesmo com o app fechado. É o melhor momento para chamar no WhatsApp.',
      [
        { text: 'Agora não', style: 'cancel' },
        {
          text: 'Ativar avisos',
          onPress: async () => {
            const res = await Notifications.requestPermissionsAsync();
            if (res.status === 'granted') await registerPushToken();
          },
        },
      ]
    );
  } catch (e) {
    reportAppError('push.maybeAskPushPermission', e);
  }
}

/** No logout: este aparelho para de receber push da conta. */
export async function unregisterPushToken(): Promise<void> {
  if (!isNative) return;
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await supabase.from('push_tokens').delete().eq('token', token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (e) {
    reportAppError('push.unregisterPushToken', e);
  }
}

/** proposal_id que veio no `data` do push (ou null). */
export function proposalIdFromResponse(response: Notifications.NotificationResponse | null): string | null {
  const id = response?.notification?.request?.content?.data?.proposal_id;
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
