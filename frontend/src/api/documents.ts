import { apiClient, getToken, BASE_URL } from "./client";
import type {
  DeidentificationResponse, DocumentDetail, DocumentStatus, DocumentStatusResponse,
  DocumentSummary, DocumentUploadResponse, ExtractionResponse, FileType, Page, ProcessingResponse,
} from "../types/api";

export type ListDocumentsParams = {
  page?: number;
  page_size?: number;
  status?: DocumentStatus;
  file_type?: FileType;
}

/** Trigger a browser download from an authenticated binary endpoint. */
async function authenticatedDownload(path: string, fallbackName: string): Promise<void> {
  const url = new URL(path.replace(/^\//, ""), BASE_URL.endsWith("/") ? BASE_URL : BASE_URL + "/");
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(url.toString(), { headers });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const msg = (body as any)?.error?.message ?? `Download failed (${res.status})`;
    throw new Error(msg);
  }
  const blob = await res.blob();

  // Try to extract filename from Content-Disposition header
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = cd.match(/filename="?([^";]+)"?/);
  const filename = match?.[1] ?? fallbackName;

  // Create a temporary link and click it
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 100);
}

export const documentsApi = {
  list: (params: ListDocumentsParams = {}) =>
    apiClient.get<Page<DocumentSummary>>("/api/documents", params),

  get: (id: string, includeText = false) =>
    apiClient.get<DocumentDetail>(`/api/documents/${id}`, { include_text: includeText }),

  status: (id: string) => apiClient.get<DocumentStatusResponse>(`/api/documents/${id}/status`),

  upload: (file: File, signal?: AbortSignal) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.postForm<DocumentUploadResponse>("/api/documents/upload", form, { signal });
  },

  extract: (id: string) => apiClient.post<ExtractionResponse>(`/api/documents/${id}/extract`),

  deidentify: (id: string) => apiClient.post<DeidentificationResponse>(`/api/documents/${id}/deidentify`),

  process: (id: string) => apiClient.post<ProcessingResponse>(`/api/documents/${id}/process`),

  remove: (id: string) => apiClient.delete<void>(`/api/documents/${id}`),

  /** Download the original uploaded file (binary). */
  downloadOriginal: (id: string, filename?: string) =>
    authenticatedDownload(`/api/documents/${id}/download`, filename ?? "document"),

  /** Export clinical data as a PDF report (binary). */
  exportPdf: (id: string, includeText = false, filename?: string) =>
    authenticatedDownload(
      `/api/documents/${id}/export-pdf?include_text=${includeText}`,
      filename ?? "clinical_export.pdf",
    ),
};

