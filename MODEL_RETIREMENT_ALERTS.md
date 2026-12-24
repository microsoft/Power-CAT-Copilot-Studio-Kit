# Model Retirement Alerts (Preview)

Model retirement alerts help administrators find agents that use an AI model Microsoft plans to retire, notify their owners, and hand off replacement testing to [Model Assessment](./MODEL_ASSESSMENT.md). The feature is part of the Copilot Agent Kit admin app and uses data from [Agent Inventory](./AGENT_INVENTORY.md).

> [!NOTE]
> This feature is currently in **Preview** and may change in the future. Please review it carefully to ensure it meets your organization's support, security, compliance, and production requirements before using it in a live environment.

## Contents

- [Prerequisites](#prerequisites)
- [How it works](#how-it-works)
- [Dashboard alert](#dashboard-alert)
- [Review impacted agents](#review-impacted-agents)
- [Notify owners and test the replacement](#notify-owners-and-test-the-replacement)
- [Architecture and data flow](#architecture-and-data-flow)

## Prerequisites

Model retirement alerts don't work until the Message center source is set up. Before you use this feature, complete [Model retirement alerts - Message center source setup guide](./MODEL_RETIREMENT_ALERTS_SETUP_GUIDE.md), which covers these steps:

1. Create a Microsoft Planner plan and bucket owned by a Microsoft 365 group.
2. Set the **Model Retirement Planner Group Id** and **Model Retirement Planner PlanId** environment variables, and turn on the Model Retirement flows.
3. Sync Microsoft 365 Message center posts to the Planner bucket.

Until setup is complete, the retirement catalog stays empty and no agents are flagged.

## How it works

1. Microsoft 365 Message center posts are synced to a Microsoft Planner bucket.
2. The Kit reads those posts and builds a **Retirement catalog** of retiring models, planned replacements, and retirement dates.
3. A retirement scan matches confirmed catalog entries against [Agent Inventory](./AGENT_INVENTORY.md) by model and harness.
4. Matched agents appear as impacts that administrators can review, notify, and track.

Agents that use the default model or Microsoft 365 Copilot are not flagged. Tool and prompt model retirements are listed as **Manual checks** because they are not matched automatically.

## Dashboard alert

The **Model retirements** strip on the [Agent Inventory](./AGENT_INVENTORY.md#dashboard) dashboard shows the number of impacted agents and models, the next retirement date, and the last scan time. A badge shows the number of **urgent** impacts, or **No urgent impacts**. Select **Review** to open the **Model retirements** page.

![Model retirements strip on the Agent Inventory dashboard](./media/model-retirement-alerts/model-retirement-banner.png)

## Review impacted agents

The **Model retirements** page has four metric cards. Select a card to filter the list.

| Card | Shows |
| --- | --- |
| **Impacted agents** | Published agents that use a retiring model, with the number of models and environments affected. |
| **Urgent** | Impacts with a retirement date in **7 days or fewer**. |
| **Owner unknown** | Impacted agents without a resolvable owner. Assign an owner before you send a notification. |
| **Manual checks** | Tool and prompt retirements that need an administrator review. |

![Model retirements page with impacted agents](./media/model-retirement-alerts/model-retirement-impact-list.png)

The page has three tabs:

- **Impacted agents**: Search and filter by impact status, harness, environment type, and environment. Each row shows the model transition, retirement date, Copilot credits used, and notification status. You can export the list.
- **Retirement catalog**: Lists each announcement with the retiring model, model type, harness, planned replacement, retirement date, status, and source post. Filter by **Needs review**, **Confirmed**, **Past retirement date**, or **Dismissed**, and dismiss entries that don't apply. You can search and export the catalog.

  ![Retirement catalog tab](./media/model-retirement-alerts/model-retirement-catalog.png)

- **Notification history**: An audit trail of the owner notifications that were sent, with the recipient, subject, audience, number of impacts, time, template, and result. You can search and export the history.

  ![Notification history tab](./media/model-retirement-alerts/model-retirement-notification-history.png)

Other page actions:

- **Scan now** matches confirmed retirements against the inventory immediately.
- **Preview a date** shows how urgency and closed impacts will look on another day. Data and scans don't change, and notifications are turned off while you preview.

## Notify owners and test the replacement

1. Select an agent to open its details panel. The panel shows the planned model transition, the owner, environment, usage, exceptions and extensions, and notification history.

   ![Impact details panel for an agent](./media/model-retirement-alerts/model-retirement-impact-details.png)

2. Select **Notify owner**. To notify several owners at once, select multiple agents in the **Impacted agents** list, or use the header checkbox for all eligible matches, and then select **Review notifications**.
3. In **Review owner notifications**, preview each email, and then select **Send** (for example, **Send 3 emails**). Each owner gets one email that lists all of their impacted agents and asks them to test the replacement before the retirement date. Agents that aren't eligible, such as agents without an owner, are excluded.

   ![Review owner notifications dialog](./media/model-retirement-alerts/model-retirement-notify-owner.png)

4. Select **Test in Model Assessment** to review the values filled in for the owner: the agent, environment, current model as the baseline, replacement model as the candidate, publish-before date, and retirement notice. Select **Copy link** or **Open in Model Assessment**.

   ![Test with Model Assessment panel](./media/model-retirement-alerts/model-retirement-model-assessment-link.png)

The owner runs representative conversations in Model Assessment, compares the results, and publishes the model change in Copilot Studio before the retirement date. Model retirement alerts don't start the assessment, read its results, or change the agent's model.

## Architecture and data flow

The architecture has two parts: data preparation, which builds the **Retirement catalog**, and scan and notification, which finds impacted agents and notifies their owners.

### Data preparation

Message center posts are synced to a Planner bucket. The **Ingest from Planner** flow reads the plan configured in the Kit environment variables, extracts the model details from each post, and adds entries to the **Retirement catalog**.

![Model retirement alerts - data preparation](./media/model-retirement-alerts/model-retirement-data-preparation.png)

| Step | What happens |
| :---: | --- |
| 1 | Message center **Planner syncing** copies posts from the selected services into the Planner bucket as tasks. |
| 2 | The **Model Retirement Planner Group Id** and **Model Retirement Planner PlanId** environment variables tell the Kit which plan to read. |
| 3 | **Model Retirement \| Ingest from Planner** reads the synced tasks. |
| 4 | The flow extracts the retiring model, replacement model, and retirement date from each post. |
| 5 | The flow adds entries to the **Retirement catalog** in Dataverse. |
| 6 | Administrators review the catalog on the **Retirement catalog** tab and dismiss entries that don't apply. Only **Confirmed** entries are scanned. |

### Scan and notification

The scan runs **every day** on a schedule, or **on demand** when an administrator selects **Scan now**. It matches confirmed retirements against published agents by model and harness and records each impact. Administrators review the impacts and notify owners, and owners test the replacement in Model Assessment.

![Model retirement alerts - scan and notification](./media/model-retirement-alerts/model-retirement-scan-and-notification.png)

| Step | What happens |
| :---: | --- |
| 7 | **Scheduled:** **Model Retirement \| Daily scan (Scheduler)** starts the scan every day. |
| 8 | **On demand:** On the Agent Inventory dashboard, select **Review** on the **Model retirements** strip, and then select **Scan now**. |
| 9 | **Model Retirement \| Scan** reads **Confirmed** catalog entries and published agents from **Agent Details**. Default-model and Microsoft 365 Copilot agents aren't flagged. Tool and prompt retirements become **Manual checks**. |
| 10 | Matches on model and harness are written to **Model Retirement Impact**, one row per agent and retirement. Impacts that no longer apply are marked **Resolved**. |
| 11 | The **Model retirements** page and dashboard strip show the impacts: **Urgent** (7 days or fewer), **Owner unknown**, and **Manual checks**. |
| 12 | **Notify owner** or **Review notifications** queues one notification per owner. Agents without an owner are excluded. |
| 13 | **Model Retirement \| Send notification** picks up the queued notification. |
| 14 | Each owner gets **one email** that lists all their impacted agents and asks them to test the replacement before the retirement date. In simulated mode, the notification is recorded as **Simulated** without sending email. |
| 15 | The notification status changes from **Queued** to **Sent** and appears in **Notification history**. |
| 16 | The owner selects **Test in Model Assessment** to compare models, and then publishes the change in Copilot Studio. Alerts don't start the assessment or change the agent's model. |

### End-to-end flow

```mermaid
sequenceDiagram
    autonumber
    participant MC as Microsoft 365<br/>Message center
    participant PL as Planner<br/>bucket
    participant ING as Flow:<br/>Ingest from Planner
    participant DV as Dataverse
    participant DS as Flow:<br/>Daily scan (Scheduler)
    participant SC as Flow:<br/>Scan
    actor Admin
    participant SN as Flow:<br/>Send notification
    actor Owner

    MC->>PL: Sync posts as tasks (Planner syncing)
    ING->>PL: Read tasks from the plan through Group Id + PlanId
    ING->>ING: Extract retiring model, replacement, retirement date
    ING->>DV: Add Retirement catalog entries
    Admin->>DV: Review catalog, dismiss entries that don't apply
    alt Scheduled
        DS->>SC: Run scan (every day)
    else On demand
        Admin->>SC: Scan now (Agent Inventory → Model retirements → Review)
    end
    SC->>DV: Read Confirmed entries + published agents (Agent Details)
    SC->>DV: Write Model Retirement Impact rows (model + harness match)
    Admin->>DV: Review impacts (Urgent ≤ 7 days, Owner unknown, Manual checks)
    Admin->>DV: Notify owner – queue one notification per owner
    DV--)SN: Queued notification
    SN->>Owner: One email listing all impacted agents
    SN->>DV: Update status (Notification history)
    Owner->>Owner: Test in Model Assessment, publish change before retirement date
```