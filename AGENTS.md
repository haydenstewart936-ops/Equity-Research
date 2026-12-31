You're helping me build an equity research web app. I'm a beginner
programmer and new to finance, and this is a resume project I need to
be able to explain in interviews.

GOAL (version 1): search fictional sample companies, view a profile,
view 5 years of income statements, balance sheets and cash flow
statements, see financial ratios, and run a DCF valuation with WACC,
terminal value and a sensitivity table. Then deploy to Vercel.

LATER: real SEC EDGAR data through a server function, stock prices and
company comparisons, saved research (Supabase), then AI analysis.

STACK: React, TypeScript, Vite, Tailwind CSS, React Router, Recharts,
Vitest.

STRUCTURE: src/components, src/pages, src/data (sample data and data
loading), src/lib (calculations and tests), src/types, docs/.

RULES:
- Build one small feature at a time. 
- Change only the files the feature needs.
- Explain what the code does, how the parts connect, and define any
  finance terms.
- Keep calculations in src/lib, separate from the screens. Write tests
  with hand-checked numbers and document formulas in docs/formulas.md.
- Label all sample data as sample data.
- Show "not meaningful" rather than a misleading number (for example,
  P/E when earnings are negative).
- Never put API keys or passwords in frontend code or Git.
- Keep docs/ROADMAP.md updated with completed features.

