# Copilot Agent Kit for Makers (CMR preview)

This app runs the Agent Review Tool on Microsoft Copilot Managed Runtime (CMR), which is in preview. It's a port of the Agent Review Tool from the Makers code app in [`code-apps/makers`](../../code-apps/makers).

> [!IMPORTANT]
> This app is a work in progress. Use the Makers code app for production reviews.

## What works

The following scenarios are tested by hand in CMR, and the results match the Makers code app:

- Reviews of Copilot Studio agents, including AI analysis, in your environment and in other environments
- Reviews of skills and automations
- Reviews of M365 declarative agents from a ZIP file, including a 6 MB package
- PDF and SARIF report downloads
- The guided tour

## Known gaps

- Feature telemetry is turned off.
- There's no install guide yet.

## Build and test

You need Node.js 22.13 or later.

```powershell
npm ci
npm run build
npm test
npm run lint
```

## Keep environment details private

The `ms.config.json` file holds your environment ID, app ID, and connection IDs. It's listed in `.gitignore`. Never commit it. The test in `src/data/__tests__/publicRepoSafety.test.ts` fails if real environment details appear in `generated/` or `.ms/schemas/`.