/** Label for customer-conversation (contact center and voice) agents. */
export const CUSTOMER_CONVERSATION_AGENT_TYPE = "Customer conversation";

/**
 * Agent type from `bot.configuration.settings`. Copilot Studio marks customer-conversation agents with
 * `BotType: "ConversationalAI"` and `ConversationalAIAgentProfile: true`. The `GenerativeAIRecognizer`
 * recognizer isn't a signal: every generative-orchestration agent has it.
 */
export function agentTypeOf(runtimeSettings: Record<string, unknown> | undefined): string | undefined {
  if (runtimeSettings?.["BotType"] === "ConversationalAI" || runtimeSettings?.["ConversationalAIAgentProfile"] === true) {
    return CUSTOMER_CONVERSATION_AGENT_TYPE;
  }
  return undefined;
}
