export interface NumericFrame {
  index: number; id: number; start: string; end: string; date: string;
  path: string; source_file: string; coverage_fraction: number;
  valid_min_nm: number; valid_max_nm: number; sha256: string;
}
export interface NumericManifest {
  title: string; kind: 'numeric_avw'; units: 'nm'; aggregation: string;
  collection: string; version: string; source_item: string; source_service: string;
  grid: { width: number; height: number; bbox: number[]; encoding: string };
  color_scale: { min_nm: number; max_nm: number; note: string };
  frames: NumericFrame[];
}
export type DataView = 'reconstructed' | 'observed';
export interface ReconstructionManifest {
  kind: 'pace_avw_reconstruction'; method: string; caveat: string; source_fingerprint: string;
  provenance_encoding: string; frames: {
    start: string; end: string; path: string; provenance_path: string; source_sha256: string;
    window_coverage_fraction: number; reconstructable_fraction: number; sha256: string;
  }[];
}

// Fixed display palette sampled from the qualitative NASA AVW legend.
// Numeric values are kept separately; the palette clips outside 450–500 nm.
const colors = [
  [3, 8, 66], [21, 40, 123], [34, 112, 143],
  [48, 143, 104], [118, 169, 80], [185, 187, 95]
];
export function colorForNm(nm: number): [number, number, number] {
  const position = Math.max(0, Math.min(5, (nm - 450) / 10));
  const i = Math.min(4, Math.floor(position)), t = position - i;
  return [0, 1, 2].map(channel => Math.round(colors[i][channel] * (1 - t) + colors[i + 1][channel] * t)) as [number, number, number];
}

export class NumericFrames {
  private cache = new Map<string, Uint16Array>();
  private canvases = new Map<string, HTMLCanvasElement>();
  private provenance = new Map<number, Uint8Array>();
  private land?: HTMLImageElement;
  constructor(readonly manifest: NumericManifest, readonly reconstruction: ReconstructionManifest) {}
  async get(index: number, view: DataView): Promise<Uint16Array> {
    const key = `${view}-${index}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const frame = this.manifest.frames[index];
    if (!frame) throw new Error(`Invalid PACE frame ${index}`);
    const path = view === 'observed' ? frame.path : this.reconstruction.frames[index].path;
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}: HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    const expected = this.manifest.grid.width * this.manifest.grid.height * 2;
    if (bytes.byteLength !== expected) throw new Error(`Wrong numeric grid size for ${frame.start}`);
    const values = new Uint16Array(bytes);
    this.cache.set(key, values);
    while (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value!);
    return values;
  }
  async getProvenance(index: number): Promise<Uint8Array> {
    const cached = this.provenance.get(index);
    if (cached) return cached;
    const path = this.reconstruction.frames[index].provenance_path;
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== this.manifest.grid.width * this.manifest.grid.height) throw new Error('Wrong provenance grid size');
    this.provenance.set(index, bytes);
    while (this.provenance.size > 4) this.provenance.delete(this.provenance.keys().next().value!);
    return bytes;
  }
  private async getLand(): Promise<HTMLImageElement> {
    if (this.land) return this.land;
    const image = new Image(); image.src = '/data/land.png'; await image.decode();
    this.land = image; return image;
  }
  async colorize(values: Uint16Array, view: DataView): Promise<HTMLCanvasElement> {
    const { width, height } = this.manifest.grid;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const image = context.createImageData(width, height);
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      const [r, g, b] = value === 0 ? (view === 'observed' ? [10, 25, 35] : [63, 75, 78]) : colorForNm(value / 10);
      const offset = i * 4;
      image.data[offset] = r; image.data[offset + 1] = g;
      image.data[offset + 2] = b; image.data[offset + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    context.drawImage(await this.getLand(), 0, 0, width, height);
    return canvas;
  }
  async canvas(index: number, view: DataView): Promise<HTMLCanvasElement> {
    const key = `${view}-${index}`;
    const cached = this.canvases.get(key);
    if (cached) return cached;
    const canvas = await this.colorize(await this.get(index, view), view);
    this.canvases.set(key, canvas);
    while (this.canvases.size > 5) this.canvases.delete(this.canvases.keys().next().value!);
    return canvas;
  }
  pixelIndex(u: number, v: number): number {
    const { width, height } = this.manifest.grid;
    const x = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
    const y = Math.max(0, Math.min(height - 1, Math.floor((1 - v) * height)));
    return y * width + x;
  }
  valueAt(values: Uint16Array, u: number, v: number): number | null {
    const value = values[this.pixelIndex(u, v)];
    return value === 0 ? null : value / 10;
  }
}

export function formatPeriod(frame: NumericFrame): string {
  const start = new Date(`${frame.start}T12:00:00Z`);
  const end = new Date(`${frame.end}T12:00:00Z`);
  const a = start.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const b = start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()
    ? `${end.getUTCDate()}, ${end.getUTCFullYear()}`
    : end.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  return `${a}–${b}`;
}
