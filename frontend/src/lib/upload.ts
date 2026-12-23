import { ApiError, detailsOf } from "./api";

// Sends one file to the API with progress updates. fetch() can't report upload
// progress, so this uses XMLHttpRequest. Errors are the same ApiError as api().
//
//   const result = await uploadFile("/api/periods/1/purchase-files", file, { onProgress: setPercent });

type UploadOptions = {
  onProgress?: (fraction: number) => void; // 0..1
  signal?: AbortSignal;
};

// A proxy in front of the API (Vercel, Render) can refuse a big body before
// our server sees it; that reply has no { error } of ours.
const TOO_LARGE = "This file is too large to upload. Export a smaller file or split it into parts.";

export const uploadFile = <T>(url: string, file: File, { onProgress, signal }: UploadOptions = {}) =>
  new Promise<T>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.withCredentials = true; // the login cookie
    request.responseType = "text";

    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.onload = () => {
      let data: { error?: unknown } | null = null;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        data = null;
      }
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(1);
        resolve(data as T);
        return;
      }
      const fallback =
        request.status === 413
          ? TOO_LARGE
          : request.status >= 500
            ? "Can’t reach the server right now. Please try again."
            : "Something went wrong. Please try again.";
      reject(new ApiError(typeof data?.error === "string" ? data.error : fallback, request.status, detailsOf(data)));
    };
    request.onerror = () => reject(new ApiError("Can’t reach GSTMatch right now. Check your connection and try again.", 0));
    request.onabort = () => reject(new ApiError("Upload cancelled.", 0));
    signal?.addEventListener("abort", () => request.abort());

    const body = new FormData();
    body.append("file", file, file.name);
    request.send(body);
  });
