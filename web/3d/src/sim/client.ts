import type { Recording, RecordingRequest } from "./recording.ts";

/** Menjalankan perekaman di worker sendiri. Permintaan baru membuat hasil permintaan lama diabaikan. */
export class Recorder {
  private worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private latest = 0;
  private onDone: (rec: Recording) => void;
  private onError: (message: string) => void;

  constructor(onDone: (rec: Recording) => void, onError: (message: string) => void) {
    this.onDone = onDone;
    this.onError = onError;
    this.worker.addEventListener("message", (e: MessageEvent<{ id: number; recording?: Recording; error?: string }>) => {
      if (e.data.id !== this.latest) return;
      if (e.data.recording !== undefined) this.onDone(e.data.recording);
      else this.onError(e.data.error ?? "kesalahan tidak dikenal");
    });
    this.worker.addEventListener("error", (e) => this.onError(e.message));
  }

  request(request: RecordingRequest): void {
    this.worker.postMessage({ id: ++this.latest, request });
  }
}
