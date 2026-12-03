import { Platform } from 'react-native';
import { supabase } from './supabase';

export function reportAppError(
  scope: string,
  error: unknown,
  metadata?: Record<string, any>
): void {
  try {
    const errObj = error instanceof Error ? error : null;
    const rawMsg =
      errObj?.message ||
      (typeof error === 'object' && error && 'message' in error
        ? String((error as any).message)
        : String(error || 'Erro desconhecido'));
    const stack = errObj?.stack ? errObj.stack.slice(0, 1500) : null;

    Promise.resolve()
      .then(async () => {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        await supabase.from('system_logs').insert([
          {
            user_id: session?.user?.id || null,
            platform: Platform.OS,
            scope,
            message: rawMsg.slice(0, 500),
            stack,
            metadata: metadata || {},
          },
        ]);
      })
      .catch(() => {});
  } catch {
    // Nunca interrompe o fluxo principal do usuário
  }
}
