# Link Checks and SEO Reports

The System group contains Link Checks and SEO Report Configs. Configure a target, then use the document controls to queue an audit. Payload's job runner must process the queued tasks. The scheduled SEO endpoint is `POST /api/seo/schedule` and requires `Authorization: Bearer $CRON_SECRET`.

SEO scans require a Firecrawl URL in SEO Settings. PageSpeed, Browserless screenshots, and AI narratives are optional integrations. Their API credentials are supplied through environment variables; the admin global stores service URLs and feature settings. Link checks use the Linkinator options on each check.

Add a Reporting block to a Page or Post layout. Select the report source and report configuration, then choose the roles allowed to view it. If no roles are selected, only users with the Admin role can see report data. A role-restricted Page must also have its page-level Roles field set. Public Pages cannot expose report records.

The SEO report data relationship supports Pages and Posts. Configure outgoing mail through the existing SMTP environment settings to deliver report subscriptions. Set `SEO_AI_API_KEY`, `SEO_AI_BASE_URL`, and optional `SEO_AI_MODEL` for AI summaries. Set `GOOGLE_PAGESPEED_API_KEY` for PageSpeed checks. Browserless uses the URL and token configured under SEO Settings.
