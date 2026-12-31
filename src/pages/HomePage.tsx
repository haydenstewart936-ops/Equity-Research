import { Link } from 'react-router'

export function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-12 text-slate-900 sm:py-16">
      <div className="mx-auto max-w-5xl">
        <p className="mb-3 text-sm font-medium text-slate-500">Sample data only.</p>
        <h1 className="text-4xl font-semibold tracking-tight">Equity Research</h1>
        <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Sample company</h2>
          <p className="mt-2 text-slate-600">
            Explore the fictional Blue Mesa Devices profile and five years of sample financial statements.
          </p>
          <Link
            className="mt-5 inline-flex rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            to="/companies/BMDV"
          >
            View Blue Mesa Devices
          </Link>
        </section>
      </div>
    </main>
  )
}
