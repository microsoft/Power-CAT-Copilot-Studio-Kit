# Model retirement alerts - Message center source setup

[Model retirement alerts](./MODEL_RETIREMENT_ALERTS.md) use Microsoft 365 Message center posts as the source for retiring AI models. This guide connects Message center to a Microsoft Planner bucket so the Kit can build its retirement catalog.

> [!IMPORTANT]
> This setup is a prerequisite for model retirement alerts. Until it's complete, the retirement catalog stays empty and no agents are flagged.

Message center syncing only creates Planner tasks from service announcements. It doesn't run the retirement scan, run Model Assessment, or change any agent.

## Contents

- [Before you start](#before-you-start)
- [1. Get the Microsoft 365 group ID](#1-get-the-microsoft-365-group-id)
- [2. Create a Planner plan](#2-create-a-planner-plan)
- [3. Create a bucket and copy the plan ID](#3-create-a-bucket-and-copy-the-plan-id)
- [4. Set the Kit environment variables](#4-set-the-kit-environment-variables)
- [5. Set up Planner syncing in Message center](#5-set-up-planner-syncing-in-message-center)
- [6. Finish Planner syncing](#6-finish-planner-syncing)
- [7. Verify the setup](#7-verify-the-setup)

## Before you start

Complete these steps once, in each Kit environment that uses model retirement alerts. You need:

- Access to Microsoft Planner.
- Ownership or membership of the Microsoft 365 group that will own the plan.
- A Microsoft 365 administrator role that can open Message center.
- Permission to update the Kit environment variables, connection references, and cloud flows.

The screenshots use example names: the group **Zava Agent Makers**, the plan **Message Center Sync**, and the bucket **Model Retirement Catalog**. Use your own names.

## 1. Get the Microsoft 365 group ID

1. Go to [https://myaccount.microsoft.com/groups](https://myaccount.microsoft.com/groups) and find the group that will own the plan. Its **Type** must be **Microsoft 365**. If you don't have a suitable group, select **Create group** or ask your Microsoft 365 administrator.

   ![Microsoft 365 group in My Groups](./media/model-retirement-alerts/01-m365-group-1.png)

2. Select the group. Copy the **group ID** from the browser address bar. It is the value after `/groups/`:

   ```text
   https://myaccount.microsoft.com/groups/<GROUP-ID>
   ```

   ![Group ID in the group details URL](./media/model-retirement-alerts/02-m365-group-2-details-with-id.png)

## 2. Create a Planner plan

1. Go to [https://planner.cloud.microsoft](https://planner.cloud.microsoft), select **Create a plan**, select **Basic plan**, and then select **Create basic plan**.

   ![Select Basic plan in Microsoft Planner](./media/model-retirement-alerts/03-planner-1.png)

2. Enter a **Plan name**, such as **Message Center Sync**. In **Share with your group**, select the group from step 1, and then select **Create basic plan**.

   ![Enter the plan name and select the group](./media/model-retirement-alerts/04-planner-2.png)

## 3. Create a bucket and copy the plan ID

1. In the new plan, select **Board**. Rename the **To do** bucket, or select **Add a new bucket**, and name it **Model Retirement Catalog**.

   ![Rename the To do bucket or add a new bucket](./media/model-retirement-alerts/05-planner-3.png)

2. Copy the **plan ID** from the browser address bar. It is the value after `/plan/` and before `/view`:

   ```text
   https://planner.cloud.microsoft/ui/web/plan/<PLAN-ID>/view/board?tid=<TID>
   ```

   Copy only the plan ID. Don't copy `/view/board` or the `tid` tenant ID.

   ![Model Retirement Catalog bucket and plan ID in the URL](./media/model-retirement-alerts/06-planner-bucket-1.png)

## 4. Set the Kit environment variables

Set these values before you configure Planner syncing in Message center.

1. In the Copilot Agent Kit app, open the **Setup Wizard**. Complete **Confirm pre-requisites** and **Connection References**.
2. On **Configure Environment Variables**, enter these values, and then select **Next**:

   | Environment variable | Value |
   | --- | --- |
   | **Model Retirement Planner Group Id** | The Microsoft 365 group ID from step 1. |
   | **Model Retirement Planner PlanId** | The Planner plan ID from step 3. |

   ![Model Retirement Planner environment variables in the Setup Wizard](./media/model-retirement-alerts/model-retirements-env-variables.png)

3. On **Activate Flows**, turn on these cloud flows, and then finish the wizard:

   - **Model Retirement | Daily scan**
   - **Model Retirement | Ingest from Planner**
   - **Model Retirement | Scan**
   - **Model Retirement | Send notification**

   ![Model Retirement cloud flows in the Copilot Agent Kit solution](./media/model-retirement-alerts/model-retirement-flows.png)

> [!IMPORTANT]
> Make sure all four Model Retirement flows are turned on before you set up Planner syncing in Message center.

## 5. Set up Planner syncing in Message center

1. Go to [https://admin.cloud.microsoft/#/MessageCenter](https://admin.cloud.microsoft/#/MessageCenter), or go to **Health** > **Message center** in the Microsoft 365 admin center. Select **Planner syncing**.

   ![Planner syncing in Message center](./media/model-retirement-alerts/07-message-center-planner-sync-1.png)

2. In the **Planner syncing** pane, select **Set up syncing**.

   ![Set up syncing](./media/model-retirement-alerts/08-message-center-planner-sync-2.png)

3. On **Set up your plan**, select your plan. Select **Use an existing bucket**, choose your bucket, and then select **Next**.

   ![Select the plan and bucket](./media/model-retirement-alerts/09-message-center-planner-sync-3.png)

4. On **Choose which messages to sync**, select **All updates** and all three categories: **Prevent or fix issues**, **Plan for change**, and **Stay informed**.

   ![Select All updates and all categories](./media/model-retirement-alerts/10-message-center-planner-sync-4.png)

5. Under **Include messages about these products or services**, select these services, and then select **Next**:

   - **Microsoft 365 Copilot**
   - **Microsoft 365 Copilot Chat**
   - **Microsoft Copilot (Power Platform)**
   - **Microsoft Dataverse**
   - **Microsoft Power Automate**
   - **Microsoft Power Automate in Microsoft 365**
   - **Power Platform**

   ![Select the Copilot and Power Platform services](./media/model-retirement-alerts/11-message-center-planner-sync-5.png)

6. On **Choose which current messages to import**, select **Import from the past 28 days**, and then select **Next**.

   ![Import from the past 28 days](./media/model-retirement-alerts/12-message-center-planner-sync-6.png)

7. On **Review and finish**, check the plan, bucket, messages, and import settings, and then select **Finish**.

   ![Review and finish](./media/model-retirement-alerts/13-message-center-planner-sync-7.png)

> [!IMPORTANT]
> - The plan you select in Message center must match **Model Retirement Planner PlanId**, and the group that owns it must match **Model Retirement Planner Group Id**.
> - The initial import runs only once. To import older posts again, stop syncing and set it up again.

## 6. Finish Planner syncing

1. On **Planner syncing is all set up**, under **Set up automatic syncing (optional)**, choose your preferred **Sync start** date and time and how often it **Repeats every** (for example, **1 day**). Then select **Create flow with Power Automate**.

   ![Choose the sync start time and frequency, then select Create flow with Power Automate](./media/model-retirement-alerts/13-message-center-planner-sync-8.png)

2. In **Create a flow**, confirm that the **Microsoft 365 message center** connection has a green check. Sign in if required, and then select **Create flow**.

   ![Confirm the Microsoft 365 message center connection and select Create flow](./media/model-retirement-alerts/14-message-center-planner-sync-9.png)

3. After the flow is created, confirm that **Automatic syncing is ready to go** shows your chosen start time and frequency. Select **Done** to close the Planner syncing pane.

   ![Automatic syncing is ready to go; select Done to finish](./media/model-retirement-alerts/15-message-center-planner-sync-10.png)

> [!NOTE]
> This scheduled flow syncs Message center posts to Planner. It is separate from the Kit's Model Retirement flows, which read the Planner tasks and match retirement announcements to agents.

## 7. Verify the setup

1. In Message center, check that **Last sync to Planner** shows a recent time. To sync right away, select **Sync now**.
2. In Planner, confirm that posts appear as tasks in your bucket.
3. In Agent Inventory, select **Review** on the **Model retirements** strip, and then select **Scan now**.

An empty retirement catalog doesn't always mean that syncing failed. The selected services might have no retirement announcements yet, or no agents might use a retiring model. For more information, see [Track Message center tasks in Planner](https://learn.microsoft.com/en-us/planner/track-message-center-tasks-planner).

Back to [Model Retirement Alerts](./MODEL_RETIREMENT_ALERTS.md).