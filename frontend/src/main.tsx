import { StrictMode, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query'
import { API, control, type Identified, type Request } from './control'
import { ErrorNotice } from './ui'
import { Studio } from './studio'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import './studio.css'

function Login({ start }: { start: (token: string, actor: string) => void }) {
  const [token, setToken] = useState('')
  const login = useMutation({
    gcTime: 0,
    mutationFn: () => control(token.trim(), () => {})<Identified>('/me'),
    onSuccess: ({ id }) => start(token.trim(), id),
  })
  return (
    <main className="login">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!login.isPending) login.mutate()
        }}
      >
        <div className="overline">Local control plane</div>
        <h1>Torveth Studio</h1>
        <p>
          Enter the bearer token printed by <strong>control provision</strong> — for <code>make up</code>,
          it is the <code>token</code> value in <code>bin/manual/owner.json</code>. Paste it below; it is
          kept only in memory, and reloading or signing out clears it.
        </p>
        <label>
          Bearer token
          <input
            type="password"
            autoComplete="off"
            required
            value={token}
            readOnly={login.isPending}
            onChange={(e) => setToken(e.target.value)}
            aria-describedby="token-hint"
          />
        </label>
        <small id="token-hint">
          Tip: on macOS, <code>jq -j .token bin/manual/owner.json | pbcopy</code> copies the local token.
          Reloading this page will ask for it again.
        </small>
        <ErrorNotice error={login.error}>Could not sign in.</ErrorNotice>
        <button className="primary" disabled={!token.trim() || login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}

function App() {
  const [session, setSession] = useState<{ request: Request; actor: string; cache: QueryClient }>()
  const current = useRef<QueryClient>(undefined)
  const [notice, setNotice] = useState('')
  function end(cache: QueryClient, message: string) {
    if (current.current !== cache) return
    current.current = undefined
    cache.clear()
    setSession(undefined)
    setNotice(message)
  }
  if (!session)
    return (
      <>
        {notice && (
          <div role="status" className="notice">
            {notice}
          </div>
        )}
        <Login
          start={(token, actor) => {
            const cache = new QueryClient({
              defaultOptions: {
                queries: { retry: false, refetchOnWindowFocus: false, gcTime: 0 },
                mutations: { gcTime: 0 },
              },
            })
            current.current = cache
            const request = control(token, () => end(cache, 'The token is no longer valid. Sign in again.'))
            setSession({ request, actor, cache })
          }}
        />
      </>
    )
  return (
    <QueryClientProvider client={session.cache}>
      <API.Provider value={session.request}>
        <Studio actor={session.actor} logout={() => end(session.cache, 'Signed out.')} />
      </API.Provider>
    </QueryClientProvider>
  )
}

const router = createBrowserRouter([{ path: '*', element: <App /> }])
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
