# Agent Inventory - Usage data tracking

Agent Inventory collects Copilot credit usage for the agents in your inventory, so you can see how much each agent consumes, through which features and channels, and which agents need attention.

## Contents

- [Set up usage data](#set-up-usage-data)
- [View agent usage data](#view-agent-usage)
- [Agents to watch on the dashboard](#agents-to-watch-on-the-dashboard)
- [How usage data is collected](#how-usage-data-is-collected)
- [Architecture and data flow](#architecture-and-data-flow)
- [Troubleshooting](#troubleshooting)

## Set up usage data

1. Make sure these connections are configured and allowed by your data loss prevention policies:
   - **Power Platform for Admins V2**, with an account that can generate and download Power Platform licensing reports.
   - **Microsoft Dataverse**.
2. Make sure the **Agent Inventory | Usage Data Load**, **Usage Data Load (Child)**, and **Usage Data Load (GrandChild)** flows are turned on.
3. In Agent Inventory, open **Agent sync configuration**, turn on **Include usage metrics**, and save.
4. Select **Sync agents**, or wait for the next daily sync.

> **Note:** Usage metrics no longer use the **HTTP with Microsoft Entra ID (preauthorized)** connection from earlier Kit versions. You don't need to create it.

## View agent usage data

Open an agent from the [Agent Inventory](./AGENT_INVENTORY.md#agent-details) grid and select the **Usage** tab. The tab appears only when usage records exist. Use **Time range** to change the period (default: **Last six months**).

The tab shows total, weekly, and latest-week credits, the primary usage feature, a weekly credit trend, key highlights, and credits by feature and channel.

![Agent details Usage tab](./media/agent-inventory/usage-data/01-agent-details-usage-tab.png)

**Recent usage records** lists weekly usage by feature, tool, knowledge source, and model. Use search to filter, and **Export** to download the records to Excel.

![Recent usage records](./media/agent-inventory/usage-data/02-usage-tab-recent-records.png)

## Agents to watch on the dashboard

The Agent Inventory dashboard shows **Agents to watch**: up to 25 agents with high usage or governance signals. Agents with a risk signal appear first, then agents with the most billed credits. Select an agent to open its details.

![Agents to watch on the Agent Inventory dashboard](./media/agent-inventory/usage-data/03-dashboard-agents-to-watch.png)

## How usage data is collected

- **When:** After each agent sync. The **Agents Data Load Scheduler** flow runs daily at **3:00 AM** by default. To change the time, edit the flow's **Recurrence** trigger.
- **Source:** The Copilot credits report (**Feature Details Per Resource**) from the Power Platform licensing service. This is the same data you see in the Power Platform admin center.
- **Scope:** Only usage for agents in Agent Inventory is kept.
- **Date range:** The first run loads the last 30 days. Later runs load from one day before the last sync, to pick up usage that was reported late.
- **Details:** Daily billed and non-billed credits by agent, feature, channel, knowledge source, tool, and model.
- **Retention:** Usage is kept for **6 months** from the usage date. Older rows are deleted automatically by Dataverse, so no cleanup is needed.

## Architecture and data flow

These diagrams show how the Kit components work together to collect and store usage data.

### First run

The first run collects the last 30 days in weekly batches and saves each day with a 6-month expiry.

![Agent Inventory usage architecture - first run](./media/agent-inventory/usage-data/04-usage-architecture-first-run.png)

| # | What happens on the first run |
| --- | --- |
| 1 | The daily schedule (3:00 AM by default) or **Sync agents** starts **Agents Data Load**. |
| 2 | **Agents Data Load** refreshes the agent list in **Agent Details**. |
| 3 | When it finishes, a *finished* entry is written to **Kit Logs**. |
| 4 | That log entry starts **Usage Data Load**, only if **Include usage metrics** is on. |
| 5 | There's no usage history yet, so the **last 30 days** are requested from Power Platform Licensing, week by week (about 5 batches). |
| 6 | **Kit Plugin – Read** turns each downloaded report into usage records. Only agents in Agent Inventory are kept. |
| 7 | **Kit Plugin – Save** creates a new row per agent, per day, per feature, each with a **6-month expiry**. Old rows with no expiry are removed once. |
| 8 | Usage is totaled per agent. First and last use and credit totals go to **Agent Details**, and the run is marked **Success** or **Failed** in Kit Logs. |
| 9 | From now on, Dataverse **Time to Live** deletes each row 6 months after its usage date. |
| 10 | Agent Inventory dashboards in the **Copilot Agent Kit** read the usage tables. |

### Later runs

Later runs collect only the days since the last sync, update saved days without duplicates, and recalculate agent summaries. Orange markers show what differs from the first run.

![Agent Inventory usage architecture - later runs](./media/agent-inventory/usage-data/05-usage-architecture-later-runs.png)

| # | What happens on later runs |
| --- | --- |
| 1 | The daily schedule (3:00 AM by default) or **Sync agents** starts **Agents Data Load**. |
| 2 | **Agents Data Load** refreshes the agent list in **Agent Details**, including new agents. |
| 3 | When it finishes, a *finished* entry is written to **Kit Logs**. |
| 4 🟠 | **Usage Data Load** starts, only if **Include usage metrics** is on, and reads the **last sync date** from Kit Logs. |
| 5 🟠 | Only the days from the **day before the last sync up to today** are requested. This is usually one small batch that also catches late usage. |
| 6 | **Kit Plugin – Read** turns each downloaded report into usage records. Only agents in Agent Inventory are kept. |
| 7 🟠 | Days already saved are **updated** with the latest numbers, and new days are added, with **no duplicates**. |
| 8 🟠 | Agent summaries are **recalculated** so that totals cover only the last 6 months. The run is marked **Success** or **Failed**. |
| 9 🟠 | Dataverse **removes rows older than 6 months automatically**. No flow is needed. |
| 10 | Agent Inventory dashboards in the **Copilot Agent Kit** read the usage tables. |

### End-to-end flow

```mermaid
sequenceDiagram
    autonumber
    participant Sched as Schedule /<br/>Sync agents
    participant ADL as Flow:<br/>Agents Data Load
    participant DV as Dataverse
    participant UDL as Flow:<br/>Usage Data Load
    participant PPL as Power Platform<br/>Licensing
    participant Read as Kit Plugin –<br/>Read
    participant Save as Kit Plugin –<br/>Save

    Sched->>ADL: Start (daily schedule, or Sync agents)
    ADL->>DV: Refresh agent list in Agent Details
    ADL->>DV: Write 'finished' entry to Kit Logs
    DV--)UDL: Trigger (log entry, only if usage metrics are on)
    alt First run (no usage history yet)
        UDL->>UDL: Collect last 30 days, split into weekly batches (≈5)
        UDL->>DV: One-time removal of old rows with no expiry
    else Second and later runs
        UDL->>DV: Read last sync date from Kit Logs
        UDL->>UDL: Collect day before last sync → today (usually one batch)
    end
    loop Each weekly batch
        UDL->>PPL: Request and download Copilot Credits report
        UDL->>Read: Read downloaded report
        Read-->>UDL: Usage records
        UDL->>UDL: Keep only agents in Agent Inventory
        UDL->>Save: Save usage
        Save->>DV: Create new days, update saved days (6-month expiry, no duplicates)
    end
    UDL->>DV: Total usage per agent and feature
    UDL->>DV: Write first/last use and credit totals to Agent Details
    UDL->>DV: Mark run Success or Failed in Kit Logs
    Note over DV: Dataverse Time to Live deletes each<br/>row 6 months after its usage date
```

## Troubleshooting

| Issue | What to check |
| --- | --- |
| No **Usage** tab or no data | **Include usage metrics** is on, the usage flows are turned on, and the agent is in Agent Inventory. |
| Today's usage is missing | The licensing service reports usage with a delay. The next run picks it up. |
| Report download fails | The **Power Platform for Admins V2** connection is valid, allowed by data policies, and can generate licensing reports. |
| A run failed | Check **Copilot Studio Kit Logs** for the **Agent Inventory \| Usage Data Load** entry. |

Back to [Agent Inventory](./AGENT_INVENTORY.md#usage-metrics).