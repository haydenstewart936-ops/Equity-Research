import { lazy, Suspense } from 'react'
import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  useNavigation,
} from 'react-router'
import { loadCompanyByTicker } from './data/companyLoader'
import { HomePage } from './pages/HomePage'

const CompanyPage = lazy(() =>
  import('./pages/CompanyPage').then((m) => ({ default: m.CompanyPage })),
)
const ComparePage = lazy(() =>
  import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })),
)
const SecAaplPage = lazy(() =>
  import('./pages/SecAaplPage').then((m) => ({ default: m.SecAaplPage })),
)
const SecTickerPage = lazy(() =>
  import('./pages/SecTickerPage').then((m) => ({ default: m.SecTickerPage })),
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
    <>
      {navigation.state === 'loading' && <LoadingMessage />}
      <Outlet />
    </>
  )
}

function NotFoundPage() {
  return (
    <main className="min-h-screen bg-canvas p-6 text-ink">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2 text-ink-muted">That page does not exist.</p>
    </main>
  )
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      {
        path: '/companies/:ticker',
        loader: ({ params }) => loadCompanyByTicker(params.ticker),
        hydrateFallbackElement: <LoadingMessage />,
        element: (
          <Suspense fallback={<LoadingMessage />}>
            <CompanyPage />
          </Suspense>
        ),
      },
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
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
