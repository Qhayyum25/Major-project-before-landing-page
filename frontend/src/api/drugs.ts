import { apiClient } from "./client";
import type {
  DrugInfoRequest,
  DrugInfoResponse,
  DrugSearchResponse,
  PathwayResponse,
} from "../types/api";

export const drugsApi = {
  search: (q: string, page = 1, pageSize = 10, signal?: AbortSignal) =>
    apiClient.get<DrugSearchResponse>(
      "/api/drugs/search",
      { q, page, page_size: pageSize },
      { signal }
    ),

  askInfo: (payload: DrugInfoRequest, signal?: AbortSignal) =>
    apiClient.post<DrugInfoResponse>("/api/drugs/info", payload, { signal }),

  getPathway: (
    drug: string,
    patientId?: string,
    target?: string,
    signal?: AbortSignal
  ) =>
    apiClient.get<PathwayResponse>(
      "/api/drugs/pathway",
      { drug, patient_id: patientId, target },
      { signal }
    ),
};

