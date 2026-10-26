import { apiClient } from "./client";
import type { RecommendationsResponse } from "../types/api";

export const recommendationsApi = {
  getByPatientId: (patientId: string, signal?: AbortSignal) =>
    apiClient.get<RecommendationsResponse>(`/api/recommendations/${patientId}`, undefined, { signal }),

  generate: (patientId: string, signal?: AbortSignal) =>
    apiClient.post<RecommendationsResponse>("/api/recommendations", { patient_id: patientId }, { signal }),
};
