import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  useNavigation,
} from 'react-router'
import { loadCompanyByTicker } from './data/companyLoader'
import { CompanyPage } from './pages/CompanyPage'
import { ComparePage } from './pages/ComparePage'
import { HomePage } from './pages/HomePage'
import { SecAaplPage } from './pages/SecAaplPage'
import { SecTickerPage } from './pages/SecTickerPage'

function LoadingMessage() {
  return (
    <p className="p-6 text-slate-700" role="status">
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
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-2">That page does not exist.</p>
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
        element: <CompanyPage />,
      },
      { path: '/compare', element: <ComparePage /> },
      { path: '/sec/AAPL', element: <SecAaplPage /> },
      { path: '/sec/:ticker', element: <SecTickerPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

function App() {
  return <RouterProvider router={router} />
}

export default App
