import { describe, expect, it } from "vitest";
import { agentTypeOf, CUSTOMER_CONVERSATION_AGENT_TYPE } from "../agent-type";

describe("agentTypeOf", () => {
  it("identifies a customer-conversation agent from bot.configuration.settings", () => {
    expect(agentTypeOf({
      AgentOrigin: "csux-builder",
      BotType: "ConversationalAI",
      ConversationalAIAgentProfile: true,
      GenerativeActionsEnabled: true,
      UseSpeechModality: true,
    })).toBe(CUSTOMER_CONVERSATION_AGENT_TYPE);
    expect(agentTypeOf({ ConversationalAIAgentProfile: true })).toBe(CUSTOMER_CONVERSATION_AGENT_TYPE);
  });

  it("leaves other generative agents without an agent type", () => {
    expect(agentTypeOf({ GenerativeActionsEnabled: true })).toBeUndefined();
    expect(agentTypeOf(undefined)).toBeUndefined();
  });
});
