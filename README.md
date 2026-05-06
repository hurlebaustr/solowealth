# SoloWealth

SoloWealth is a local-first personal finance app for tracking expenses, income, budgets, assets, and savings goals.

The app stores data in the browser with IndexedDB. It does not require a hosted backend for normal use.

## Features

- Expense and income ledgers
- Recurring expense rules
- Budget limits with monthly overrides
- Asset and portfolio tracking
- Savings goal progress
- Local backup, restore, CSV export, and PDF report tools

## Run Locally

Prerequisites:

- Node.js
- npm

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Run tests:

```bash
npm test
```

Build for production:

```bash
npm run build
```

## Privacy

SoloWealth is designed for local use. Financial data is stored in the browser unless you explicitly export it.
