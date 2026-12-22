import { record } from "./recording.ts";
import type { RecordingRequest } from "./recording.ts";

// Satu jam simulasi dihitung sekaligus di sini supaya gambar di halaman tidak tersendat.
self.addEventListener("message", (e: MessageEvent<{ id: number; request: RecordingRequest }>) => {
  try {
    self.postMessage({ id: e.data.id, recording: record(e.data.request) });
  } catch (err) {
    self.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
  }
});
