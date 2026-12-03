import { Stack } from 'expo-router';

export default function Layout() {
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
