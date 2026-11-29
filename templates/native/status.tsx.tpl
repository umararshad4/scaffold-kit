import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
__UI_IMPORT__

const getServerStatus = createServerFn({ method: 'GET' }).handler(() => ({
  status: 'ready',
  timestamp: new Date().toISOString(),
}))

export const Route = createFileRoute('/status')({
  loader: () => getServerStatus(),
  component: StatusPage,
})

function StatusPage() {
  const initial = Route.useLoaderData()
  const [result, setResult] = useState(initial)
  const [error, setError] = useState('')
  async function refresh() {
    try {
      setResult(await getServerStatus())
      setError('')
    } catch {
      setError('Could not reach the server. Try again.')
    }
  }
  return (
    <main>
      <h1>Server status</h1>
      <p>{result.status} · <time>{result.timestamp}</time></p>
      <button type="button" onClick={refresh}>Refresh from server</button>
      {error && <p role="alert">{error}</p>}
      __UI_COMPONENT__
    </main>
  )
}
