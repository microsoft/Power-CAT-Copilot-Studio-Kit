# Copilot Agent Kit for Admins (CMR preview)

This app runs the Agent Debugger on Microsoft Copilot Managed Runtime (CMR), which is in preview. It's a port of the Agent Debugger from the Admins code app in [`code-apps/admin`](../../code-apps/admin).

> [!IMPORTANT]
> This app is a work in progress. Use the Admins code app for production debugging.

## What's included

- Live debugging of Copilot Studio agent conversations in your environment and in other environments
- Snapshot upload and offline viewing
- Agent analysis, including the AI-powered Analyze flow
- HTML report export

## Known gaps

- Feature telemetry is turned off.
- Basic hand testing is done. Debugging an agent in another environment hasn't been tested yet.
- Deep links don't work when you open them in a new window. CMR doesn't pass the page address to the app, so the app opens on the agents list. The **Debug** links inside the app work.
- The CMR data source doesn't generate the Dataverse `GetOrganizations` operation, so the app calls it by name.
- The `turn-timing` test in `src/features/agent-debugger/utils/__tests__` doesn't run. It also fails in the Admins code app.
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
