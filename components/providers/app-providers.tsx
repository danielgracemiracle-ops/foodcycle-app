'use client'

import { createContext, useContext } from 'react'
import { ThemeProvider } from 'next-themes'
import { Toaster } from '@/components/ui/sonner'
import { StateSync } from './state-sync'

const PublicDemoModeContext = createContext(false)

export function usePublicDemoMode() {
  return useContext(PublicDemoModeContext)
}

export function AppProviders({ children, demoMode }: { children: React.ReactNode; demoMode: boolean }) {
  return (
    <PublicDemoModeContext.Provider value={demoMode}>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
        {children}
        <StateSync demoMode={demoMode} />
        <Toaster position="top-center" richColors closeButton />
      </ThemeProvider>
    </PublicDemoModeContext.Provider>
  )
}
