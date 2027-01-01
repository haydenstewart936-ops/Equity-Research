import { useState } from 'react'
import { Link } from 'react-router'
import { searchSampleCompanies } from '../data/companySearch'

export function HomePage() {
  const [query, setQuery] = useState('')
  const results = searchSampleCompanies(query)

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-12 text-slate-900 sm:py-16">
      <div className="mx-auto max-w-5xl">
        <p className="mb-3 text-sm font-medium text-slate-500">Sample data only.</p>
        <h1 className="text-4xl font-semibold tracking-tight">Equity Research</h1>
        <section className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Fictional sample companies</h2>
          <p className="mt-2 text-slate-600">
            Search by company name or ticker to open a company profile and its five years of sample statements.
          </p>
          <label className="mt-5 block text-sm font-medium text-slate-800" htmlFor="company-search">
            Search by company name or ticker
          </label>
          <input
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-200 sm:max-w-xl"
            id="company-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try Cedar Vale or CVFD"
            type="search"
            value={query}
          />

          {results.length === 0 ? (
            <p className="mt-5 rounded-md bg-slate-50 p-4 text-slate-700" role="status">
              No results found. Try another company name or ticker.
            </p>
          ) : (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {results.map((company) => (
                <li key={company.ticker}>
                  <Link
                    className="block rounded-lg border border-slate-200 p-4 hover:border-blue-500 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    to={`/companies/${company.ticker}`}
                  >
                    <span className="block font-semibold text-slate-900">{company.name}</span>
                    <span className="mt-1 block text-sm text-slate-600">
                      {company.ticker} · {company.sector}
                    </span>
                    <span className="mt-3 inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                      Sample data
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
