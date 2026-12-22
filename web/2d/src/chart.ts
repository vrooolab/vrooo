export interface Series {
  label: string;
  color: string;
  values: number[];
}

export interface ChartOptions {
  /** Waktu (detik) tiap titik. */
  times: number[];
  /** Akhir sumbu x (detik). */
  xMax: number;
  series: Series[];
  textColor: string;
  gridColor: string;
  yLabel: string;
}

/** Grafik garis sederhana dengan skala y otomatis. */
export function drawChart(ctx: CanvasRenderingContext2D, w: number, h: number, o: ChartOptions): void {
  ctx.clearRect(0, 0, w, h);
  const padL = 40;
  const padR = 10;
  const padT = 10;
  const padB = 22;
  const iw = w - padL - padR;
  const ih = h - padT - padB;

  let yMax = 0;
  for (const s of o.series) for (const v of s.values) yMax = Math.max(yMax, v);
  yMax = niceCeil(Math.max(yMax, 1));

  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = o.textColor;
  ctx.strokeStyle = o.gridColor;
  ctx.lineWidth = 1;
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const y = padT + ih - (ih * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + iw, y);
    ctx.stroke();
    ctx.fillText(String(Math.round((yMax * i) / 4)), padL - 6, y);
  }
  ctx.textBaseline = "top";
  for (let i = 0; i <= 4; i++) {
    const x = padL + (iw * i) / 4;
    ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center";
    ctx.fillText(`${Math.round((o.xMax * i) / 4 / 60)} mnt`, x, padT + ih + 6);
  }

  for (const s of o.series) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    s.values.forEach((v, i) => {
      const x = padL + (iw * (o.times[i] ?? 0)) / o.xMax;
      const y = padT + ih - (ih * v) / yMax;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

function niceCeil(x: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / exp;
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return n * exp;
}
