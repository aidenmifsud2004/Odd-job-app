# CLAUDE.md — guidance for AI coding assistants

Read `AGENTS.md` first (Expo rules), then this file. Product rules: `PRODUCT_SPEC.md`. Architecture: `TECHNICAL_SPEC.md`. Visual rules: `DESIGN_SYSTEM.md`.

## Project facts

- Expo SDK 58, React Native 0.88, TypeScript strict, Expo Router with routes in `src/app/`. Bottom tabs come from `expo-router/js-tabs` with a custom `TabBar`.
- Imports are relative (no path aliases).
- Install packages with `npx expo install <pkg>`; keep everything Expo Go compatible unless the founder agrees to a development build.
- The founder is non-technical: explain things simply and give copy-paste commands.

## Golden rules

1. **Business rules live in two places that must stay in sync:**
   - `src/services/backend/local/engine.ts` (local demo mode, the readable reference), and
   - `supabase/migrations/*_functions.sql` (shared beta, authoritative).
   Change both, then run `npm run test:engine` and `npm run test:db`, and add checks for new rules.
2. **Never let the app write tables directly.** New features = new `SECURITY DEFINER` function that uses `auth.uid()`, validates, and raises `OJ:<friendly message>`; grant `execute` to `authenticated` only for public functions. Add schema changes as a **new** migration file; never edit an applied one. Then run `npm run gen:seed` to rebuild `supabase/setup.sql`.
3. **Money is integer cents.** Use `src/domain/pricing.ts`. Fee = max(8 %, €2.50), worker commission 0 %, minimum job €10 — all from `platform_settings`, never hard-coded in screens.
4. **Payments are simulated.** Do not integrate live Stripe or any real payment provider, and never describe simulated funds as regulated escrow.
5. **Secrets:** only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` may appear in the app. Never add the service-role key, database password or any private key to the repo or the app.
6. **Privacy:** addresses only for the customer and the booked worker after payment; no messaging before booking; no ID/bank data; location stays on the device.
7. **Demo content is fictional**, labelled "Demo", with fictional addresses and initials instead of photos. Edit it in `src/services/demo/content.ts`.
8. **Design:** use tokens from `src/theme/tokens.ts` and components from `src/components/ui/`. Lavender background, muted purple, plum text, outline icons, no gradients or saturated colours. British English, €, 24-hour time.
9. Every screen needs loading, empty and error states; destructive or money actions need a confirmation dialog; buttons must prevent double submission.
10. Do not publish builds, deploy publicly, enable paid services or real payments without the founder's explicit approval.

## Before saying a task is done

```bash
npm run typecheck
npm run lint
npm run test:engine
npm run test:db        # needs Postgres 16 at /usr/lib/postgresql/16/bin (or set PGBIN)
```

Report honestly what was and wasn't tested, and update `KNOWN_ISSUES.md`.
