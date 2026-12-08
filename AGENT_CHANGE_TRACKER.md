# Agent Change Tracker

## Table of Contents

- [1. Overview](#1-overview)
- [2. Prerequisites](#2-prerequisites)
- [3. Getting Started](#3-getting-started)
  - [3.1 Run Agent Inventory Sync](#31-run-agent-inventory-sync)
  - [3.2 Add an Agent for Tracking](#32-add-an-agent-for-tracking)
  - [3.3 Continuous Change Tracking](#33-continuous-change-tracking)
  - [3.4 Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment)
- [4. Properties That Are Not Tracked](#4-properties-that-are-not-tracked)
- [5. Filters](#5-filters)
- [6. Change History](#6-change-history)
- [7. Actions](#7-actions)
- [8. Current Limitations](#8-current-limitations)
- [9. Troubleshooting](#9-troubleshooting)

---

## 1. Overview

**Agent Change Tracker** helps makers understand what changed in their Microsoft Copilot Studio agents, who made the change, and when it was saved.

After an agent is added for tracking, future saved changes automatically appear as grouped events in the Copilot Agent Kit app. Changes can be reviewed by save, user, date, change type, and component type.

The timeline can show:

- Components or settings that were **Added**, **Updated**, or **Removed**
- The user who made the change
- The date and time of the save
- A version number for each save
- Before and after values for supported settings
- Friendly summaries and YAML details for supported agent components

Agent Change Tracker currently supports agents in the app's environment. Cross-environment agent selection is upcoming and requires a separate Copilot Agent Kit app update; importing the source solution alone does not enable it. The cross-environment setup and verification instructions below apply once that app update is available and installed.

- The **central environment** is where the **Copilot Agent Kit** app is installed and change history is stored.
- A **source environment** is where the agents being tracked are located. The central environment can also be a source environment.

For agents outside the central environment, complete [Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment) in each source environment before adding agents for tracking.

---

## 2. Prerequisites

Before using Agent Change Tracker, ensure the following requirements are met:

1. **Run Agent Inventory sync** - The Agent Inventory sync must complete at least once so Agent Change Tracker can list agents and their environment details.

   See [Agent Inventory documentation](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/blob/main/AGENT_INVENTORY.md).

2. **User security role** - The feature is available to users with the **CSK - Maker** or **CSK - Administrator** security role in the central environment.

3. **Source-environment access** - The signed-in maker must be able to read the agent and its Copilot Studio components in the source Dataverse environment. To add or remove tracking, the maker also needs **Read**, **Create**, **Write**, and **Delete** on **Agent Tracking Configuration**, and **Read** and **Delete** on **Agent Change Outbox**, in that source environment. These are separate from the flow connection account's permissions.

4. **App sharing** - The Copilot Agent Kit app must be shared with the maker who will use the feature.

5. **Cross-environment setup** - Each source environment must have Dataverse and Copilot Studio. To import the tracking solution, you must be a **System Administrator** or **System Customizer** in that source environment. The account used by the flow's Dataverse connection must be able to read and write the tracker tables in the central environment. See [Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment).

---

## 3. Getting Started

### 3.1 Run Agent Inventory Sync

Agent Change Tracker uses Agent Inventory as its source for the agents available in the **Track Agent** dialog.

1. Run the Agent Inventory sync with the source environments you want to track included in its scope.
2. Wait for the sync to complete.
3. Confirm that the agent appears in Agent Inventory.
4. Open the **Copilot Agent Kit** app in the central environment.
5. Select **Agent Change Tracker** under **Productivity**.

If an agent is missing from the selection list, confirm that its source environment is included in Agent Inventory sync, then run the sync again.

### 3.2 Add an Agent for Tracking

The current app lists only agents in the central environment. Once the cross-environment app update is available and installed, complete [Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment) before selecting an agent from another source environment.

1. Open **Agent Change Tracker**.
2. Select **Track Agent**.
3. In **Select agent for tracking**, type an agent name to search.
4. Select the agent, checking its environment to distinguish agents with the same name.
5. Select **Add**.

When the agent is added, Agent Change Tracker:

1. Creates a tracking configuration for the agent.
2. Reads the agent and its components from the source environment.
3. Captures the current configuration as the baseline.
4. Stores the baseline as the agent's tracked state.
5. Activates change tracking.

The baseline represents the agent at the moment tracking starts. It does not appear as a change in the timeline.

> On first use, if no agents are tracked, the feature may automatically add up to five frequently used agents from the current environment. An agent is eligible for this first-run setup when it has more than 50 conversation transcripts in the previous 30 days.

### 3.3 Continuous Change Tracking

After an agent is added for tracking, tracking continues automatically. Makers can continue updating the agent in Copilot Studio as usual. When any maker saves a supported change to that agent, the change is captured and becomes available in Agent Change Tracker.

To review the history, select the tracked agent in Agent Change Tracker. The timeline groups related changes by save and shows when the change was made, who made it, and what was added, updated, or removed. Expand a save or an individual change card to view more details, including before and after values or YAML when available.

The history refreshes automatically. Select **Refresh** if a recent saved change is not yet visible.

### 3.4 Set Up Agent Change Tracker in a Source Environment

Follow these steps for each environment whose agents you want to track.

> **Availability:** Cross-environment selection is upcoming. Complete verification only after installing a Copilot Agent Kit app update that supports selecting agents outside the central environment. Installing this solution alone does not remove the current app's environment filter.

The **central environment** is the one where the **Copilot Agent Kit** app is installed. A **source environment** is one where the agents are.

Before you start, check:

- The source environment has **Dataverse** and **Copilot Studio**.
- You're a **System Administrator** or **System Customizer** in the source environment.
- The person who owns the flow connection can read and write the tracker tables in the central environment.

Download `AgentChangeTrackerSolution_<version>.zip` from the assets in the [latest release](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/releases/latest).

#### Import and configure the solution

1. **Import the solution.** In [Power Apps](https://make.powerapps.com/), switch to the **source environment** and select **Solutions > Import solution**. Choose `AgentChangeTrackerSolution_<version>.zip`.
2. **Connection reference.** When the import asks for **Copilot Studio Kit - Dataverse**, select or create a Dataverse connection.
3. **Environment variable.** When the import asks for **Agent Change Tracker Base Environment URL**, enter the central environment's URL, for example `https://<org>.crm.dynamics.com`. Then select **Import**.

> **Important:** If **Agent Change Tracker Base Environment URL** is empty, history is written to the source environment instead of the central environment.

#### Turn on the flows

Open the imported solution, select **Cloud flows**, and turn on these flows, in any order:

- **Agent Change Tracker | Process Outbox**
- **Agent Change Tracker | Replay Recovery and Cleanup**

#### Configure security

Assign the **CSK - Maker** security role in the **central environment** to makers who track agents. The role gives them access to these tables:

- **Agent Tracking Configuration**
- **Agent Change History**

Separately, grant the signed-in maker the following permissions in each **source environment** where they add or remove tracking:

| Source table | Maker permissions |
|---|---|
| **Agent Tracking Configuration** | Read, Create, Write, Delete |
| **Agent Change Outbox** | Read, Delete |

The maker also needs read access to the agent and its Copilot Studio components. Central-environment role assignments and flow connection permissions do not grant the maker these source-environment permissions.

#### Verify tracking

These steps require the cross-environment app update described above.

1. In the **Copilot Agent Kit** app in the central environment, open **Agent Change Tracker** and select **Track Agent**.
2. Select an agent from the source environment and select **Add**.
3. In Copilot Studio, edit one of that agent's topics and save it.
4. Return to Agent Change Tracker and select the tracked agent. Within a minute or two, a new change-history row should appear. Select **Refresh** if needed.
5. If no row appears, check the **Agent Change Tracker | Process Outbox** flow's run history in the **source environment**, then review [Troubleshooting](#9-troubleshooting).

---

## 4. Properties That Are Not Tracked

Due to current feature limitations, Agent Change Tracker cannot track changes to the following properties:

### Authentication

- **Authentication - Require users to sign in**
- **Authentication - Redirect URL**
- **Authentication - Service provider**
- **Authentication - Federated credential issuer**
- **Authentication - Federated credential value**
- **Authentication - Client ID**
- **Authentication - Token exchange URL**
- **Authentication - Login URL**
- **Authentication - Scopes**

Agent Change Tracker records the supported high-level authentication mode, but it does not display the authentication properties listed above.

### Optimized Canvas

- **Optimized Canvas - On/Off**
- **Optimized Canvas - Activation Threshold**

### Application Insights and advanced telemetry

- **Connection string**
- **Where can I find my connection string?**
- **Advanced options**
- **Log sensitive properties**
- **Node execution events**
- **Include node-level details in transcripts**
- **Enable sentiment analysis**

### Channels

- **Channel display name suffix**

Changes that only affect one of these properties will not produce a corresponding change card in the Agent Change Tracker timeline.

---

## 5. Filters

The filter bar appears after selecting a tracked agent.

| Filter | Description |
|---|---|
| **User** | Shows saves made by one or more selected users; the default is **All users**. |
| **Change type** | Shows **Added**, **Updated**, or **Removed** changes; multiple change types can be selected. |
| **Date** | Limits history to **All time**, **Last 24 hours**, **Last 7 days**, **Last 30 days**, or **Last 90 days**. |
| **Component type** | Shows only selected categories that exist in the agent's history, such as Settings, Instructions, Topics, Tools, or Knowledge sources. |

Select **Clear filters** to restore all filters to their default values.

The **Search agents** box in the tracked-agents panel filters the tracked list by agent name or environment.

---

## 6. Change History

Change history is organized by save transaction. Changes made in the same save are displayed together in one expandable group.

Each save group includes:

- Save date and time
- The user who made the change
- Counts of added, updated, and removed items
- A sequential agent version such as `v1.0.0.1`
- One card for each supported change in the save

The feature uses `1.0.0.0` for the hidden baseline. The first recorded save is displayed as `1.0.0.1`, the next as `1.0.0.2`, and so on.

History is retained for **30 days**. Older change-history records expire automatically.

For long histories, the timeline initially displays 25 save groups. Additional groups appear automatically as the user scrolls or when **Show earlier changes** is selected.

---

## 7. Actions

| Action | Description |
|---|---|
| **Track Agent** | Opens the agent selection dialog and adds the selected current-environment agent to change tracking. Selecting agents from other inventoried source environments requires the upcoming cross-environment app update. |
| **Select tracked agent** | Opens the selected agent's change history. |
| **Search agents** | Filters the tracked-agent list by agent name or environment. |
| **Open agent in Copilot Studio** | Opens the selected agent in Copilot Studio in a new browser tab. |
| **Refresh** | Immediately requests the latest change history instead of waiting for automatic polling. |
| **View YAML** | Shows the supported component definition for detailed review. |
| **Remove tracking** | Permanently deletes the tracking configuration, change history, and related records for the agent. This action cannot be undone. |

Removing tracking does not delete the Copilot Studio agent. It only deletes the Agent Change Tracker records associated with that agent.

---

## 8. Current Limitations

- Cross-environment agent selection is upcoming and requires a separate app update. Source-solution installation alone does not enable it.
- Once the app update is installed, cross-environment tracking also requires the tracking solution, maker and flow connection permissions, central environment URL, and enabled flows in each source environment.
- Agents must be available in Agent Inventory before they can be selected for tracking.
- Tracking begins when the baseline is captured; changes made before the agent was added are not reconstructed.
- Change history is retained for 30 days.
- The properties listed in [Properties That Are Not Tracked](#4-properties-that-are-not-tracked) do not appear in the timeline.
- Some platform-generated or semantically unchanged updates are intentionally suppressed to reduce duplicate or noisy change cards.

---

## 9. Troubleshooting

### An agent does not appear in the Track Agent dialog

1. Confirm that Agent Inventory sync completed successfully.
2. Confirm that the agent appears in Agent Inventory.
3. Confirm that Agent Inventory sync includes the agent's source environment.
4. Refresh Agent Change Tracker.
5. If the agent is outside the central environment, confirm that the cross-environment app update is installed. The current app filters out those agents even when they appear in Agent Inventory.

### A recent save does not appear

1. Confirm that the agent was added for tracking before the change was made.
2. Allow a minute or two for processing and automatic refresh.
3. Select **Refresh**.
4. Clear any active filters.
5. Confirm that the changed property is not listed under [Properties That Are Not Tracked](#4-properties-that-are-not-tracked).
6. For cross-environment tracking, confirm that both tracking flows are on and check the **Agent Change Tracker | Process Outbox** flow's run history in the source environment.
7. Confirm that **Agent Change Tracker Base Environment URL** points to the central environment and that the flow connection account can read and write its tracker tables.

### Tracking cannot be activated

Confirm that the **source environment** contains the **Agent Tracking Configuration** and **Agent Change Outbox** tables. Check that the signed-in maker can read the agent and its components, has **Read**, **Create**, **Write**, and **Delete** on the source **Agent Tracking Configuration** table, and has **Read** and **Delete** on the source **Agent Change Outbox** table. Separately, confirm that makers have the **CSK - Maker** security role in the central environment and that the flow connection account can read and write its tracker tables. See [Set Up Agent Change Tracker in a Source Environment](#34-set-up-agent-change-tracker-in-a-source-environment).

### History is written to the source environment instead of the central environment

Check **Agent Change Tracker Base Environment URL** in the source environment. If it is empty, history is written locally. Set it to the central environment's Dataverse URL, then save another supported change and check the central app's timeline.

### The timeline shows no changes

The baseline itself is not displayed. Save a tracked change in Copilot Studio, return to Agent Change Tracker, and select **Refresh** if the change does not appear automatically.

### A tracked agent is marked Deleted

The underlying Copilot Studio agent no longer exists in its source environment. The retained history can still be reviewed until tracking is removed or the 30-day history retention period expires.
