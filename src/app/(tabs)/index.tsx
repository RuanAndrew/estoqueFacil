import { Pressable, StyleSheet } from 'react-native';

import { Text, View } from '@/components/Themed';
import { useAuth } from '@/features/auth/AuthProvider';

const ROLE_LABEL = { admin: 'Administrador', manager: 'Gerente' } as const;

// Placeholder da Tela inicial: será substituída pelo dashboard (estoque baixo).
export default function TabOneScreen() {
  const { profile, signOut } = useAuth();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Olá, {profile?.nome}</Text>
      {profile ? (
        <Text style={styles.role}>{ROLE_LABEL[profile.role]}</Text>
      ) : null}

      <Pressable style={styles.button} onPress={() => void signOut()}>
        <Text style={styles.buttonText} lightColor="#fff" darkColor="#fff">
          Sair
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  role: {
    marginTop: 4,
    opacity: 0.6,
  },
  button: {
    marginTop: 32,
    backgroundColor: '#d33',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  buttonText: {
    fontWeight: '600',
  },
});
