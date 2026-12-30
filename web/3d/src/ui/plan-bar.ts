import type { Plan } from "../../../../engine/ts/src/index.ts";
import { armOf } from "../scene/layout.ts";
import type { Light } from "../sim/replay.ts";

/** Pita pembagian hijau satu siklus. Lebar tiap ruas sebanding dengan waktunya. */
export class PlanBar {
  private root: HTMLElement;
  private cursor = document.createElement("div");
  private shown = "";

  constructor(root: HTMLElement) {
    this.root = root;
    this.cursor.className = "cursor";
    this.cursor.setAttribute("aria-hidden", "true");
    this.cursor.hidden = true;
  }

  show(plan: Plan, phaseGroups: { [phaseId: string]: string[] }): void {
    const key = plan.phases.map((p) => `${p.phaseId}:${p.greenMs}:${p.deltaFromBaseMs}`).join("|");
    if (key === this.shown) return;
    this.shown = key;
    const segs = plan.phases.map((p, i) => {
      const arm = armOf(phaseGroups[p.phaseId]![0]!);
      // Ruas dipakai ulang supaya perubahan lebarnya bisa dianimasikan.
      const seg = this.root.children[i]?.classList.contains("seg") ? (this.root.children[i] as HTMLElement) : document.createElement("div");
      seg.className = "seg";
      seg.dataset.arm = arm.id;
      seg.style.flex = `${p.greenMs + p.yellowMs + p.allRedMs} 1 0`;
      const green = Math.round(p.greenMs / 1000);
      seg.dataset.short = arm.name[0];
      seg.replaceChildren(Object.assign(document.createElement("span"), { textContent: arm.name }), String(green));
      const delta = Math.round(p.deltaFromBaseMs / 1000);
      seg.dataset.delta = delta > 0 ? "more" : delta < 0 ? "less" : "same";
      if (delta !== 0) seg.append(Object.assign(document.createElement("i"), { textContent: `${delta > 0 ? "+" : "−"}${Math.abs(delta)}` }));
      seg.title = `${arm.name}: hijau ${green} detik`;
      return seg;
    });
    if (segs.some((s, i) => this.root.children[i] !== s)) this.root.replaceChildren(...segs, this.cursor);
  }

  /** `at` adalah posisi dalam siklus, 0 sampai 1. */
  play(at: number, lightOf: (armId: string) => Light): void {
    for (const seg of this.root.querySelectorAll<HTMLElement>(".seg")) seg.dataset.light = lightOf(seg.dataset.arm!);
    this.cursor.hidden = false;
    this.cursor.style.left = `${Math.min(1, at) * 100}%`;
  }
}
