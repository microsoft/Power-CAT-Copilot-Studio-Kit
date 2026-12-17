// What each KPI, chart and table means, shown behind an info icon next to its title. Keyed by the visible title or label;
// formulas match lib/users.ts.
export const INFO: Record<string, string> = {
  // Summary card (General tab)
  Conversations: "Conversations analyzed in the period. Left out of the results: too short (under 2 turns; a message and its reply are 2), test-pane chats unless you include them, and greeting-only chats when hidden.",
  "With errors": "Conversations where a tool, flow, connected agent or the agent returned an error.",
  "Error types": "Distinct errors by what failed and its code.",
  "Typical reply": "Median time to the agent's reply. Trigger runs are left out.",
  "Knowledge searches": "Times the agent searched its knowledge, and how often it found an answer.",

  // General tab
  "Conversations over time": "Conversations per day, from the first day with data. Up to 90 days.",
  Channels: "Where conversations came from.",
  "How far users go": "Share of conversations reaching each number of user messages.",

  // Issues tab
  "What to fix first": "Problems grouped by cause, most frequent first.",

  // Conversations and Sessions tabs
  "Failed and slow conversations": "Conversations with a failure, a consent wait, or a reply or step of 30 seconds or more.",
  "How sessions ended": "The outcome Copilot Studio recorded for each session.",
  "Abandoned after": "The last topic or step before users left.",
  "Escalated from": "The topic that ran before the handoff to a person. \"No topic\": the person asked for one straight away.",

  // Tools, Prompts and Topics tabs
  "Tools, agents and skills": "Everything the agent called, with failures and median run time.",
  "Every prompt": "Each distinct message people typed, how often, and any problems. Small talk and trigger runs are left out.",
  "Topic reach": "Share of conversations that entered each topic, out of those that recorded which topics ran. Many channels outside the test pane don't record topics.",
  "Unrecognized utterances": "Messages no topic matched.",
  "Ambiguous utterances": "Messages that matched more than one topic, and the topic picked.",

  // Users tab
  "Adoption and reach": "People counted by Microsoft Entra ID. Web chat and Direct Line are anonymous.",
  "Users": "People counted by Microsoft Entra ID. Web chat and Direct Line are anonymous.",
  "Unique users": "Distinct signed-in people who sent a message.",
  "New users": "Users first seen in the last 7 days.",
  "User growth": "New users, last 7 days vs. the 7 before. Needs 3 weeks of data.",
  "DAU / WAU / MAU": "Average distinct users per day, 7 days and 30 days, from the first day with data.",
  Engagement: "How much people use the agent.",
  Stickiness: "DAU ÷ MAU.",
  "Queries per user": "Messages ÷ unique users.",
  "Queries per session": "Messages ÷ conversations.",
  "Sessions per user": "Conversations ÷ unique users.",
  "Usage frequency": "Average active days per week a user used the agent.",
  Loyalty: "Whether people come back.",
  "Repeat usage": "Users with more than one conversation.",
  "Power users": "Users with 5+ conversations per 30 days.",
  Retention: "First-half users who came back in the second half.",
  "Daily active users": "Distinct signed-in users per day.",
  "New users per week": "Users by the week of their first conversation, last 5 weeks with conversations.",
};
