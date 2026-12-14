# Payload Production Upgrade Notes

This document captures the production-readiness changes applied to this Payload project so the same checklist can be reused on other Payload / Next.js projects.

## Goal

Bring a starter Payload project closer to a production-ready configuration based on a release-tested production setup.

The scope completed here covered:

- Runtime and package upgrades
- SMTP / email configuration
- Safer head markup rendering in the frontend layout
- UserWay accessibility widget integration
- Frontend `headerScripts` rendering from the Header global
- Richer Lexical rich text defaults
- Dynamic site metadata helpers and footer-based branding fallbacks
- Admin and frontend robustness fixes
- Global upload size limits
- Regeneration of Payload-generated artifacts
- Production build and type verification

## Files Changed

- [package.json](/Users/nicks/Projects/3twenty9cms-starter/package.json)
- [.env.example](/Users/nicks/Projects/3twenty9cms-starter/.env.example)
- [src/payload.config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload.config.ts)
- [src/fields/defaultLexical.ts](/Users/nicks/Projects/3twenty9cms-starter/src/fields/defaultLexical.ts)
- [src/app/(frontend)/layout.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/layout.tsx)
- [src/app/(frontend)/login/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/login/page.tsx)
- [src/app/(frontend)/create-account/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/create-account/page.tsx)
- [src/app/(frontend)/forgot-password/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/forgot-password/page.tsx)
- [src/app/(frontend)/logout/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/logout/page.tsx)
- [src/app/(frontend)/(account)/account/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/(account)/account/page.tsx)
- [src/app/(frontend)/search/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/search/page.tsx)
- [src/app/(frontend)/posts/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/posts/page.tsx)
- [src/app/(frontend)/posts/page/[pageNumber]/page.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/posts/page/[pageNumber]/page.tsx)
- [src/utilities/renderHeadMarkup.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/renderHeadMarkup.tsx)
- [src/utilities/generateMeta.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/generateMeta.ts)
- [src/utilities/generatePageMetadata.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/generatePageMetadata.ts)
- [src/utilities/getSiteMetadata.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/getSiteMetadata.ts)
- [src/Footer/config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/Footer/config.ts)
- [src/plugins/index.ts](/Users/nicks/Projects/3twenty9cms-starter/src/plugins/index.ts)
- [src/components/AdminLogo/index.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/components/AdminLogo/index.tsx)
- [src/blocks/LogosBlock/Component.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/blocks/LogosBlock/Component.tsx)
- [src/app/(payload)/admin/importMap.js](/Users/nicks/Projects/3twenty9cms-starter/src/app/(payload)/admin/importMap.js)
- [src/payload-types.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload-types.ts)
- [pnpm-lock.yaml](/Users/nicks/Projects/3twenty9cms-starter/pnpm-lock.yaml)

## 1. Upgrade the Runtime Stack

The project was updated to match a release-tested production stack.

### Package changes

Updated in [package.json](/Users/nicks/Projects/3twenty9cms-starter/package.json):

- `next`: `15.5.15` -> `16.2.2`
- `eslint-config-next`: `15.5.15` -> `16.2.2`
- `react`: `19.2.4` -> `19.2.5`
- `react-dom`: `19.2.4` -> `19.2.5`
- `payload`: `3.83.0` -> `3.84.1`
- `@payloadcms/admin-bar`: `3.83.0` -> `3.84.1`
- `@payloadcms/db-mongodb`: `3.83.0` -> `3.84.1`
- `@payloadcms/email-nodemailer`: `3.83.0` -> `3.84.1`
- `@payloadcms/live-preview-react`: `3.83.0` -> `3.84.1`
- `@payloadcms/next`: `3.83.0` -> `3.84.1`
- `@payloadcms/plugin-form-builder`: `3.83.0` -> `3.84.1`
- `@payloadcms/plugin-nested-docs`: `3.83.0` -> `3.84.1`
- `@payloadcms/plugin-redirects`: `3.83.0` -> `3.84.1`
- `@payloadcms/plugin-search`: `3.83.0` -> `3.84.1`
- `@payloadcms/plugin-seo`: `3.83.0` -> `3.84.1`
- `@payloadcms/richtext-lexical`: `3.83.0` -> `3.84.1`
- `@payloadcms/ui`: `3.83.0` -> `3.84.1`

### Install notes

`pnpm install` initially failed in non-interactive mode because:

- `pnpm` wanted CI-like confirmation before replacing `node_modules`
- the lockfile was outdated after package changes
- `node_modules` was left in a partially-written state after an interrupted install

The working path was:

```bash
# If your install was interrupted, start from a clean slate.
rm -rf node_modules

# Non-interactive / CI-friendly install.
CI=true pnpm install
```

If you only need to update `pnpm-lock.yaml` (without rebuilding `node_modules`), use:

```bash
CI=true pnpm install --lockfile-only --ignore-scripts
```

### Next.js major upgrade notes (15 -> 16)

#### Peer dependency gotcha

Some dependencies (including Payload’s Next integration) express Next peer ranges like:

- `next: ... || >=16.2.2 <17.0.0`

If your project is on a `next@15.5.x` version that does not fall into the allowed `15.x` ranges, you’ll see peer warnings and may end up with subtle runtime or type issues. The fix is to bump Next into the compatible range (for this project: `next@16.2.2`).

#### Breaking change: `revalidateTag`

In Next 16, `revalidateTag` from `next/cache` requires a second argument (a revalidation profile). Update:

- `revalidateTag('some-tag')` -> `revalidateTag('some-tag', 'max')`

This project’s revalidation hooks were updated accordingly (Pages/Posts sitemaps, globals, and redirects).

## 2. Add SMTP / Email Support

Production email support was added to [src/payload.config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload.config.ts) using `@payloadcms/email-nodemailer`.

### What changed

- Added `nodemailerAdapter` import
- Derived `smtpPort` from `SMTP_PORT`, defaulting to `587`
- Derived `smtpSecure` from `SMTP_SECURE`, or inferred `true` when port is `465`
- Built a conditional `email` adapter only when both `SMTP_HOST` and `SMTP_FROM_ADDRESS` are set
- Used `SMTP_USER` / `SMTP_PASS` for auth when present
- Added `email` to `buildConfig`

### Environment variables added

Documented in [.env.example](/Users/nicks/Projects/3twenty9cms-starter/.env.example):

- `SMTP_HOST`
- `SMTP_FROM_ADDRESS`
- `SMTP_FROM_NAME`
- `SMTP_PORT`
- `SMTP_SECURE`
- `SMTP_USER`
- `SMTP_PASS`

### Why this matters

This makes production-ready email flows explicit rather than leaving password reset or notification mail to be figured out after deploy.

## 3. Replace Raw Head HTML Injection

The frontend layout previously injected admin-configured head markup using raw `dangerouslySetInnerHTML` on a `<div>` inside `<head>`.

That pattern was replaced with a safer parsing/rendering helper in [src/utilities/renderHeadMarkup.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/renderHeadMarkup.tsx), and [src/app/(frontend)/layout.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/layout.tsx) now uses:

```tsx
{renderHeadMarkup(metaTags)}
```

### Supported tags

The helper parses and renders:

- `meta`
- `link`
- `base`
- `title`
- `style`
- `script`
- `noscript`

### Why this matters

This is more release-safe with current React / Next behavior and avoids malformed markup inside the document head.

### Additional head integration

The same layout now renders `headerScripts` from the Header global in addition to `metaTags`.

That closes a gap where the field already existed in [src/Header/config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/Header/config.ts) but was not actually used by the frontend layout.

## 4. Expand the Default Lexical Editor

The default rich text configuration in [src/fields/defaultLexical.ts](/Users/nicks/Projects/3twenty9cms-starter/src/fields/defaultLexical.ts) was upgraded to match a fuller production-ready authoring setup.

### Added features

- `UnorderedListFeature`
- `OrderedListFeature`
- `ChecklistFeature`
- `BlockquoteFeature`
- `AlignFeature`
- `StrikethroughFeature`
- `UploadFeature`

Existing features retained:

- `ParagraphFeature`
- `UnderlineFeature`
- `BoldFeature`
- `ItalicFeature`
- `LinkFeature`

### Upload captions

The `UploadFeature` was configured so uploads to the `media` collection can include a rich text `caption` field.

This improves authoring flexibility without having to rebuild every rich text field individually.

## 5. Add the UserWay Accessibility Widget

The frontend layout in [src/app/(frontend)/layout.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/app/(frontend)/layout.tsx) now includes the established UserWay integration pattern used by this starter.

### What changed

- Added `Script` from `next/script`
- Injected the UserWay widget with `strategy="afterInteractive"`
- Configured the widget with `data-account="Zn38D2Kjxx"`
- Set `data-position="5"` to match the existing production placement

### Implementation snippet

```tsx
<Script id="userway-widget" strategy="afterInteractive">
  {`(function(d){var s = d.createElement("script");s.setAttribute("data-account", "Zn38D2Kjxx");s.setAttribute("data-position", 5);s.setAttribute("src", "https://cdn.userway.org/widget.js");(d.body || d.head).appendChild(s);})(document)`}
</Script>
```

### Why this matters

This carries forward the established accessibility widget setup from a release-tested site so the starter has the same baseline third-party accessibility tooling in production.

## 6. Add a Global Upload Limit

To mirror a production-ready setup, a top-level upload size limit was added in [src/payload.config.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload.config.ts):

```ts
upload: {
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024,
  },
},
```

### Why top-level config

This was applied on the global Payload config rather than relying only on collection-level upload settings. That keeps the production cap explicit and consistent across upload handling.

## 7. Payload Artifact Regeneration

After schema/editor/runtime changes, the generated Payload files were refreshed.

Commands used:

```bash
pnpm generate:types
pnpm generate:importmap
```

Outputs updated:

- [src/payload-types.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload-types.ts)
- [src/app/(payload)/admin/importMap.js](/Users/nicks/Projects/3twenty9cms-starter/src/app/(payload)/admin/importMap.js)

This step is important after:

- changing Payload package versions
- changing field schemas
- changing Lexical editor features
- changing admin component registrations

### Important note from this run

`pnpm generate:importmap` updated the admin import map as expected.

`pnpm generate:types` was executed, but in this workspace it did not rewrite [src/payload-types.ts](/Users/nicks/Projects/3twenty9cms-starter/src/payload-types.ts) even after schema changes. Because of that, the new metadata helper in [src/utilities/getSiteMetadata.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/getSiteMetadata.ts) was written defensively so the codebase still type-checks cleanly while that generator issue is investigated separately.

## 8. Expanded Feature Scope

The latest implementation pass added a fuller feature set beyond the original production-hardening work.

### Metadata and branding updates

The starter now has shared metadata helpers:

- [src/utilities/getSiteMetadata.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/getSiteMetadata.ts)
- [src/utilities/generatePageMetadata.ts](/Users/nicks/Projects/3twenty9cms-starter/src/utilities/generatePageMetadata.ts)

These changes:

- allow page metadata to fall back to site branding instead of hardcoded `Payload Website Template` strings
- use footer-managed `brandName` and `brandDescription` values as site-wide defaults
- update account, auth, search, and posts index metadata pages to share one pattern
- update the SEO plugin title generation in [src/plugins/index.ts](/Users/nicks/Projects/3twenty9cms-starter/src/plugins/index.ts) to use dynamic site naming

### Robustness fixes

Two small hardening updates were included as part of this pass:

- [src/components/AdminLogo/index.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/components/AdminLogo/index.tsx) now opts out of caching so branding updates show more reliably in admin
- [src/blocks/LogosBlock/Component.tsx](/Users/nicks/Projects/3twenty9cms-starter/src/blocks/LogosBlock/Component.tsx) now uses stable fallback keys instead of `Math.random()`

## 9. Compatibility Fix Found During Verification

While verifying the upgrade, the build surfaced one real config mismatch:

- `src/payload.config.ts` used `ComponentPath` for the dashboard widget
- after the upgrade, the project needed `Component`

The dashboard widget config was corrected to:

```ts
{
  slug: 'collections',
  Component: '@payloadcms/next/rsc#CollectionCards',
  minWidth: 'full',
}
```

## 10. Verification Steps

The following checks were run:

```bash
pnpm generate:types
pnpm generate:importmap
pnpm build
pnpm exec tsc --noEmit
```

For the expanded feature pass specifically, the completed verification was:

```bash
pnpm generate:types
pnpm generate:importmap
pnpm exec tsc --noEmit
```

`pnpm exec tsc --noEmit` passed after the implementation updates.

When running `pnpm build`, resolve any build warnings if possible rather than treating them as acceptable release noise.

### Important note about `tsc --noEmit`

This repo’s [tsconfig.json](/Users/nicks/Projects/3twenty9cms-starter/tsconfig.json) includes:

- `.next/types/**/*.ts`

That means `pnpm exec tsc --noEmit` can fail with missing-file errors if `.next` contains stale generated route types from an earlier build. If that happens:

1. remove `.next`
2. run a fresh `pnpm build`
3. run `pnpm exec tsc --noEmit` again

That sequence worked here.

## 10. Verification Outcome

The project successfully passed:

- `pnpm generate:types`
- `pnpm generate:importmap`
- `pnpm build`
- `pnpm exec tsc --noEmit`

### Warning cleanup completed

The pre-existing build warnings identified during the production-prep pass were cleaned up in follow-up work:

- removed unused variables, unused imports, and stale `eslint-disable` directives
- replaced raw admin `<img>` usage with `next/image` using `unoptimized` where appropriate
- updated Sentry for current Next.js expectations by:
  exporting `onRequestError` from `src/instrumentation.ts`
  adding a root `src/app/global-error.tsx` to report uncaught App Router render errors

After those changes, a fresh `pnpm build` completed without the earlier warning set, and `pnpm exec tsc --noEmit` still passed when run after the build regenerated `.next/types`.

## 10. Reusable Checklist for Other Payload Projects

Use this sequence when bringing another Payload project closer to production:

1. Upgrade Next.js and the full Payload package family together.
2. Add SMTP email support with explicit env vars.
3. Regenerate `payload-types` and the admin import map.
4. Review any raw head HTML injection and replace it with parsed tag rendering.
5. Expand the default Lexical editor with the authoring features your editors need.
6. Add a global upload size limit in `buildConfig`.
7. Run a clean production build.
8. Run `tsc --noEmit` after `.next/types` has been regenerated by the build.
9. Resolve build warnings if possible, not just hard build failures.
10. Fix version-surface issues discovered by the build, not just dependency install issues.
11. If Sentry is installed in a Next.js App Router project, make sure `instrumentation.ts` exports `onRequestError` and the app has a root `global-error.tsx`.
12. Treat non-blocking warnings as production work too, especially stale lint noise and outdated image usage in admin-only components.
13. Remove hardcoded Payload CMS / template branding from public frontend meta: default `title` and `description` (including Open Graph), route-level `generateMetadata`, SEO plugin title suffixes, and any seed data that pre-fills global meta. Prefer site name or env-driven defaults (for example `src/utilities/generateMeta.ts`, `src/utilities/mergeOpenGraph.ts`, `src/plugins/index.ts`, `src/app/(frontend)/**/page.tsx`, and seed files under `src/endpoints/seed/`).

## 11. Follow-Up Ideas

Useful next steps for other projects based on the same pattern:

- remove or gate migration-only admin tooling before launch
- add richer per-field Lexical toolbars for high-value content fields
- document required production env vars in a dedicated deploy guide
- scrub starter-template copy from HTML meta so titles and descriptions never advertise Payload CMS or the upstream template name unless you intend to (align defaults with your product name or CMS-managed globals)
