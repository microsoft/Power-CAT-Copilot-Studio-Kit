# Agent Change Tracker (Preview)

## Table of Contents

- [1. Overview](#1-overview)
  - [Key capabilities](#key-capabilities)
  - [Key terms](#key-terms)
- [2. Prerequisites](#2-prerequisites)
- [3. Setup Instructions](#3-setup-instructions)
  - [3.1 Run Agent Inventory sync](#31-run-agent-inventory-sync)
  - [3.2 Check the central environment on the Setup screen](#32-check-the-central-environment-on-the-setup-screen)
  - [3.3 Configure security](#33-configure-security)
  - [3.4 Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment)
  - [3.5 Setup checklist](#35-setup-checklist)
- [4. Using Agent Change Tracker: Step by Step](#4-using-agent-change-tracker-step-by-step)
  - [4.1 Open Agent Change Tracker](#41-open-agent-change-tracker)
  - [4.2 Find a tracked agent](#42-find-a-tracked-agent)
  - [4.3 Track an agent](#43-track-an-agent)
  - [4.4 Automatic setup on first use](#44-automatic-setup-on-first-use)
  - [4.5 Read the change history](#45-read-the-change-history)
  - [4.6 Read the change cards in a save](#46-read-the-change-cards-in-a-save)
  - [4.7 Compare YAML](#47-compare-yaml)
  - [4.8 Filter the history](#48-filter-the-history)
  - [4.9 Read the audit summary for an agent](#49-read-the-audit-summary-for-an-agent)
  - [4.10 Review all tracked agents](#410-review-all-tracked-agents)
  - [4.11 Remove an agent from tracking](#411-remove-an-agent-from-tracking)
  - [4.12 Verify tracking end to end](#412-verify-tracking-end-to-end)
- [5. How It Works](#5-how-it-works)
  - [5.1 Architecture](#51-architecture)
  - [5.2 What happens when you add an agent](#52-what-happens-when-you-add-an-agent)
  - [5.3 How a saved change is captured](#53-how-a-saved-change-is-captured)
  - [5.4 Flow 1: Process Outbox](#54-flow-1-process-outbox)
  - [5.5 Flow 2: Replay Recovery and Cleanup](#55-flow-2-replay-recovery-and-cleanup)
  - [5.6 Outbox status lifecycle](#56-outbox-status-lifecycle)
  - [5.7 How changes are shown in the timeline](#57-how-changes-are-shown-in-the-timeline)
  - [5.8 Versions and save groups](#58-versions-and-save-groups)
  - [5.9 What happens when you remove tracking](#59-what-happens-when-you-remove-tracking)
  - [5.10 Timing, refresh and retention](#510-timing-refresh-and-retention)
- [6. What Is and Isn't Tracked](#6-what-is-and-isnt-tracked)
- [7. Data Model](#7-data-model)
- [8. Status Reference](#8-status-reference)
- [9. Troubleshooting](#9-troubleshooting)
  - [9.1 Setup and access](#91-setup-and-access)
  - [9.2 Adding an agent](#92-adding-an-agent)
  - [9.3 A saved change doesn't appear](#93-a-saved-change-doesnt-appear)
  - [9.4 Outbox status and Last Error messages](#94-outbox-status-and-last-error-messages)
  - [9.5 Timeline display](#95-timeline-display)
  - [9.6 Removing tracking](#96-removing-tracking)
  - [9.7 Where to look for details](#97-where-to-look-for-details)
- [10. Current Limitations](#10-current-limitations)
- [11. Related Links](#11-related-links)

---

## 1. Overview

**Agent Change Tracker** shows what changed in your Microsoft Copilot Studio agents, who changed it, and when it was saved.

After you add an agent for tracking, every supported change that any maker saves to that agent is captured automatically. The changes appear in the Copilot Agent Kit app as a timeline, grouped by save, with before and after values and YAML comparisons.

Agent Change Tracker works across environments. The agents can be in the environment where the Copilot Agent Kit is installed or in any other environment that's included in Agent Inventory.

### Key capabilities

- **Change history**: a timeline of saves, newest first. Each save shows the date and time, the user, the number of items added, updated and removed, and a version number such as `v1.0.0.4`.
- **Change cards**: one card per change, with friendly before and after values for settings, before and after images for the agent icon, and summaries for components such as topics, tools and knowledge sources.
- **YAML comparison**: side-by-side or unified comparison of a component's YAML before and after the change.
- **Filters**: by user, change type (Added, Updated, Removed), date range and component type.
- **Audit summary**: number of changes, makers and publishes, the most active day, top makers, components changed, change types and activity over time, for one agent or for all tracked agents.
- **Cross-environment tracking**: track agents in other environments after you set them up as [source environments](#34-set-up-agent-change-tracker-in-a-source-environment).

### Key terms

| Term | Meaning |
|---|---|
| **Central environment** | The environment where the Copilot Agent Kit app is installed. The tracking configuration, tracked state and change history for every tracked agent are stored here. |
| **Source environment** | An environment that contains agents you track. The central environment can also be a source environment. |
| **Tracking configuration** | One row per tracked agent, stored in both the central and the source environment with the same ID. Its status (Initializing, Active or Removed) controls whether changes are captured. |
| **Baseline** | A snapshot of the agent and its components taken when you add it for tracking. It's the starting point for comparisons and isn't shown as a change. |
| **Outbox** | A table in the source environment where each captured change waits until a cloud flow copies it to the central environment. |
| **Save** | One save in Copilot Studio. All changes made in the same save are shown together in one group. |

---

## 2. Prerequisites

| # | Prerequisite | Details |
|---|---|---|
| 1 | **Copilot Agent Kit installed** | The Copilot Agent Kit is installed in the central environment. See [Installation instructions](./INSTALLATION_INSTRUCTIONS.md). |
| 2 | **Agent Inventory sync** | Agent Inventory has run at least once and includes every environment whose agents you want to track. The **Track Agent** list comes from Agent Inventory. See [Agent Inventory](./AGENT_INVENTORY.md). |
| 3 | **Security role** | Agent Change Tracker is a Makers feature. Users need **CSK - Maker** or **CSK - Administrator** in the central environment. See [3.3 Configure security](#33-configure-security). |
| 4 | **App sharing** | The Copilot Agent Kit code app is shared with the makers who use the feature. See the [app sharing steps in the Agent Insights Hub guide](./AGENT_INSIGHTS_HUB.md#2-prerequisites). |
| 5 | **Connection reference and flows** | In every source environment, including the central environment if you track agents there: the **Copilot Studio Kit - Dataverse** connection reference has a connection, and the flows **Agent Change Tracker \| Process Outbox** and **Agent Change Tracker \| Replay Recovery and Cleanup** are on. |
| 6 | **Base Environment URL** | In every source environment other than the central environment, **Agent Change Tracker Base Environment URL** is set to the central environment's URL. |
| 7 | **Source-environment solution** | Each source environment other than the central environment has the Agent Change Tracker solution imported. You must be a **System Administrator** or **System Customizer** there to import it. See [3.4](#34-set-up-agent-change-tracker-in-a-source-environment). |
| 8 | **Access to the agents** | The maker who adds an agent can read the agent and its components in its environment. |
| 9 | **Permissions for editors** | Every user who edits a tracked agent can read the tracking configuration and write to the outbox in that agent's environment. Otherwise their changes aren't recorded. See [3.3](#33-configure-security). |

---

## 3. Setup Instructions

> [!TIP]
> Set up each environment once. After that, adding an agent takes a few seconds in the app, and changes are captured with no further action.

### 3.1 Run Agent Inventory sync

Agent Change Tracker uses Agent Inventory to list the agents you can track, across every inventoried environment.

1. Run the Agent Inventory sync, with every environment whose agents you want to track in its scope.
2. Wait for the sync to finish.
3. Confirm that the agents appear in Agent Inventory.

Run the sync again when you create agents or add environments. An agent that isn't in Agent Inventory can't be selected in **Track Agent**.

### 3.2 Check the central environment on the Setup screen

1. Open Agent Change Tracker (see [4.1](#41-open-agent-change-tracker)) and select the **Setup** (gear) icon at the top right.
2. Under **Connection References**, make sure **Copilot Studio Kit - Dataverse** (`cat_CopilotStudioAcceleratorDataverse`) has a Microsoft Dataverse connection. If it shows **Already set up**, it uses a connection that you don't own, and you can leave it as it is. To create a connection, select **New connection**, create it in the tab that opens, return to **Setup**, select **Refresh** and select it.
3. Under **Cloud Flows**, turn on **Agent Change Tracker | Process Outbox** and **Agent Change Tracker | Replay Recovery and Cleanup**, or select **Turn on all**. A flow's switch stays disabled until its connection is set.
4. Under **Environment Variables**, review **Agent Change Tracker Base Environment URL** (`cat_AgentChangeTrackerBaseEnvironmentURL`). In the central environment, it can be empty (the screen shows **Using the default value**) or set to the central environment's own URL. Both send history to the central environment.
5. Select the back arrow or the **Agent Change Tracker** breadcrumb to return.

![Agent Change Tracker Setup screen with the Copilot Studio Kit - Dataverse connection reference, both cloud flows turned on and the Base Environment URL variable](media/agent-change-tracker/13-setup.png)

> [!NOTE]
> The Setup screen shows the components in the **central** environment only. Set up source environments in those environments, as described in [3.4](#34-set-up-agent-change-tracker-in-a-source-environment).

> [!IMPORTANT]
> Turn on both flows **before** you add agents, and keep them on. A change captured while **Process Outbox** is off stays in the outbox as **Pending** and isn't processed automatically later. See [9.3](#93-a-saved-change-doesnt-appear).

### 3.3 Configure security

Agent Change Tracker uses the signed-in user's own permissions in the app, and the user who saves a change in Copilot Studio when the change is captured.

**Makers who use the app**

- Assign **CSK - Maker** or **CSK - Administrator** in the central environment. The maker reads and writes **Agent Tracking Configuration** and **Agent Tracked State**, and reads and deletes **Agent Change History** there.
- In each source environment, makers who add or remove agents also need create, read, update and delete access to **Agent Tracking Configuration**, and read and delete access to **Agent Change Outbox**.
- Makers need read access to the agent and its components in the agent's environment.

**Users who edit tracked agents**

Changes are captured by a plug-in that runs as the user who saves the change. In every source environment, each user who edits tracked agents needs:

- **Organization-level Read** on **Agent Tracking Configuration**. The configuration row is owned by the maker who added the agent, so user-level Read isn't enough.
- **Create**, **Read** and **Write** on **Agent Change Outbox**.

If an editor doesn't have these permissions, the save in Copilot Studio still succeeds, but **the change isn't recorded**. Add these privileges to a security role that all agent makers in that environment have.

**The flow connection**

The account used by the **Copilot Studio Kit - Dataverse** connection in each source environment needs:

| Environment | Access |
|---|---|
| Source environment | Read, update and delete **Agent Change Outbox** (including its file columns); read users; read environment variables |
| Central environment | Read **Agent Tracking Configuration**; create **Agent Change History**; create and update **Agent Tracked State** (including file columns) |

> [!CAUTION]
> Agent Change Tracker stores copies of the agent's settings and component definitions, including authentication configuration, in the central environment. Change history is kept for up to 30 days, and the current values are kept in tracked state until tracking is removed. Values aren't redacted. Grant read access to **Agent Change History** and **Agent Tracked State** only to users who may see this information.

### 3.4 Set Up Agent Change Tracker in a Source Environment

Follow these steps for each environment, other than the central environment, whose agents you want to track.

Before you start, check that:

- The source environment has **Dataverse** and **Copilot Studio**.
- You're a **System Administrator** or **System Customizer** in the source environment.
- The account you'll use for the flow connection has the access listed in [3.3](#33-configure-security) in both environments.
- You know the central environment's URL, for example `https://<org>.crm.dynamics.com`. You can copy it from the central environment's Setup screen or from the Power Platform admin center.

Download `AgentChangeTrackerSolution_<version>.zip` from the assets in the [latest release](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/releases/latest).

The solution is **unmanaged**. It adds the four tracker tables, a plug-in that records agent changes, the two cloud flows, the **Copilot Studio Kit - Dataverse** connection reference and the **Agent Change Tracker Base Environment URL** environment variable.

#### Import and configure the solution

1. **Import the solution.** In [Power Apps](https://make.powerapps.com/), switch to the **source environment** and select **Solutions** > **Import solution**. Choose `AgentChangeTrackerSolution_<version>.zip`.
2. **Connection reference.** When the import asks for **Copilot Studio Kit - Dataverse**, select or create a Microsoft Dataverse connection.
3. **Environment variable.** When the import asks for **Agent Change Tracker Base Environment URL**, enter the central environment's URL, for example `https://<org>.crm.dynamics.com`. Then select **Import**.

> [!IMPORTANT]
> The variable isn't required, so the import succeeds when it's empty. If **Agent Change Tracker Base Environment URL** is empty, history is written to the source environment, and it doesn't appear in the central app. If it points to the wrong environment, processing fails and the hourly cleanup stops.

#### Turn on the flows

Open the imported solution, select **Cloud flows** and turn on both flows, in any order:

- **Agent Change Tracker | Process Outbox**
- **Agent Change Tracker | Replay Recovery and Cleanup**

Keep both flows on while agents in this environment are tracked.

#### Configure security

Assign the permissions in [3.3 Configure security](#33-configure-security) in this environment:

- Makers who add or remove agents: **Agent Tracking Configuration** (create, read, update, delete) and **Agent Change Outbox** (read, delete).
- Every user who edits tracked agents: **Agent Tracking Configuration** (organization-level read) and **Agent Change Outbox** (create, read, write).

#### Verify tracking

1. In the Copilot Agent Kit app in the central environment, open **Agent Change Tracker** and select **Track Agent**.
2. Select an agent from the source environment. If a warning about **Agent Change Tracker Base Environment URL** appears, fix the variable in the source environment before you continue.
3. Select **Add**.
4. In Copilot Studio, edit one of that agent's topics and save it.
5. Return to Agent Change Tracker and select the agent. A new save should appear within a few minutes. Select **Refresh** if needed.
6. If no save appears, check the **Agent Change Tracker | Process Outbox** run history in the **source environment**, then see [9.3](#93-a-saved-change-doesnt-appear).

### 3.5 Setup checklist

```text
 CENTRAL ENVIRONMENT
 [ ] Copilot Agent Kit is installed and shared with makers
 [ ] Makers have CSK - Maker or CSK - Administrator
 [ ] Agent Inventory sync has run and includes every environment you want to track
 [ ] Setup screen: Copilot Studio Kit - Dataverse has a connection
 [ ] Setup screen: Process Outbox and Replay Recovery and Cleanup are On

 EACH OTHER SOURCE ENVIRONMENT
 [ ] AgentChangeTrackerSolution_<version>.zip is imported
 [ ] Copilot Studio Kit - Dataverse has a connection with access to both environments
 [ ] Agent Change Tracker Base Environment URL = central environment URL
 [ ] Process Outbox and Replay Recovery and Cleanup are On (before adding agents)
 [ ] Makers: Agent Tracking Configuration CRUD, Agent Change Outbox read + delete
 [ ] Editors: Agent Tracking Configuration org-level read, Agent Change Outbox create/read/write
```

---

## 4. Using Agent Change Tracker: Step by Step

The screenshots in this section use the sample **ZAVA** agents.

### 4.1 Open Agent Change Tracker

1. Open the **Copilot Agent Kit** app (Copilot Agent Kit for Makers) in the central environment.
2. In the left navigation, under **Productivity**, select **Agent Change Tracker**.

The page has two panes:

- **Tracked agents** (left): the **Track Agent** button, a search box, **All agents** and one row for each tracked agent with its environment.
- The right pane: the change history and audit summary of the agent you select. Until you select an agent, it shows **No agent selected**.

The **Setup** (gear) icon opens the [Setup screen](#32-check-the-central-environment-on-the-setup-screen), and the **Help** (?) icon opens this guide.

![Agent Change Tracker with the Tracked agents list and No agent selected](media/agent-change-tracker/01-open.png)

### 4.2 Find a tracked agent

Type in **Search by agent or user…** to find a tracked agent. The search matches the agent name, the environment and the users who changed tracked agents.

- Select an **agent** suggestion to open its history.
- Select a **user** suggestion (shown as *Changed N agents*) to see the agents that user changed.

![Search box with ZAVA typed and two matching agents](media/agent-change-tracker/02-search.png)

### 4.3 Track an agent

1. Select **Track Agent**.
2. In **Select agent for tracking**, type part of the agent name in **Agent**.
3. Select the agent. Each option shows the agent name and its environment, for example *ZAVA Store Operations Agent (Contoso Retail)*, so you can tell agents with the same name apart.
4. Select **Add**.

![Select agent for tracking dialog with ZAVA Store typed and three matching agents in different environments](media/agent-change-tracker/11-track-agent-dialog.png)

The list includes every agent in Agent Inventory, in any inventoried environment, that isn't already tracked. If every agent is tracked, the dialog shows *No additional agents are available to configure.*

After you select an agent, the app checks **Agent Change Tracker Base Environment URL** in the agent's environment. If the variable is empty or points to a different environment, a warning explains the problem and links to [3.4](#34-set-up-agent-change-tracker-in-a-source-environment). You can still add the agent, but its changes won't reach this app until you fix the variable.

When you select **Add**, the dialog closes and the agent appears in the list as **Adding**. The app then:

1. Checks that the agent's environment has the Agent Change Tracker tables and that you can read them.
2. Creates the tracking configuration in the central environment, with the status **Initializing**.
3. Creates the matching configuration in the agent's environment, with the same ID.
4. Reads the agent and its components and saves them as the **baseline** (tracked state).
5. Sets both configurations to **Active**.

If any step fails, the app removes the partial records and reopens the dialog with the error. See [9.2](#92-adding-an-agent).

The baseline isn't shown as a change. Changes made before you added the agent aren't reconstructed. The timeline starts with the next save.

### 4.4 Automatic setup on first use

If **no** agents are tracked in the organization when you open Agent Change Tracker, the app tries to add some agents for you, at most once per session. A **Setting up agent tracking** dialog appears while it works.

- It picks up to **five** agents from the **current** environment that had at least one conversation in the last 30 days.
- Agents with more than 50 conversations come first, then the most recently used agents.
- Each agent is added in the same way as with **Track Agent**.

If the automatic setup can't run, the panel shows an error with **Retry**. You can always add agents with **Track Agent** instead.

### 4.5 Read the change history

Select a tracked agent. The right pane shows:

- **Header**: the agent name with an **Open agent in Copilot Studio** link, the owner, **Published** with the last publish date, the **Refresh** button and the change counters (**+** added, **~** updated, **−** removed).
- **Filters**: users, change types, date range and component types. See [4.8](#48-filter-the-history).
- **Change history (n)**: the saves, newest first. *n* is the number of changes, not the number of saves.
- **Audit summary**: charts for this agent. See [4.9](#49-read-the-audit-summary-for-an-agent).

Each save group shows:

- the date and time of the save, and **by** *user*;
- colored counts of added (green), updated (amber) and removed (red) items;
- the version, for example `v1.0.0.14`.

Only the newest save is expanded. Select a save to expand or collapse it.

![Change history for ZAVA Employee IT Service Desk with saves grouped by date, user, counts and version](media/agent-change-tracker/05-agent-timeline.png)

The history refreshes automatically every 20 seconds and when you return to the browser window. Select **Refresh** to check immediately.

### 4.6 Read the change cards in a save

An expanded save shows one card per change. Each card has an **Added**, **Updated** or **Removed** badge, the name of the item and its component type, for example *Tool*, *Settings* or *Agent*.

What the card shows depends on the change:

| Change | What you see |
|---|---|
| Agent setting, such as **Greeting message**, **Suggested prompts**, **Instructions**, **Model** or **Web search** | The old value (struck through) and the new value. Switches show **Enabled** or **Disabled**. |
| **Agent icon** | **Before** and **After** images |
| Text field of a component, such as a tool's **Description** | The old and new text side by side |
| Added or removed component | A summary of the component, such as its name, description and trigger |
| Updated component | A summary of the changed fields, up to five rows, then **+N more** |
| Component with a YAML definition | A **View YAML** link. See [4.7](#47-compare-yaml). |

![Expanded save with an updated tool description, greeting message, suggested prompts and agent icon](media/agent-change-tracker/06-save-expanded.png)

If a user's name can't be found, the card shows **Unknown user**.

### 4.7 Compare YAML

Select **View YAML** on a card to compare the component's YAML before and after the change.

- **Side by side** shows **Before** and **After** columns, with removed lines in red and added lines in green.
- **Unified** shows one column with the changes inline, and a **Copy** button.
- The header shows the component, its type, the version and the number of added and removed lines.

Select **Close** to return to the timeline.

![View YAML dialog in Side by side mode for an updated connected agent](media/agent-change-tracker/07-view-yaml.png)

**View YAML** isn't available for simple settings, plain-text fields or removed components without a stored definition.

### 4.8 Filter the history

Use the filters above the tabs to narrow the history. They apply to both **Change history** and **Audit summary**.

| Filter | Default | Options |
|---|---|---|
| Users | **All users** | The users who made changes. You can select more than one. |
| Change types | **All changes** | **Added**, **Updated**, **Removed** |
| Date | **Last 30 days** | **Last 30 mins**, **Last 24 hours**, **Last 7 days**, **Last 30 days**, **Custom range** |
| Component types | **All components** | Only the types that exist in this agent's history, such as Agent, Settings, Instructions, Knowledge source, Topic, Tool, Trigger, Child Agent, Skill, MCP or Evaluation |

![Date filter open with Last 30 mins, Last 24 hours, Last 7 days, Last 30 days and Custom range](media/agent-change-tracker/08-date-filter.png)

**Custom range** opens **Set date range**, where you choose a start and end within the last 30 days and select **Apply**.

When any filter isn't at its default, a chip shows the active filter and a **Clear filters** (×) button appears. Filters reset when you select another agent.

![Component type filter open with Agent selected, showing two matching changes and the Clear filters button](media/agent-change-tracker/09-component-filter.png)

> [!NOTE]
> The date range is calculated when you open the agent. If you keep the page open and a newer save doesn't appear after **Refresh**, select a **Date** option again or reopen Agent Change Tracker.

### 4.9 Read the audit summary for an agent

Select the **Audit summary** tab.

| Card | What it shows |
|---|---|
| **Overview** | **# Changes**, **# Makers**, **# Publishes** and the **Active day** (the day with the most changes, and how many). The badges compare the most recent half of the date range with the earlier half. |
| **Top makers** | The seven users with the most changes. Select a user to filter by that user. |
| **Components changed** | A donut chart of changes by component type. Select a type to filter by it. |
| **Change types** | Added, Updated, Removed and Published. Select a type, other than Published, to filter by it. |
| **Activity over time** | Changes over the selected date range. |

![Audit summary for ZAVA Employee IT Service Desk with Overview, Top makers, Components changed, Change types and Activity over time](media/agent-change-tracker/10-audit-summary-agent.png)

### 4.10 Review all tracked agents

Select **All agents** at the top of the tracked agents list to see the audit summary for every tracked agent together. It has the same filters and cards as [4.9](#49-read-the-audit-summary-for-an-agent), plus **Top agents**, the five agents with the most changes. Select an agent in **Top agents** to open its history.

![All agents audit summary with Overview, Top makers and Components changed](media/agent-change-tracker/03-all-agents.png)

![All agents audit summary showing Change types, Activity over time and Top agents, with a deleted agent in the list](media/agent-change-tracker/04-all-agents-charts.png)

**All agents** appears when more than one agent is tracked. It doesn't refresh automatically. Select it again to reload it.

If an agent was deleted in Copilot Studio, its row shows a **Deleted** badge and its history shows *This agent has been deleted.* The history stays available until it expires or you remove tracking.

### 4.11 Remove an agent from tracking

1. In the tracked agents list, select the **Remove** icon on the agent's row.
2. In **Remove this agent from tracking?**, select **Remove tracking**.

![Remove this agent from tracking dialog with Cancel and Remove tracking](media/agent-change-tracker/12-remove-dialog.png)

The agent disappears from the list and tracking stops immediately. Its tracking configuration, tracked state, change history and pending outbox rows are then deleted in the background, in both environments. This can't be undone. If you track the agent again later, it starts with a new baseline and an empty history.

Removing tracking doesn't change or delete the agent in Copilot Studio.

### 4.12 Verify tracking end to end

1. Add an agent with **Track Agent** and wait until its row no longer shows **Adding**.
2. In Copilot Studio, change something in the agent, for example the description of a topic, and save it.
3. In Agent Change Tracker, select the agent. Within a few minutes, a new save appears at the top of **Change history** with your name and a new version.
4. Expand the save and confirm the change card shows the old and new values.

---

## 5. How It Works

### 5.1 Architecture

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TB
    subgraph SRC["Source environment (where the agent is)"]
        CS["Copilot Studio<br/>a maker saves an agent"] --> ROWS[("Agent and component rows")]
        ROWS -->|"create, update, delete"| PI["Plug-in (asynchronous)"]
        SCFG[("Agent Tracking Configuration")] -.->|read| PI
        PI -->|"writes (Pending)"| OB[("Agent Change Outbox")]
        OB --> PO["Flow: Process Outbox"]
        RR["Flow: Replay Recovery and Cleanup<br/>hourly: retries and cleans up"] -.-> OB
    end
    subgraph CEN["Central environment (Copilot Agent Kit)"]
        TBL[("Agent Change History (30 days)<br/>Agent Tracked State<br/>Agent Tracking Configuration")]
        APP["Agent Change Tracker page<br/>reads history and state every 20 s"]
        TBL --> APP
    end
    PO -->|"sends to the Base<br/>Environment URL"| TBL
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class CS,APP app
    class ROWS,SCFG,OB,TBL data
    class PI,PO,RR flow
```

- The **app** reads and writes the central environment, and creates the tracking configuration in the agent's environment, using the signed-in maker's permissions.
- A **plug-in** in the source environment captures each saved change into the outbox, using the permissions of the user who saved it.
- **Process Outbox** copies each change to the central environment's history and tracked state.
- **Replay Recovery and Cleanup** retries delayed or failed changes and deletes old outbox rows.

When the central environment is also the source environment, the same components run there, and the Base Environment URL can be left empty.

### 5.2 What happens when you add an agent

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    A(["Maker selects Track Agent"]) --> B["List agents from Agent Inventory<br/>(all inventoried environments, minus tracked agents)"]
    B --> C["Maker selects an agent (environment)"]
    C --> C1{"Base Environment URL in the agent's<br/>environment points to this environment?"}
    C1 -->|"no: warning, Add<br/>is still allowed"| D
    C1 -->|yes| D["Maker selects Add<br/>the dialog closes, the row shows Adding"]
    D --> E{"1 · Can the app read Agent Tracking Configuration<br/>and Agent Change Outbox in the agent's environment?"}
    E -->|no| E1["Error: required components missing"]
    E -->|yes| F
    subgraph STEPS["Steps 2 to 6"]
        F["2 · Create the central tracking configuration<br/>Status = Initializing"] --> G["3 · Create the configuration in the agent's environment<br/>(same ID), Status = Initializing<br/>changes saved from now on are captured as Deferred"]
        G --> H["4 · Read the agent and its components (baseline)"]
        H --> I["5 · Save the baseline as Agent Tracked State (central)"]
        I --> J["6 · Set both configurations to Active<br/>changes saved from now on are captured as Pending"]
    end
    J --> K(["Agent is tracked"])
    STEPS -.->|any step fails| Z["Delete the partial records<br/>the dialog reopens with the error"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A,C,D app
    class F,G,H,I,J data
    class E1,Z stop
    class K ok
```

### 5.3 How a saved change is captured

A plug-in in the source environment runs after each create, update or delete of an agent component, and after each update or delete of an agent. It runs asynchronously, so it never slows down or blocks the save in Copilot Studio.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800, "nodeSpacing": 30}}}%%
flowchart TD
    A(["Agent or component is created,<br/>updated or deleted in Dataverse"]) --> B{"Part of a component<br/>collection?"}
    B -->|no| C{"Owning agent found?"}
    B -->|yes| X1["Ignore"]
    C -->|no| X2["Ignore"]
    C -->|yes| D{"Tracking configuration<br/>for the agent<br/>(read as the user who saved)"}
    D -->|Active| D2["New row status = Pending"]
    D -->|Initializing| D1["New row status = Deferred"]
    D -->|"missing, Removed<br/>or not readable"| X3["Ignore"]
    D1 --> E{"Component deleted because<br/>its whole agent was deleted?"}
    D2 --> E
    E -->|"yes: the agent<br/>deletion is recorded<br/>once"| X4["Ignore"]
    E -->|no| F{"Update that changes<br/>no tracked property?<br/>(for example, only<br/>the modified time)"}
    F -->|no| G["Build an event ID from the<br/>record, operation and version"]
    F -->|yes| X5["Ignore"]
    G --> H{"Outbox row with this<br/>ID already exists?"}
    H -->|"yes (duplicate)"| X6["Ignore"]
    H -->|no| I{"Payload larger than<br/>about 900 KB?"}
    I -->|yes| I1["Create the row as Building,<br/>store the payload<br/>in files, then set Pending or Deferred"]
    I -->|no| I2["Create the Agent Change Outbox row<br/>(Pending or Deferred)"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A app
    class X1,X2,X3,X4,X5,X6 grey
    class D1 warn
    class D2,G flow
    class I1,I2 data
```

Errors are written to the plug-in trace log. The maker's save is never blocked.

### 5.4 Flow 1: Process Outbox

**Agent Change Tracker | Process Outbox** runs in the source environment each time an outbox row is set to **Pending**.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    T(["Outbox row added or modified<br/>with Status = Pending"]) --> U["Get the Base Environment URL<br/>(current value → default value → this environment)"]
    U --> A
    subgraph EV["Process event"]
        A["Look up the display name of<br/>the user who made the change"] --> B["Status = Processing"]
        B --> C{"Central tracking configuration<br/>with the same ID is Active?"}
        C -->|no| C1["Status = Deferred<br/>Last Error = #quot;Central tracking configuration is not Active.#quot;"]
        C -->|yes| D["Create the Agent Change History row<br/>(same ID as the outbox row, 30-day expiry)<br/>and copy large payload files, if any"]
        D --> E["Create or update Agent Tracked State<br/>(only if this change is newer)"]
        E --> F{"Whole agent deleted?"}
        F -->|yes| F1["Mark all its component states as deleted"]
        F -->|no| G(["Status = Succeeded<br/>Processed On = now"])
        F1 --> G
    end
    EV -.-> Z["If any step fails or times out:<br/>Status = Failed, Attempt Count + 1<br/>Last Error = #quot;Agent Change Tracker processor failed.<br/>Review the flow run for safe diagnostics.#quot;"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class T,U,A,B flow
    class C1 warn
    class D,E,F1 data
    class G ok
    class Z stop
```

### 5.5 Flow 2: Replay Recovery and Cleanup

**Agent Change Tracker | Replay Recovery and Cleanup** runs every hour in the source environment.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    T(["Every hour"]) --> U["Get the Base Environment URL<br/>(current value → default value → this environment)"]
    U --> R["1 · Requeue outbox rows that are<br/>Deferred, Failed with Attempt Count #lt; 5,<br/>or Processing for more than 30 minutes"]
    R --> R1{"For each row:<br/>central configuration Active?"}
    R1 -->|yes| R2["Status = Pending<br/>(Process Outbox runs again)"]
    R1 -->|no| R3["Leave the row as it is"]
    R2 --> S
    R3 --> S["2 · Rows in Building for more than 30 minutes<br/>Status = Failed, Attempt Count + 1, Last Error =<br/>#quot;Stale Building event requires plug-in retry or agent recapture.#quot;"]
    S --> C["3 · Delete Succeeded rows<br/>created more than 14 days ago"]
    C --> E(["End"])
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class T,E flow
    class R,R2 data
    class R3 grey
    class S stop
    class C grey
```

Each step handles up to 5,000 rows per run. If a row's central configuration can't be found at the Base Environment URL, the run fails and the cleanup step is skipped. See [9.4](#94-outbox-status-and-last-error-messages).

> [!NOTE]
> Rows that are **Pending** aren't requeued, because the hourly flow expects Process Outbox to pick them up. If Process Outbox was off when a row was created, the row stays **Pending**. To recover it, change its **Status** to **Deferred**, and the next hourly run requeues it.

### 5.6 Outbox status lifecycle

```mermaid
stateDiagram-v2
    [*] --> Deferred : Initializing
    [*] --> Pending : Active
    [*] --> Building : Active, over 900 KB
    Building --> Pending : files stored
    Building --> Failed : stuck over 30 min
    Pending --> Processing : Process Outbox
    Processing --> Deferred : central not Active
    Processing --> Succeeded : success
    Processing --> Failed : failed or timed out
    Succeeded --> [*] : deleted after 14 days
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class Pending,Processing app
    class Building,Deferred warn
    class Failed stop
    class Succeeded ok
```

The plug-in creates each outbox row as **Deferred**, **Pending** or **Building**, depending on the agent's tracking configuration (**Initializing** or **Active**) and the payload size. Every hour, **Replay Recovery and Cleanup** moves **Deferred** rows, **Failed** rows with **Attempt Count** below 5, and rows stuck in **Processing** for more than 30 minutes back to **Pending**. It does this only when the central configuration is **Active** (see [5.5](#55-flow-2-replay-recovery-and-cleanup)).

### 5.7 How changes are shown in the timeline

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    A[("Agent Change History row<br/>operation, component type, old and new values,<br/>changed properties, save ID, changed by, changed on")] --> B["1 · Change type<br/>Create → Added · Delete → Removed · anything else → Updated<br/>(the baseline is never shown)"]
    B --> C["2 · Component type from the component's name and type,<br/>confirmed by its YAML kind<br/>(Agent, Settings, Instructions, Topic, Tool, Knowledge source, Trigger, …)"]
    C --> D{"3 · Split into cards"}
    D -->|"Added or Removed<br/>component"| D1["One card with<br/>the component summary"]
    D -->|"Updated component"| D2["One card per<br/>changed property"]
    D -->|"Agent settings"| D3["One card per<br/>changed setting"]
    D -->|"Modified on and by,<br/>version numbers,<br/>unchanged values,<br/>voice companion flags"| D4["Skipped"]
    D1 --> E
    D2 --> E
    D3 --> E["4 · Group the cards by save<br/>header: date, user, + ~ − counts and version"]
    E --> F["5 · Render each card<br/>Setting: old value → new value (Enabled or Disabled, friendly names)<br/>Agent icon: Before and After images<br/>Component: summary (up to 5 rows, then +N more), long text side by side<br/>View YAML: Side by side or Unified comparison"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A data
    class B,C,E app
    class D1,D2,D3 ok
    class D4 grey
    class F app
```

### 5.8 Versions and save groups

- A **save group** contains all changes made in one save in Copilot Studio.
- Versions aren't stored. The app numbers the saves it has loaded, oldest first: `1.0.0.0` is the baseline, the first save is `1.0.0.1`, the next is `1.0.0.2`, and so on.
- Filters don't renumber saves.
- History older than 30 days expires, so numbering restarts from the oldest remaining save. The same save can show a different version later.

### 5.9 What happens when you remove tracking

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    A(["Remove icon on the agent row"]) --> B["#quot;Remove this agent from tracking?#quot;<br/>Remove tracking"]
    B --> C["The row disappears from the list"]
    C --> D{"Set both tracking configurations<br/>to Removed (source and central)"}
    D -->|fails| D1["The agent reappears in the list"]
    D -->|"succeeds: capture<br/>stops immediately"| E["In the background, delete:<br/>outbox rows (source environment)<br/>tracked state and history (central environment)<br/>tracking configurations (source, then central)"]
    E -->|fails| E1["Retried the next time the<br/>tracked agents list loads"]
    E -->|succeeds| F(["Done. The agent in Copilot Studio isn't changed."])
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A,B,C app
    class D1,E1 warn
    class E data
    class F ok
```

### 5.10 Timing, refresh and retention

| Item | Behavior |
|---|---|
| Time until a change appears | Usually a few minutes after the save. Deferred or failed changes wait for the hourly flow and can take an hour or more, up to five attempts. |
| Tracked agents list | Refreshes every 20 seconds |
| Selected agent's history | Refreshes every 20 seconds, when you return to the browser window and when you select **Refresh** |
| All agents summary | Doesn't refresh automatically. Select **All agents** again. |
| Change history | Deleted automatically 30 days after it's recorded |
| Processed outbox rows | Deleted after 14 days by the hourly flow |
| Failed outbox rows | Not deleted automatically |
| Tracked state | Kept until tracking is removed |

---

## 6. What Is and Isn't Tracked

### Shown in the timeline

- **Components**: topics, tools, knowledge sources, instructions, triggers, child and connected agents, skills, MCP servers, evaluations and other agent components, when they're added, updated or removed.
- **Agent settings**, including agent name, icon, status, primary and secondary languages, multi-tenant support, authentication type, generative orchestration, model, memory, web search, general knowledge, semantic search, file uploads, content moderation, use latest models, connected agents, voice, require secured access, channels, greeting message, suggested prompts and instructions.
- **Publishing**: the publish date and user. Publishes are counted in **# Publishes**.
- **Agent deletion**: recorded once. The agent is then shown as **Deleted**.

Saves that don't change any tracked property, such as a save that only updates the modified time, aren't recorded. Some changes that make no difference, and the extra settings that Copilot Studio changes when you turn on voice, are hidden.

### Recorded but not shown as change cards

These values are stored in the history, but the timeline doesn't show cards for them:

- **Authentication** details: require users to sign in, redirect URL, service provider, federated credential issuer and value, client ID, token exchange URL, login URL and scopes. The authentication type is shown.
- **Optimized Canvas**: on or off, and the activation threshold.
- **Application Insights and advanced telemetry**: the connection string, log sensitive properties, node execution events, node-level details in transcripts and sentiment analysis. Some of these can appear as *Application Insights: …* cards.
- **Channels**: the channel display name suffix.

### Not recorded

- Agent creation, and any change made before the agent was added for tracking
- Agent **description**
- The security group that restricts who can use the agent
- Component icon, accent color, help link and reuse settings
- Components that belong to a **component collection**
- Changes saved by a user who doesn't have the permissions in [3.3](#33-configure-security)
- Changes saved while tracking is removed, or while the source environment doesn't have a tracking configuration for the agent

---

## 7. Data Model

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart LR
    SC["<b>Agent Tracking Configuration</b><br/><i>source environment</i><br/>Agent ID, Agent Name<br/>Source Environment ID and URL<br/>Status"]
    OB["<b>Agent Change Outbox</b><br/><i>source environment</i><br/>Event ID<br/>Source Table and Record ID<br/>Operation, Source Version<br/>Changed On, Changed By, Changed Columns<br/>Old, New and Current Payload<br/>Status, Attempt Count<br/>Last Error, Processed On"]
    CC["<b>Agent Tracking Configuration</b><br/><i>central environment</i><br/>(same columns)"]
    TS["<b>Agent Tracked State</b><br/><i>central environment</i><br/>State Key (configuration #124; table #124; row)<br/>Current Payload (+ file)<br/>Source Version, Event Rank<br/>Is Deleted, Deleted On"]
    HI["<b>Agent Change History</b> (elastic)<br/><i>central environment</i><br/>ID = outbox Event ID<br/>Partition = configuration ID<br/>event columns, Changed By Name<br/>expires after 30 days"]
    SC -->|1:N| OB
    SC -->|"same row ID"| CC
    CC -->|1:N| TS
    OB -->|"Process Outbox<br/>(same ID)"| HI
    OB -->|"Process Outbox"| TS
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class SC,OB flow
    class CC,TS,HI data
```

Yellow tables are in the source environment (where the agent is). Green tables are in the central environment (where Copilot Agent Kit is installed).

| Table | Environment | Purpose |
|---|---|---|
| **Agent Tracking Configuration** (`cat_agenttrackingconfiguration`) | Both, with the same row ID | One row per tracked agent. Its **Status** controls capture. |
| **Agent Change Outbox** (`cat_agentchangeoutbox`) | Source | One row per captured change, until it's processed and cleaned up |
| **Agent Change History** (elastic table) | Central | One row per change, shown in the timeline. Expires after 30 days. |
| **Agent Tracked State** (`cat_agenttrackedstate`) | Central | The latest known value of the agent and each component, starting from the baseline |

The source-environment solution also contains the history and tracked state tables. They're used only when **Agent Change Tracker Base Environment URL** is empty.

---

## 8. Status Reference

**Tracking configuration status**

| Status | Meaning |
|---|---|
| **Initializing** | The agent is being added. Changes are captured as **Deferred**. |
| **Active** | The agent is tracked. Changes are captured as **Pending**. |
| **Removed** | Tracking was removed. Changes aren't captured, and the records are being deleted. |

**Outbox status**

| Status | Meaning | What happens next |
|---|---|---|
| **Building** | A large payload is being stored in files | Becomes **Pending** or **Deferred**. After 30 minutes, the hourly flow sets it to **Failed**. |
| **Pending** | Ready to process | **Process Outbox** runs |
| **Deferred** | Waiting, because the agent was still being added or the central configuration wasn't Active | The hourly flow sets it to **Pending** when the configuration is Active |
| **Processing** | **Process Outbox** is working on it | **Succeeded**, **Deferred** or **Failed**. After 30 minutes, the hourly flow sets it to **Pending**. |
| **Succeeded** | Copied to the central environment | Deleted after 14 days |
| **Failed** | Processing failed | Retried by the hourly flow until **Attempt Count** reaches 5 |

---

## 9. Troubleshooting

### 9.1 Setup and access

| Symptom | Cause | Resolution |
|---|---|---|
| **Agent Change Tracker** isn't in the left navigation, or the page shows an access error | The user doesn't have the role, or the app isn't shared | Assign **CSK - Maker** or **CSK - Administrator** and share the app |
| *Tracked agents could not be loaded or set up automatically.* or *Failed to load tracked agents.* with **Retry** | The tracker tables can't be read in the central environment, or the automatic setup failed | Check the user's role, then select **Retry** |
| *The current environment could not be determined for automatic agent tracking.* | The automatic setup couldn't identify the current environment | Reload the app and select **Retry**, or add agents with **Track Agent** |
| *Recent agent transcripts could not be loaded for automatic tracking.* | The user can't read conversation transcripts | Select **Retry**, or add agents with **Track Agent** |
| Setup shows a flow as **Not installed**, or *Couldn't turn on the flow.* | A component is missing, or the connection reference has no connection | Set the connection reference, then select **Turn on all** |
| Agents you removed are added again automatically | No agents were tracked when the page loaded, so the automatic setup ran | Remove the agents you don't want again, or keep at least one agent tracked |

### 9.2 Adding an agent

| Symptom | Cause | Resolution |
|---|---|---|
| The agent isn't in **Track Agent** | The agent isn't in Agent Inventory, or it's already tracked | Run the Agent Inventory sync with the agent's environment in scope, and check the tracked agents list |
| *No additional agents are available to configure.* | Every inventoried agent is already tracked, or Agent Inventory hasn't run | Run the Agent Inventory sync |
| Warning that the environment variable has no value | **Agent Change Tracker Base Environment URL** is empty in the agent's environment | Set it to the central environment's URL, see [3.4](#34-set-up-agent-change-tracker-in-a-source-environment) |
| Warning that changes to this agent won't reach this tracker | **Agent Change Tracker Base Environment URL** in the agent's environment points to a different environment | Set it to this central environment's URL |
| *The target environment does not have the required Agent Change Tracker components. …* | The solution isn't imported in the agent's environment, or you can't read **Agent Tracking Configuration** or **Agent Change Outbox** there | Import the solution and grant access, see [3.4](#34-set-up-agent-change-tracker-in-a-source-environment) |
| *Agent ID and source environment URL are required.* | The Agent Inventory row has no environment URL | Run the Agent Inventory sync again |
| *The Agent baseline could not be read from its source environment.* | You can't read the agent or its components | Get read access to the agent in its environment |
| *The selected Agent no longer exists in its source environment.* | The agent was deleted after the inventory sync | Run the Agent Inventory sync again |
| *Failed to check the target environment for an existing tracking configuration.* | The tracking configuration table in the agent's environment can't be read | Check your access in that environment |
| *Baseline payload upload failed for …* | A large component couldn't be stored | Try again, and check your access to **Agent Tracked State** |
| *… Automatic cleanup also failed: …* | Adding failed, and some partial records couldn't be removed | If the agent appears in the list, remove it and add it again. Otherwise ask an administrator to delete its tracking configuration rows. |
| *Failed to configure the agent. Please try again.* | Unexpected error | Try again |

### 9.3 A saved change doesn't appear

Work through these checks in order:

1. **Wait and refresh.** Changes usually appear within a few minutes. Select **Refresh**.
2. **Reset the date range.** Select the **Date** filter and choose an option again, or reopen Agent Change Tracker. The date range is calculated when you open the agent.
3. **Clear filters.** Select **Clear filters** (×).
4. **Check what changed.** The property might not be shown or recorded. See [6](#6-what-is-and-isnt-tracked).
5. **Check the flows.** In the agent's environment, make sure both flows are on, and check the **Process Outbox** run history.
6. **Check the outbox.** In the agent's environment, open **Agent Change Outbox** and look for a row for the change. Use the table below and [9.4](#94-outbox-status-and-last-error-messages).
7. **Check the Base Environment URL** in the agent's environment.
8. **Check the editor's permissions.** See [3.3](#33-configure-security).

| What you find | Cause | Resolution |
|---|---|---|
| No outbox row, and no flow run | The editor doesn't have the permissions in [3.3](#33-configure-security); the tracking configuration in the agent's environment is missing or Removed; only untracked properties changed; or the plug-in steps are disabled | Grant the permissions, check that the configuration's **Status** is **Active**, and make sure the plug-in steps are enabled. Check the plug-in trace log. |
| Row is **Pending** and no **Process Outbox** run started | **Process Outbox** was off when the row was created | Turn the flow on and change the row's **Status** to **Deferred**. The next hourly run requeues it. |
| Row is **Deferred** with no error | The change was saved while the agent was being added | No action needed. The hourly flow processes it. |
| Row is **Processing** for a long time | The flow run was cancelled or timed out | No action needed. The hourly flow requeues it after 30 minutes. |
| Row is **Succeeded**, but nothing appears in the central app | **Agent Change Tracker Base Environment URL** is empty, so history was written in the source environment | Set the variable to the central environment's URL. Changes already written there aren't moved. |

### 9.4 Outbox status and Last Error messages

| Last Error | Cause | Resolution |
|---|---|---|
| *Central tracking configuration is not Active.* (row **Deferred**) | The central configuration is still Initializing or was removed, or the Base Environment URL points to an environment that doesn't have this configuration | Finish adding the agent, or add it again. Check the Base Environment URL. Rows are retried hourly once the configuration is Active. |
| *Agent Change Tracker processor failed. Review the flow run for safe diagnostics.* (row **Failed**) | A step in **Process Outbox** failed, for example the central configuration wasn't found, the connection doesn't have access to the central environment, or a file copy failed | Open the failed run in the source environment and fix the cause. Rows are retried hourly until **Attempt Count** reaches 5. After that, change **Status** to **Deferred** to retry. |
| *Stale Building event requires plug-in retry or agent recapture.* | A large payload wasn't stored within 30 minutes | The row is retried, but its large payload may be missing. Save the component again in Copilot Studio to capture it again. |
| *Outbox capture did not complete. See plug-in trace using the event and correlation IDs.* | The plug-in failed while writing the row or its files | Check the plug-in trace log for the event and correlation IDs |
| The **Replay Recovery and Cleanup** run fails, and old rows aren't deleted | An outbox row's configuration doesn't exist at the Base Environment URL | Fix the Base Environment URL, and delete outbox rows for agents that are no longer tracked |

### 9.5 Timeline display

| Symptom | Cause | Resolution |
|---|---|---|
| *No changes recorded yet* | Only the baseline exists | Save a change in Copilot Studio |
| *No changes match your filters* | The filters exclude every change | Select **Clear filters** |
| **Unknown user** or a user ID instead of a name | The user couldn't be found in the agent's environment | No action needed |
| The version of a save changed | History older than 30 days expired, so numbering restarted | Expected. See [5.8](#58-versions-and-save-groups). |
| **Deleted** badge on an agent | The agent was deleted in its environment | Review the history, then remove tracking |
| An expected setting change isn't shown | The property is recorded but not shown, or isn't recorded | See [6](#6-what-is-and-isnt-tracked) |
| **View YAML** isn't available | The card is a simple setting, a plain-text field or a removed component without a stored definition | Expected |
| **All agents** doesn't show the latest changes | The All agents summary doesn't refresh automatically | Select **All agents** again |

### 9.6 Removing tracking

| Symptom | Cause | Resolution |
|---|---|---|
| The agent reappears after **Remove tracking** | The tracking configuration couldn't be set to Removed | Try again, and check that you can update **Agent Tracking Configuration** in both environments |
| Old outbox rows or history remain after removal | The background cleanup failed | Reopen Agent Change Tracker. The cleanup is retried when the list loads. |

### 9.7 Where to look for details

- **Process Outbox** and **Replay Recovery and Cleanup** run history, in the agent's environment.
- **Agent Change Outbox** rows and their **Status**, **Attempt Count** and **Last Error**, in the agent's environment.
- **Agent Tracking Configuration** rows and their **Status**, in both environments.
- The plug-in trace log, in the agent's environment, for messages from the Agent Change Tracker plug-in.

---

## 10. Current Limitations

- Only agents in Agent Inventory can be added for tracking.
- Tracking starts with the baseline. Changes made before an agent was added aren't reconstructed, and agent creation isn't recorded.
- Change history is kept for 30 days.
- Some properties aren't recorded or aren't shown. See [6](#6-what-is-and-isnt-tracked).
- Changes are recorded only for users who have the permissions in [3.3](#33-configure-security).
- Changes captured while **Process Outbox** is off aren't processed until their status is changed to **Deferred**.
- Version numbers are relative to the retained history.
- Stored values aren't redacted. See the caution in [3.3](#33-configure-security).
- The source-environment solution is unmanaged.

---

## 11. Related Links

- [Agent Inventory](./AGENT_INVENTORY.md)
- [Installation instructions](./INSTALLATION_INSTRUCTIONS.md)
- [Model Assessment](./MODEL_ASSESSMENT.md)
- [Use plug-in trace logs](https://learn.microsoft.com/power-apps/developer/data-platform/logging-tracing)
- [Environment variables in Power Platform](https://learn.microsoft.com/power-apps/maker/data-platform/environmentvariables)
- [Security roles and privileges](https://learn.microsoft.com/power-platform/admin/security-roles-privileges)
