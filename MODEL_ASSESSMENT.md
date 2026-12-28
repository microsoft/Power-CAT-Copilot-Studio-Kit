# Model Assessment (Preview)

## Table of Contents

- [1. Overview](#1-overview)
  - [Key capabilities](#key-capabilities)
  - [Key terms](#key-terms)
- [2. Prerequisites](#2-prerequisites)
- [3. Setup Instructions](#3-setup-instructions)
  - [3.1 Option A: Use the Setup screen](#31-option-a-use-the-setup-screen)
  - [3.2 Option B: Set up the connection references manually](#32-option-b-set-up-the-connection-references-manually)
  - [3.3 Option B: Turn on the flows manually](#33-option-b-turn-on-the-flows-manually)
  - [3.4 Make an agent eligible](#34-make-an-agent-eligible)
  - [3.5 Setup checklist](#35-setup-checklist)
- [4. Using Model Assessment: Step by Step](#4-using-model-assessment-step-by-step)
  - [4.1 Open Model Assessment](#41-open-model-assessment)
  - [4.2 Find an agent](#42-find-an-agent)
  - [4.3 Open the agent drawer](#43-open-the-agent-drawer)
  - [4.4 Choose Copilot Studio evaluations or Kit tests](#44-choose-copilot-studio-evaluations-or-kit-tests)
  - [4.5 Capture a baseline](#45-capture-a-baseline)
  - [4.6 Change the model and assess it](#46-change-the-model-and-assess-it)
  - [4.7 Follow the progress](#47-follow-the-progress)
  - [4.8 Read the model history](#48-read-the-model-history)
  - [4.9 Compare model runs](#49-compare-model-runs)
  - [4.10 Read the AI summaries](#410-read-the-ai-summaries)
  - [4.11 Read the model recommendation](#411-read-the-model-recommendation)
  - [4.12 Review test results](#412-review-test-results)
  - [4.13 Export to PDF](#413-export-to-pdf)
  - [4.14 Open an agent from a link](#414-open-an-agent-from-a-link)
- [Architecture](#architecture)
- [5. How It Works](#5-how-it-works)
  - [5.1 End-to-end flow](#51-end-to-end-flow)
  - [5.2 What the app does when you select Run](#52-what-the-app-does-when-you-select-run)
  - [5.3 Flow 1: Run Copilot Studio Evaluations](#53-flow-1-run-copilot-studio-evaluations)
  - [5.4 Flow 2: Run Copilot Agent Kit Tests](#54-flow-2-run-copilot-agent-kit-tests)
  - [5.5 Baseline, No Change and model history](#55-baseline-no-change-and-model-history)
  - [5.6 Regression status](#56-regression-status)
  - [5.7 Copilot Credits](#57-copilot-credits)
- [6. AI Prompts](#6-ai-prompts)
  - [6.1 Explain Copilot Studio Assessment](#61-explain-copilot-studio-assessment)
  - [6.2 Explain Copilot Agent Kit Assessment](#62-explain-copilot-agent-kit-assessment)
  - [6.3 Recommend Model from Assessment Comparison](#63-recommend-model-from-assessment-comparison)
- [7. Data Model](#7-data-model)
- [8. Status Reference](#8-status-reference)
- [9. Troubleshooting](#9-troubleshooting)
  - [9.1 Setup and access](#91-setup-and-access)
  - [9.2 Starting and following a run](#92-starting-and-following-a-run)
  - [9.3 Copilot Studio evaluation results](#93-copilot-studio-evaluation-results)
  - [9.4 Copilot Agent Kit tests](#94-copilot-agent-kit-tests)
  - [9.5 Changing the model](#95-changing-the-model)
  - [9.6 Compare, recommendation and export](#96-compare-recommendation-and-export)
  - [9.7 Where to look for details](#97-where-to-look-for-details)
- [10. Related Microsoft Guidance](#10-related-microsoft-guidance)

---

## 1. Overview

**Model Assessment** helps makers check how a Copilot Studio agent behaves on a different AI model *before* they keep that model. It runs the same tests against the agent on its previous model and on its new model. It then shows what improved, what regressed and what still fails, and recommends which model to keep.

Use it when:

- Microsoft announces that a model your agent uses will be retired (see [Model retirement alerts](./MODEL_RETIREMENT_ALERTS.md)).
- A new model is available and you want evidence before you switch.
- You want to know whether a cheaper model gives the same quality.

An agent can be assessed with either of two test engines. **Their results are never compared with each other**, because they score different things:

| Test engine | What runs | Agent must be published? |
|---|---|---|
| **Copilot Studio evaluations** | Every active Copilot Studio agent evaluation test set with `MODELCHECK` in its name or description | No. Evaluations use the saved agent. |
| **Copilot Agent Kit tests** | One Kit test set, run through a pipeline-enabled Agent Configuration | Yes. Kit tests run against the **published** agent. |

### Key capabilities

- **Automatic agent discovery.** Agents with a `MODELCHECK` evaluation test set or a pipeline-enabled Kit Agent Configuration are listed automatically, in the Copilot Agent Kit environment or in any other environment you can access.
- **Baseline capture.** The first run records how the agent performs on its current model.
- **Model change detection.** The flow reads the agent's model from Copilot Studio and compares it with the last assessed model.
- **In-app model switch.** You can pick the new model from the app. For Kit tests, the app also publishes the agent.
- **Regression scoring.** Each run gets a regression status of Healthy, Warning or Critical, plus per-check changes (Improved, Regressed, Unchanged).
- **AI analysis.** An AI prompt writes a plain-language summary of each run.
- **Compare model runs.** View up to three runs side by side, with test-by-test results and Copilot Credits, and export them to PDF.
- **Model recommendation.** When two runs of the same kind are selected, the app decides a verdict and confidence level in code, and an AI prompt explains it.

### Key terms

| Term | Meaning |
|---|---|
| **Assessment** (or run) | One request to test an agent on its current model. Stored as a row in the **Evaluation Run** table. |
| **Baseline** | The first assessment of an agent, or the earlier run a new run is compared with. |
| **Check** | One thing that gets a result. For Copilot Studio evaluations, one test method (metric) of one test case. For Kit tests, one test. |
| **Scored check** | A check with a **Pass** or **Fail** result. Error, Excluded and pending results aren't scored. |
| **Regressed** | A check that passed on the baseline and fails now. |
| **Microsoft Copilot harness** | The newer agent runtime. Only harness agents report Copilot Credits, and harness agents can't use Kit tests. Other agents are called *standard* (classic) agents. |

---

## 2. Prerequisites

| # | Prerequisite | Details |
|---|---|---|
| 1 | **Copilot Agent Kit installed** | The Copilot Agent Kit, including the **Model Assessment** solution (two cloud flows, three AI prompts and four Dataverse tables), is installed in the Kit environment. See [Installation instructions](./INSTALLATION_INSTRUCTIONS.md). |
| 2 | **Connection references set** | `cat_CopilotStudioAcceleratorDataverse` (*Copilot Studio Kit - Dataverse*, Microsoft Dataverse) is used by both flows. `cat_CopilotStudioKitAutomatedTests` (*Copilot Agent Kit - Automated Tests*, Microsoft Copilot Studio) is used to run Copilot Studio evaluations. |
| 3 | **Both flows turned on** | **Model Assessment \| Run Copilot Studio Evaluations** and **Model Assessment \| Run Copilot Agent Kit Tests**. |
| 4 | **Security role** | Model Assessment is a Makers feature, so users with either **CSK - Maker** or **CSK - Administrator** can use it. Both roles grant the required permissions on tracked agents and Create on assessment runs. The Model Assessment solution doesn't add roles of its own. |
| 5 | **App sharing** | The Copilot Agent Kit code app must be shared with makers. See the [app sharing steps in the Agent Insights Hub guide](https://github.com/microsoft/Power-CAT-Copilot-Studio-Kit/blob/main/AGENT_INSIGHTS_HUB.md#2-prerequisites). |
| 6 | **Tests for each agent** | At least one of: an **active** Copilot Studio evaluation test set with `MODELCHECK` in its name, or an **Agent Configuration** with **Pipeline Enabled** on and a Kit **test set**. See [3.4](#34-make-an-agent-eligible). |
| 7 | **Access to the agents** | The user of the Copilot Studio connection must have access to every agent you want to assess. To assess agents in other environments, you also need access to those environments. |
| 8 | **Capacity for AI prompts and evaluations** | An assessment spends Copilot Credits: the agent answers each test question, Copilot Studio scores the answers, and an AI prompt summarizes the results. The model recommendation uses Copilot Credits first and falls back to AI Builder capacity. See [AI Builder licensing and Copilot Credits](https://learn.microsoft.com/ai-builder/message-management). |
| 9 | **Kit tests only: a published, standard agent** | Kit tests run against the published agent, and Kit test automation supports standard agents only. Kit test automation must already work for the agent (you can run the test set from the Kit). |
| 10 | **Optional: preview models** | To pick preview or experimental models in the app, a Power Platform admin must turn on **Preview and experimental AI models** for the environment. |

All Model Assessment data (tracked agents, runs, results and model history) is stored in the Copilot Agent Kit environment, even when the agent lives in another environment.

---

## 3. Setup Instructions

> [!TIP]
> Choose **one** of the setup methods below. Both configure the same connection references and cloud flows in the Copilot Agent Kit environment. Option A is the fastest.

### 3.1 Option A: Use the Setup screen

1. Open Model Assessment (see [4.1](#41-open-model-assessment)) and select the **Setup** (gear) icon in the header.
2. Under **Connection References**, select a connection for each reference:
   - **Copilot Studio Kit - Dataverse** (`cat_CopilotStudioAcceleratorDataverse`): a Microsoft Dataverse connection.
   - **Copilot Agent Kit - Automated Tests** (`cat_CopilotStudioKitAutomatedTests`): a Microsoft Copilot Studio connection. The connection's user must have access to the agents you want to assess.

   If you need to create a connection, select **New connection**. Power Apps opens in a new browser tab. After you create the connection, return to **Setup**, select **Refresh**, and select the new connection.

   If a reference shows **Already set up**, it uses a connection that you don't own. You can leave it as it is.

3. Under **Cloud Flows**, turn on **Model Assessment | Run Copilot Agent Kit Tests** and **Model Assessment | Run Copilot Studio Evaluations**, or select **Turn on all**. A flow's switch stays disabled until its connections are set, and **Turn on all** skips flows whose connections aren't set.
4. Confirm that both flows show **On**. Use the link next to a flow name to open it in Power Automate, for example to check its run history.
5. Continue to [3.4 Make an agent eligible](#34-make-an-agent-eligible).

![Model Assessment Setup screen with both connection references set and both cloud flows turned on](media/model-assessment/04-setup.png)

### 3.2 Option B: Set up the connection references manually

1. Go to [make.powerapps.com](https://make.powerapps.com) and select the Copilot Agent Kit environment.
2. Open **Solutions** › **Copilot Agent Kit** › **Connection references**.
3. Make sure **Copilot Studio Kit - Dataverse** (`cat_CopilotStudioAcceleratorDataverse`) has a Microsoft Dataverse connection.
4. Make sure **Copilot Agent Kit - Automated Tests** (`cat_CopilotStudioKitAutomatedTests`) has a Microsoft Copilot Studio connection. The connection's user must have access to the agents you want to assess.

> [!IMPORTANT]
> Exactly one connection reference named `cat_CopilotStudioKitAutomatedTests` must exist, and it must have a connection. Otherwise, evaluation runs end as **Failed** with error category **Connector** and the message *"The Copilot Studio connection used by the assessment flow is missing or not set up…"*.

### 3.3 Option B: Turn on the flows manually

Complete [3.2](#32-option-b-set-up-the-connection-references-manually) first.

1. Open **Solutions** › **Model Assessment** › **Cloud flows**.
2. Turn on **Model Assessment | Run Copilot Agent Kit Tests** and **Model Assessment | Run Copilot Studio Evaluations**.

If a flow is off when you select **Run**, the app shows a message such as *"The Model Assessment | Run Copilot Studio Evaluations flow is turned off, so the assessment can't start."* and no run is created.

### 3.4 Make an agent eligible

An agent appears in Model Assessment as soon as it meets **either** condition below. Eligible agents are added to the **Tracked Agent** table automatically when the page loads.

**Option A: Copilot Studio evaluations**

1. In Copilot Studio, open the agent › **Evaluation**.
2. Create a test set and include **`MODELCHECK`** in its **name**, for example `MODELCHECK - HR policies`.
3. Add test cases and test methods (for example General quality, Compare meaning, Keyword match, Custom labels or Capability use). Give every test case what its test methods need, such as an expected response or keywords. See [Create a test set](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-create).
4. Keep the test set **active**.

> [!NOTE]
> For the agent to be **listed**, at least one test set must have `MODELCHECK` in its **name**. When an assessment **runs**, it runs every active test set that has `MODELCHECK` in its name **or description** (case doesn't matter).

**Option B: Copilot Agent Kit tests**

1. In the Copilot Agent Kit, create an **Agent Configuration** (Test Automation) for the agent and turn on **Pipeline Enabled**. If the agent is in another environment, set the Agent Configuration's environment (or Dataverse URL) to that environment.
2. Create a Kit **test set** with tests for the agent.
3. Publish the agent in Copilot Studio.

> [!NOTE]
> Kit test automation supports standard agents only. Agents that run on the Microsoft Copilot harness can be assessed only with Copilot Studio evaluations.

### 3.5 Setup checklist

```text
 [ ] Copilot Agent Kit and the Model Assessment solution are installed
 [ ] cat_CopilotStudioAcceleratorDataverse   -> Microsoft Dataverse connection
 [ ] cat_CopilotStudioKitAutomatedTests      -> Microsoft Copilot Studio connection
 [ ] Model Assessment | Run Copilot Studio Evaluations  -> On
 [ ] Model Assessment | Run Copilot Agent Kit Tests    -> On
 [ ] Users have CSK - Maker or CSK - Administrator, and the app is shared with them
 [ ] Each agent has an active MODELCHECK test set (evaluations)
     or a Pipeline Enabled Agent Configuration + Kit test set + published agent (Kit)
 [ ] Copilot Credits / AI Builder capacity is available in the environment
```

---

## 4. Using Model Assessment: Step by Step

The screenshots in this section use the sample **Zava** agents.

### 4.1 Open Model Assessment

1. Open **Copilot Agent Kit**.
2. Select **Advanced Testing**, then **Model assessment** in the quick actions.

![Advanced Testing page with the Model assessment quick action highlighted](media/model-assessment/01-advanced-testing-entry.png)

### 4.2 Find an agent

The **Agents** grid lists every eligible agent in the selected environment:

| Column | What it shows |
|---|---|
| **Agent Name** | The agent's name and icon. Select it to open the agent drawer. |
| **Previous model** | The model before the last model change. |
| **Current model** | The agent's model. If it changed since the last assessment, it shows **Changed · not yet assessed**, **Changed · assessment running** or **Changed · assessed with errors**. |
| **Regression** | The regression status of the latest run: **Healthy**, **Warning**, **Critical** or **Not Assessed**. |
| **Last run** | The latest run's status, for example **Completed**, **Never run** or **No evaluations**. Hover over it to see why a run failed. |
| **Latest results** | A bar with the pass, fail, error and excluded counts from the latest completed run. |

![Model Assessment agents grid showing four Zava agents with their models, regression status and latest results](media/model-assessment/02-model-assessment-agents.png)

The header shows a **PREVIEW** badge and a **Uses Copilot Credits** badge, plus the **Setup** (gear) and **Help** (?) buttons.

Use the toolbar to narrow the list:

- **Status filter**: **All statuses**, **Needs attention** (Critical or Warning, or an agent the connection can't access), **Critical**, **Warning** or **Healthy**.

  ![Status filter open with All statuses, Needs attention, Critical, Warning and Healthy](media/model-assessment/02b-status-filter.png)

- **Environment picker**: list agents from another environment that you have access to. The Copilot Agent Kit environment, marked **(Current)**, is selected by default. Assessment data for every environment is stored in the Copilot Agent Kit environment.

  ![Environment picker listing the current environment and other environments](media/model-assessment/02c-environment-picker.png)

- **Search**: filter by agent name or schema name.
- **Refresh agents** (circular arrow): reload the list, for example after you add a `MODELCHECK` test set.
- **Items per page**: the grid shows 10 agents per page by default (5, 10, 25, 50 or 100).

The first time you open the page in a browser, once agents are listed, a four-step tour explains the page. Select **Skip Tour** to close it. You can replay it any time from **Help** › **Take the tour**. **Help** › **Documentation** opens this page.

| | |
|---|---|
| ![Tour step 1: Choose an agent to assess](media/model-assessment/tour-0.png) | ![Tour step 2: Capture a baseline, then change the model](media/model-assessment/tour-1.png) |
| ![Tour step 3: Read the outcome](media/model-assessment/tour-2.png) | ![Tour step 4: Need guidance?](media/model-assessment/tour-3.png) |

![Help menu with Take the tour and Documentation](media/model-assessment/03-help-menu.png)

### 4.3 Open the agent drawer

Select an agent's name to open its drawer. The drawer shows:

- The agent name, with **Open agent in Copilot Studio** (the external-link icon), and the environment.
- The test engine switch, if the agent has both kinds of tests (see [4.4](#44-choose-copilot-studio-evaluations-or-kit-tests)).
- **Want to try a different model?** with the **Model** picker (after a baseline exists).
- **Model history**: the baseline and every model change.
- **Run** and **Cancel**. **Cancel** here only closes the drawer.

![Agent drawer for Zava Workplace Assistant with the test engine switch, the model picker and the model history](media/model-assessment/05-agent-drawer.png)

### 4.4 Choose Copilot Studio evaluations or Kit tests

If an agent has both kinds of tests, the drawer shows *"This agent has both Copilot Agent Kit tests and Copilot Studio evaluations. Choose which one to run."* Use the **Kit evaluation | Copilot Studio evaluation** switch. The choice is saved to the tracked agent, and you can't change it while an assessment is running.

When **Kit evaluation** is selected, two more pickers appear:

- **Agent configuration**: the pipeline-enabled Agent Configurations for this agent.
- **Test set**: all active Kit test sets. Pick one that was written for this agent.

If there's only one configuration or test set, it's selected for you. Both are required before you can select **Run**.

The Kit section can also show:

| Message | What to do |
|---|---|
| *"This agent has not been published. Kit tests run against the published agent."* | Publish the agent in Copilot Studio. |
| *"To run Kit tests, create an Agent Configuration (Test Automation) for this agent in Copilot Agent Kit and turn on Pipeline Enabled."* | Follow [3.4 Option B](#34-make-an-agent-eligible), then select **Refresh**. |
| *"Create a test set in Copilot Agent Kit."* | Create an active Kit test set. |
| *"This agent uses the Copilot harness. Kit test automation supports standard agents only."* | Use Copilot Studio evaluations. |

### 4.5 Capture a baseline

1. Open the agent's drawer. If there's no baseline yet, it shows *"No baseline captured yet. Select Run to capture one."*
2. Select **Run**. The progress panel shows these steps:

   | Copilot Studio evaluations | Copilot Agent Kit tests |
   |---|---|
   | Initializing | Initializing |
   | Running evaluations (discovering MODELCHECK test sets and running test cases) | Running Kit tests (sending each test utterance to the published agent; shows *x of y tests*) |
   | Scoring results | Scoring results (comparing with the previous Kit run) |
   | Generating AI analysis | Generating AI analysis |

3. You can close the drawer while it runs. The assessment keeps running in the background, and the grid shows its status.
4. To stop it, select **Cancel**. In **Cancel this assessment?**, select **Cancel assessment** to stop it (it won't be scored), or **Run in background** to close the panel and let it continue.

Only one assessment can run per agent at a time. If someone else is already assessing the agent, Model Assessment doesn't start a new one; it shows the progress of the assessment that's running instead.

### 4.6 Change the model and assess it

After the baseline, the drawer asks **Want to try a different model?**

1. Pick a model in the **Model** picker. The app saves it to the agent.
   - For **Copilot Studio evaluations**, the model is saved to the agent's draft. Evaluations use it without publishing.
   - For **Kit tests**, the app also **publishes** the agent, because Kit tests run against the published version. It waits up to five minutes for the publish to finish. If publishing isn't confirmed, select **Retry publishing** before you run the assessment.
   - Preview models appear only if the environment allows them. Otherwise the picker shows *"Preview and experimental models are turned off for this environment."*
2. If the model you want isn't listed, select **Model not found? Open and update this agent** and change the model in Copilot Studio. When you come back, the drawer shows **New model detected**.
3. Select **Run**. **Run** waits until the model is saved (and, for Kit tests, published). If the model hasn't changed, the app tells you: *"Model unchanged since the last run. Update the model, then select Run."*

### 4.7 Follow the progress

The app reads the run every 4 seconds (every 10 seconds once it has been running for a while; Kit progress every 15 seconds). It also watches for runs that don't start or take too long:

| Situation | What you see | What to do |
|---|---|---|
| The flow didn't pick up the request within **2 minutes** | *"Request wasn't picked up"* or, for Kit tests, *"Kit tests weren't picked up"* | Make sure the flow is on, then select **Start again**. Turning the flow on doesn't start a request that's already waiting. |
| The run is still going after **6 minutes** (not picked up), **60 minutes** (evaluations) or **45 minutes** (Kit tests) | *"The evaluation is taking longer than expected. It may still be running in the background."* | Select **Refresh status**. If it's still running, check the flow's run history. |
| The run finished | The result, the regression status, the counts, credits (if reported) and any notice | Read the result, then use **Model history** to compare. |

If the latest run **Completed With Errors**, the drawer explains which test sets couldn't run. Fix them and select **Run** again.

### 4.8 Read the model history

**Model history** lists the **Baseline** and each model change (*previous model → new model*), newest first, with:

- **{n} credits** when Copilot Credits were reported (Microsoft Copilot harness agents only);
- a **With errors** tag when the run completed with errors.

Long histories show the latest 10 entries; select **Show more** to see the rest.

![Model history for Zava Interview Agent with model changes and the Baseline entry](media/model-assessment/12-model-history-baseline.png)

> [!NOTE]
> Every finished run is added to the model history. For Copilot Studio evaluations, the agent's **tracked** model is updated only when every test set ran, so after a fix, selecting **Run** assesses the new model again instead of reporting **No Change**. For Kit tests, the tracked model is updated when the Kit tests start.

### 4.9 Compare model runs

Select a **Model history** entry that has results to open **Compare model runs**. It opens with that run and the run it was compared with.

The **Summary** tab shows a card per run with the model, date, run status, regression status, results (pass, fail, error, excluded, regressed, improved) and, for harness agents, estimated Copilot Credits (*{a} to answer · {b} to score*). Below the cards, the **AI summary** section starts with the **Model recommendation**, followed by each run's AI summary.

![Compare model runs for Zava Workplace Assistant: run cards and the Model recommendation with No clear winner and Medium confidence](media/model-assessment/07-compare-summary.png)

Use the run picker to change which runs are compared. You can select up to three completed runs; they're shown oldest to newest.

![Run picker in the Compare dialog with two runs selected](media/model-assessment/09-compare-run-picker.png)

If the earlier model was assessed with the other test engine, the dialog explains that the runs can't be compared and picks the latest run of the same kind instead:

![Notice when the previous model was assessed with Copilot Agent Kit tests](media/model-assessment/14-compare-kind-mismatch.png)

### 4.10 Read the AI summaries

Scroll down in the **Summary** tab to read each run's AI summary. It is written by the *Explain* prompt for that engine (see [6.1](#61-explain-copilot-studio-assessment) and [6.2](#62-explain-copilot-agent-kit-assessment)), and has these sections:

| Section | Content |
|---|---|
| **Overall** | A rating (Healthy, Warning or Critical) and one-sentence verdict |
| **Works well** | Behavior that passed |
| **Latency** | Kit tests only: slow responses, if any |
| **Needs attention** | Failures and errors, in business language |
| **What changed** | Differences from the baseline (not shown for a baseline run) |
| **Instruction focus** | What to change in the agent's instructions |
| **Evidence limits** | What the results can't tell you, for example few test cases |

![Per-run AI summaries with Overall, Works well, Needs attention and What changed](media/model-assessment/08-compare-ai-summaries.png)

### 4.11 Read the model recommendation

The **Model recommendation** card appears when exactly two runs of the same kind are selected. It shows a verdict, a confidence level, a headline, a stats line, reasons, trade-offs and points to **Keep in mind**. See [6.3](#63-recommend-model-from-assessment-comparison) for how it's decided.

| Verdict | Meaning |
|---|---|
| **Recommended** | One model is clearly better on the shared checks, or equal in quality and cheaper. The recommended model's name is shown next to the badge. |
| **No clear winner** | The quality difference is too small to recommend either model. The screenshot in [4.9](#49-compare-model-runs) is an example. |
| **Neither recommended** | Both models scored below 75% on the shared checks. |
| **Not enough data** | Fewer than three shared checks, or too many errors. |

**Neither recommended.** Both models passed 72.2% of the shared checks. The card also notes a credits trade-off:

![Neither recommended verdict for Zava Kit Test Automation](media/model-assessment/13-recommendation-neither.png)

**Kit tests vs Kit tests.** Two Kit runs with only three shared checks: neither model is recommended, confidence is Low, and the card notes that Copilot Credits weren't reported for these tests:

![Kit comparison with low confidence](media/model-assessment/15-compare-kit.png)

> [!TIP]
> The recommendation is guidance, not a guarantee. Check the reasons and the test results before you change models.

### 4.12 Review test results

The **Test runs** tab lists each test case, its metric and its result in every selected run, grouped by test set. Select a test set heading to collapse it. **Not run** means the check didn't exist in that run, for example because the test case was added later. When credits are reported, each test case shows its Copilot Credits and each test set shows a **Subtotal**.

Use the filters to show **All** results, **Needs attention** (failed or error results, regressions first), or the checks whose result **Changed**, **Regressed** or **Improved** between the selected runs. Filters appear only when they have matches.

![Test runs tab grouped by the MODELCHECK - General quality test set with All, Needs attention, Changed and Improved filters](media/model-assessment/10-compare-test-runs.png)

**Needs attention** explains each finding, for example *Regressed: Pass → Fail* or *Still failing: Fail → Fail*:

![Needs attention filter showing a regression and a persistent failure](media/model-assessment/11-compare-needs-attention.png)

For Kit runs, the tab lists each Kit test with its result per run. Multi-turn tests can be expanded to show each turn:

![Kit test runs tab](media/model-assessment/16-compare-kit-test-runs.png)

### 4.13 Export to PDF

Select **Export to PDF** to download the comparison as `ModelAssessment_<agent>_<YYYY-MM-DD>.pdf`. The report includes the run overview, the model recommendation (if it has loaded), each run's AI summary and the test results by test set. Exporting never calls the AI prompt again.

### 4.14 Open an agent from a link

You can link straight to an agent's drawer with `…/advanced-testing/model-assessment?agentId=<agent ID>&environmentId=<environment ID>`. [Model retirement alerts](./MODEL_RETIREMENT_ALERTS.md) use this link to hand off replacement testing to Model Assessment.

---

## Architecture

Model Assessment runs within **Copilot Agent Kit**. The app manages model selection and comparison, Dataverse stores tracking and assessment data, and two cloud flows orchestrate Copilot Studio evaluations or Kit tests. AI prompts explain the assessment results and the app-computed model recommendation.

![Model Assessment architecture showing Copilot Agent Kit, assessment flows, AI Builder prompts and Dataverse tables](media/model-assessment/model-assessment-architecture.png)

> **Implementation clarifications:** The image is a conceptual overview.
>
> - Assessment processing is triggered by creating a row in `cat_evaluationrun`, not by updating the agent's model metadata.
> - Publishing is required only for Kit tests. Copilot Studio evaluations use the saved agent.

---

## 5. How It Works

### 5.1 End-to-end flow

Selecting **Run** creates one row in `cat_evaluationrun` with status **Requested**. Flow 1 always starts; Flow 2 takes over when Kit tests are selected. The app polls the row and shows progress.

```mermaid
%%{init: {"sequence": {"actorMargin": 20, "width": 130}}}%%
sequenceDiagram
    autonumber
    actor Maker
    participant App as Copilot Agent<br/>Kit app
    participant DV as Dataverse
    participant F1 as Flow 1:<br/>Run Copilot Studio<br/>Evaluations
    participant MCS as Copilot Studio<br/>connector
    participant F2 as Flow 2:<br/>Run Copilot Agent<br/>Kit Tests
    participant Kit as Kit action
    participant AI as AI prompts

    Maker->>App: Select Run
    App->>DV: Create<br/>cat_evaluationrun<br/>(Requested)
    DV--)F1: Trigger:<br/>run created
    F1->>DV: Reclaim a stale lock,<br/>take the agent lock<br/>(45 min),<br/>status Detecting
    F1->>DV: Read the model,<br/>pick the baseline run
    alt Same model and usable baseline
        F1->>DV: No Change,<br/>release lock
        DV--)F2: Trigger: No Change (acts only in Kit mode)
        F2->>DV: Kit status Skipped
    else New model or no baseline
        F1->>DV: Status<br/>Evaluation Running
        alt Kit tests selected
            DV--)F2: Trigger: Evaluation Running
            F1->>DV: Record model history<br/>and tracked model
            F2->>DV: Create Kit test run, Kit Running, extend lock 45 min
            F2->>Kit: cat_RunAgent<br/>TestsAutomated
            loop Every 1 min (40 min deadline, 15 min enrichment grace)
                F2->>DV: Read Kit test results
            end
            F2->>F2: Compare with the<br/>previous Kit run
            F2->>AI: Explain Copilot Agent<br/>Kit Assessment
            F2->>DV: Regression, AI text, finalize, release lock
        else Copilot Studio evaluations
            loop Each active MODELCHECK test set
                F1->>MCS: Run test set,<br/>poll every 20 s<br/>(max 30 min)
                F1->>DV: Write<br/>cat_evaluationresult<br/>rows
            end
            F1->>AI: Explain Copilot Studio Assessment
            F1->>DV: Regression,<br/>model history,<br/>finalize, release lock
        end
    end
    loop Meanwhile, every 4 s (slows to 10 s)
        App->>DV: Read run status
    end
    App-->>Maker: Result,<br/>AI analysis,<br/>model history
```

The **Compare** dialog runs in the app only. It builds the comparison, decides the verdict and confidence in code, and then calls the AI prompt **Recommend Model from Assessment Comparison** for the wording (see [6.3](#63-recommend-model-from-assessment-comparison)).

### 5.2 What the app does when you select Run

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800, "nodeSpacing": 30}}}%%
flowchart TD
    A(["Select an agent in the grid"]) --> B["Agent drawer opens<br/>(reads the live model)"]
    B --> C{"Both engines<br/>available?"}
    C -->|yes| C1["Choose Kit evaluation or<br/>Copilot Studio evaluation<br/>Kit needs an Agent<br/>configuration and a Test set"]
    C -->|no| D
    C1 --> D{"Baseline exists?"}
    D -->|no| D1["#quot;No baseline captured yet.#quot;"]
    D -->|yes| E{"Live model changed?"}
    E -->|yes| E1["#quot;New model detected#quot;"]
    E -->|no| F["Pick a model and save it<br/>to the agent (draft)"]
    F --> F1{"Kit mode?"}
    F1 -->|yes| F2["Publish the agent, check every 5 s<br/>for up to 5 min, on<br/>failure: Retry publishing"]
    D1 --> RUN
    E1 --> RUN
    F1 -->|no| RUN
    F2 --> RUN
    RUN(["Select Run"]) --> G{"Live model unchanged<br/>since the last assessment?"}
    G -->|yes| G1["#quot;Model unchanged since the last run…#quot;<br/>(blocked)"]
    G -->|no| H{"Needed flow<br/>turned off?"}
    H -->|yes| H1["#quot;Assessment flow is turned off#quot;<br/>(no run created)"]
    H -->|no| I{"Active run for<br/>this agent?"}
    I -->|no| J["Create cat_evaluationrun<br/>Requested · Analysis Pending ·<br/>Not Assessed"]
    I -->|never picked up| I2["Cancel it and continue"]
    I -->|picked up| I1["Join it and show its progress"]
    I2 --> J
    J --> K["Poll every 4 s<br/>(10 s once long-running)"]
    I1 --> K
    K --> L{"Run finished?"}
    L -->|not yet| K
    L -->|"still Requested<br/>after 2 min"| L1["#quot;Request wasn't picked up#quot;<br/>Start again"]
    L -->|"Kit: no activity<br/>after 2 min"| L2["#quot;Kit tests weren't picked up#quot;"]
    L -->|"running too long"| L3["#quot;Taking longer than expected#quot;<br/>after 6 min if never picked up,<br/>60 min for evaluations, 45 min for Kit<br/>Refresh status"]
    L3 --> K
    L -->|yes| M["Result, badges, counts,<br/>credits and notices<br/>Model history updated → Compare"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A,RUN app
    class D1,E1,J,K data
    class F2 flow
    class G1,H1,L1,L2 stop
    class L3 warn
    class M ok
    class I1,I2 grey
```

- **Final status** is one of: Completed, Completed With Errors, No Change, No Evaluations Configured, Metadata Unavailable, Failed, Timed Out, Cancelled or Stale.
- **Cancel at any time.** Select **Cancel** and, in **Cancel this assessment?**, choose **Cancel assessment** (status Cancelled, analysis Skipped, lock released) or **Run in background** (the panel closes and the run continues).

### 5.3 Flow 1: Run Copilot Studio Evaluations

**Model Assessment | Run Copilot Studio Evaluations** starts when a run is created. It owns the per-agent lock, model detection, the baseline decision and, for Copilot Studio evaluations, the whole run. For Kit tests it records the model change and hands over to Flow 2.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800, "nodeSpacing": 25}}}%%
flowchart TD
    T(["Run row created"]) --> A{"Another run holds<br/>this agent's lock,<br/>and it ended or expired?"}
    A -->|yes| A1["That run → Stale<br/>#quot;Lock auto-reclaimed:<br/>prior run was stale…#quot;"]
    A -->|no| B["Take the lock: status Detecting<br/>lock expires in 45 min"]
    A1 --> B
    B --> C{"Model found?<br/>harness: agent settings model<br/>standard: model setting"}
    B -->|fails| B1["This run → Failed (Data)<br/>#quot;Run did not complete, lock released…#quot;"]
    C -->|no| C1["Metadata Unavailable (Data)<br/>#quot;Model metadata could not be resolved…#quot;"]
    C -->|yes| D{"Same model AND a usable<br/>baseline without<br/>test-set errors?"}
    D -->|no| E{"Cancelled?"}
    D -->|yes| D1["No Change · analysis Skipped ·<br/>lock released<br/>(Flow 2 sets Kit status<br/>Skipped in Kit mode)"]
    E -->|yes| E1["End (Cancelled)"]
    E -->|no| F["Status Evaluation Running<br/>(this also triggers Flow 2)"]
    F --> G{"Kit tests selected<br/>for the agent?"}
    G -->|no| H{"Any active test set<br/>with MODELCHECK<br/>in its name or description?"}
    G -->|yes| G1["Record model history and tracked model<br/>Flow 2 finishes the run"]
    H -->|no| H1["Record model history and tracked model<br/>No Evaluations Configured · lock released"]
    H -->|yes| I{"Exactly one Copilot Studio<br/>connection reference set?"}
    I -->|yes| J["For each test set: start<br/>the evaluation and<br/>poll every 20 s (max 60 polls = 30 min)"]
    I -->|no| I1["Failed (Connector) · analysis Skipped<br/>#quot;The Copilot Studio connection used by…#quot;"]
    J --> J1["Completed: one result row<br/>per test case × metric,<br/>tally and compare with the baseline<br/>Nothing scored or not<br/>completed: test-set Error row<br/>Harness agent: add the<br/>reported Copilot Credits"]
    J1 --> K{"Cancelled?"}
    K -->|yes| K1["End (Cancelled)"]
    K -->|no| L["Regression status (5.6)<br/>Completed With Errors if<br/>any test set had an error,<br/>otherwise Completed"]
    L --> M[/"AI prompt: Explain<br/>Copilot Studio Assessment<br/>(a failure is tolerated)"/]
    M --> N["Model history row (always)<br/>and link the run to it"]
    N --> O{"Any test-set error?"}
    O -->|yes| O1["Keep the tracked Current Model"]
    O -->|no| O2["Update the tracked Current Model"]
    O1 --> P(["Finalize: counts, regression,<br/>AI text, credits, status,<br/>Compared To Run, lock released<br/>(Analysis Failed if the AI text is empty)"])
    O2 --> P
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class T,P app
    class A1,D1,H1 warn
    class B1,C1,I1 stop
    class E1,K1,G1 grey
    class J,J1 flow
    class M ai
```

If any step fails unexpectedly, the run is set to **Failed**, the analysis to **Skipped**, and the lock is released. The message reads *"The assessment stopped while &lt;stage&gt;. Step "&lt;step&gt;" failed: …"*, with the category Timeout, Authorization, AI, Connector or Data.

Key rules:

- **Lock.** Only one assessment per agent runs at a time. The lock expires 45 minutes after detection starts; Kit tests extend it to 45 minutes after they start. A run that starts while another holds the lock ends as **Failed**.
- **Model detection.** For Microsoft Copilot harness agents, the model comes from the agent settings. For standard agents, it comes from the agent's model setting. If neither can be read, the run ends as **Metadata Unavailable**.
- **Test sets.** Only **active** test sets with `MODELCHECK` in their name or description are run, one after another.
- **Results.** Each test case × metric becomes one **Evaluation Result** row. A test set that couldn't run, didn't finish in 30 minutes, or couldn't score any test case becomes one **Error** row with metric type `external`, and the run ends **Completed With Errors**.

### 5.4 Flow 2: Run Copilot Agent Kit Tests

**Model Assessment | Run Copilot Agent Kit Tests** starts when a run moves to **Evaluation Running** or **No Change**. It does nothing unless Kit tests are selected for the agent.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800, "nodeSpacing": 25}}}%%
flowchart TD
    T(["Run status changed to<br/>Evaluation Running or No Change"]) --> A{"Cancelled, Kit<br/>tests not selected,<br/>or Kit status already set?"}
    A -->|no| B{"Status No Change?"}
    A -->|yes| A1["End, nothing changed"]
    B -->|yes| B1["Kit status Skipped<br/>#quot;No model change was detected, so…#quot;"]
    B -->|no| C{"Agent Configuration or<br/>Kit test set missing?"}
    C -->|yes| C1["Failed · Kit Skipped · lock released<br/>#quot;Kit tests are selected for this agent…#quot;"]
    C -->|no| D["Create the Kit test run<br/>Kit Running · lock extended by 45 min"]
    D --> E[/"Call cat_RunAgentTestsAutomated"/]
    E --> F["Every 1 min: read the Kit test run"]
    F --> G{"Kit test run state"}
    G -->|Complete| H["Kit Analysing<br/>(nothing pending, and enrichment done<br/>or the 15 min grace is over)"]
    G -->|cancelled| G1["End"]
    G -->|Kit run Error| G2["Failed · Kit Failed<br/>#quot;The Kit test run ended with an error…#quot;"]
    G -->|40 min deadline passed| G3["Timed Out · Kit Timed Out<br/>#quot;The Kit tests did not<br/>finish within 40 minutes.#quot;"]
    G -->|still running| F
    H --> I{"Every test errored?"}
    I -->|yes| I1["Failed · Kit Failed<br/>#quot;None of the N Kit<br/>tests got a response…#quot;"]
    I -->|no| J["Compare with the previous Kit run<br/>(newest other run of the agent<br/>with Kit Completed, any model)<br/>regressed = Failed now, Success before<br/>improved = Success now, Failed before"]
    J --> K["Verdict: Baseline ·<br/>Regression Detected ·<br/>No Regression (existing failures) ·<br/>No Regression"]
    K --> L[/"AI prompt: Explain Copilot<br/>Agent Kit Assessment<br/>(a failure is tolerated)"/]
    L --> M(["Finalize: Kit Completed, Kit counts,<br/>Kit message, regression status (5.6)<br/>Completed With Errors if any<br/>test errored or is still<br/>pending, otherwise Completed<br/>Analysis Failed if the<br/>AI text is empty · lock released"])
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class T,M app
    class A1,G1 grey
    class B1 warn
    class C1,G2,G3,I1 stop
    class D,E,F,H,J,K flow
    class L ai
```

If any step in the Kit part fails, the Kit status is set to **Failed**, the lock is released and the run is set to **Failed**, with *"The Kit tests stopped while &lt;stage&gt;…"* or *"The Copilot Agent Kit tests could not be started or analysed…"*.

### 5.5 Baseline, No Change and model history

| Rule | Copilot Studio evaluations (Flow 1) | Copilot Agent Kit tests (Flow 2) |
|---|---|---|
| **Baseline run** (what a new run is compared with) | The latest **Completed** or **Completed With Errors** run on the agent's last recorded model that has results | The latest run of the agent with completed Kit tests, whatever model it used |
| **No Change** | The model is the same as on the last assessment that produced usable results (no test-set errors), so no tests run and no model history row is added | Same check in Flow 1; Flow 2 then sets Kit status **Skipped** |
| **Model history row** | Always added at the end of the run (**Baseline** for the first run, otherwise **Model Changed**) | Added by Flow 1 before the Kit tests start |
| **Tracked Current Model updated** | Only when every test set ran without a test-set error | When the Kit tests start |

### 5.6 Regression status

Both flows compute the regression status in the same way. The **worse** of two checks wins:

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    S["scored = pass + fail<br/>(Error, Excluded and pending results aren't scored)"]
    S --> ABS
    S --> DEL
    subgraph ABS["Absolute check (this run)"]
        A0["scored = 0 → Not Assessed"]
        A1["fail = 0 → Healthy"]
        A2["p = floor(fail × 100 / scored)<br/>p ≤ 20 → Warning<br/>p #gt; 20 → Critical"]
        A0 ~~~ A1 ~~~ A2
    end
    subgraph DEL["Delta check (compared with the baseline)"]
        D0["No baseline, or regressed = 0<br/>→ no effect"]
        D1["q = floor(regressed × 100 / scored)<br/>q ≤ 20 → Warning<br/>q #gt; 20 → Critical"]
        D0 ~~~ D1
    end
    ABS --> R{{"Regression status = the worse of the two<br/>Not Assessed #lt; Healthy #lt; Warning #lt; Critical"}}
    DEL --> R
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class S data
    class A0,D0 grey
    class A1 ok
    class A2,D1 warn
    class R ai
```

- **Regressed (evaluations):** a check that passed on the baseline and fails now (same test case and metric).
- **Regressed (Kit tests):** a test that succeeded in the previous Kit run and failed now.

#### Terms used

| Term | Meaning |
|---|---|
| **Check** | One thing that gets a result. For Copilot Studio evaluations, one metric of one test case (a test case graded on two metrics is two checks). For Kit tests, one test. |
| **Scored** | Checks that got a **Pass** or a **Fail**. Checks with an Error, Excluded or pending result aren't counted in either percentage. |
| **Baseline** | The earlier run this run is compared with (see [5.5](#55-baseline-no-change-and-model-history)). The first run for an agent has no baseline. |
| **Regressed** | A check that **passed on the baseline and fails now**. A check that failed both times is a *persistent failure*, not a regression. A check that is new in this run can't regress. |

#### Examples

| This run | Absolute check | Delta check | Regression status |
|---|---|---|---|
| 20 scored: 20 pass, 0 fail | 0% failed → Healthy | Nothing regressed | **Healthy** |
| 20 scored: 16 pass, 4 fail; 3 of the 4 passed on the baseline | 20% failed → Warning | 15% regressed → Warning | **Warning** |
| 18 scored: 14 pass, 4 fail; none passed on the baseline | 22% failed → Critical | Nothing regressed | **Critical** |
| Only errors, nothing scored | Not Assessed | No effect | **Not Assessed** |

Every regressed check is also a failed check, and both percentages divide by the same number of scored checks. So the delta check can never be worse than the absolute check, and in practice the absolute check decides the status. The regressed count still matters: it appears on the run and in the AI summary as what the model change broke. Percentages are rounded down, so 20.5% failed counts as 20% (Warning).

A run also stays **Not Assessed** when it doesn't score anything: **No Change**, **No Evaluations Configured**, **Metadata Unavailable** or **Failed**.

> [!NOTE]
> These 20% rules set the **run's** regression status, which the app shows as a badge. The explain prompts work out their own **Overall** rating from pass-rate bands (Healthy ≥ 95%, Warning 75–95%, Critical < 75%), so the AI summary can rate a run differently from its badge. For example, 14 passed and 4 failed is **Critical** by the 20% rule (22% failed) but **Warning** in the AI summary (77.8% passed). The two prompts calculate the pass rate differently:
>
> - **Explain Copilot Studio Assessment:** pass ÷ (pass + fail + error). Errors count as not passed.
> - **Explain Copilot Agent Kit Assessment:** passed ÷ (passed + failed + pending). Errors are left out.

### 5.7 Copilot Credits

| Item | Behavior |
|---|---|
| Credits per run | Recorded **only for agents on the Microsoft Copilot harness**, from the consumption data that Copilot Studio returns with each evaluation, including evaluations that failed. Stored as *Conversation Credits* (answering) and *Evaluator Credits* (scoring). |
| Credits per result | Each result row stores its test case's credits. A test case graded on several metrics repeats the same credits on each row, so use the run totals for sums. |
| Partial credits | If Copilot Studio reports a partial total, the run is flagged **Credits Partial** and the card shows *(partial)*. |
| No credits | The run shows no credits (not zero). For harness agents, the card shows *"Copilot Credits not reported"*. |
| Kit tests | Kit tests don't report Copilot Credits. |

---

## 6. AI Prompts

All three are AI Builder prompts that ship in the Model Assessment solution.

| Prompt | Model | Called by | Input | Output |
|---|---|---|---|---|
| Explain Copilot Studio Assessment | GPT-5 reasoning | Flow 1 | `AssessmentData` (JSON) | Text → *Overall AI Analysis* |
| Explain Copilot Agent Kit Assessment | GPT-5 reasoning | Flow 2 | `AssessmentData` (JSON) | Text → *Kit AI summary* and *Overall AI Analysis* |
| Recommend Model from Assessment Comparison | GPT-4.1, temperature 0 | Copilot Agent Kit app (Compare dialog) | `ComparisonData` (JSON) | JSON: verdict, confidence, headline, reasons, trade-offs, caveats |

If either explain prompt fails, the run still finishes with its counts and regression status; the AI analysis is empty and **Analysis Status** is **Failed**. The AI text is stored up to 4,000 characters.

### 6.1 Explain Copilot Studio Assessment

Flow 1 sends the run's evidence; the prompt writes a short, plain-language analysis for a business reader. The agent's answers are not sent, only the evaluator's results and reasons.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    IN["Input: AssessmentData from Flow 1<br/>• regression status, baseline or not, previous and current model<br/>• whether any test set couldn't run<br/>• counts: pass, fail, error, excluded, regressed, improved,<br/>still passing, persistent failures, missing questions<br/>• failed checks per test set<br/>• evidence per check: question, test set, metric, previous and<br/>current result, classification, evaluator reason"]
    subgraph P["Explain Copilot Studio Assessment (9 steps)"]
        S1["1 · Extract the evidence<br/>2 · Resolve units"] --> S2["3 · Overall rating = pass / (pass + fail + error) × 100<br/>≥ 95 Healthy · 75 to #lt; 95 Warning · #lt; 75 Critical<br/>no data: qualitative"]
        S2 --> S3["4 · Interpret each metric<br/>5 · Establish what changed<br/>6 · Model-level judgment"]
        S3 --> S4["7 · Instruction recommendations<br/>8 · Render · 9 · Verify"]
    end
    RULES["Rules<br/>• business language<br/>• no numbers or percentages<br/>• at most 15 lines<br/>• no tables or numbered lists<br/>• no comparison for a baseline<br/>• instructions are the only lever<br/>• only evidence-backed claims"]
    OUT["Output → Overall AI Analysis (max 4,000 characters)<br/>Overall (always) · Works well · Needs attention ·<br/>What changed · Instruction focus · Evidence limits"]
    IN --> S1
    RULES -.-> P
    S4 --> OUT
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class IN data
    class RULES grey
    class S1,S2,S3,S4 ai
    class OUT ok
```

### 6.2 Explain Copilot Agent Kit Assessment

Flow 2 sends each Kit test with its type, expected and actual behavior, latency and, for multi-turn tests, each turn.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    IN["Input: AssessmentData from Flow 2<br/>• agent, previous and current model, baseline or not, Kit test set<br/>• verdict: Baseline, Regression Detected,<br/>No Regression (existing failures) or No Regression<br/>• counts: passed, failed, pending, errored, improved, regressed<br/>• enrichment still running, enrichment errors<br/>• each test: type, utterance, expected and actual behavior,<br/>threshold, result, previous result, change, reasons,<br/>latency and the turns of multi-turn tests"]
    subgraph P["Explain Copilot Agent Kit Assessment (10 steps)"]
        S1["1 · Extract<br/>2 · Resolve units (a multi-turn test is one unit)"] --> S2["3 · Rating = passed / (passed + failed + pending)<br/>errors are left out<br/>≥ 95 Healthy · 75 to #lt; 95 Warning · #lt; 75 Critical<br/>none: Not rated"]
        S2 --> S3["4 · Classify (pending, unknown or enrichment<br/>still running = not final)<br/>5 · Describe behavior per test type"]
        S3 --> S4["6 · Establish what changed · 7 · Synthesize<br/>8 · Recommend only what instructions can change<br/>9 · Render · 10 · Verify"]
    end
    RULES["Rules<br/>• plain text<br/>• no numbers<br/>• at most 15 lines<br/>• slow = about 2× the median latency"]
    OUT["Output → Kit AI Summary and Overall AI Analysis<br/>(max 4,000 characters)<br/>Overall · Works well · Latency (optional) ·<br/>Needs attention (test names) · What changed (not for a baseline) ·<br/>Instruction focus · Evidence limits"]
    IN --> S1
    RULES -.-> P
    S4 --> OUT
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class IN data
    class RULES grey
    class S1,S2,S3,S4 ai
    class OUT ok
```

### 6.3 Recommend Model from Assessment Comparison

This prompt **explains** a decision; it doesn't make it. The app computes the verdict and confidence in code, so the same two runs always get the same verdict. The prompt runs at temperature 0, must copy the verdict and confidence exactly, and writes the headline, reasons, trade-offs and caveats around them.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    APP["App code, before the prompt<br/>• shared checks = checks with Pass or Fail in both runs<br/>• verdict: first matching rule wins (see below)<br/>• confidence: Low, Medium or High from sample size,<br/>coverage, errors and credits"]
    IN["Input: ComparisonData<br/>decision (verdict, basis, confidence, confidence factors),<br/>shared-check figures, per-run breakdowns, coverage,<br/>credit comparison, evidence"]
    P{{"Recommend Model from Assessment Comparison<br/>GPT-4.1, temperature 0"}}
    RULES["Prompt rules<br/>• copy the verdict and confidence<br/>exactly, never change or question them<br/>• quality claims from shared checks<br/>only, quote only the numbers given<br/>• no field names, no #quot;A#quot; or #quot;B#quot;, no<br/>thresholds, no regression status<br/>• don't repeat figures shown on the card<br/>• never say #quot;switch automatically#quot;<br/>• same model in both runs: #quot;the<br/>earlier run#quot; and #quot;the later run#quot;"]
    OUT["Output: JSON<br/>verdict, confidence, headline (≤ 120 characters),<br/>reasons (2–4, ≤ 160 characters each),<br/>tradeoffs (0–2), caveats (0–3)"]
    APP --> IN --> P --> OUT
    RULES -.-> P
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class APP app
    class IN data
    class P ai
    class RULES grey
    class OUT ok
```

#### When a recommendation is requested

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800, "nodeSpacing": 25}}}%%
flowchart TD
    A(["Runs selected in<br/>the Compare dialog"]) --> B{"How many runs?"}
    B -->|2| C{"Same kind of run?"}
    B -->|3| M2["#quot;A recommendation<br/>compares two runs.<br/>Select two runs to get one.#quot;"]
    B -->|1| M1["#quot;Select two completed runs<br/>to get a recommendation.#quot;"]
    C -->|no| M3["#quot;Copilot Studio evaluations<br/>and Copilot Agent Kit tests<br/>score different things. Select<br/>two runs of the same type.#quot;"]
    C -->|yes| D{"Kit results loaded?"}
    D -->|yes| E{"Any shared check?"}
    D -->|failed| M4["#quot;Kit test results<br/>couldn't load,<br/>so there's no recommendation.#quot;"]
    E -->|no| M5["#quot;These runs have no test<br/>results scored in both,<br/>so there's nothing<br/>to compare.#quot;"]
    E -->|yes| F["Decide the verdict<br/>and confidence"]
    F --> G{"Already cached<br/>for this pair?"}
    G -->|yes| OK(["Model recommendation card"])
    G -->|no| H[/"Call the prompt:<br/>Copilot Credits first,<br/>AI Builder if there's no<br/>Copilot Credits capacity<br/>up to 3 attempts per<br/>source, 2 s and 4 s backoff<br/>on throttling or<br/>transient errors"/]
    H -->|success| OK
    H -->|error| X["#quot;Couldn't get a<br/>recommendation#quot; and the reason<br/>Try again"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class A app
    class M1,M2,M3,M4,M5 grey
    class F data
    class H ai
    class X stop
    class OK ok
```

#### What is a shared check?

To compare two models fairly, the recommendation only compares like with like. A **shared check** is a check (one metric of one test case, or one Kit test) that got a **Pass** or a **Fail** in **both** selected runs. Each shared check is a row in the **Test runs** tab where both run columns show Pass or Fail.

A check is **not** shared when either run:

- didn't run it, for example because a test case was added after the first run;
- returned an **Error**, so there's no answer to judge;
- has an **Excluded**, pending or unknown result.

Example. Run A and run B each ran five checks:

| Check | Run A | Run B | Shared? |
|---|---|---|---|
| Q1 · Relevance | Pass | Pass | ✅ Both passed |
| Q2 · Relevance | Pass | Fail | ✅ Only A passed |
| Q3 · Relevance | Fail | Pass | ✅ Only B passed |
| Q4 · Relevance | Pass | Error | ❌ B has no result to judge |
| Q5 · Relevance | Not run | Pass | ❌ A didn't run it |

There are 3 shared checks. Run A passed 2 of them (67%), and run B passed 2 of them (67%). Q4 counts toward run B's errors, and Q5 counts as a check only run B ran. Both can lower the confidence. Comparing only shared checks stops a model looking better just because it ran fewer or easier tests.

#### How the verdict is decided (first matching rule wins)

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
flowchart TD
    R1{"1 · Fewer than 3 shared checks?"} -->|yes| V1["Not enough data"]
    R1 -->|no| R2{"2 · Either run has errors on at least<br/>half of the checks it ran?"}
    R2 -->|yes| V1
    R2 -->|no| R3{"3 · Both runs below 75%<br/>on the shared checks?"}
    R3 -->|yes| V3["Neither recommended"]
    R3 -->|no| R4{"4 · Both runs used<br/>the same model?"}
    R4 -->|yes| V4["No clear winner"]
    R4 -->|no| R5{"5 · One run is ≥ 5 points<br/>better on the shared checks<br/>AND wins at least 2 more<br/>checks than it loses?"}
    R5 -->|yes| V5["Recommended<br/>(better model)"]
    R5 -->|no| R6{"6 · Both runs report credits AND one uses<br/>at least 15% more credits per check?"}
    R6 -->|yes| V6["Recommended<br/>(cheaper model)"]
    R6 -->|no| V7["7 · No clear winner"]
    classDef app fill:#DEECF9,stroke:#0F6CBD,color:#000
    classDef data fill:#DFF6DD,stroke:#107C10,color:#000
    classDef flow fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef ai fill:#EDE3FA,stroke:#8764B8,color:#000
    classDef ok fill:#DFF6DD,stroke:#107C10,color:#000
    classDef stop fill:#FDE7E9,stroke:#C50F1F,color:#000
    classDef warn fill:#FFF4CE,stroke:#C19C00,color:#000
    classDef grey fill:#F3F2F1,stroke:#8A8886,color:#000
    class V1,V4,V7 grey
    class V3 warn
    class V5,V6 ok
```

Credits only break a quality tie (rule 6). They never override a clear quality difference. Credits are compared per check, so runs that ran a different number of checks can still be compared. Because Kit tests don't report credits, and evaluations report them only for Microsoft Copilot harness agents, most comparisons are decided on quality alone.

#### How confidence is decided

| Confidence | When |
|---|---|
| **Low** | Not enough data, **or** fewer than 8 shared checks, **or** fewer shared checks than half of the checks the larger run returned a result for, **or** either run has ≥ 20% errors, **or** either run has the status Completed With Errors |
| **Medium** | Otherwise, if 8–19 shared checks, **or** checks that ran in only one run exceed 10% of shared checks, **or** a quality win by fewer than 4 net checks, **or** a credit win where credits are partial |
| **High** | None of the above |

#### Output

| Field | Meaning |
|---|---|
| Verdict badge | **Recommended**, **No clear winner**, **Neither recommended** or **Not enough data** |
| Confidence badge | **High**, **Medium** or **Low confidence** |
| Headline | One sentence (up to 120 characters) |
| Stats line | Shared checks and each run's shared pass rate, plus credits when reported |
| Reasons | Two to four reasons, based on shared checks |
| Trade-offs | Up to two, for example the recommended model costs more credits |
| Keep in mind | Up to three caveats, such as a small sample, errors or a credits note |

Each pair of runs is asked once: reopening the same pair within 30 minutes reuses the result, and exporting to PDF never calls the prompt again.

---

## 7. Data Model

| Table | Purpose | Key columns |
|---|---|---|
| **Tracked Agent** (`cat_trackedagent`) | One row per agent being followed | Agent Name, Copilot Agent ID, Schema Name, Environment ID / Name / URL, Current Model (last recorded), Source Status, Run Kit tests, Kit agent configuration, Kit test set |
| **Model History** (`cat_modelhistory`) | Baseline and model-change events | Change Type (Baseline / Model Changed), Previous Model, Current Model, Originating Evaluation Run |
| **Evaluation Run** (`cat_evaluationrun`) | One assessment request and its outcome | Status, Analysis Status, Regression Status, Error Category / Message, counts, Overall AI Analysis, Conversation / Evaluator Credits, Credits Partial, Compared To Run, Started On, Completed On, Evaluation Progress, Request Key, Active Agent Key and Lock Expires On (one active assessment per agent), Kit status / counts / message / AI summary / started and completed on, Kit test run |
| **Evaluation Result** (`cat_evaluationresult`) | One row per test case × metric (Copilot Studio evaluations) | Test Set, Test Case, Utterance, Metric Type, Result Status, Result Reason, External Run ID, credits. A test set that couldn't run or be scored is stored as one Error row with metric type `external`. |

Alternate keys ensure one active run per agent, one model history row per run, and one result per run, metric and test case.

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 800}}}%%
erDiagram
    cat_trackedagent ||--o{ cat_modelhistory : "has"
    cat_trackedagent ||--o{ cat_evaluationrun : "has"
    cat_evaluationrun ||--o{ cat_evaluationresult : "has"
    cat_evaluationrun }o--o| cat_modelhistory : "Model History"
    cat_evaluationrun }o--o| cat_copilottestrun : "Kit test run"
```

Each **Evaluation Run** can also point to an earlier run of the same agent through **Compared To Run**. The regression check uses this link.

---

## 8. Status Reference

**Run status**

| Status | Meaning |
|---|---|
| Requested | Created by the app; waiting for Flow 1 |
| Detecting | Reading the agent's model |
| Evaluation Running | Tests are running (or handed over to Kit tests) |
| Completed | Finished without errors |
| Completed With Errors | Finished, but at least one Copilot Studio test set couldn't run or couldn't score any test case, or at least one Kit test got no response or was still pending. Individual checks with an Error result don't change the status on their own. |
| No Change | The model is the same as on the last assessment that produced usable results, so no tests ran |
| No Evaluations Configured | No active test set has `MODELCHECK` in its name or description. The model change is still recorded in the model history. |
| Metadata Unavailable | The agent's model couldn't be read |
| Failed | The assessment couldn't finish, for example because another assessment of the same agent was already running, a connection isn't set up, Kit settings are incomplete, or a step failed. See Error Message (and Kit message for Kit tests). |
| Timed Out | Kit tests didn't finish within 40 minutes |
| Cancelled | You cancelled the assessment |
| Stale | The run held the agent's lock after it expired or after the run ended, so the next assessment released it |

*Evaluation Completed* and *Rejected* are reserved and aren't set by the current flows.

**Regression status:** Not Assessed, Healthy, Warning, Critical (see [5.6](#56-regression-status)).

**Analysis status:** Not Requested, Pending, Completed, Failed, Skipped.

**Kit status:** Skipped (no model change, or Kit settings incomplete), Running, Analysing, Completed, Failed, Timed Out.

**Result status:** Pass, Fail, Error, Excluded.

**Error category:**

- **Connector**: a Copilot Studio or Kit call failed or was throttled, or the connection is missing.
- **Timeout**: a step took too long.
- **Authorization**: access was denied.
- **Data**: a Dataverse data or lock problem; also used when no other category fits.
- **AI**: an AI prompt failed.

Some Kit outcomes (Kit settings incomplete, Kit run error, Kit time-out) don't set a category; see the Kit message.

---

## 9. Troubleshooting

### 9.1 Setup and access

| Symptom | Cause | Resolution |
|---|---|---|
| Agent isn't listed, or *"No agents to assess"* | No active test set has `MODELCHECK` in its **name**, and there's no pipeline-enabled Kit Agent Configuration | Add `MODELCHECK` to an evaluation test set name, or turn on **Pipeline Enabled** on the Kit Agent Configuration. Then select **Refresh agents**. Check that the right environment is selected. |
| *"Couldn't load assessment data from Dataverse."* or *"Agents couldn't be loaded"* | The app isn't connected to the environment with the Model Assessment tables, or you lack a role | Use the Copilot Agent Kit environment and assign **CSK - Maker** or **CSK - Administrator**. Select **Retry**. |
| *"Couldn't read agents from {environment}."* | You can't read agents in that environment | Check your access to the environment, or choose another one, then select **Retry**. |
| *"Couldn't open the linked agent…"* / *"Couldn't find the linked agent in {environment}…"* | A link points to an environment you can't access, or to an agent that isn't eligible | Check your access and make the agent eligible ([3.4](#34-make-an-agent-eligible)). |
| *"Connection lacks permission to this agent"* and **Run** is disabled | The tracked agent's **Source Status** is **Access Denied** | Make sure the agent still exists and is shared with the user of the Copilot Studio connection. |
| Setup: a flow switch is disabled, or *"Select a connection for … above before turning on the flow."* | A connection reference the flow uses isn't set | Select a connection for it under **Connection References**. |
| Setup: *"Not installed … Install or update the Copilot Studio Kit."* | The Model Assessment solution or one of its components is missing | Install or update the Copilot Agent Kit. |
| Setup: *"Couldn't load your connections."* / *"Couldn't save the connection."* / *"Couldn't turn on the flow."* | Power Platform couldn't complete the request | Select **Refresh** and try again, or use [Option B](#32-option-b-set-up-the-connection-references-manually). |

### 9.2 Starting and following a run

| Symptom | Cause | Resolution |
|---|---|---|
| *"…flow is turned off, so the assessment can't start."* | A Model Assessment flow is off | Turn the flow on ([3.1](#31-option-a-use-the-setup-screen) or [3.3](#33-option-b-turn-on-the-flows-manually)), then select **Run**. |
| *"Request wasn't picked up"* / *"Kit tests weren't picked up"* | The flow didn't pick up the request within 2 minutes, usually because it was off or its connection needs attention | Turning the flow on doesn't start the request that's already waiting. Check that the flow is on, then select **Start again**. |
| *"The evaluation is taking longer than expected. It may still be running in the background."* | The run hasn't finished within 6 minutes (never picked up), 60 minutes (evaluations) or 45 minutes (Kit tests) | Select **Refresh status**. If it's still running, check the flow's run history. |
| *"{Name} is already assessing this agent…"* or *"Someone else is already assessing this agent…"* | Only one assessment per agent at a time | You're now watching that assessment. Wait for it to finish. |
| **Failed**, Data: *"Run did not complete; lock released automatically to prevent blocking future runs."* | Another assessment of the same agent was already running | Wait for the other run to finish, then select **Run**. |
| **Stale**: *"Lock auto-reclaimed: prior run was stale or terminal without releasing the lock."* | An earlier run kept the agent's lock (45 minutes after it started, or after its Kit tests started); a later run released it | No action needed. Start a new run if you still need results. |
| *"Model unchanged since the last run. Update the model, then select Run."* or **No Change** | The model is the same as on the last assessment that produced usable results | Change the model first ([4.6](#46-change-the-model-and-assess-it)). |
| **Metadata Unavailable**: *"Model metadata could not be resolved from bot components."* | The model couldn't be read from the agent | Open the agent in Copilot Studio, select a model in **Settings**, save, then select **Run**. |
| **No Evaluations Configured** | No active test set has `MODELCHECK` in its name or description | Add `MODELCHECK` to a test set in Copilot Studio and make sure it's active. |
| **Failed**, Connector: *"The Copilot Studio connection used by the assessment flow is missing or not set up…"* | `cat_CopilotStudioKitAutomatedTests` has no connection, or more than one reference has that name | Set the connection reference ([3.2](#32-option-b-set-up-the-connection-references-manually)). |
| **Failed**: *"The assessment stopped while <stage>. Step "<step>" failed: …"* | An unexpected error in the evaluations flow | Read the detail and Error Category, fix the cause, then select **Run**. If it keeps failing, ask an admin to check the flow's run history. |
| *"The assessment has not started yet. Try again in a moment."* / *"Could not cancel the assessment."* | Cancel was selected before the run existed, or the update failed | Wait a moment and select **Cancel** again. |
| Analysis Status **Failed**, no AI analysis | The explain prompt returned nothing, for example because there's no AI capacity | Counts and regression status are still valid. Check AI capacity, then run again to get a summary. |

### 9.3 Copilot Studio evaluation results

These runs end **Completed With Errors**. The message is in the test set's Error row, and the drawer shows it.

| Symptom | Cause | Resolution |
|---|---|---|
| *"Copilot Studio could not run this test set: …"* | Copilot Studio rejected the evaluation request | Read the details after the colon, fix the test set or connection, then select **Run**. |
| *"Copilot Studio reported that the evaluation failed. Open the test set in Copilot Studio to see why."* | The evaluation failed in Copilot Studio | Open the test set's run in Copilot Studio, fix it, then select **Run**. |
| *"No test case in this test set could be scored. Check that each test case has what its test methods need. Test methods: …"* | Every check returned an error, for example a test case is missing an expected answer or keywords for its test method | Add what each listed test method needs to every test case, then select **Run**. |
| *"Copilot Studio didn't finish evaluating this test set in time."* | The test set didn't finish within 30 minutes | Split large test sets or try again later. |
| *"The evaluation was cancelled in Copilot Studio…"*, *"…abandoned the evaluation…"* or *"The evaluation was deleted in Copilot Studio…"* | The evaluation was stopped or removed in Copilot Studio while the assessment waited | Select **Run** again and leave the evaluation running in Copilot Studio. |
| A message that the agent was evaluated too many times or that you should wait | The agent reached the Copilot Studio evaluation limit | Wait, then select **Run** again. |

### 9.4 Copilot Agent Kit tests

| Symptom | Cause | Resolution |
|---|---|---|
| *"Kit tests are selected for this agent, but no Agent Configuration or test set is selected."* | Kit settings are incomplete | Choose an **Agent configuration** and **Test set** in the drawer. |
| *"No model change was detected, so the Kit tests were not run."* | The model hasn't changed since the last completed assessment | Change the model first. |
| *"None of the N Kit tests got a response from the agent…"* | The agent isn't published, or the Agent Configuration can't connect | Publish the agent and check the Agent Configuration's connection settings. |
| **Completed With Errors**, *"… could not run (no response from the agent)"* or *"… still pending analysis after 40 minutes"* | Some Kit tests got no response, or their analysis didn't finish in time | Check that the agent is published and reachable; rerun later for complete results. |
| **Timed Out**, *"The Kit tests did not finish within 40 minutes."* | A long test set, or slow responses or enrichment | Use a smaller test set or try again later. |
| **Failed**, *"The Kit test run ended with an error. Open the test run in Copilot Studio Kit for details."* | The Kit test run reported an error | Open the linked Kit test run, fix the cause, then select **Run**. |
| **Failed**, *"The Kit tests stopped while <stage>…"* or *"The Copilot Agent Kit tests could not be started or analysed. Make sure the Agent Configuration and test set are still valid."* | The Kit run couldn't be created, started or read | Check that the Agent Configuration and Kit test set still exist and are valid, then select **Run**. |
| Kit message *"Still running when results were read: …; results may still change."* or *"Ended with an error: …"* | Kit enrichment (Application Insights, generated answers or Dataverse) hadn't finished, or failed | Open the Kit test run later, or check the enrichment settings in the Agent Configuration. |
| *"This agent uses the Copilot harness. Kit test automation supports standard agents only."* | Kit automation supports standard agents only | Use Copilot Studio evaluations for harness agents. |
| *"Could not load the Kit Agent Configurations and test sets."* / *"Could not save the evaluation settings…"* | The Kit settings couldn't be read or saved | Select **Retry**. Your previous settings are kept. |

### 9.5 Changing the model

| Symptom | Cause | Resolution |
|---|---|---|
| *"Preview and experimental models are turned off for this environment."* | The Power Platform admin center setting **Preview and experimental AI models** is off, so those models are hidden from the picker | Ask an admin to turn the setting on, or choose a generally available model. |
| The model you want isn't in the picker | The picker lists a curated set of models | Select **Model not found? Open and update this agent** and change it in Copilot Studio. |
| *"Could not save the new model to the agent."* (or a related message about the model settings) | The model couldn't be written to the agent | Make sure you can edit the agent, or change the model in Copilot Studio. |
| *"Publishing was not confirmed within five minutes…"* / *"The model was saved, but publishing could not be confirmed…"* | Kit mode: the publish failed or is still running | Select **Retry publishing**, or publish the agent in Copilot Studio. |
| *"Wait until the new model is saved and the agent is published."* | **Run** is blocked while the model is saved or published | Wait for it to finish. |

### 9.6 Compare, recommendation and export

| Symptom | Cause | Resolution |
|---|---|---|
| A model history entry can't be selected, or *"No completed runs with saved results are available for comparison."* | The run has no scored results | Run an assessment that completes with results. |
| *"The previous model, {X}, was assessed with {engine}, so its results can't be compared with this run…"* | The earlier model used the other test engine | Expected. The dialog compares with the latest run of the same kind instead. |
| No recommendation: *"…score different things. Select two runs of the same type."* | One Kit run and one evaluation run are selected | Select two runs of the same kind. |
| No recommendation: *"These runs have no test results scored in both…"* | The runs share no scored checks | Run the same test sets on both models. |
| *"Kit test results couldn't load, so there's no recommendation."* | The Kit test results couldn't be read | Close and reopen the dialog. |
| **Not enough data** / **Low confidence** | Fewer than 3 shared checks, many errors, or a run completed with errors | Add more test cases and fix erroring test sets, then rerun. |
| *"Couldn't get a recommendation: The "Recommend Model from Assessment Comparison" AI prompt isn't published in this environment…"* | The prompt is missing or inactive | Import or update the Model Assessment solution. |
| *"Couldn't get a recommendation: No capacity is available to run AI prompts in this environment."* | No Copilot Credits or AI Builder capacity | Ask an admin to allocate capacity ([licensing](https://learn.microsoft.com/ai-builder/message-management)). |
| *"Couldn't get a recommendation"* with *"The AI prompt failed."* or *"The recommendation was not in the expected format."* | The prompt failed or returned an unexpected answer | Select **Try again**. |
| No credits shown, or *"Copilot Credits not reported"* | Credits are reported only for Copilot Studio evaluations of Microsoft Copilot harness agents, never for Kit tests | Expected behavior. |
| *"Export failed…"* | The PDF couldn't be generated | Read the error detail after *Export failed:* and select **Export to PDF** again. |

### 9.7 Where to look for details

1. In the app, hover over the **Last run** badge or open the agent drawer to read the message.
2. In Dataverse, open the run in **Evaluation Run** (`cat_evaluationrun`) and check **Status**, **Error Category**, **Error Message**, **Kit message**, **Analysis Status** and **Evaluation Progress**. For evaluations, the **Evaluation Result** rows with metric type `external` explain test sets that couldn't run.
3. Open the matching run in the flow's run history (from **Setup**, use the link next to the flow name).

---

## 10. Related Microsoft Guidance

- [Run and validate an AI model migration for Copilot Studio agents](https://learn.microsoft.com/microsoft-copilot-studio/guidance/manage-agent-model-migration)
- [Manage the AI model lifecycle for Copilot Studio agents](https://learn.microsoft.com/microsoft-copilot-studio/guidance/plan-agent-model-lifecycle)
- [Select a model for an agent](https://learn.microsoft.com/microsoft-copilot-studio/authoring-select-agent-model)
- [About agent evaluation](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-intro)
- [Create a test set](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-create)
- [Run evaluations and view results](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-results)
- [AI Builder licensing and Copilot Credits](https://learn.microsoft.com/ai-builder/message-management)
