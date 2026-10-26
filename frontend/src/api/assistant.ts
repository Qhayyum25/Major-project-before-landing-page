import { apiClient } from "./client";
import type { AssistantRequest, AssistantResponse, AssistantStatus } from "../types/api";

export const assistantApi = {
  ask: (payload: AssistantRequest, signal?: AbortSignal) =>
    apiClient.post<AssistantResponse>("/api/assistant/ask", payload, { signal }),

  getStatus: () =>
    apiClient.get<AssistantStatus>("/api/assistant/status"),
};
