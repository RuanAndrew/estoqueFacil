import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { useColorScheme } from '@/components/useColorScheme';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../../assets/fonts/SpaceMono-Regular.ttf'),
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) {
    return null;
  }

  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { isAuthenticated, loading } = useAuth();

  // A splash só some quando fontes e sessão estão resolvidas (evita flash da tela de login).
  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync();
    }
  }, [loading]);

  if (loading) {
    return null;
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
          <Stack.Screen name="product/new" options={{ title: 'Novo produto' }} />
          <Stack.Screen name="movement/new" options={{ title: 'Nova movimentação' }} />
          <Stack.Screen name="product/[id]" options={{ title: 'Editar produto' }} />
          <Stack.Screen name="categories" options={{ title: 'Categorias' }} />
          <Stack.Screen name="reports" options={{ title: 'Relatórios' }} />
          <Stack.Screen name="sale" options={{ title: 'Nova venda' }} />
          <Stack.Screen name="purchase" options={{ title: 'Nova compra' }} />
          <Stack.Screen name="customers" options={{ title: 'Clientes e fiado' }} />
          <Stack.Screen name="inventory" options={{ title: 'Inventário físico' }} />
          <Stack.Screen name="suppliers" options={{ title: 'Fornecedores' }} />
          <Stack.Screen name="shopping-list" options={{ title: 'Lista de compras' }} />
        </Stack.Protected>
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
