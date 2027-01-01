import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  Link,
  Outlet,
  RouterProvider,
  useNavigation,
} from 'react-router'
import { SiteFooter } from './components/SiteFooter'
import { SiteHeader } from './components/SiteHeader'
import { HomePage } from './pages/HomePage'

const ComparePage = lazy(() =>
  import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })),
)
const SecAaplPage = lazy(() =>
  import('./pages/SecAaplPage').then((m) => ({ default: m.SecAaplPage })),
)
const SecTickerPage = lazy(() =>
  import('./pages/SecTickerPage').then((m) => ({ default: m.SecTickerPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)

function LoadingMessage() {
  return (
    <p className="p-6 text-sm text-ink-muted" role="status">
      Loading company data…
    </p>
  )
}

function AppLayout() {
  const navigation = useNavigation()

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <SiteHeader />
      <div className="flex-1">
        {navigation.state === 'loading' && <LoadingMessage />}
        <Outlet />
      </div>
      <SiteFooter />
    </div>
  )
}

function NotFoundPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 text-ink">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-ink-muted">That page does not exist.</p>
      <Link
        className="mt-4 inline-block text-sm font-medium text-olive hover:text-olive-hover hover:underline"
        to="/"
      >
        ← Return to Equity Research home
      </Link>
    </main>
  )
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      {
        path: '/compare',
        element: (
          <Suspense fallback={<LoadingMessage />}>
            <ComparePage />
          </Suspense>
        ),
      },
      {
        path: '/sec/AAPL',
        element: (
          <Suspense fallback={<LoadingMessage />}>
            <SecAaplPage />
          </Suspense>
        ),
      },
      {
        path: '/sec/:ticker',
        element: (
          <Suspense fallback={<LoadingMessage />}>
            <SecTickerPage />
          </Suspense>
        ),
      },
      {
        path: '/settings',
        element: (
          <Suspense fallback={<LoadingMessage />}>
            <SettingsPage />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
