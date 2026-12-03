# Conversation Analyzer v2

Conversation Analyzer allows makers to analyze the conversation transcripts of their Copilot Studio custom agents using custom prompts. The feature ships with two pre-canned prompts - **Sentiment Analysis** and **PII Analysis** - and supports custom prompts that can be created, saved, and reused. Using custom prompts to analyze conversations provides insights not available through traditional analytics.

Conversation Analyzer uses the agent data in the Agent Inventory, so it must be populated first before using Conversation Analyzer.

Version 2 provides four tabs: **Overview**, **Agents**, **Prompt insights**, and **Conversations**. The new **Conversations** tab lets you browse conversations in a selected environment, preview chats, and analyze selected conversations. The **Analysis results** dropdown lists agents that have been analyzed so you can open their results.

Conversation analysis uses Copilot Credits.

## Overview tab

The Overview tab provides a high-level dashboard of analysis activity across all agents. Key metrics displayed include:

- **Total Agents** - total count of agents from Agent Inventory.
- **Agents Analyzed** - number (and percentage) of agents that have been analyzed.
- **Conversations Analyzed** - total conversations processed.
- **PII Exposure** - number and percentage of analyzed conversations with PII exposure.

The dashboard also includes:

- **Analysis Coverage** - donut chart showing analyzed vs. not-analyzed agents.
- **Activity Trends** - time-series chart of conversations analyzed over the selected time period.
- **Insights** - highlights such as low analysis coverage, detected PII risks, and sentiment trends, with links to review agents.
- **Sentiment** - net sentiment score with positive/neutral/negative breakdown.
- **Credit Consumption** - credits consumed for analysis, broken down by Sentiment, PII, and Custom Prompt.
- **Agent Summary** - per-agent overview showing environment, coverage, number of conversations analyzed, sentiment, PII risk, last analyzed date, health status, and a row actions menu.

Use the **Time period** dropdown to change the reporting period. To start an agent-specific analysis, choose an agent from **Select agent**, then select **Analyze**.

![Conversation Analyzer v2 - Overview](media/conversation-analyzer/v2/overview-tab.png)

## Agents tab

The Agents tab lists agents from Agent Inventory with their analysis coverage and health information. Status filters show counts for **All**, **Critical**, **Needs attention**, **Healthy**, and **Not analyzed** agents.

The **All agents** list supports filtering by status, environment, and agent name search. A **Time period** dropdown controls the reporting period. Columns include:

- **Agent** - agent name, environment.
- **Coverage** - percentage of conversations analyzed.
- **# Analyzed** - number of conversations analyzed.
- **Sentiment** - sentiment outcome, such as Neutral or Mixed.
- **PII risk** - PII risk level, such as None or High.
- **Last Analyzed** - date of the most recent analysis.
- **Status** - agent health status, including Healthy, Needs attention, Critical, and Not analyzed.
- A row actions menu for each agent.

![Conversation Analyzer v2 - Agents](media/conversation-analyzer/v2/agents-tab.png)

## Prompt insights tab

The Prompt insights tab summarizes activity for both system and custom prompts over the selected time period. Key metrics include:

- **Total runs** - total analysis runs, with a comparison to the previous period.
- **Prompts in use** - number of prompts used out of all available prompts.
- **Most used** - most frequently used prompt, with its run count and share of runs.
- **Avg runs per prompt** - average runs per prompt in use.

The **Top 5 prompts by runs** chart ranks prompts by usage. **Latest insights** shows the most recent result per prompt, with **View results** links.

The **Prompt library** lists system and custom prompts with their latest insight, run count, last run date, and a **View details** action. Filter by **All**, **In use**, or **Never run**, or search prompts and insights.

Select **+ Create prompt** to create a custom prompt.

![Conversation Analyzer v2 - Prompt insights](media/conversation-analyzer/v2/prompt-insights-tab.png)

## Conversations tab

The Conversations tab lists conversations for the selected environment, across all agents or a specific agent. You can review transcripts before deciding which conversations to analyze.

Use the following controls to narrow the list:

- **Environment** - select the environment whose conversations you want to browse.
- **Agent** - show all agents or select a specific agent.
- **Time period** - select the conversation time range.
- **Analysis** - filter conversations by analysis status.
- **Search messages or ID** - find conversations by message text or conversation ID.
- **Hide greeting-only** - hide conversations that contain only greetings.

The table displays a message preview and conversation ID, agent, start time, duration, message count, and analysis status. Scroll to load more conversations.

![Conversation Analyzer v2 - Conversations](media/conversation-analyzer/v2/conversations-tab.png)

Select **View chat** on a row to open the **Conversation preview** side panel. It shows the conversation ID, message count, duration, and user and agent messages with timestamps. Close the panel to return to the list.

- Select **Debug** in the Conversation preview panel to debug the conversation using the **Agent Debugger**.

![Conversation Analyzer v2 - Conversation preview](media/conversation-analyzer/v2/conversations-tab-viewchat.png)

Select conversations using the row checkboxes or the **Quick select** menu. You can select up to **300 conversations** for an analysis. The selection count is shown above the table, and **Clear** removes the selection.

The **Analyze** button becomes available when conversations are selected and displays the selected count. To review existing results instead, open the **Analysis results** dropdown, which lists agents that have been analyzed, and select an agent.

### Perform new conversation analysis

1. Open the **Conversations** tab and select an **Environment**.
2. Use the filters and **View chat** to find and review conversations.
3. Select the conversations to analyze, then select **Analyze**.
4. In the **Analyze conversations** dialog, choose **Sentiment Analysis**, **PII Analysis**, or a saved custom prompt from the required **Prompt** dropdown.
5. Select **Start analysis** to process the selected conversations, or **Cancel** to return without starting.

![Conversation Analyzer v2 - Analyze selected conversations](media/conversation-analyzer/v2/conversations-tab-analyze.png)

## Managing prompts

To create or edit custom prompts, navigate to **Manage prompts** from Prompt insights or the new analysis screen.

The Manage prompts page supports searching by prompt name or content and displays all prompts in a table with columns:

- **Prompt name** - descriptive name for the prompt.
- **Type** - System (pre-canned) or Custom.
- **Runs** - number of times the prompt has been used.
- **Last run** - date of most recent execution.
- **Created on** - creation date.
- **Created by** - user who created the prompt.
- **Modified on** - last modification date.
- **Modified by** - user who last modified the prompt.
- **Actions** - Edit and Delete for Custom prompts, or View for System prompts. System prompts cannot be edited or deleted.

![Conversation Analyzer v2 - Manage prompts](media/conversation-analyzer/v2/manage-prompt.png)

To create a new prompt, select **+ Create prompt**, enter a descriptive name in **Prompt name**, and add your instructions in **Prompt**. To edit an existing custom prompt, select **Edit** on its row. The editor opens in a side panel. Select **Save** to keep your changes or **Cancel** to discard them.

The prompt text is the instruction sent to the LLM along with each conversation transcript during analysis.

![Conversation Analyzer v2 - Edit prompt](media/conversation-analyzer/v2/edit-prompt.png)

Once saved, the prompt becomes available in the prompt selection dropdown for future analyses.

## New analysis

To start a new analysis, select an agent from the Agents tab and click **"+ New Analysis"** from the results screen, or click **"Analyze"** from the Overview agent summary.

The new analysis screen shows:

1. A **Prompt** dropdown to select which prompt to use (Sentiment Analysis, PII Analysis, or any custom prompt).
2. A **Manage prompts** link to navigate to prompt management.
3. A **Start analysis** button to begin processing.
4. A **Cancel** button to abort.

Below, a **Select conversations** list displays available transcripts with Conversation ID, Message preview, Duration, and Created On date. Conversations can be individually selected or bulk-selected for analysis.

![Conversation Analyzer v2 - New Analysis](media/conversation-analyzer/v2/new-analysis.png)

When the analysis is started, it will take a moment to process. After processing is finished, results will be presented.

## Viewing analysis results

To view existing results, open the **Analysis results** dropdown on the Conversations tab and select an analyzed agent. The **Agent Analytics** screen lets you review analyzed conversations and start a **+ New Analysis**.

Summary cards at the top display:

- **Total conversations** - number of conversations analyzed.
- **Avg Duration** - average conversation duration.
- A prompt-specific metric, such as the number of conversations with negative sentiment.
- **Completed** - completion status and percentage.

Use the prompt dropdown to show **All prompts** or filter results to a specific prompt. The table lists analyzed conversations with columns:

- **Conversation** - message preview and conversation ID.
- **Start time** - when the conversation started.
- **Duration** - conversation length.
- **Messages** - message count.
- **Analysis** - prompt used and its outcome, such as Sentiment Analysis - Neutral.
- **Summary** - AI-generated summary of the conversation.
- **View result** - open the full analysis details.

Select **Export CSV** to download results. Select result rows to use the **Delete** action.

![Conversation Analyzer v2 - Analysis results](media/conversation-analyzer/v2/conversation-analysis-results.png)

## Conversation analysis details

Select **View result** from the results list to open a conversation's analysis details. The page identifies the conversation and the prompt used.

**Left panel - Summary:**
- An AI-generated summary and prompt-specific analysis details.
- For Sentiment Analysis, cards show overall sentiment, conversation duration, and messages analyzed.
- **Previous** and **Next** controls let you move between results.

**Right panel - Conversation preview:**
- The full conversation as it happened, showing bot and user messages with timestamps.
- Message count and duration displayed at the top.
- A close control to dismiss the preview panel.

The details vary depending on the prompt used. PII Analysis shows PII findings, Sentiment Analysis shows sentiment categorization, and custom prompts produce output based on their instructions.

![Conversation Analyzer v2 - Conversation result](media/conversation-analyzer/v2/conversation-result.png)

This feature is experimental and the team is looking forward to hearing feedback from users.
