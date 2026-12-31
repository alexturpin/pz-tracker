# PZ Tracker

TanStack Start on Cloudflare Workers with Mantine, Query, TanStack Form, Zod and Drizzle over SQLite-backed Durable Objects. Use pnpm exclusively. Run `pnpm run validate` after changes.

- Use `pnpm run` with dev, build, preview, test, lint, lint:fix, format, format:check, typecheck, cf:typegen and validate.
- Use `pnpm run tracker:generate` and `pnpm run tracker:check` for per-tracker migrations in `drizzle-tracker/`.
- Generate the vanilla catalogue and map locally with `pnpm run catalog:generate` and `pnpm run map:generate`. Keep `public/catalog/`, `public/map/`, `src/catalog/generated/` and build output out of Git.
- Releases are manual from a local game installation. Use `pnpm run deploy:check` for a local build check. Require explicit authority for production provisioning, secrets, deploy and tail. Do not enable automatic publishing on push.
- Installed CLIs via `pnpm exec` include tanstack, cf, drizzle-kit, oxlint, oxfmt, tsc and vitest.
- Keep local values in ignored .env and safe placeholders in .env.example. Avoid source .dev.vars files in future integrations.
- Use @mantine/dates pickers for date, month, year, time and date-time inputs including filters. Native controls require explicit request. Follow $build-cf-ui for setup and $build-cf-forms for adapters.
- Use TanStack Form, `import * as z from "zod"`, Mantine notifications for transient feedback, modals for confirmations and Router useBlocker for unsaved changes.

## Commit messages

- Use Conventional Commits: `<type>[optional scope][optional !]: <description>`.
- Choose from `feat` (new behavior), `fix` (bug fix), `refactor` (restructure without changing behavior), `perf` (performance), `docs`, `test`, `build` (dependencies or build tooling), `ci`, `chore` (other maintenance), and `revert`.
- Use a scope only when it identifies a useful application area, such as `auth` or `billing`.
- Write a lowercase imperative description without a trailing period. Keep the full subject at most 72 characters, for example `feat: add account settings` or `fix(billing): correct invoice totals`.
- Mark breaking changes with `!` before the colon and explain the impact and required migration in the body.
- Add a body when the reason or tradeoff needs explanation; separate it from the subject with a blank line.

## CF Stack skills

This project uses CF Stack. At the start of each task, identify and read the applicable installed `cf-stack:*` skills before implementation. Continue applying them throughout feature work, fixes, refactors, and maintenance; read additional skills when the task's scope changes. Load only the skills relevant to the work.

| Work                                                           | Required skill                         |
| -------------------------------------------------------------- | -------------------------------------- |
| Development tools, GitHub/Cloudflare accounts, or domain setup | `cf-stack:setup-cf-workspace`          |
| Mantine UI, date/time pickers, layouts, navigation, feedback   | `cf-stack:build-cf-ui`                 |
| Form state, field adapters, validation, submission             | `cf-stack:build-cf-forms`              |
| Routes, loaders, server functions, Query hydration             | `cf-stack:build-cf-routes`             |
| SQLite-backed Durable Object schemas, queries and migrations   | `cf-stack:manage-cf-data`              |
| Better Auth setup, sessions, providers, auth guards            | `cf-stack:integrate-cf-auth`           |
| New Cloudflare services or infrastructure choices              | `cf-stack:choose-cf-infrastructure`    |
| Workers logging, observability, redaction                      | `cf-stack:instrument-cf-observability` |
| Dependencies, scripts, TypeScript, lint/format tooling         | `cf-stack:maintain-cf-tooling`         |
| Deployment preparation, Cloudflare environments, releases      | `cf-stack:deploy-cf-app`               |
| Explicitly requested localization or Lingui work               | `cf-stack:localize-cf-app`             |

Use `cf-stack:create-cf-app` for scaffolding, `cf-stack:update-cf-skills` when asked to update the plugin, `cf-stack:migrate-cf-project` when asked to adopt CF skill changes in this project's committed artifacts, and `cf-stack:improve-cf-skills` when asked to review reusable skill improvements.

Use other installed skills as supplements for their relevant workflows while preserving this project's CF integration rules. Resolve conflicts in favor of explicit user instructions and project guidance. Skill use does not authorize deployments, secrets, provisioning, or remote migrations.

Find skills through the current available-skills catalog; use its paths rather than hard-coded plugin cache paths. If a required skill is unavailable, report which one is missing and continue only work supported by the project's documented conventions.

<!-- intent-skills:start -->

# TanStack Intent - before editing files, run the matching guidance command.

tanstackIntent:

- id: "@tanstack/react-router#compositions/router-query"
  run: "pnpm exec intent load @tanstack/react-router#compositions/router-query"
  for: "Integrating TanStack Router with TanStack Query: queryClient in router context, static queries and fire-and-forget queries in loaders, useSuspenseQuery in components, defaultPreloadStaleTime: 0, setupRouterSsrQueryIntegration for SSR dehydration/hydration and streaming, per-request QueryClient isolation."
- id: "@tanstack/react-router#lifecycle/migrate-from-react-router"
  run: "pnpm exec intent load @tanstack/react-router#lifecycle/migrate-from-react-router"
  for: "Step-by-step migration from React Router v7 to TanStack Router: route definition conversion, Link/useNavigate API differences, useSearchParams to validateSearch + useSearch, useParams with from, Outlet replacement, loader conversion, code splitting differences."
- id: "@tanstack/react-router#react-router"
  run: "pnpm exec intent load @tanstack/react-router#react-router"
  for: "React bindings for TanStack Router: RouterProvider, useRouter, useRouterState, useMatch, useMatches, useLocation, useSearch, useParams, useNavigate, useLoaderData, useLoaderDeps, useRouteContext, useBlocker, useCanGoBack, Link, Navigate, Outlet, CatchBoundary, ErrorComponent. React-specific patterns for hooks, providers, SSR hydration, and createLink with forwardRef."
- id: "@tanstack/react-start#lifecycle/migrate-from-nextjs"
  run: "pnpm exec intent load @tanstack/react-start#lifecycle/migrate-from-nextjs"
  for: "Step-by-step migration from Next.js App Router to TanStack Start: route definition conversion, API mapping, server function conversion from Server Actions, middleware conversion, data fetching pattern changes."
- id: "@tanstack/react-start#react-start"
  run: "pnpm exec intent load @tanstack/react-start#react-start"
  for: "React bindings for TanStack Start: createStart, StartClient, StartServer, React-specific imports, re-exports from @tanstack/react-router, full project setup with React, useServerFn hook."
- id: "@tanstack/react-start#react-start/server-components"
  run: "pnpm exec intent load @tanstack/react-start#react-start/server-components"
  for: "Implement, review, debug, and refactor TanStack Start React Server Components in React 19 apps. Use when tasks mention @tanstack/react-start/rsc, renderServerComponent, createCompositeComponent, CompositeComponent, renderToReadableStream, createFromReadableStream, createFromFetch, Composite Components, React Flight streams, loader or query owned RSC caching, router.invalidate, structuralSharing: false, selective SSR, stale names like renderRsc or .validator, or migration from Next App Router RSC patterns. Do not use for generic SSR or non-TanStack RSC frameworks except brief comparison."

<!-- intent-skills:end -->
