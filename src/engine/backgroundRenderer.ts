import type { BackgroundPreset } from '../types/optics';

export interface BackgroundRenderOptions {
  canvas: HTMLCanvasElement;
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  preset: BackgroundPreset;
  customImage: HTMLImageElement | null;
}

/**
 * Renders the chosen procedural high-contrast optical showcase background
 * (or uploaded image) ONCE onto an offscreen 2D canvas at device resolution.
 * Uploaded to WebGL2 as a mipmapped texture only when preset/image/size changes.
 */
export function renderBackgroundToCanvas(opts: BackgroundRenderOptions): void {
  const { canvas, cssWidth, cssHeight, dpr, preset, customImage } = opts;
  const pixelW = Math.max(1, Math.round(cssWidth * dpr));
  const pixelH = Math.max(1, Math.round(cssHeight * dpr));

  if (canvas.width !== pixelW || canvas.height !== pixelH) {
    canvas.width = pixelW;
    canvas.height = pixelH;
  }

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (preset === 'custom' && customImage) {
    drawCustomImage(ctx, cssWidth, cssHeight, customImage);
  } else if (preset === 'dot-matrix') {
    drawDarkDotMatrix(ctx, cssWidth, cssHeight);
  } else if (preset === 'swiss') {
    drawSwissPrismStripes(ctx, cssWidth, cssHeight);
  } else if (preset === 'aurora') {
    drawAuroraBotanical(ctx, cssWidth, cssHeight);
  } else if (preset === 'grid') {
    drawCleanDarkGrid(ctx, cssWidth, cssHeight);
  } else {
    drawEditorialTypeAndColor(ctx, cssWidth, cssHeight);
  }

  ctx.restore();
}

function drawCustomImage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  img: HTMLImageElement,
): void {
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, w, h);

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const scale = Math.max(w / imgW, h / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const dx = (w - drawW) * 0.5;
  const dy = (h - drawH) * 0.5;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

/**
 * Preset 5: Dark Dot-Matrix
 * Deep matte obsidian (#07070b) motion-design UI backdrop with a crisp,
 * radial-faded technical dot-matrix grid so backlit glow & smoked frosted glass pop.
 */
function drawDarkDotMatrix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const stageCx = w > 980 ? w * 0.44 : w * 0.5;
  const stageCy = h * 0.5;
  const maxR = Math.hypot(w * 0.65, h * 0.65);

  // Deep matte obsidian studio base with subtle ambient center lift
  const bg = ctx.createRadialGradient(stageCx, stageCy, 0, stageCx, stageCy, maxR);
  bg.addColorStop(0, '#0b0c13');
  bg.addColorStop(0.55, '#07070b');
  bg.addColorStop(1, '#040407');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural hairline cross through stage center
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(stageCy) + 0.5);
  ctx.lineTo(w, Math.round(stageCy) + 0.5);
  ctx.moveTo(Math.round(stageCx) + 0.5, 0);
  ctx.lineTo(Math.round(stageCx) + 0.5, h);
  ctx.stroke();

  // Crisp radial-faded technical dot-matrix grid
  const spacing = 22;
  const startX = ((stageCx % spacing) + spacing) % spacing;
  const startY = ((stageCy % spacing) + spacing) % spacing;
  const fadeR = Math.min(w, h) * 0.62;

  let colIdx = 0;
  for (let x = startX; x < w; x += spacing) {
    let rowIdx = 0;
    for (let y = startY; y < h; y += spacing) {
      const dist = Math.hypot(x - stageCx, y - stageCy);
      const radial = Math.max(0, 1 - dist / (fadeR * 1.42));
      const smoothFade = radial * radial * (3 - 2 * radial);
      const isMajor = colIdx % 5 === 0 && rowIdx % 5 === 0;
      const alpha = isMajor
        ? 0.045 + smoothFade * 0.22
        : 0.022 + smoothFade * 0.135;
      const dotR = isMajor ? 1.35 : 0.95;

      ctx.fillStyle = `rgba(235, 240, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, dotR, 0, Math.PI * 2);
      ctx.fill();
      rowIdx++;
    }
    colIdx++;
  }
}

/**
 * Preset 1: Editorial Type & Color
 * Obsidian studio canvas with large razor-sharp high-contrast typography,
 * precision technical hairlines, luminous cyan/magenta/violet gradient orbs,
 * and crisp optical calibration stripes so glass bending is dramatic everywhere.
 */
function drawEditorialTypeAndColor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const minDim = Math.min(w, h);

  // Obsidian base gradient
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#06070c');
  bg.addColorStop(0.5, '#0b0d17');
  bg.addColorStop(1, '#05060b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Luminous gradient orbs
  const orbs: Array<[number, number, number, string, string]> = [
    [w * 0.25, h * 0.36, minDim * 0.52, 'rgba(0, 236, 255, 0.58)', 'rgba(0, 120, 255, 0)'],
    [w * 0.72, h * 0.58, minDim * 0.56, 'rgba(255, 28, 134, 0.54)', 'rgba(180, 0, 110, 0)'],
    [w * 0.50, h * 0.48, minDim * 0.46, 'rgba(124, 58, 237, 0.48)', 'rgba(65, 20, 160, 0)'],
    [w * 0.76, h * 0.22, minDim * 0.38, 'rgba(255, 136, 36, 0.38)', 'rgba(255, 60, 0, 0)'],
    [w * 0.22, h * 0.78, minDim * 0.40, 'rgba(16, 235, 178, 0.30)', 'rgba(0, 120, 90, 0)'],
  ];

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [cx, cy, r, c0, c1] of orbs) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, c0);
    g.addColorStop(0.55, c0.replace(/[\d.]+\)$/, '0.16)'));
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Crisp architectural grid & crosshairs
  const step = 48;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = (w % step) * 0.5; x < w; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = (h % step) * 0.5; y < h; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // Major crosshairs
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  const major = step * 4;
  ctx.beginPath();
  for (let x = (w % step) * 0.5; x < w; x += major) {
    for (let y = (h % step) * 0.5; y < h; y += major) {
      ctx.moveTo(x - 6, y + 0.5);
      ctx.lineTo(x + 7, y + 0.5);
      ctx.moveTo(x + 0.5, y - 6);
      ctx.lineTo(x + 0.5, y + 7);
    }
  }
  ctx.stroke();

  // Crisp luminous chromatic horizontal optical ribbon behind center
  const ribbonY = h * 0.50;
  const ribbonGrad = ctx.createLinearGradient(w * 0.08, ribbonY, w * 0.92, ribbonY);
  ribbonGrad.addColorStop(0, '#00f0ff');
  ribbonGrad.addColorStop(0.28, '#ffffff');
  ribbonGrad.addColorStop(0.55, '#ff2a85');
  ribbonGrad.addColorStop(0.8, '#ffb32c');
  ribbonGrad.addColorStop(1, '#7c3aed');
  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(w * 0.07, ribbonY - 3, w * 0.86, 6);

  // Fine parallel optical resolution stripes above & below center
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  const stripeW = Math.min(w * 0.72, 920);
  const stripeStartX = (w - stripeW) * 0.5;
  const stripeTopY = h * 0.19;
  for (let i = 0; i < 46; i++) {
    const sx = stripeStartX + (i / 46) * stripeW;
    const barW = i % 2 === 0 ? 4 : 2;
    ctx.fillStyle =
      i % 7 === 0 ? '#00f0ff' : i % 11 === 0 ? '#ff2a85' : 'rgba(255,255,255,0.62)';
    ctx.fillRect(sx, stripeTopY, barW, 18);
  }

  // Razor-sharp Editorial Display Typography (framed cleanly in open stage area)
  const stageCx = w > 980 ? w * 0.425 : w * 0.5;
  const heroSize = Math.round(Math.min(w * 0.125, h * 0.225, 186));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Primary bold white headline
  ctx.font = `900 ${heroSize}px "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('REFRACT', stageCx, h * 0.37);

  // Secondary high-contrast cyan-to-magenta gradient display line
  const subSize = Math.round(heroSize * 0.68);
  ctx.font = `800 ${subSize}px "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  const textGrad = ctx.createLinearGradient(stageCx - w * 0.32, h * 0.63, stageCx + w * 0.32, h * 0.63);
  textGrad.addColorStop(0, '#00f0ff');
  textGrad.addColorStop(0.5, '#ffffff');
  textGrad.addColorStop(1, '#ff359b');
  ctx.fillStyle = textGrad;
  ctx.fillText('LIQUID OPTICS', stageCx, h * 0.635);

  // Crisp technical metadata lines
  const monoSize = Math.max(12, Math.round(minDim * 0.0165));
  ctx.font = `600 ${monoSize}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.fillText(
    'SNELL LAW  ·  n₁ sin θ₁ = n₂ sin θ₂  ·  ANALYTICAL SDF NORMALS  ·  λ 440–660nm',
    stageCx,
    h * 0.77,
  );

  // Editorial corner framing labels & geometric rings
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.52)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w * 0.16, h * 0.5, minDim * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 42, 133, 0.55)';
  ctx.beginPath();
  ctx.arc(w * 0.84, h * 0.5, minDim * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  // Bottom optical frequency calibration bars
  const botY = h * 0.845;
  const barCount = 60;
  const totalW = Math.min(w * 0.78, 1040);
  const startX = (w - totalW) * 0.5;
  for (let i = 0; i < barCount; i++) {
    const t = i / (barCount - 1);
    const x = startX + t * totalW;
    const height = i % 5 === 0 ? 34 : 16;
    ctx.fillStyle =
      i % 10 === 0 ? '#00f0ff' : i % 10 === 5 ? '#ff2a85' : 'rgba(255,255,255,0.45)';
    ctx.fillRect(x, botY - height * 0.5, i % 5 === 0 ? 3 : 1.5, height);
  }
}

/**
 * Preset 2: Swiss Prism Stripes
 * High-contrast architectural gallery canvas with bold color bands,
 * crisp diagonal prism bars, and stark minimalist typography.
 */
function drawSwissPrismStripes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const minDim = Math.min(w, h);

  // Warm Swiss paper gallery backdrop
  ctx.fillStyle = '#f3f1ea';
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural grid
  ctx.strokeStyle = 'rgba(17, 18, 23, 0.075)';
  ctx.lineWidth = 1;
  const grid = 44;
  ctx.beginPath();
  for (let x = 0; x < w; x += grid) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = 0; y < h; y += grid) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // Bold vertical architectural color bands
  const bandPalette = ['#ef3b2d', '#0b4df5', '#f7be00', '#009f65', '#131419'];
  const bandW = Math.max(36, w * 0.058);
  const bandStartX = w * 0.08;
  for (let i = 0; i < bandPalette.length; i++) {
    ctx.fillStyle = bandPalette[i];
    ctx.fillRect(bandStartX + i * (bandW + 10), h * 0.12, bandW, h * 0.76);
  }

  // Crisp diagonal prism stripe ribbons across center-right
  ctx.save();
  ctx.translate(w * 0.62, h * 0.50);
  ctx.rotate(-Math.PI / 6);
  const stripeColors = [
    '#131419',
    '#f3f1ea',
    '#ef3b2d',
    '#f7be00',
    '#009f65',
    '#0b4df5',
    '#131419',
    '#f3f1ea',
    '#ff2a85',
    '#00c2d1',
  ];
  const sH = Math.max(18, minDim * 0.036);
  const totalH = stripeColors.length * sH;
  for (let i = 0; i < stripeColors.length; i++) {
    ctx.fillStyle = stripeColors[i];
    ctx.fillRect(-w * 0.7, -totalH * 0.5 + i * sH, w * 1.4, sH);
  }
  ctx.restore();

  // High-contrast circular Swiss modernist focal disc
  ctx.fillStyle = '#131419';
  ctx.beginPath();
  ctx.arc(w * 0.50, h * 0.50, minDim * 0.16, 0, Math.PI * 2);
  ctx.fill();

  // Sharp concentric white rings inside the disc
  ctx.strokeStyle = '#f3f1ea';
  ctx.lineWidth = 3;
  for (let r = 0.05; r <= 0.135; r += 0.028) {
    ctx.beginPath();
    ctx.arc(w * 0.50, h * 0.50, minDim * r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crisp Swiss display typography
  const titleSize = Math.round(Math.min(w * 0.12, h * 0.20, 168));
  ctx.font = `900 ${titleSize}px "Helvetica Neue", "Inter", Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#131419';
  ctx.fillText('PRISM', w * 0.08, h * 0.135);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('OPTICS', w > 980 ? w * 0.77 : w * 0.92, h * 0.875);

  // Stark horizontal calibration rule + black/white zebra bars
  const ruleY = h * 0.50;
  ctx.fillStyle = '#131419';
  ctx.fillRect(w * 0.06, ruleY - 2, w * 0.88, 4);

  const monoSize = Math.max(12, Math.round(minDim * 0.017));
  ctx.font = `700 ${monoSize}px ui-monospace, Consolas, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#131419';
  ctx.fillText('SWISS ARCHIVE // CHROMATIC DISPERSION INDEX 1.52', w * 0.08, h * 0.92);
}

/**
 * Preset 3: Aurora Botanical
 * Rich deep nocturnal aurora color fields with sharp geometric rings,
 * sweeping luminous organic ribbons, and crisp focal typography.
 */
function drawAuroraBotanical(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const minDim = Math.min(w, h);

  // Deep twilight sky base
  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, '#040a10');
  base.addColorStop(0.5, '#071420');
  base.addColorStop(1, '#09091a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Sweeping luminous aurora curtains
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const glows: Array<[number, number, number, number, string]> = [
    [w * 0.22, h * 0.42, minDim * 0.65, 1.35, 'rgba(16, 245, 168, 0.42)'],
    [w * 0.52, h * 0.34, minDim * 0.62, 1.25, 'rgba(6, 182, 212, 0.46)'],
    [w * 0.76, h * 0.56, minDim * 0.58, 1.2, 'rgba(168, 85, 247, 0.48)'],
    [w * 0.44, h * 0.72, minDim * 0.52, 1.3, 'rgba(251, 113, 133, 0.38)'],
  ];

  for (const [cx, cy, r, stretchX, color] of glows) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(stretchX, 0.85);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, color);
    g.addColorStop(0.5, color.replace(/[\d.]+\)$/, '0.14)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Flowing botanical aurora ribbons
  const ribbonDefs: Array<[number, string, number]> = [
    [0.34, '#22f5b4', 3.0],
    [0.41, '#38bdf8', 2.2],
    [0.50, '#f4f8ff', 2.5],
    [0.59, '#c084fc', 2.2],
    [0.67, '#fb7185', 2.8],
  ];
  for (let i = 0; i < ribbonDefs.length; i++) {
    const [yFrac, stroke, lw] = ribbonDefs[i];
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(0, h * yFrac);
    ctx.bezierCurveTo(
      w * 0.28,
      h * (yFrac - 0.16 + i * 0.03),
      w * 0.65,
      h * (yFrac + 0.18 - i * 0.025),
      w,
      h * (yFrac - 0.05),
    );
    ctx.stroke();
  }
  ctx.restore();

  // Razor-sharp concentric botanical/orbital geometry
  const cx = w * 0.5;
  const cy = h * 0.5;
  for (let i = 1; i <= 7; i++) {
    const radius = minDim * (0.09 + i * 0.062);
    ctx.strokeStyle =
      i % 2 === 0 ? 'rgba(220, 255, 245, 0.34)' : 'rgba(56, 189, 248, 0.26)';
    ctx.lineWidth = i === 3 || i === 5 ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radial botanical petal arcs
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.25;
  const petals = 12;
  for (let i = 0; i < petals; i++) {
    ctx.rotate((Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.ellipse(minDim * 0.19, 0, minDim * 0.19, minDim * 0.055, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp luminous focal typography
  const heroSize = Math.round(Math.min(w * 0.115, h * 0.19, 156));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `300 ${heroSize}px "Georgia", "Times New Roman", serif`;
  ctx.fillStyle = '#f2fffc';
  ctx.fillText('AETHER', cx, cy - heroSize * 0.18);

  const subSize = Math.max(15, Math.round(minDim * 0.026));
  ctx.font = `600 ${subSize}px "Inter", "Segoe UI", Arial, sans-serif`;
  ctx.fillStyle = 'rgba(150, 255, 232, 0.92)';
  ctx.fillText('AURORA  ·  CAUSTIC  FIELD  ·  BOTANICAL', cx, cy + heroSize * 0.44);
}

/**
 * Preset 4: Clean Dark Grid
 * Minimalist pro studio optical calibration grid with crisp neon geometry
 * and precision optical test targets.
 */
function drawCleanDarkGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  const minDim = Math.min(w, h);

  ctx.fillStyle = '#080a0f';
  ctx.fillRect(0, 0, w, h);

  // Subtle vignette glow in center
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, minDim * 0.72);
  vig.addColorStop(0, 'rgba(0, 240, 255, 0.085)');
  vig.addColorStop(0.6, 'rgba(124, 58, 237, 0.04)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const minor = 24;
  const major = 96;
  const ox = (w % major) * 0.5;
  const oy = (h % major) * 0.5;

  // Minor grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox % minor; x < w; x += minor) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = oy % minor; y < h; y += minor) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // Major grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  for (let x = ox; x < w; x += major) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
  }
  for (let y = oy; y < h; y += major) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
  }
  ctx.stroke();

  // Coordinate numbers along major axes
  ctx.font = '600 11px ui-monospace, Consolas, monospace';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let idx = 0;
  for (let x = ox; x < w; x += major) {
    ctx.fillText(String(idx).padStart(2, '0'), x + 5, 10);
    idx++;
  }

  // Precision neon accent geometry
  const cx = w * 0.5;
  const cy = h * 0.5;

  // Cyan center optical target circles
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 2;
  for (const frac of [0.10, 0.19, 0.29]) {
    ctx.beginPath();
    ctx.arc(cx, cy, minDim * frac, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Acid lime diagonal calibration vectors
  ctx.strokeStyle = '#b4ff39';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.85);
  ctx.lineTo(w * 0.88, h * 0.15);
  ctx.moveTo(w * 0.12, h * 0.15);
  ctx.lineTo(w * 0.88, h * 0.85);
  ctx.stroke();

  // Hot magenta wireframe diamond around center
  const dSize = minDim * 0.34;
  ctx.strokeStyle = '#ff2e93';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - dSize);
  ctx.lineTo(cx + dSize, cy);
  ctx.lineTo(cx, cy + dSize);
  ctx.lineTo(cx - dSize, cy);
  ctx.closePath();
  ctx.stroke();

  // Crisp optical checkerboard strip (reveals refraction curvature cleanly)
  const cell = 14;
  const stripCols = 34;
  const stripW = stripCols * cell;
  const sx = cx - stripW * 0.5;
  const sy = h * 0.78;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < stripCols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#121620';
      ctx.fillRect(sx + c * cell, sy + r * cell, cell, cell);
    }
  }

  // Crisp studio labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(15, Math.round(minDim * 0.024))}px ui-monospace, Consolas, monospace`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('OPTICAL BENCH // SNELL CALIBRATION GRID', cx, h * 0.16);
}
