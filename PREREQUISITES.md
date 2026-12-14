# Copilot Agent Kit prerequisites

The Copilot Agent Kit is built using Power Platform and requires adequate licensing and capacity.

## Mandatory requirements

- A [**Power Platform environment with Dataverse as a data store**](https://learn.microsoft.com/power-platform/admin/create-environment). <br>
  Microsoft Dataverse is used to store the Copilot Agent Kit configuration and test tables data. <br>
  The user performing the installation of the Copilot Agent Kit must have the **system administrator** security role on the environment.
- Adequate licensing to run a **Power Apps model-driven application**.
- Adequate licensing to run **Power Automate cloud flows** using **Premium** connectors.

> [!NOTE]
> Copilot Agent Kit can be installed in the same environment where you host your custom agents, but this isn't mandatory. More information on licensing:
> - If installed as part of Power Platform, refer to [Microsoft Power Platform Licensing Guide](https://go.microsoft.com/fwlink/?linkid=2085130).
> - If installed as part of Dynamics 365, refer to  [Dynamics 365 Licensing Guide](https://go.microsoft.com/fwlink/p/?LinkId=866544)

## Dependencies

* This solution requires PCF Components to be enabled for the Dataverse Environment before you install any of the solution files.  You can find details of how to turn that feature on in the public documentation page below,
  * [Enabling Power Apps Component Framework Feature](https://learn.microsoft.com/power-apps/developer/component-framework/component-framework-for-canvas-apps#enable-the-power-apps-component-framework-feature)
 
* Copilot Agent Kit is using advanced components from the Creator Kit, please make sure to deploy it before deploying Copilot Agent Kit
  * [Creator Kit installation instructions](https://learn.microsoft.com/power-platform/guidance/creator-kit/setup)

* This solution requires Code Apps to be enabled on the environment.
  * [Enabling code apps on a Power Platform environment](https://learn.microsoft.com/en-us/power-apps/developer/code-apps/overview#enable-code-apps-on-a-power-platform-environment)

## Optional requirements

- **AI Builder / Copilot credits**.
  AI Builder prompts are used with the *Test Automation*, *Rubric Refinement*, *Conversation Analyzer*, *Agent Review Tool*, *Agent Value Summary*, and *Prompt Advisor* features of the Kit. These features have Power Automate flows using AI Builder capabilities, which have specific requirements. 

AI Builder capabilities consume Copilot Credits (and first AI Builder credits if any).

  **Test Automation**: AI builder can be used to analyze an AI-generated answer and compare it with a sample answer or validation instructions. Each Test Case of type "Generative Answers" will consume 50 credits on average (based on our testing), but the exact consumption can vary based on the use of rubric, length of the test utterance, response and other factors.

  **Prompt Advisor**: each iteration will consume 120 credits on average (based on our testing), but can vary based on the length of the prompt being analyzed and other factors.

  **Rubric Refinement**: Rubric Refinement runs and the actual refinement use AI Builder custom prompts, and consume credits.

  **Conversation Analyzer**: The analysis process uses AI Builder custom prompts, and consumes varying amount of credits.

  Learn more about AI Builder prompts licensing [here](https://learn.microsoft.com/ai-builder/credit-management#ai-prompt-licensing).

  Read more about licensing and credits from [here](https://learn.microsoft.com/ai-builder/administer-licensing)
  
  here: 

- **Azure Application Insights**.<br>
  This integration is required to get additional telemetry details for AI-generated answers. <br>
  Refer to this [documentation](https://learn.microsoft.com/microsoft-copilot-studio/advanced-bot-framework-composer-capture-telemetry?tabs=webApp) on how to integrate Azure Application Insights with Microsoft Copilot Studio.

## Connector requirements

Every connector shipped in the Copilot Agent Kit solution must be allowed by the Data Loss Prevention (DLP) policies applied to the target environment, and the corresponding connections must be populated at solution import time — regardless of which features you intend to use afterwards.

| Connector | Used by feature(s) |
| :-- | :-- |
| [Microsoft Dataverse](https://learn.microsoft.com/connectors/commondataserviceforapps/) | Core (all features), Request Center, Agent Review Tool |
| [Power Platform for Admins](https://learn.microsoft.com/connectors/powerplatformforadmins/) | Agent Inventory |
| [Power Platform for Admins V2](https://learn.microsoft.com/connectors/powerplatformadminv2/) | Agent Inventory, Compliance Hub, Request Center (Copilot Credits; each admin creates their own connection when they first open the admin app) |
| [Microsoft Teams](https://learn.microsoft.com/connectors/teams/) | Compliance Hub |
| [Office 365 Groups](https://learn.microsoft.com/connectors/office365groups/) | Compliance Hub |
| [Office 365 Users](https://learn.microsoft.com/connectors/office365users/) | Compliance Hub |
| [Office 365 Outlook](https://learn.microsoft.com/connectors/office365/) | Compliance Hub |
| [Approvals](https://learn.microsoft.com/connectors/approvals/) | Compliance Hub |
| [SharePoint Online](https://learn.microsoft.com/connectors/sharepointonline/) | SharePoint File Sync |
| [Power Apps for Makers](https://learn.microsoft.com/connectors/powerappsforappmakers/) | Setup Wizard, Request Center |
| [HTTP with Microsoft Entra ID (preauthorized)](https://learn.microsoft.com/connectors/webcontents/) | Request Center (Connector Requests), Usage Metrics |
| [Microsoft Copilot Studio](https://learn.microsoft.com/connectors/microsoftcopilotstudio/) | Test Automation and Pipeline |
| [Power Automate Management](https://learn.microsoft.com/connectors/flowmanagement/) | Setup Wizard / Installer, Agent Review Tool |
| Agents (preview) | Agent Review Tool |

> [!NOTE]
> The **Agents** connector is a preview connector (`shared_agentnode`) used by the Agent Review Tool workflow. It cannot be configured through the standard connection-reference screen during solution import — skip it during import and use the **Setup Wizard / Installer** to complete the Agent Review setup. See the [Agent Review Tool reference guide](./AGENTREVIEWTOOL_REFERENCE_GUIDE.md#set-up-agent-review-with-the-setup-wizard-and-installer) for details.

> [!TIP]
> **Tenants with strict data policies or advanced connector policies (ACP):** see [Technical information about Copilot Agent Kit](./TECHDETAILS.md) before you import. It lists every connector ID, the recommended data policy and ACP setup for the Kit environment, the endpoint filtering URLs, and how to troubleshoot `AcpDlpPolicyEvaluation` import errors. It also has the full list of [environment variables](./TECHDETAILS.md#3-environment-variables).

## Next step
[Installation instructions](./INSTALLATION_INSTRUCTIONS.md)
