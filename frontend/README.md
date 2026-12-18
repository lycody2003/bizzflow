# BizzFlow Frontend

Nuxt 4 frontend for the BizzFlow SaaS POS and business management platform.
It contains both the business workspace and the separate Super Admin console.

For full setup, architecture, features, environment variables, API details, and
deployment guidance, see the [root README](../README.md).

## Local development

Create `.env` in this directory:

```env
NUXT_PUBLIC_API_BASE=http://localhost:5050/api/v1
```

Then install dependencies and start the Nuxt dev server:

```bash
npm install
npm run dev
```

The frontend runs at `http://localhost:3003` and the Super Admin console is at
`http://localhost:3003/superadmin/login`.

## Checks

```bash
npm run type-check
npm test
npm run build
```
