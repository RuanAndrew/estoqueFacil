import type { Session } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type { Database } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

export type Profile = Database['public']['Tables']['profiles']['Row']

type AuthContextValue = {
  session: Session | null
  profile: Profile | null
  isAuthenticated: boolean
  isAdmin: boolean
  /** true enquanto a sessão salva e o perfil ainda estão sendo carregados */
  loading: boolean
  /** erro vindo do carregamento do perfil (ex.: usuário desativado) */
  authError: string | null
  /** retorna a mensagem de erro, ou null em caso de sucesso */
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [loaded, setLoaded] = useState<{
    userId: string
    profile: Profile | null
  } | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  // Sessão: o listener emite INITIAL_SESSION ao assinar, restaurando do AsyncStorage.
  // Importante: nenhuma chamada ao Supabase aqui dentro (risco de deadlock no cliente).
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) setLoaded(null)
      setInitializing(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // Perfil (papel e status) é buscado no banco, nunca lido de metadata.
  const userId = session?.user.id ?? null
  useEffect(() => {
    if (!userId) return
    let cancelled = false

    supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        const usable = !error && data && data.ativo ? data : null
        setLoaded({ userId, profile: usable })
        if (!usable) {
          setAuthError(
            error
              ? 'Não foi possível carregar seu perfil. Tente novamente.'
              : 'Usuário sem acesso ao sistema. Fale com o administrador.'
          )
          void supabase.auth.signOut()
        }
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  const profile = userId && loaded?.userId === userId ? loaded.profile : null
  const profileLoading = !!userId && loaded?.userId !== userId

  const signIn = useCallback(async (email: string, password: string) => {
    setAuthError(null)
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })
    if (!error) return null
    if (
      error.code === 'invalid_credentials' ||
      error.message === 'Invalid login credentials'
    ) {
      return 'E-mail ou senha incorretos.'
    }
    return 'Não foi possível entrar. Verifique a conexão e tente novamente.'
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      isAuthenticated: !!session && !!profile,
      isAdmin: profile?.role === 'admin',
      loading: initializing || profileLoading,
      authError,
      signIn,
      signOut,
    }),
    [session, profile, initializing, profileLoading, authError, signIn, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>')
  return ctx
}
