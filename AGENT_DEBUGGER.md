# Agent Debugger

The **Agent Debugger** is a diagnostic tool in the **Copilot Agent Kit for Admins** app. Use it to find what goes wrong across all of an agent's conversations. Then open any recorded conversation to see every decision the agent made, step by step. For each step you can see timing, token usage, knowledge sources, arguments, and observations.

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
   - [How Agent Runtime Analysis fits in](#how-agent-runtime-analysis-fits-in)
3. [Prerequisites](#prerequisites)
   - [Kit access](#1-kit-access)
   - [Signed-in user permissions in the target environment](#2-signed-in-user-permissions-in-the-target-environment)
   - [Optional: custom "Agent Debugger" security role](#3-optional-custom-agent-debugger-security-role)
   - [Additional requirements for Agent Runtime Analysis](#4-additional-requirements-for-agent-runtime-analysis)
4. [Agent Runtime Analysis](#agent-runtime-analysis)
   - [Set up Agent Runtime Analysis](#set-up-agent-runtime-analysis)
   - [Analyze an agent](#analyze-an-agent)
   - [Read the results](#read-the-results)
   - [How the analysis works](#how-the-analysis-works)
   - [How findings are produced](#how-findings-are-produced)
   - [Data, access, and capacity](#data-access-and-capacity)
   - [Sources](#sources)
5. [Getting Started — Command Bar](#getting-started--command-bar)
   - [Agent](#agent)
   - [Conversation](#conversation)
   - [Session](#session)
   - [Advanced Filters](#advanced-filters)
   - [Upload Snapshot Mode](#upload-snapshot-mode)
   - [Deep Links](#deep-links)
6. [Analysis View](#analysis-view)
   - [Performance Timeline](#performance-timeline)
   - [Execution Flow](#execution-flow)
   - [Conversation & Activities](#conversation--activities)
   - [Agent Insights](#agent-insights)
   - [Recommendations](#recommendations)
   - [Raw JSON](#raw-json)
7. [Troubleshooting](#troubleshooting)
   - [Problems with Agent Runtime Analysis](#problems-with-agent-runtime-analysis)

---

## Overview

The Agent Debugger has two parts:

- **Agent Runtime Analysis**: Analyzes an agent's conversations in a date range, and shows failures, slow replies, and other common problems. This is the first screen. See [Agent Runtime Analysis](#agent-runtime-analysis).
- **Debug a conversation**: Shows one conversation step by step. The rest of this overview describes this part.

You can open a conversation from two data sources:

- **Conversation Transcript (Dataverse)**: When a conversation takes place in Copilot Studio, the platform records a detailed activity log as a Conversation Transcript in Dataverse. The Agent Debugger reads those records **directly from each environment, using the signed-in user's identity**. Any agent you can read that has transcript data shows up right away.
- **Copilot Studio Snapshot (ZIP)**: The Copilot Studio **test pane** has a **Download snapshot** button. It exports the current test conversation as a ZIP file that contains `dialog.json` and `botContent.yml`. Upload that ZIP to the Agent Debugger to get the full analysis view without a Dataverse connection. Snapshots are useful when you need to:
  - Debug conversations before an agent goes to production.
  - Reproduce issues offline.
  - Share a failing session with a colleague.

Both data sources lead to the same analysis interface.

**What it shows:**

| Area | What you learn |
|---|---|
| Performance timeline | How long each step took in each turn and session. Use it to spot slow steps, idle time, and latency bottlenecks. |
| Execution flow | Which topics, actions, knowledge searches, code steps, and connected agents ran, and in what order. Shown as a visual flow canvas for each turn. |
| Conversation & activities | The full chat exchange next to a step canvas for the selected turn. Includes step-level detail: thought, inputs, outputs, tokens, knowledge sources, and errors. |
| Agent insights | Summary metrics (sessions, turns, outcome, duration, start time, channel), agent configuration, recommendations, session runtime, time by step type, tools used, and user feedback. |
| Raw JSON | The full raw transcript activities as searchable, syntax-highlighted JSON. |

**Key capabilities:**

- **Multi-session conversations.** A conversation is split into sessions when the user goes idle and reconnects. You can focus the analysis on a single session.
- **Advanced filters.** Filter by time range, channel, session outcome, session type, locale, step types, errors, slow steps, and number of turns.
- **Multi-agent conversations.** Connected and child agents are detected automatically, and their transcripts are loaded.
- **Step arguments and observations.** See exactly what inputs went to every action, tool, or knowledge source, and what each one returned.
- **Knowledge sources.** See what was searched, what was returned, and what was cited.
- **AI reasoning.** See the orchestrator's thought process before each step.
- **Flow run links.** Jump from a flow step to the matching Power Automate run.
- **Test-pane conversations offline.** Upload a Copilot Studio snapshot ZIP.
- **Support tickets.** Copy or download any JSON to attach to a support ticket or bug report.

---

## Architecture

![Agent Debugger architecture](./media/agent-debugger/agent-debugger-architecture.png)

### How Agent Runtime Analysis fits in

The diagram above covers debugging one conversation. [Agent Runtime Analysis](#agent-runtime-analysis) works differently. A cloud flow analyzes the conversations on the server and saves the results, so you can leave the page while it runs. The next diagram shows the components involved. You don't need these details to use the feature. For an explanation, see [How the analysis works](#how-the-analysis-works).

```text
Copilot Agent Kit for Admins (code app)
  |
  +-- Agent Debugger
        |
        +-- Agent Runtime Analysis              ALL conversations of one agent
        |     |                                 in a date range (opens first)
        |     |
        |     |  Analyze / Analyze again
        |     v
        |   cat_agentdebuggeranalysis           one row per environment + agent
        |     |
        |     |  row is set to Running
        |     v
        |   Agent Debugger | Analyze agent      cloud flow, runs as the
        |     |                                 Dataverse connection's account
        |     |  reads conversationtranscript in the agent's environment
        |     v
        |   cat_AnalyzeConversations            custom API (plug-in)
        |     |
        |     v
        |   cat_agentdebuggerdigest             one row per conversation
        |     |
        |     v
        |   General | Issues | Conversations | Users |
        |   Sessions | Tools | Prompts | Topics
        |     |
        |     |  select a conversation ID
        |     v
        +-- Debug a conversation                ONE conversation, step by step
              |
              +-- reads transcripts live, as the signed-in user
              +-- or opens an uploaded snapshot or transcript file
```

---

## Prerequisites

> **Agent Inventory is no longer required.** Earlier versions of the Agent Debugger listed agents from the Agent Inventory and needed the **Is Transcript Available** flag to be set by an inventory sync. The Agent Debugger now discovers agents and transcripts directly from Dataverse, using the signed-in user's identity. What you see depends entirely on your own Dataverse permissions.

### 1. Kit access

To open Agent Debugger in the **Copilot Agent Kit for Admins** app, the user must have the **CAK - Administrator** or **System Administrator** security role in the environment where the kit is installed.

### 2. Signed-in user permissions in the target environment

The Agent Debugger uses the **signed-in user's** identity to list agents and open conversations in each environment. There's no shared service account or connection for this. Only [Agent Runtime Analysis](#4-additional-requirements-for-agent-runtime-analysis) uses a connection. The user must have **Read** access to the following tables in every environment that contains agents they want to debug:

| Table (display name) | Logical name | Used for |
|---|---|---|
| **Agent** (Bot) | `bot` | Listing agents, agent configuration, languages |
| **Agent component** (Bot Component) | `botcomponent` | Topic, tool, knowledge, and child-agent names and configuration |
| **ConversationTranscript** | `conversationtranscript` | Loading conversations and connected-agent transcripts |
| **Flow Run** *(optional)* | `flowrun` | **Open flow run** links on flow steps |

The **access level** (scope) of these privileges decides **which agents** you see:

| Role setup | What the user sees |
|---|---|
| **Bot Viewer** + **Bot Transcript Viewer** (out-of-the-box roles) | Agents the user **owns** and agents **shared with** the user, plus the conversation transcripts they have access to |
| Custom role with **Organization**-level **Read** on Agent, Agent component, and ConversationTranscript | **All agents** in that environment that have transcripts |

> Only agents that have **at least one conversation transcript** appear in the Agent picker.

### 3. Optional: custom "Agent Debugger" security role

The kit **doesn't ship** a custom security role. If a user needs to debug **all** agents in an environment, not just their own and the ones shared with them, an administrator can create a custom security role in the **target environment**. For example, name it **Agent Debugger** and give it **Organization**-level **Read** on the tables listed above:

![Custom Agent Debugger security role with Organization-level Read on Agent, Agent component and ConversationTranscript](./media/agent-debugger/agent-debugger-security-role.png)

To create the role:

1. Open the [Power Platform admin center](https://admin.powerplatform.microsoft.com/), then select **Manage** > **Environments** > *your target environment* > **Settings** > **Users + permissions** > **Security roles**.
2. Select **+ New role**, enter a name (for example, **Agent Debugger**), and pick a business unit.
3. Search for each table in the list above and set **Read** to **Organization**.
4. Save the role, and then assign it to the users who need to debug agents in that environment.

For more information, see [Create or edit a security role](https://learn.microsoft.com/power-platform/admin/create-edit-security-role).

> **Cross-environment access:** Agents are discovered from every environment the signed-in user can access. Permissions are evaluated **separately in each environment**. You need the read access described above in each environment where you want to debug agents.

### 4. Additional requirements for Agent Runtime Analysis

The requirements above are enough to debug a single conversation. To analyze all of an agent's conversations, you also need the following:

| Requirement | Details |
|---|---|
| **Kit version** | Agent Runtime Analysis is included in the [December 2026 release](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/releases/tag/CopilotAgentKit-December2026), solution `CopilotStudioAccelerator` version `20261221.2`. There's no separate solution or app to install. |
| **Role to start and view analyses** | **CAK - Administrator** or **System Administrator** in the kit environment. **CAK - Maker** has no privileges on the two tables that store the results. The user must also exist as a user in the kit environment. |
| **Read access to the agent** | The signed-in user needs the access in [section 2](#2-signed-in-user-permissions-in-the-target-environment) in the agent's environment. Agents that the user can't read aren't listed. |
| **Dataverse connection** | A connection for the **Copilot Studio Kit - Dataverse** connection reference (`cat_CopilotStudioAcceleratorDataverse`). Every analysis runs as **this connection's account**, not as the user who starts it. |
| **Access for the connection's account** | In each environment with agents to analyze: **Read** on `conversationtranscript`, at **Organization** level to cover all of an agent's conversations. In the kit environment: create, read, and write on `cat_agentdebuggeranalysis` and `cat_agentdebuggerdigest`. **CAK - Administrator** includes the kit environment privileges. |
| **Cloud flow** | **Agent Debugger \| Analyze agent** must be on. |
| **Data policy** | The kit environment's data policy must allow the Microsoft Dataverse connector. |
| **Transcripts** | [Saving conversation transcripts in Dataverse](https://learn.microsoft.com/microsoft-copilot-studio/admin-transcript-controls) must be allowed for the agent's environment. By default, transcripts are deleted after 30 days. To analyze a longer period, [change the retention period](https://learn.microsoft.com/microsoft-copilot-studio/analytics-transcripts-powerapps#change-the-default-retention-period). |
| **Licensing** | The kit's [licensing prerequisites](https://learn.microsoft.com/microsoft-copilot-studio/guidance/kit-prerequisites) apply. The flow uses Microsoft Dataverse, a [premium connector](https://learn.microsoft.com/power-platform/admin/power-automate-licensing/types), and people who open a code app need a [Power Apps Premium or equivalent license](https://learn.microsoft.com/power-apps/developer/code-apps/overview#license-end-users-with-power-apps-premium). The analysis runs no AI prompts, so it doesn't use AI Builder or Copilot credits. |
| **Capacity** | Results are saved in a Dataverse [elastic table](https://learn.microsoft.com/power-apps/maker/data-platform/create-edit-elastic-tables), which uses **log** capacity. |

Agent Runtime Analysis doesn't use environment variables, Application Insights, or Agent Inventory.

---

## Agent Runtime Analysis

Agent Runtime Analysis looks at **all** of an agent's recorded conversations in a date range. It shows where the agent fails, how often, how long users wait, and which tools, topics, and prompts are involved. From any finding, you can open the conversation in the debugger to see what happened step by step.

It's the first screen you see when you open Agent Debugger. The release notes call it the **Analyzer**. It isn't the same as **Conversation Analyzer**, which is a separate item in the app's menu.

**When to use it:**

- You want to know which problems affect the most conversations before you debug any one of them.
- You want to check failures and reply times after you change an agent.
- You have a complaint about an agent but no conversation ID.

To investigate a conversation that you've already identified, go straight to [Debug a conversation](#getting-started--command-bar).

**What it doesn't do:**

- It doesn't check whether answers are correct, and it gives no overall score.
- It doesn't use AI. See [How findings are produced](#how-findings-are-produced).
- It doesn't run on a schedule. A person starts each analysis.
- It only sees conversations that have a transcript in Dataverse.
- It doesn't analyze uploaded files. Snapshots and transcript files open in the single-conversation debugger.

> **Not the same as Model Assessment.** [Model Assessment](./MODEL_ASSESSMENT.md) is a separate feature that runs test sets against an agent to compare AI models. It has its own flows, tables, and AI prompts. Agent Runtime Analysis reads conversations that already took place. It doesn't use Model Assessment's flows, tables, or AI prompts.

### Set up Agent Runtime Analysis

Before you start, read [Data, access, and capacity](#data-access-and-capacity). Results from every environment are saved in the kit environment, and everyone with **CAK - Administrator** can read them there.

**Required steps**

An administrator of the kit environment does these steps once. For step 2, an administrator of each agent's environment might need to help. When new users or environments are added, repeat step 2, and share the app with the new users.

1. Install or upgrade the kit. Follow [Install Copilot Studio Kit](https://learn.microsoft.com/microsoft-copilot-studio/guidance/kit-install), and use `CopilotAgentKit_20261221.2_managed.zip` from the [December 2026 release](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/releases/tag/CopilotAgentKit-December2026) or a later version. You don't need any other file from the release.
2. Give access to the people and to the connection's account. The connection's account is the account of the Dataverse connection that you select in step 5.

   | Who | In the kit environment | In each environment with agents to analyze |
   |---|---|---|
   | Each person who runs or views analyses | **CAK - Administrator** role | The read access in [section 2](#2-signed-in-user-permissions-in-the-target-environment) |
   | The connection's account | **CAK - Administrator** role | **Organization**-level **Read** on `conversationtranscript` |

   If you analyze agents in the kit environment, the last column applies there too.
3. Share the **Copilot Agent Kit for Admins** app with the people from step 2. Pick the app with type **Code**. For the steps, see **App sharing** in the [Agent Insights Hub prerequisites](./AGENT_INSIGHTS_HUB.md#2-prerequisites).
4. In the app, go to **Administration** > **Agent Debugger**, and select **Setup** (the gear icon).
5. Under **Connection References**, open the list for **Copilot Studio Kit - Dataverse** and select a connection. If you don't have one:
   1. In the same list, select **New connection**. Power Apps opens in a new browser tab.
   2. Create the connection there, and then return to **Setup**.
   3. Select **Refresh**, and then select the new connection in the list.
6. Under **Cloud Flows**, turn on **Agent Debugger | Analyze agent**. The switch isn't available until a connection is selected.

![Setup screen with a connection selected for the Copilot Studio Kit - Dataverse connection reference and the Agent Debugger Analyze agent flow turned on](./media/agent-debugger/agent-debugger-analyzer-setup.png)

*Setup shows the only connection reference and the only flow that this feature uses. The account name is replaced in this image.*

> Other kit features also use the **Copilot Studio Kit - Dataverse** connection reference. If you change its connection, those features use the new account too.

**Optional step**

- To analyze more than the last 30 days, extend the transcript retention period in the agent's environment. Transcripts that are already deleted aren't included.

**Check the setup**

1. In **Setup**, the connection reference shows an account and the flow shows **On**.
2. On the **Agent Debugger** screen, agents appear under **Agents with conversations**.
3. Select **Analyze** for an agent with a few conversations. The dialog shows **About N conversations**, and no warning that analysis is off.
4. Start the analysis. When it finishes, the **Analysis** column shows a result, and the flow's run history shows a successful run.

### Analyze an agent

1. In the **Copilot Agent Kit for Admins** app, go to **Administration** > **Agent Debugger**.
2. Pick an environment from the list next to **Search agents**. In the list, the environment where the kit is installed is labeled **(current)**. To find an agent, type its name in **Search agents**.

   ![Agent Debugger start screen listing Zava agents with their last activity, analysis result, and the View analysis, Analyze, and Debug actions](./media/agent-debugger/agent-debugger-analyzer.png)

   *The list shows active agents that have at least one transcript from the last 90 days.*

3. Select **Analyze**. For an agent that already has results, select **View analysis**, and then **Analyze again**.
4. Check the **Start date** and **End date**. The default is the last 90 days. The end date can't be in the future.

   ![Analyze dialog for ZAVA Employee Onboarding Agent with start date, end date, and an estimate of 234 conversations](./media/agent-debugger/agent-debugger-analyze-dialog.png)

   *The dialog estimates how many conversations are in the date range before you start.*

5. Select **Analyze**. One run covers up to **10,000 conversations**. If there are more, the newest are analyzed first. When the analysis finishes, select **Analyze next 10,000** on the agent's page to add the next older conversations to the same results.

Results are shared. There's one set per agent, and a new analysis replaces it for everyone.

**Follow the progress**

While an analysis runs, the agent's page shows **Starting**, then **Finding conversations**, and then **N of M conversations analyzed** with a percentage. The analysis runs on the server, so you can leave the page. To stop it, select **Stop**. Only the person who started the analysis can stop it.

![Status card for a running analysis of Contoso IT Help Desk showing 0 of 150 conversations analyzed, 0%, a progress bar, and the Stop button](./media/agent-debugger/agent-debugger-analysis-running.png)

*Conversations are analyzed in batches, so the percentage moves in steps. A small analysis can go from 0% straight to the results.*

On the **Agent Debugger** screen, the **Analysis** column shows the status of each agent:

| Analysis column | Meaning |
|---|---|
| **Not analyzed** | No one has analyzed this agent yet. |
| **Analyzing… N%** | An analysis is running. |
| **Being analyzed** | Someone else is analyzing this agent. Wait until their analysis finishes. |
| **N failures** | N conversations had a tool, step, or agent failure. |
| **N issues** | No conversations failed, but the **Issues** tab lists N problems. |
| **No issues** | No problems were found. |
| **Analyzed** | The analysis finished, but it found no production conversations with 2 or more turns. This can also appear briefly while the counts load. |
| **Didn't finish** | The analysis failed or was interrupted. Select **Try again**. |
| **Expired** | The results are more than 30 days old and are no longer available. Select **Analyze again**. |

### Read the results

Select **View analysis** to open the agent's page with its results. Tabs without data are hidden. For example, **Users** is hidden when no one signed in.

![General tab for Zava Workplace Assistant showing 266 conversations, 18 with errors, 2 error types, a typical reply of 5.3 seconds, 92 knowledge searches, conversations over time, channels, and how far users go](./media/agent-debugger/agent-debugger-analysis-general.png)

*The General tab. The note under **Conversations** shows how many were left out, and why.*

| Tab | What it shows |
|---|---|
| **General** | Conversations, conversations with errors, error types, typical reply time (the median), and knowledge searches. Also **Conversations over time**, **Channels**, and **How far users go**, which is the share of conversations that reach each number of user messages. |
| **Issues** | Problems grouped by cause. See [Issues](#issues). |
| **Conversations** | Conversations that failed, waited for the user's consent, or were slow. To narrow the list, select **Failed**, **Consent wait**, or **Slow**, pick a channel, or search. **Signals** shows the problem, and how the session ended if that was recorded. |
| **Users** | Unique and new users, daily, weekly, and monthly active users, engagement, and retention. Only signed-in users are counted. Web chat and Direct Line users are anonymous. |
| **Sessions** | How sessions ended, and the last topic or step before a user left or was escalated. |
| **Tools** | Each tool, connected agent, and skill, with its calls, failures, and median time. Select a row to see the conversations that used it. |
| **Prompts** | The messages that users typed (not AI prompts). Shows each distinct message, how often it was sent, and any problems. You can export the list to Excel. |
| **Topics** | How many conversations reached each topic, messages that matched no topic (unrecognized), and messages that matched more than one topic (ambiguous). You can export both message lists to Excel. |

These conversations are left out of the results:

- **Test-pane conversations.** To include them, turn off **Production only**.
- **Greeting-only conversations**, where the user never sent a message. If there are any, a banner appears above the tabs. To include them, select **Show greeting-only** in the banner.
- **Conversations with fewer than 2 turns.** You can't include these. Each message from the user or the agent is one turn, so a question and its answer are 2 turns. This is different from the debugger's **At least 2 user turns** filter, which counts only the user's turns.

#### Issues

The **Issues** tab is the best place to start. Problems are split into **Errors**, **Latency**, **Knowledge**, and **Feedback**. A group only appears when it has entries. **Feedback** lists both liked and disliked replies. The number on the **Issues** tab counts only problems, so it leaves out liked replies and can be lower than the sum of the groups.

![Issues tab for Zava Workplace Assistant with an expanded connector error showing example conversations, the reported message, the cause, and the recommendation](./media/agent-debugger/agent-debugger-analysis-issues.png)

*An error that affects 7% of conversations. Conversation IDs are replaced in this image.*

| Part of an issue | Meaning |
|---|---|
| Labels next to the title | What failed (for example, **Action**), and the error code (for example, **ConnectorRequestFailure**). |
| Percentage | The share of conversations with this problem. |
| Occurrences and date | How many times it happened, and when it last happened. One conversation can have several occurrences. |
| **Examples, newest first** | Conversations with the problem. Select an ID to open it in the debugger. |
| **Reported** | The error message recorded in the transcript. This is the evidence for the issue. |
| **Cause** and **Recommendation** | General guidance for this type of problem. For slow replies and tools, the cause also shows the measured times. For feedback, the cause shows the user's comment, if there is one, and there's no recommendation. |

In this example, the **Reported** message is a 404 for the resource `manager`. The likely reason is that the user has no manager set, so the next step is to open an example and check how the agent should handle that case.

#### Conversations and tools

![Conversations tab listing failed and slow conversations with their start time, first message, channel, message count, reply time, signals, and conversation ID](./media/agent-debugger/agent-debugger-analysis-conversations.png)

*Select a conversation ID to open that conversation in the debugger. Conversation IDs are replaced in this image.*

![Tools tab listing three Office 365 Users actions, with all 28 calls to Get manager (V2) failing](./media/agent-debugger/agent-debugger-analysis-tools.png)

*The Tools tab shows whether a tool always fails or only sometimes.*

#### What the results don't tell you

- **No issues doesn't mean good answers.** The analysis finds errors, slow replies, searches that returned nothing, and user ratings. It can't tell whether a reply was right.
- **Causes are likely, not confirmed.** Read the **Reported** message and open an example before you change the agent.
- **"Slow" means 30 seconds or more.** This applies to a reply or a step. You can't change this limit.
- **The debugger uses a lower limit.** When you debug one conversation, its [recommendations](#recommendations) flag steps slower than 10 seconds. A conversation with no issues in Agent Runtime Analysis can still have recommendations in the debugger.
- **Missing data isn't zero.** Many channels don't record which topics ran, and anonymous channels don't record users.

### How the analysis works

The cloud flow **Agent Debugger | Analyze agent** does the work. It starts when the app sets an analysis row to **Running**.

```text
User selects Analyze
  |
  v
Is someone else analyzing this agent? --yes--> Message; nothing starts
  | no
  v
App saves the cat_agentdebuggeranalysis row
(status Running, new pending run ID, date range)
  |
  v
FLOW: Agent Debugger | Analyze agent
Trigger: When_an_analysis_starts
Status is Running AND a pending run ID is set? --no--> Flow doesn't run
  | yes
  v
+-- Try ----------------------------------------------------------+
|  List_conversations     transcripts for the agent in the range, |
|    |                    newest first                            |
|    v                                                            |
|  Record_total           saves how many conversations were found |
|    |                    (one run analyzes 10,000 at most)       |
|    v                                                            |
|  Each_batch             250 conversations each, 3 at a time     |
|    |  Read_conversations -> Analyze_conversations               |
|    |  A batch fails? --> Batch_missed; the others continue      |
|    v                                                            |
|  Retry_deferred         conversations that ran out of time get  |
|                         one more try, 50 each, 3 at a time      |
+-----------------------------------------------------------------+
  |                                      |
  | succeeded                            | failed or timed out
  v                                      v
Not_replaced                           Not_replaced_after_failure
Is this still the current run?         Is this still the current run?
  |            |                         |              |
  | yes        | no                      | yes          | no
  v            v                         v              v
Publish_run    Nothing is              Record_failure   Nothing is
status         published               status Failed,   saved
Succeeded                              with the step
                                       and the error
```

**1. Start.** The app checks that no one else is analyzing the agent, and then creates or updates the agent's row in `cat_agentdebuggeranalysis`.

**2. Read.** The flow lists the agent's transcripts in the date range from the **agent's** environment. A long conversation can have several transcript records, and these are combined.

**3. Analyze.** For each batch, the flow calls the custom API `cat_AnalyzeConversations`. It extracts the turns, steps, failures, timings, and outcome of each conversation, and saves them as one row in `cat_agentdebuggerdigest`. Each conversation gets one of these results:

| Result | Reason |
|---|---|
| Saved | The conversation was read, and its results were saved. |
| Couldn't be analyzed | The transcript has no name or content, isn't valid JSON, has no activities, or belongs to another agent. Or, the result was too large or couldn't be saved. |
| Deferred | The API call reached its 90-second limit before it read the conversation. The flow tries these conversations once more. |

**4. Publish.** The flow counts the results, saves the totals, and sets the status.

| Status in the table | Set when | In the **Analysis** column |
|---|---|---|
| **Running** | An analysis starts. | **Analyzing… N%** or **Being analyzed** |
| **Succeeded** | The flow published the results, even if some conversations or batches were missed. | **N failures**, **N issues**, **No issues**, or **Analyzed** |
| **Failed** | A step outside the batches failed, for example listing the transcripts. | **Didn't finish** |
| **Cancelled** | The person who started the analysis selected **Stop**. | The previous result, or **Not analyzed** |

If a row stays **Running** for 60 minutes without changes, the app shows **Didn't finish**, even though the status in the table is still **Running**.

**Good to know:**

- **Partial results are possible.** If a batch fails, the others are still published. The page then shows how many conversations weren't analyzed. Select **Analyze again** to include them.
- **There are no automatic retries** other than the second try for deferred conversations. Retries are turned off for the flow's batch reads and API calls.
- **Stop doesn't cancel the flow run.** The run can continue in Power Automate, but it no longer saves or publishes results.
- **Transcript content is hidden in the flow's run history**, because the inputs and outputs that contain it are secured.

### How findings are produced

Agent Runtime Analysis uses **no AI prompts and no AI model**. Fixed rules in the custom API and the app produce every finding.

```text
conversationtranscript records
  |
  v
cat_AnalyzeConversations                  FIXED RULES, SERVER
  |  extracts turns, steps, timings, failures, feedback, outcome
  |  gives each failure an error code
  v
cat_agentdebuggerdigest
  |
  v
Agent Debugger (app)                      FIXED RULES, BROWSER
  |
  +-- filters: production only, 2 or more turns, not greeting-only
  |
  +-- label for each conversation (first match wins)
  |     1. a tool, step, or agent failed     --> Failed
  |     2. waited for the user's consent     --> Consent wait
  |     3. a reply or step took 30 s or more --> Slow
  |     4. the user sent a message           --> No issues
  |     5. anything else                     --> Greeting only
  |
  +-- problems, grouped
        same tool + same error code          --> Errors
        reply or step of 30 s or more        --> Latency
        search that found nothing            --> Knowledge
        thumbs up or thumbs down             --> Feedback
              |
              v
        Cause and Recommendation
        Errors: looked up by error code, or general
                text when the code isn't in the list
        Latency, Knowledge: fixed text for each type
        Feedback: the user's comment, if any
```

- **Error codes** come from the transcript when it has one. Otherwise, the message is matched against HTTP status codes and keywords, such as timeout, consent, or throttled.
- **Hidden failures are counted.** If a tool finishes but its result reports an error, it counts as a failure.
- **Errors are sorted by how many conversations they affect**, not by a severity score.

> The kit's assessment prompts (**Explain Copilot Studio Assessment**, **Explain Copilot Agent Kit Assessment**, and **Recommend Model from Assessment Comparison**) belong to Model Assessment. See [AI Prompts](./MODEL_ASSESSMENT.md#6-ai-prompts).

### Data, access, and capacity

- **Where results are saved.** Always in the kit environment, even when the agent is in another environment. If you analyze agents across regions, check that this meets your data residency rules.
- **What is saved.** User prompts, rated replies, feedback comments, error messages, timings, and the user's Microsoft Entra object ID. Long texts can be shortened. The user's name isn't saved as a separate field, but it can appear in a message.
- **Who can see results.** In Dataverse, everyone with **CAK - Administrator** in the kit environment can read all saved results, for every analyzed agent in every environment. The app only lists agents that the user can read, but that doesn't stop someone from opening the saved results directly in Dataverse. Give this role only to people who are allowed to see conversations from all analyzed agents.
- **How long results are kept.** 30 days. This is separate from transcript retention, so results can outlive the transcripts. If a transcript is deleted, you can still see the finding but can't open the conversation.
- **Viewing can update saved rows.** When you open the list of agents or an agent's results, the app saves the failure and issue counts if they're missing or out of date.
- **Auditing** isn't turned on for the two tables that store the results.
- **Capacity.** Each analyzed conversation uses one elastic table row, with up to 1 million characters of results. Each analysis also uses Power Automate requests. To use less of both, choose a shorter date range.

### Sources

- **Release:** [Copilot Agent Kit December 2026](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/releases/tag/CopilotAgentKit-December2026). The flow, tables, custom API, connection reference, and roles in this section are from solution version `20261221.2`.
- **App source:** [`agent-analysis`](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/tree/CopilotAgentKit-December2026/code-apps/admin/src/features/agent-debugger/agent-analysis). The rules for outcomes are in [`analysis.ts`](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/blob/CopilotAgentKit-December2026/code-apps/admin/src/features/agent-debugger/agent-analysis/lib/analysis.ts). The issues, causes, and recommendations are in [`review.ts`](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/blob/CopilotAgentKit-December2026/code-apps/admin/src/features/agent-debugger/agent-analysis/lib/review.ts).
- **Microsoft Learn:** [kit prerequisites](https://learn.microsoft.com/microsoft-copilot-studio/guidance/kit-prerequisites), [kit installation](https://learn.microsoft.com/microsoft-copilot-studio/guidance/kit-install), [transcript controls](https://learn.microsoft.com/microsoft-copilot-studio/admin-transcript-controls), and [elastic tables](https://learn.microsoft.com/power-apps/maker/data-platform/create-edit-elastic-tables).

---

## Getting Started — Command Bar

To debug a single conversation, select **Debug a conversation** on the Agent Debugger screen, or **Debug** next to an agent. The command bar shows the pickers that identify what to analyze. Every other filter is in the **Advanced filters** drawer.

![Agent Debugger command bar](./media/agent-debugger/agent-debugger-command-bar.png)

The **Session** picker appears next to **Conversation** after analysis, when the conversation has more than one session. Applied filters appear below the command bar as removable chips.

### Agent

There's no separate Environment dropdown. The **Agent** picker lists agents **grouped by environment**, and picking an agent also selects its environment.

- Agents from the **current environment**, where the kit is installed, load first. That group is labeled **(current)**.
- To load agents from other environments you can access, scroll to the end of the list, select **Load agents from other environments**, or start typing. The debugger then discovers the other environments in the background.
- Type in the search box to filter by **agent name**, **environment name**, or **environment URL**.
- Only agents that are **active** and have **at least one conversation transcript** are listed.
- If an environment can't be read, for example because access is denied, it's skipped. Agents from the other environments still load.

Picking an agent resets the conversation and any analysis that's in progress.

### Conversation

- **Default:** Shows the **50 most recent** unique conversations for the selected agent, within the active time range. Each entry shows the conversation ID and start date.
- **Typing in the box:** Searches Dataverse for conversation IDs that contain your text, across all of the agent's transcripts within the active time range.
- Select the **✕** next to the field to clear the selected conversation.

After you pick a conversation, select **Analyze** to open the analysis view. This **Analyze** button opens one conversation. It doesn't start an Agent Runtime Analysis.

### Session

A single conversation can be saved as **several sessions**, for example when the user goes idle and later reconnects. The **Session** picker appears **only after analysis**, and only when the conversation has **more than one session**. The count badge shows how many sessions there are.

- **All sessions** (default): Analyzes the whole conversation. It shows the time span from the first session to the last.
- **Session N**: Focuses the analysis on one session. Each entry shows its start time, session type (for example, Engaged or Unengaged), outcome, and number of turns. If the user was idle before the session started, an **idle {duration}** badge is shown.

Changing the session updates the analysis in place. You don't need to select **Analyze** again.

### Advanced Filters

Select **Advanced filters** to open the filter drawer. Changes are only applied when you select **Apply**. **Reset** clears the drawer back to its defaults, and **Cancel** discards your changes. The button shows a badge with the number of active filters. Applied filters also appear as removable chips below the command bar, along with an option to clear all of them.

Applying filters clears the selected conversation, so you can choose again from the filtered list.

| Section | Options |
|---|---|
| **Time range** | All · Last 30 minutes · Last 1 hour · Last 4 hours · Last 24 hours · Last 7 days · Custom range… (**From** / **To** date and time) |
| **Channel** | All channels · Teams · Web Chat · Direct Line · Test Panel · Autonomous · Published Engine · Copilot Evaluation · M365 Copilot · SharePoint · Mobile · WhatsApp · Unknown |
| **Session outcome** | All outcomes · Resolved · Escalated · Abandoned · No outcome recorded |
| **Session type** | All session types · Engaged · Unengaged |
| **Locale** | All locales, plus the languages configured on the selected agent |
| **Step types** | Only list conversations that contain **all** the selected step types (for example, Topic, Knowledge, Tool, Flow, Connector Action, MCP server, Code, Connected agent) |
| **Conversations** | **At least 2 user turns** · **Error conversations** (contains at least one error) · **Has slow steps (>=10s)** |

For a custom range, you need at least a **From** or **To** date, and **From** must be earlier than **To**.

> **Performance note:** **Time range** is applied on the server. All other filters need the debugger to read and parse transcript content in the browser. To keep that fast, a content scan is limited to about **1,000 transcript records** or **25 seconds**, whichever comes first. If the limit is reached, a **Results are incomplete** warning is shown. Narrow the time range to make sure you see every match.

### Upload Snapshot Mode

Select **Upload snapshot** in the header to analyze a conversation without Dataverse access. Instead of picking a live conversation, you upload a snapshot ZIP file that you downloaded from **Copilot Studio's test pane**. You can also upload a conversation transcript as a `.json` file, or paste the transcript JSON with **Ctrl+V**. Select **Use transcript** to switch back.

**How to get a snapshot from Copilot Studio:**

1. Open your agent in **Copilot Studio** and go to the **Test** pane.
2. Run a conversation in the test pane, or review an existing one.
3. Select **Download snapshot** on the test pane toolbar.
4. Copilot Studio downloads a `.zip` file that contains:
   - `dialog.json`: All Bot Framework activities for the conversation. **Required.**
   - `botContent.yml`: The agent's component and flow definitions, used to show friendly step names. Optional. If it's missing, raw schema names are shown.

**When to use:**

- Debugging a conversation that happened in the **test pane** before the agent was published.
- Analyzing a conversation from an environment you can't access.
- Reproducing issues offline, or sharing a failing session with a colleague without giving them Dataverse access.

**How to upload:**

1. On the **Agent Debugger** screen, select **Debug a conversation**, and then select **Upload snapshot** in the header.
2. Drag the `.zip` or `.json` file onto the drop zone, or select it to browse for the file.
3. The debugger checks the file and opens the full analysis view. From a ZIP, it extracts `dialog.json` and `botContent.yml`.

You don't need to pick an agent, a conversation, or a session. Snapshot analysis doesn't include flow run links or connected-agent transcript loading, because both need live Dataverse data.

### Deep Links

Agent Debugger can be opened with a conversation already loaded by passing these query parameters: `conversationId`, `environmentUrl`, and `agentId` (the `botid`). If a parameter is missing, or no agent you can access matches the link, a message explains what went wrong. You can then pick the agent and conversation yourself. Without any of these parameters, Agent Debugger opens on the Agent Runtime Analysis screen.

---

## Analysis View

The analysis view shows one conversation step by step. It opens after you select **Analyze** in the command bar, or upload a snapshot. It's different from **View analysis** on the Agent Debugger screen, which opens the [results of Agent Runtime Analysis](#read-the-results). The analysis view has four tabs: **Performance timeline**, **Execution flow**, **Conversation & activities**, and **Agent insights**.

### Performance Timeline

A **waterfall chart** of step execution times, grouped by conversation turn.

- **Expand all** and **Collapse all** open or close every turn at once. Each turn can also be expanded on its own.
- A **Slowest step** callout shows the slowest step in the conversation, with a **Go to slowest step** button.
- Each turn row shows the user's message, the turn duration, and a count of failed steps. The row's **Execution flow** and **Conversation** buttons take you to that turn in the other tabs.
- Step bars are scaled to the turn's total duration, and the **Failed** and **Slowest** steps are labeled. Connected-agent rows can be expanded to show their child steps. **Idle time** is shown for each turn.
- For multi-session conversations, turns are grouped into **Session N** bands that show the date, outcome, number of turns, and duration. A separator between sessions shows how long the user was idle before reconnecting. Select **Focus** on a band to show only that session, and **Show all sessions** to go back.

### Execution Flow

A read-only **flow canvas** that shows the order in which steps ran, turn by turn.

- Summary statistics: **Steps**, **Agent handoffs** (when there are any), and **Failed** (when there are any). A legend maps colors to step types.
- Each turn header shows the user's message, the turn duration, and an error badge if something failed. **Raw JSON** opens that turn's activities. **Inspect** opens that turn on the **Conversation & activities** tab.
- Connected-agent nodes are expanded to show the child steps they ran.

### Conversation & Activities

This tab has three panes:

1. **Conversation preview**: The full exchange as the user saw it. It includes adaptive cards, attachments, suggested actions, sources, and feedback (likes and dislikes, comments, and ratings). "Turn N" markers show how long each turn took. Select a **user message** to inspect that turn.
2. **Step canvas**: The steps that ran in the selected turn. The first step is selected automatically. Select any step to see its details.
3. **Step details**: Details for the selected step:
   - **Overview**: Type, State (Completed, Running, Failed, Blocked, Cancelled), Duration, Triggered, Finished, and Task dialog ID.
   - **Thought**: The orchestrator's reasoning before it invoked the step.
   - **Inputs / Outputs**: Arguments and observations, shown as expandable JSON with **Copy** and **Expand** actions.
   - **Token Usage**: Prompt, completion, and total tokens.
   - **Knowledge**: Referenced sources, search results, verified results, completion and answer state, and content moderation.
   - **Code**: The Python source and its result.
   - **Intent recognition**: Intent type, score, and normalized utterance.
   - **Error**: Error code, sub code, source, and message. For Responsible AI blocks, the block reason.
   - **Flow run links**: For flow steps, **Open flow run** goes straight to the matching Power Automate run. If several runs match, all of them are listed. **Open flow history** is available too. This needs read access to the `flowrun` table.
   - **Connected agent**: Select **Fetch child transcript**, or **Retry child transcript** if loading failed.

**Step types** include Topic, Knowledge, Tool, Connected agent, Child agent, Custom Prompt, Flow, Connector Action, Skill, MCP server, MCP tool, Code, Deep reasoning, Generative answers, Intent Recognition, Condition branch, Variable assignment, and Error.

### Agent Insights

- **Header**: The agent name, model, orchestration mode, language, and **Open in Copilot Studio**, which opens the agent in the Copilot Studio portal.
- **Metric tiles**:

  | Tile | Description |
  |---|---|
  | **Sessions** | Number of conversation sessions in the selected scope |
  | **Turns** | Total number of message turns |
  | **Outcome** | Final outcome recorded for the conversation (for example, Resolved, Escalated, Abandoned) |
  | **Duration** | Time from the start of the conversation to its recorded end |
  | **Start time** | When the conversation started |
  | **Channel** | Channel the conversation came through |
  | **Failed** | Number of failed steps |
  | **Authentication / Semantic Search / Memory** | Agent settings, shown when available |

- **Recommendations**: See [Recommendations](#recommendations).
- **Sessions & runtime**: One row per session, showing type, implied success, number of turns, and start and end times (UTC). The rows follow the **Session** picker.
- **Time by step type**: Total time and share of time for each step type.
- **Tools & actions used**: How many times each tool ran, and how long it took.
- **User feedback**: Thumbs up and thumbs down with comments, shown next to the user message and the agent's response. Only shown when the conversation has feedback.

### Recommendations

The debugger finds issues in the conversation automatically and shows them as cards on the **Agent insights** tab. Each card has a severity, a category, a description, a **Suggested fix**, and a **Go to turn N** link.

| Severity | Examples |
|---|---|
| **High** | Failed step, tool, or connector error · Content filtered by Responsible AI · No response from the agent after a turn · Conversation escalated · Conversation abandoned · Fallback topic triggered · Connected agent returned an error · Negative user feedback |
| **Medium** | Step slower than 10 seconds · Connected agent slower than 10 seconds · Conversation longer than 5 minutes (or 10 minutes) · Low intent confidence (< 70%) · Knowledge searched but nothing cited · More than 4,000 tokens in one turn · Conversation needed several sessions · More than 8 turns without resolution |
| **Low** | More than 10,000 tokens across the whole conversation · Child agent transcript not loaded |

When no issues are found, the panel shows **No issues detected in this conversation.**

### Raw JSON

- **Raw JSON** in the Conversation preview header opens the full transcript. You can search it (**Search JSON…**), copy it, or **Download** it.
- **Raw JSON** on a turn in Execution flow opens only that turn's activities. You can download it as `execution-flow-turn-N.json`.
- Each inline JSON block has **Copy** and **Expand** actions. **Expand** opens the block in a larger dialog that you can search.

---

## Troubleshooting

### Agent does not appear in the Agent picker

**Cause:** The signed-in user can't read the agent or its transcripts, the environment hasn't been loaded yet, or the agent has no conversation transcripts.

**Resolution:**
1. If the agent is in another environment, select **Load agents from other environments**, or type the agent or environment name. By default, only the current environment is loaded.
2. Make sure the agent has at least one conversation transcript. Agents without transcripts, and inactive agents, aren't listed.
3. Check that the signed-in user has **Read** access to the `bot`, `botcomponent`, and `conversationtranscript` tables in that environment. See [Signed-in user permissions](#2-signed-in-user-permissions-in-the-target-environment).
4. With **Bot Viewer** + **Bot Transcript Viewer**, you only see agents you own or that are shared with you. To see every agent in the environment, ask an administrator for a role with **Organization**-level read on those tables. See the [custom "Agent Debugger" role](#3-optional-custom-agent-debugger-security-role).
5. Make sure you're a user in the target environment. Environments you can't access aren't discovered.

> Agent Inventory sync and the **Is Transcript Available** flag no longer affect which agents are listed.

### "Access denied. Your account cannot read agents or transcripts in this environment."

**Cause:** The signed-in user doesn't have read privileges on the `bot` or `conversationtranscript` tables in that environment.

**Resolution:** Assign **Bot Viewer** + **Bot Transcript Viewer**, or a custom role with read access, in the target environment. Agents from other environments still load, so only the environment that denied access is affected.

### Conversation ID not found in the list

**Cause:** The list only shows the **50 most recent** conversations within the active time range. The conversation might also be excluded by an advanced filter, or its transcript might not have been written yet.

**Resolution:**
1. Type part of the conversation ID in the **Conversation** field. This searches all of the agent's transcripts within the active time range.
2. Widen the **Time range** in **Advanced filters**, or set it to **All**.
3. Remove any advanced filter chips that might be excluding the conversation.
4. If the conversation just ended, wait 35–40 minutes for the transcript to be written to Dataverse, and then try again.

### "Results are incomplete" or "Couldn't scan conversations for the applied filters"

**Cause:** The content filters (channel, outcome, session type, locale, step types, errors, slow steps, turns) scan transcript content, and the scan stops at a record limit or time limit.

**Resolution:** Narrow the **Time range** so fewer transcripts need to be scanned, and then apply the filters again.

### Session picker is not visible

**Cause:** The Session picker only appears after you select **Analyze**, and only when the conversation has **more than one session**.

**Resolution:** This is expected for single-session conversations. The whole conversation is already being analyzed.

### "Analyze" loads but shows no steps

**Cause:** The transcript has only message activities, with no diagnostic trace events. This can happen with some custom channels or older schema versions.

**Resolution:**
1. Select **Raw JSON** in the Conversation preview to check that activities are present.
2. Look for `type: "trace"` or `type: "event"` entries. If there aren't any, the channel doesn't emit trace data.

### "Access denied" or blank page on load

**Cause:** The user doesn't have the required role in the kit environment.

**Resolution:** In the **kit environment**, the user needs the **CAK - Administrator** or **System Administrator** role to open Agent Debugger.

### Transcripts appear incomplete (missing early messages)

**Cause:** Long conversations are split across several Dataverse records. If some of those records were deleted by a retention policy, the merged transcript has gaps.

**Resolution:**
1. By default, Dataverse deletes conversation transcripts older than 30 days. To change the retention period, update the bulk delete job in **Power Apps → Settings → Advanced settings → Data Management → Bulk Record Deletion**.
2. If retention isn't the cause, check that all of the conversation's transcript records exist in the `conversationtranscript` table.

### Steps show raw schema names instead of readable topic names

**Cause:** The `botcomponent` lookup failed, or the component was deleted.

**Resolution:**
1. Check that the signed-in user has read access to the `botcomponent` table in the target environment.
2. If the component was deleted from Copilot Studio, the debugger shows the raw schema name instead (for example, `cr123_mytopic`). This is expected.

### "Agent configuration could not be loaded"

**Cause:** The signed-in user can't read the `bot` or `botcomponent` tables in the target environment, or the agent was deleted after the conversation was recorded.

**Resolution:**
1. Check the user's read access to the `bot` and `botcomponent` tables.
2. If the agent was deleted, the transcript and step panels still work. Only the agent configuration details aren't available.

### Flow run link is unavailable or shows "Access denied"

**Cause:** Flow run links need read access to the `flowrun` table and a flow ID that can be resolved. They aren't available for snapshots.

**Resolution:**
1. Give the user read access to the **Flow Run** table in the target environment.
2. If several runs match, pick the right one from the list, or select **Open flow history**.

### Recommendations show no issues but the conversation failed

**Cause:** Recommendations come from patterns in the transcript's trace events. If the transcript has no trace data, or the failure happened outside the conversation, no recommendation is generated.

**Resolution:**
1. Open **Raw JSON** and look for raw error payloads.
2. In **Execution flow** and **Performance timeline**, look for steps marked as failed.

### Problems with Agent Runtime Analysis

Start with these diagnostics:

- **The message on the agent's page.** It shows why an analysis failed, or up to five reasons why conversations weren't analyzed.
- **The flow's run history.** In **Setup**, select the open icon next to **Agent Debugger | Analyze agent** to see its runs in Power Automate. Messages about a failed analysis include the name of the flow run.
- **The saved rows.** In the kit environment, open the `cat_agentdebuggeranalysis` table and check `cat_runstatuscode` and `cat_runmessage`. For a single conversation, check `cat_errormessage` in `cat_agentdebuggerdigest`.

In the table, causes that start with **Possibly** are suggestions to check. The other causes are known, based on how the app, flow, and custom API work.

| Symptom | Cause | What to check | Resolution |
|---|---|---|---|
| Setup shows **Not installed** | The flow or connection reference isn't in the environment. | The version of the `CopilotStudioAccelerator` solution. | Install or upgrade the kit. |
| The flow can't be turned on | No connection is selected. **Possibly:** A data policy blocks the Dataverse connector, or your account can't change the flow. | **Connection References** in **Setup**, the data policy, and your role. | Select a connection first. Otherwise, ask an administrator to update the policy or turn on the flow. |
| "Analysis is off" in the **Analyze** dialog | The flow is off. | **Cloud Flows** in **Setup**. | Select **Open Setup** and turn on the flow. |
| **Analyze** isn't available in the dialog | There are no conversations in the range, the dates aren't valid, the flow is off, or someone else is analyzing the agent. | The message in the dialog. | Change the dates, turn on the flow, or wait for the other analysis to finish. |
| "You aren't a user in the app's environment." | Your account isn't a Dataverse user in the kit environment. | The environment's users in the Power Platform admin center. | Ask an administrator to add you and assign **CAK - Administrator**. |
| "You don't have access to…" for an environment | You can't read agents or transcripts there. | Your roles in that environment. | See [Signed-in user permissions](#2-signed-in-user-permissions-in-the-target-environment). |
| An agent isn't listed | It's inactive, or has no transcripts from the last 90 days that you can read. **Possibly:** Saving transcripts is turned off. | The agent's records in `conversationtranscript`, and the environment's transcript setting. | Allow transcripts, and then have a new conversation. Transcripts take some time to be written. |
| The analysis fails, and the message names `List_conversations` | The flow couldn't list the transcripts. **Possibly:** The connection's account has no access to the agent's environment. | The error for `List_conversations` in the flow run. | Give the account read access to `conversationtranscript`, and then select **Try again**. |
| Fewer conversations are analyzed than the dialog estimated | The estimate counts transcript records that **you** can read. The flow reads as the connection's account, and combines records from the same conversation. | The read level of the connection's account. | If the account can't read all transcripts, give it **Organization**-level read. Otherwise, no action is needed. |
| **Didn't finish** | The flow recorded a failure, or the row didn't change for 60 minutes. **Possibly:** The flow was turned off, or its connection expired. | The message on the page, the flow's status, and its run history. | Fix the cause, and then select **Try again**. |
| "N conversations weren't analyzed because a batch failed" | One or more batches failed, and the rest were published. | `Read_conversations` and `Analyze_conversations` in the flow run. | Select **Analyze again**. |
| "Not analyzed in time" | The conversation didn't fit in the time limit on either try. | How many conversations have this message. | Select **Analyze again**. If it happens again, try a shorter date range. |
| "N conversations couldn't be analyzed" | The transcripts are empty, incomplete, or not valid, or their results couldn't be saved. | The reasons in the message. | Fix any save error, and then select **Analyze again**. Transcripts that aren't valid stay out of the results. |
| "No conversations with 2 or more turns" | Only short or test-pane conversations were found. | The **Production only** switch. | If test-pane conversations were found, select **Include test-pane sessions**. Otherwise, choose a longer date range. |
| The **Users** tab is missing, or shows "No signed-in users" | No conversation recorded a Microsoft Entra user. | The **Channels** card on the **General** tab. | This is expected for web chat and Direct Line. |
| "These results have expired" | Results are kept for 30 days. | The date of the analysis. | Select **Analyze again**. |
