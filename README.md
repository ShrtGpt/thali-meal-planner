# Thali Meal Planner

Mobile-first Indian thali planner: diet, allergy, fridge and protein-aware daily meals.

## Run locally

Needs Node 22.18 or newer.

```sh
npm install
npm run dev        # web app on http://localhost:8766, live reload
npm run dev:api    # API on http://localhost:8787 (needs MongoDB, see below)
npm run seed       # load data/*.json into MongoDB (the API also does this on start)
npm run check      # typecheck + tests + production build
npm run build      # production files in apps/web/dist
npm run preview    # serve the build on http://localhost:8765
```

The web app proxies `/api` to the API in dev. Without the API it falls back to the
catalog bundled with the app, so `npm run dev` alone still works.

### MongoDB for local development

```sh
brew tap mongodb/brew && brew install mongodb-community
brew services start mongodb-community
cp apps/api/.env.example apps/api/.env
npm run seed
```

Connect MongoDB Compass to `mongodb://localhost:27017` and open the `thali` database.

### Sign-in

Sign-in is optional: guests keep the full planner, saved on their device.
People sign in with a 6-digit code sent to their email, or with Google when it is
configured. The first sign-in creates the account, with an app-wide id like `MP_8f3kq2x9t7ab`.

- **Development:** leave `SMTP_HOST` empty. The API prints each code in its log
  (`Sign-in code for you@example.com: 123456`).
- **Google (optional):** in Google Cloud Console, create an OAuth client (type "Web
  application"). Add the authorised redirect URI `<APP_URL>/api/auth/callback/google`
  (dev: `http://localhost:8766/api/auth/callback/google`). Then set
  `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Production** refuses to start without `APP_URL` (https), `BETTER_AUTH_SECRET`
  (`openssl rand -base64 32`) and SMTP settings.

Sessions are HttpOnly cookies on the app's own origin. Sending codes is limited to 5
per 10 minutes per client.
API tests don't need this: they start an in-memory MongoDB.

## Project layout

```
data/                   recipe and side catalog (recipes.json, sides.json), the source of truth
packages/engine/        @thali/engine: pure planning logic shared by web and (soon) the API
  src/types.ts            shared shapes: Recipe, Side, Prefs, Meal, Plan, CustomDish
  src/filterEngine.ts     diet, meal type, cook time, fridge and avoid filters, with relaxation
  src/scoringEngine.ts    scoring, shuffle, swap, "More dishes" ranking
  src/proteinEngine.ts    protein totals and "Close the gap"
  src/inferEngine.ts      allergen tags; fills in a user's own dish from its name and recipe
  test/                   node:test suites (run as TypeScript, no build step)
apps/api/               @thali/api: Node + Fastify + MongoDB, TypeScript run directly by Node
  src/server.ts           entry: config, Mongo, catalog sync, listen
  src/app.ts              routes under /api; serves apps/web/dist when WEB_DIST is set
  src/catalog.ts          data/*.json <-> recipes and sides collections, content-hash version
  src/auth.ts             Better Auth: email codes, Google, MP_ ids, sessions in MongoDB
  src/routes/             /api/health, /api/v1/catalog, /api/v1/me, /api/v1/config, /api/auth/*
  scripts/seed.ts         npm run seed [-- --force]
  test/                   node:test against an in-memory MongoDB
apps/web/               @thali/web: the TypeScript frontend, built with Vite
  index.html              planner
  my-meals.html           "My dishes": the user's own dishes
  public/theme.js         light/dark theme, plain JS so it runs before first paint
  src/app.ts              planner state, actions and wiring
  src/myDishes.ts         My dishes page
  src/ui/                 renderers, dish illustrations, DOM helpers
  src/data/               library loading and browser storage
  src/styles/             CSS
```

The engine has no DOM, storage or network access, and never mutates its inputs.
Node runs the `.ts` files directly (type stripping), so imports use `.ts` extensions
and the code avoids TypeScript-only runtime syntax (`erasableSyntaxOnly`).

## Diet modes

Vegan ⊂ Veg ⊂ Veg + egg ⊂ Non-veg: each mode includes every recipe of the modes before it.

## Meals of the day

Every day has the three main meals: breakfast, lunch and dinner. "Add a meal" adds
up to 4 more, each with a name and time (e.g. "Evening snack" at 5:30 pm). Added meals
sit in time order, draw from recipes tagged `snack`, and count toward the protein goal.
The plan is keyed by slot id, so the engine handles any number of slots
(`slotPool()` in `filterEngine.ts` maps an added slot to the snack pool).

"My dishes" is different: it saves dishes you cook so they join the shuffle.

## Deploy

GitHub Pages builds and publishes `apps/web/dist` on every push to `main`
(`.github/workflows/pages.yml`). In the repo, set Settings > Pages > Source to
"GitHub Actions" once. CI (`.github/workflows/ci.yml`) runs typecheck, tests and
build on every pull request.
