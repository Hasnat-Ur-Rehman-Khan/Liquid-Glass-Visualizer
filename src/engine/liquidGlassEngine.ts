import {
  SHAPE_INDEX,
  hexToRgbNormalized,
  type BackgroundPreset,
  type GlassShape,
  type OpticsParams,
} from '../types/optics';
import { renderBackgroundToCanvas } from './backgroundRenderer';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from './liquidGlassShader';

export interface EngineDiagnostics {
  webgl2Supported: boolean;
  shaderCompiled: boolean;
  error: string | null;
  bgUploadCount: number;
  frameCount: number;
  glassX: number;
  glassY: number;
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  preset: BackgroundPreset;
}

interface UniformLocations {
  uBgTex: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uDpr: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uShape: WebGLUniformLocation | null;
  uGlassCenter: WebGLUniformLocation | null;
  uGlassHalfSize: WebGLUniformLocation | null;
  uCornerRadius: WebGLUniformLocation | null;
  uIor: WebGLUniformLocation | null;
  uBevel: WebGLUniformLocation | null;
  uDispersion: WebGLUniformLocation | null;
  uFrost: WebGLUniformLocation | null;
  uRipple: WebGLUniformLocation | null;
  uIdlePhase: WebGLUniformLocation | null;
  uShadowCaustics: WebGLUniformLocation | null;
  uSmokedDensity: WebGLUniformLocation | null;
  uEdgeCatchGlow: WebGLUniformLocation | null;
  uMicroGrain: WebGLUniformLocation | null;
  uTintColor: WebGLUniformLocation | null;
  uTintOpacity: WebGLUniformLocation | null;
  uGlowEnabled: WebGLUniformLocation | null;
  uGlowColorA: WebGLUniformLocation | null;
  uGlowColorB: WebGLUniformLocation | null;
  uGlowPos: WebGLUniformLocation | null;
  uGlowSize: WebGLUniformLocation | null;
  uGlowStretch: WebGLUniformLocation | null;
  uGlowRot: WebGLUniformLocation | null;
  uGlowSoftness: WebGLUniformLocation | null;
  uGlowIntensity: WebGLUniformLocation | null;
  uMousePos: WebGLUniformLocation | null;
  uHoverActive: WebGLUniformLocation | null;
  uHoverRipple: WebGLUniformLocation | null;
  uSlosh: WebGLUniformLocation | null;
  uWobbleEnergy: WebGLUniformLocation | null;
  uWobblePhase: WebGLUniformLocation | null;
  uGrabbed: WebGLUniformLocation | null;
}

declare global {
  interface Window {
    __AETHER_OPTICS__?: {
      getDiagnostics: () => EngineDiagnostics;
    };
  }
}

export class LiquidGlassEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly paramsRef: { current: OpticsParams };
  private readonly onFpsUpdate: (fps: number) => void;
  private readonly onOverlayTransform?: (
    x: number,
    y: number,
    halfW: number,
    halfH: number,
    shape: GlassShape,
  ) => void;
  private readonly onError?: (message: string) => void;

  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private bgTexture: WebGLTexture | null = null;
  private uniforms: UniformLocations | null = null;

  private readonly bgCanvas: HTMLCanvasElement;
  private currentPreset: BackgroundPreset = 'editorial';
  private customImage: HTMLImageElement | null = null;

  private cssWidth = 1;
  private cssHeight = 1;
  private dpr = 1;

  // Mutable physics & pointer state (ZERO React state overhead)
  private glassX = 0;
  private glassY = 0;
  private targetX = 0;
  private targetY = 0;
  private velX = 0;
  private velY = 0;
  private initializedPosition = false;

  private isDragging = false;
  private activePointerId: number | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;
  private grabbedSmooth = 0;

  private mouseX = 0;
  private mouseY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerInsideCanvas = false;
  private hoverActive = 0;
  private hoverRipple = 0;

  // Spring-damped 2D liquid slosh & wobble oscillator
  private sloshX = 0;
  private sloshY = 0;
  private sloshVx = 0;
  private sloshVy = 0;
  private wobbleEnergy = 0;
  private wobblePhase = 0;

  // Smoothly integrated time & idle light orbit phase
  private elapsedTime = 0;
  private idlePhase = 2.35; // Classic top-left studio lighting angle at t = 0

  // Real-time analytical backlit glow live coordinates & spring physics
  private glowX = 0;
  private glowY = 0;
  private glowVx = 0;
  private glowVy = 0;
  private glowOrbitPhase = 0.65;

  // Cached hex -> RGB conversions (avoids per-frame string parsing)
  private lastTintHex = '';
  private tintRgb: [number, number, number] = [0.9, 0.95, 1.0];
  private lastGlowHexA = '';
  private glowRgbA: [number, number, number] = [1.0, 0.14, 0.6];
  private lastGlowHexB = '';
  private glowRgbB: [number, number, number] = [0.55, 0.22, 0.96];

  // Cached overlay DOM transform to avoid redundant style writes
  private lastOvX = -9999;
  private lastOvY = -9999;
  private lastOvW = -1;
  private lastOvH = -1;
  private lastOvShape: GlassShape | null = null;

  // Loop & telemetry
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private fpsAccumFrames = 0;
  private fpsLastReportTime = 0;
  private frameCount = 0;
  private bgUploadCount = 0;
  private shaderCompiled = false;
  private lastError: string | null = null;
  private destroyed = false;

  constructor(options: {
    canvas: HTMLCanvasElement;
    paramsRef: { current: OpticsParams };
    initialPreset: BackgroundPreset;
    onFpsUpdate: (fps: number) => void;
    onOverlayTransform?: (
      x: number,
      y: number,
      halfW: number,
      halfH: number,
      shape: GlassShape,
    ) => void;
    onError?: (message: string) => void;
  }) {
    this.canvas = options.canvas;
    this.paramsRef = options.paramsRef;
    this.currentPreset = options.initialPreset;
    this.onFpsUpdate = options.onFpsUpdate;
    this.onOverlayTransform = options.onOverlayTransform;
    this.onError = options.onError;

    this.bgCanvas = document.createElement('canvas');

    this.initWebGL();
    this.handleResize();
    this.bindEvents();

    window.__AETHER_OPTICS__ = {
      getDiagnostics: () => this.getDiagnostics(),
    };

    if (this.shaderCompiled) {
      this.startLoop();
    }
  }

  public getDiagnostics(): EngineDiagnostics {
    return {
      webgl2Supported: this.gl !== null,
      shaderCompiled: this.shaderCompiled,
      error: this.lastError,
      bgUploadCount: this.bgUploadCount,
      frameCount: this.frameCount,
      glassX: this.glassX,
      glassY: this.glassY,
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      dpr: this.dpr,
      preset: this.currentPreset,
    };
  }

  public setBackgroundPreset(preset: BackgroundPreset): void {
    if (this.destroyed) return;
    if (preset === this.currentPreset && preset !== 'custom') return;
    this.currentPreset = preset;
    this.rebuildAndUploadBackground();
  }

  public setCustomImage(img: HTMLImageElement): void {
    if (this.destroyed) return;
    this.customImage = img;
    this.currentPreset = 'custom';
    this.rebuildAndUploadBackground();
  }

  public centerGlass(): void {
    this.targetX = this.cssWidth * 0.5;
    this.targetY = this.cssHeight * 0.5;
    this.wobbleEnergy = Math.min(this.wobbleEnergy + 0.45, 1.2);
  }

  private initWebGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      this.reportError('WebGL2 is not available in this browser.');
      return;
    }

    this.gl = gl;

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE, 'vertex');
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE, 'fragment');
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      this.reportError('Failed to allocate WebGL2 shader program.');
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) || 'Unknown program link error';
      gl.deleteProgram(program);
      this.reportError(`Shader link error: ${log}`);
      return;
    }

    this.program = program;
    this.shaderCompiled = true;

    const vao = gl.createVertexArray();
    this.vao = vao;
    gl.bindVertexArray(vao);

    // Cache every uniform location once up front
    this.uniforms = {
      uBgTex: gl.getUniformLocation(program, 'uBgTex'),
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uDpr: gl.getUniformLocation(program, 'uDpr'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uShape: gl.getUniformLocation(program, 'uShape'),
      uGlassCenter: gl.getUniformLocation(program, 'uGlassCenter'),
      uGlassHalfSize: gl.getUniformLocation(program, 'uGlassHalfSize'),
      uCornerRadius: gl.getUniformLocation(program, 'uCornerRadius'),
      uIor: gl.getUniformLocation(program, 'uIor'),
      uBevel: gl.getUniformLocation(program, 'uBevel'),
      uDispersion: gl.getUniformLocation(program, 'uDispersion'),
      uFrost: gl.getUniformLocation(program, 'uFrost'),
      uRipple: gl.getUniformLocation(program, 'uRipple'),
      uIdlePhase: gl.getUniformLocation(program, 'uIdlePhase'),
      uShadowCaustics: gl.getUniformLocation(program, 'uShadowCaustics'),
      uSmokedDensity: gl.getUniformLocation(program, 'uSmokedDensity'),
      uEdgeCatchGlow: gl.getUniformLocation(program, 'uEdgeCatchGlow'),
      uMicroGrain: gl.getUniformLocation(program, 'uMicroGrain'),
      uTintColor: gl.getUniformLocation(program, 'uTintColor'),
      uTintOpacity: gl.getUniformLocation(program, 'uTintOpacity'),
      uGlowEnabled: gl.getUniformLocation(program, 'uGlowEnabled'),
      uGlowColorA: gl.getUniformLocation(program, 'uGlowColorA'),
      uGlowColorB: gl.getUniformLocation(program, 'uGlowColorB'),
      uGlowPos: gl.getUniformLocation(program, 'uGlowPos'),
      uGlowSize: gl.getUniformLocation(program, 'uGlowSize'),
      uGlowStretch: gl.getUniformLocation(program, 'uGlowStretch'),
      uGlowRot: gl.getUniformLocation(program, 'uGlowRot'),
      uGlowSoftness: gl.getUniformLocation(program, 'uGlowSoftness'),
      uGlowIntensity: gl.getUniformLocation(program, 'uGlowIntensity'),
      uMousePos: gl.getUniformLocation(program, 'uMousePos'),
      uHoverActive: gl.getUniformLocation(program, 'uHoverActive'),
      uHoverRipple: gl.getUniformLocation(program, 'uHoverRipple'),
      uSlosh: gl.getUniformLocation(program, 'uSlosh'),
      uWobbleEnergy: gl.getUniformLocation(program, 'uWobbleEnergy'),
      uWobblePhase: gl.getUniformLocation(program, 'uWobblePhase'),
      uGrabbed: gl.getUniformLocation(program, 'uGrabbed'),
    };

    // Allocate mipmapped WebGLTexture for offscreen 2D background canvas
    const tex = gl.createTexture();
    this.bgTexture = tex;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.useProgram(program);
    gl.uniform1i(this.uniforms.uBgTex, 0);
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    source: string,
    label: string,
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) {
      this.reportError(`Failed to allocate ${label} shader.`);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Unknown compile error';
      gl.deleteShader(shader);
      this.reportError(`${label} shader compile error: ${log}`);
      return null;
    }
    return shader;
  }

  private reportError(message: string): void {
    this.lastError = message;
    this.shaderCompiled = false;
    console.error(`[AetherOptics] ${message}`);
    this.onError?.(message);
  }

  private rebuildAndUploadBackground(): void {
    const gl = this.gl;
    if (!gl || !this.bgTexture) return;

    renderBackgroundToCanvas({
      canvas: this.bgCanvas,
      cssWidth: this.cssWidth,
      cssHeight: this.cssHeight,
      dpr: this.dpr,
      preset: this.currentPreset,
      customImage: this.customImage,
    });

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.bgCanvas,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    this.bgUploadCount++;
  }

  private getHalfSizeCss(): [number, number] {
    const params = this.paramsRef.current;
    const minDim = Math.min(this.cssWidth, this.cssHeight);
    // Clean responsive baseline scaled by user Size slider
    const baseScale = Math.max(0.72, Math.min(1.22, minDim / 780)) * params.size;
    return [212 * baseScale, 134 * baseScale];
  }

  // Exact JS SDF matching GLSL evalShapeDist for accurate grab hit-testing
  private evalHitDistanceCss(clientX: number, clientY: number): number {
    const params = this.paramsRef.current;
    const [hx, hy] = this.getHalfSizeCss();
    const px = clientX - this.glassX;
    // Flip Y only matters for asymmetric shapes; our 3 shapes are symmetric in Y
    const py = clientY - this.glassY;

    if (params.shape === 'marble' || params.shape === 'classic-marble') {
      const radius = Math.min(hx, hy) * 1.18;
      return Math.hypot(px, py) - radius;
    }

    if (params.shape === 'pill' || params.shape === 'solid-pill') {
      const pillH = hy * (0.66 + 0.22 * params.cornerRadius);
      const pillW = hx * 1.24;
      const spineHalf = Math.max(pillW - pillH, 0);
      const clampedX = Math.max(-spineHalf, Math.min(spineHalf, px));
      return Math.hypot(px - clampedX, py) - pillH;
    }

    // Crystal Slab & 3D Solid Slab rounded rectangle footprint
    const minHalf = Math.min(hx, hy);
    const r = Math.max(6, Math.min(minHalf * 0.95, params.cornerRadius * minHalf * 0.92));
    const bx = Math.max(hx - r, 0);
    const by = Math.max(hy - r, 0);
    const qx = Math.abs(px) - bx;
    const qy = Math.abs(py) - by;
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
  }

  private clampGlassTarget(x: number, y: number): [number, number] {
    const marginX = Math.min(this.cssWidth * 0.14, 72);
    const marginY = Math.min(this.cssHeight * 0.14, 64);
    return [
      Math.max(marginX, Math.min(this.cssWidth - marginX, x)),
      Math.max(marginY, Math.min(this.cssHeight - marginY, y)),
    ];
  }

  private readonly handleResize = (): void => {
    if (this.destroyed) return;
    const oldW = this.cssWidth;
    const oldH = this.cssHeight;

    const rect = this.canvas.getBoundingClientRect();
    const newW = Math.max(1, Math.round(rect.width || window.innerWidth));
    const newH = Math.max(1, Math.round(rect.height || window.innerHeight));
    const newDpr = Math.min(window.devicePixelRatio || 1, 2);

    const sizeChanged = newW !== this.cssWidth || newH !== this.cssHeight || newDpr !== this.dpr;
    this.cssWidth = newW;
    this.cssHeight = newH;
    this.dpr = newDpr;

    if (!this.initializedPosition) {
      // Slightly left-of-center when viewport is wide so the right dock doesn't overlap the glass
      const initX = newW > 960 ? newW * 0.44 : newW * 0.5;
      const initY = newH * 0.5;
      this.glassX = initX;
      this.glassY = initY;
      this.targetX = initX;
      this.targetY = initY;
      this.mouseX = initX - 40;
      this.mouseY = initY - 30;
      this.lastMouseX = this.mouseX;
      this.lastMouseY = this.mouseY;
      this.glowX = initX + 120;
      this.glowY = initY + 75;
      this.initializedPosition = true;
    } else if (oldW > 1 && oldH > 1) {
      const rx = this.glassX / oldW;
      const ry = this.glassY / oldH;
      const [cx, cy] = this.clampGlassTarget(rx * newW, ry * newH);
      this.glassX = cx;
      this.glassY = cy;
      this.targetX = cx;
      this.targetY = cy;
    }

    const pixelW = Math.max(1, Math.round(newW * newDpr));
    const pixelH = Math.max(1, Math.round(newH * newDpr));

    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }

    if (this.gl) {
      this.gl.viewport(0, 0, pixelW, pixelH);
      if (sizeChanged || this.bgUploadCount === 0) {
        this.rebuildAndUploadBackground();
      }
    }
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const x = e.clientX;
    const y = e.clientY;
    this.mouseX = x;
    this.mouseY = y;
    this.lastMouseX = x;
    this.lastMouseY = y;
    this.pointerInsideCanvas = true;

    const hitDist = this.evalHitDistanceCss(x, y);
    if (hitDist <= 14) {
      this.isDragging = true;
      this.activePointerId = e.pointerId;
      this.dragOffsetX = this.glassX - x;
      this.dragOffsetY = this.glassY - y;
      this.targetX = this.glassX;
      this.targetY = this.glassY;
      // Subtle pickup ripple impulse (gated by Hover Reactivity) + physical grab wobble
      if (this.paramsRef.current.hoverEnabled && this.paramsRef.current.hoverIntensity > 0.001) {
        this.hoverRipple = Math.min(this.hoverRipple + 0.55, 1.15);
      }
      this.wobbleEnergy = Math.min(this.wobbleEnergy + 0.25, 1.25);
      this.canvas.style.cursor = 'grabbing';
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure in synthetic test environments
      }
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const x = e.clientX;
    const y = e.clientY;
    const dx = x - this.lastMouseX;
    const dy = y - this.lastMouseY;
    this.lastMouseX = x;
    this.lastMouseY = y;
    this.mouseX = x;
    this.mouseY = y;
    this.pointerInsideCanvas = true;

    const moveSpeed = Math.hypot(dx, dy);

    const hoverGain = this.paramsRef.current.hoverEnabled
      ? this.paramsRef.current.hoverIntensity
      : 0;

    if (this.isDragging && (this.activePointerId === null || e.pointerId === this.activePointerId)) {
      const [clampedX, clampedY] = this.clampGlassTarget(
        x + this.dragOffsetX,
        y + this.dragOffsetY,
      );
      this.targetX = clampedX;
      this.targetY = clampedY;
      if (hoverGain > 0.001) {
        this.hoverRipple = Math.min(this.hoverRipple + moveSpeed * 0.014, 1.1);
      }
      return;
    }

    const hitDist = this.evalHitDistanceCss(x, y);
    const overGlass = hitDist <= 14;
    this.canvas.style.cursor = overGlass ? 'grab' : 'default';

    // Hovering / sweeping cursor over or near glass triggers localized optical ripple ONLY when enabled
    if (hoverGain > 0.001 && hitDist < 90 && moveSpeed > 0.2) {
      const proximity = Math.max(0, 1 - Math.max(hitDist, 0) / 90);
      this.hoverRipple = Math.min(this.hoverRipple + moveSpeed * 0.018 * proximity, 1.0);
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;

    this.isDragging = false;
    this.activePointerId = null;

    // Gentle momentum glide target on release + organic liquid wobble impulse
    const glideX = this.glassX + this.velX * 0.075;
    const glideY = this.glassY + this.velY * 0.075;
    const [cx, cy] = this.clampGlassTarget(glideX, glideY);
    this.targetX = cx;
    this.targetY = cy;

    const releaseSpeed = Math.hypot(this.velX, this.velY);
    if (releaseSpeed > 30) {
      this.wobbleEnergy = Math.min(this.wobbleEnergy + Math.min(releaseSpeed / 1200, 0.75), 1.4);
    }

    const hitDist = this.evalHitDistanceCss(e.clientX, e.clientY);
    this.canvas.style.cursor = hitDist <= 14 ? 'grab' : 'default';

    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failure
    }
  };

  private readonly handlePointerLeave = (): void => {
    if (!this.isDragging) {
      this.pointerInsideCanvas = false;
      this.canvas.style.cursor = 'default';
    }
  };

  private readonly handleDoubleClick = (e: MouseEvent): void => {
    const hitDist = this.evalHitDistanceCss(e.clientX, e.clientY);
    if (hitDist > 14) {
      const [cx, cy] = this.clampGlassTarget(e.clientX, e.clientY);
      this.targetX = cx;
      this.targetY = cy;
      this.wobbleEnergy = Math.min(this.wobbleEnergy + 0.55, 1.25);
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize, { passive: true });
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('dblclick', this.handleDoubleClick);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    this.fpsLastReportTime = this.lastFrameTime;
    this.fpsAccumFrames = 0;

    const tick = (now: number) => {
      if (this.destroyed) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDt = (now - this.lastFrameTime) / 1000;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.lastFrameTime = now;

      this.stepPhysics(dt);
      this.renderFrame();

      this.frameCount++;
      this.fpsAccumFrames++;
      const fpsElapsed = now - this.fpsLastReportTime;
      if (fpsElapsed >= 250) {
        const fps = Math.round((this.fpsAccumFrames * 1000) / fpsElapsed);
        this.onFpsUpdate(fps);
        this.fpsAccumFrames = 0;
        this.fpsLastReportTime = now;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stepPhysics(dt: number): void {
    const params = this.paramsRef.current;

    this.elapsedTime += dt;
    // Smoothly integrate idle light orbit angle (no jumps when adjusting idleMotion slider)
    this.idlePhase += dt * params.idleMotion * 0.92;

    const prevVx = this.velX;
    const prevVy = this.velY;

    // Smooth critically-damped position tracking while dragging, organic glide when released
    const followRate = this.isDragging ? 34.0 : 11.5;
    const alpha = 1 - Math.exp(-followRate * dt);
    const nextX = this.glassX + (this.targetX - this.glassX) * alpha;
    const nextY = this.glassY + (this.targetY - this.glassY) * alpha;

    this.velX = (nextX - this.glassX) / dt;
    this.velY = (nextY - this.glassY) / dt;
    this.glassX = nextX;
    this.glassY = nextY;

    // Acceleration feeds spring-damped 2D liquid slosh oscillator
    const accX = (this.velX - prevVx) / dt;
    const accY = (this.velY - prevVy) / dt;

    // Convert DOM Y-down velocity/accel to WebGL Y-up slosh vector
    const impulseX = Math.max(-18, Math.min(18, (-accX * 0.00055 - this.velX * 0.0022)));
    const impulseY = Math.max(-18, Math.min(18, (accY * 0.00055 + this.velY * 0.0022)));

    // Underdamped harmonic spring: w^2 = 165, damping = 7.4 -> lush liquid settle
    const stiffness = 165.0;
    const damping = 7.4;
    const sloshAx = -stiffness * this.sloshX - damping * this.sloshVx + impulseX * 26.0;
    const sloshAy = -stiffness * this.sloshY - damping * this.sloshVy + impulseY * 26.0;

    this.sloshVx += sloshAx * dt;
    this.sloshVy += sloshAy * dt;
    this.sloshX = Math.max(-1.6, Math.min(1.6, this.sloshX + this.sloshVx * dt));
    this.sloshY = Math.max(-1.6, Math.min(1.6, this.sloshY + this.sloshVy * dt));

    // Speed pumps wobble energy; decays smoothly to calm crystal when still
    const speed = Math.hypot(this.velX, this.velY);
    const speedPump = Math.min(speed / 950, 1.25);
    if (speedPump > this.wobbleEnergy) {
      this.wobbleEnergy += (speedPump - this.wobbleEnergy) * (1 - Math.exp(-16 * dt));
    } else {
      this.wobbleEnergy *= Math.exp(-3.1 * dt);
    }
    if (this.wobbleEnergy < 0.0005) this.wobbleEnergy = 0;

    this.wobblePhase += dt * (8.5 + this.wobbleEnergy * 6.5);

    // Smooth grab lift
    const grabTarget = this.isDragging ? 1 : 0;
    this.grabbedSmooth += (grabTarget - this.grabbedSmooth) * (1 - Math.exp(-14 * dt));

    // Smooth hover presence & localized ripple decay — strictly zeroed when Hover Reactivity is OFF
    const hoverGain = params.hoverEnabled ? params.hoverIntensity : 0;
    if (hoverGain <= 0.0005) {
      this.hoverActive = 0;
      this.hoverRipple = 0;
    } else {
      let hoverTarget = 0;
      if (this.pointerInsideCanvas || this.isDragging) {
        const distToGlass = Math.hypot(this.mouseX - this.glassX, this.mouseY - this.glassY);
        const [hx, hy] = this.getHalfSizeCss();
        const influenceRadius = Math.hypot(hx, hy) * 1.9;
        hoverTarget = Math.max(0, Math.min(1, 1 - distToGlass / Math.max(influenceRadius, 120)));
        if (this.isDragging) hoverTarget = Math.max(hoverTarget, 0.85);
      }
      this.hoverActive += (hoverTarget - this.hoverActive) * (1 - Math.exp(-9.5 * dt));
      this.hoverRipple *= Math.exp(-4.6 * dt);
      if (this.hoverRipple < 0.0005) this.hoverRipple = 0;
    }

    // ── REAL-TIME BACKLIT GLOW MOTION PHYSICS (4 MODES, ZERO REACT RENDERS) ──
    const [hxCss, hyCss] = this.getHalfSizeCss();
    if (params.glowMotionMode === 'orbit') {
      this.glowOrbitPhase += dt * params.glowOrbitSpeed * 1.08;
      const ph = this.glowOrbitPhase;
      const reach = params.glowOrbitReach;
      // Smooth organic Lissajous/figure-8 drift sweeping across corners & edges
      const targetGx = this.glassX + Math.cos(ph) * hxCss * (0.42 + 0.92 * reach);
      const targetGy = this.glassY + Math.sin(ph * 1.5 + 0.35) * hyCss * (0.42 + 0.96 * reach);
      const gAlpha = 1 - Math.exp(-10.5 * dt);
      this.glowX += (targetGx - this.glowX) * gAlpha;
      this.glowY += (targetGy - this.glowY) * gAlpha;
      this.glowVx = 0;
      this.glowVy = 0;
    } else if (params.glowMotionMode === 'cursor') {
      // Silky damped harmonic spring chasing user's pointer behind the glass
      const targetGx = this.pointerInsideCanvas || this.isDragging ? this.mouseX : this.glassX;
      const targetGy = this.pointerInsideCanvas || this.isDragging ? this.mouseY : this.glassY;
      const k = 68.0;
      const damp = 13.5;
      const ax = (targetGx - this.glowX) * k - this.glowVx * damp;
      const ay = (targetGy - this.glowY) * k - this.glowVy * damp;
      this.glowVx += ax * dt;
      this.glowVy += ay * dt;
      this.glowX += this.glowVx * dt;
      this.glowY += this.glowVy * dt;
    } else if (params.glowMotionMode === 'pin') {
      // Edge / Corner Pin: locked cleanly relative to the glass card's live position
      const targetGx = this.glassX + params.glowPinX * hxCss;
      const targetGy = this.glassY + params.glowPinY * hyCss;
      const gAlpha = 1 - Math.exp(-24.0 * dt);
      this.glowX += (targetGx - this.glowX) * gAlpha;
      this.glowY += (targetGy - this.glowY) * gAlpha;
      this.glowVx = 0;
      this.glowVy = 0;
    } else {
      // 'anchored' (Drag Card Over Glow): fixed on stage so dragging card sweeps over the beam
      const stageCx = this.cssWidth > 980 ? this.cssWidth * 0.44 : this.cssWidth * 0.5;
      const stageCy = this.cssHeight * 0.5;
      const span = Math.min(this.cssWidth, this.cssHeight) * 0.32;
      const targetGx = stageCx + params.glowPinX * span;
      const targetGy = stageCy + params.glowPinY * span;
      const gAlpha = 1 - Math.exp(-16.0 * dt);
      this.glowX += (targetGx - this.glowX) * gAlpha;
      this.glowY += (targetGy - this.glowY) * gAlpha;
      this.glowVx = 0;
      this.glowVy = 0;
    }
  }

  private renderFrame(): void {
    const gl = this.gl;
    const u = this.uniforms;
    if (!gl || !this.program || !u) return;

    const params = this.paramsRef.current;

    if (params.tintColor !== this.lastTintHex) {
      this.lastTintHex = params.tintColor;
      this.tintRgb = hexToRgbNormalized(params.tintColor);
    }
    if (params.glowColorA !== this.lastGlowHexA) {
      this.lastGlowHexA = params.glowColorA;
      this.glowRgbA = hexToRgbNormalized(params.glowColorA);
    }
    if (params.glowColorB !== this.lastGlowHexB) {
      this.lastGlowHexB = params.glowColorB;
      this.glowRgbB = hexToRgbNormalized(params.glowColorB);
    }

    const [hxCss, hyCss] = this.getHalfSizeCss();
    const dpr = this.dpr;
    const pixelW = this.canvas.width;
    const pixelH = this.canvas.height;

    // Sync optional floating Card Content Overlay directly via DOM ref (zero React re-renders)
    if (
      this.onOverlayTransform &&
      (Math.abs(this.glassX - this.lastOvX) > 0.04 ||
        Math.abs(this.glassY - this.lastOvY) > 0.04 ||
        Math.abs(hxCss - this.lastOvW) > 0.04 ||
        Math.abs(hyCss - this.lastOvH) > 0.04 ||
        params.shape !== this.lastOvShape)
    ) {
      this.lastOvX = this.glassX;
      this.lastOvY = this.glassY;
      this.lastOvW = hxCss;
      this.lastOvH = hyCss;
      this.lastOvShape = params.shape;
      this.onOverlayTransform(this.glassX, this.glassY, hxCss, hyCss, params.shape);
    }

    // Convert CSS top-left coordinates to WebGL physical bottom-left coordinates
    const glassGlX = this.glassX * dpr;
    const glassGlY = pixelH - this.glassY * dpr;
    const mouseGlX = this.mouseX * dpr;
    const mouseGlY = pixelH - this.mouseY * dpr;
    const glowGlX = this.glowX * dpr;
    const glowGlY = pixelH - this.glowY * dpr;

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.uniform2f(u.uResolution, pixelW, pixelH);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform1f(u.uTime, this.elapsedTime);

    gl.uniform1i(u.uShape, SHAPE_INDEX[params.shape]);
    gl.uniform2f(u.uGlassCenter, glassGlX, glassGlY);
    gl.uniform2f(u.uGlassHalfSize, hxCss * dpr, hyCss * dpr);
    gl.uniform1f(u.uCornerRadius, params.cornerRadius);

    gl.uniform1f(u.uIor, params.ior);
    gl.uniform1f(u.uBevel, params.bevel);
    gl.uniform1f(u.uDispersion, params.dispersion);
    gl.uniform1f(u.uFrost, params.frost);
    gl.uniform1f(u.uRipple, params.ripple);
    gl.uniform1f(u.uIdlePhase, this.idlePhase);
    gl.uniform1f(u.uShadowCaustics, params.shadowCaustics);
    gl.uniform1f(u.uSmokedDensity, params.smokedDensity);
    gl.uniform1f(u.uEdgeCatchGlow, params.edgeCatchGlow);
    gl.uniform1f(u.uMicroGrain, params.microGrain);
    gl.uniform3f(u.uTintColor, this.tintRgb[0], this.tintRgb[1], this.tintRgb[2]);
    gl.uniform1f(u.uTintOpacity, params.tintOpacity);

    gl.uniform1f(u.uGlowEnabled, params.glowEnabled ? 1.0 : 0.0);
    gl.uniform3f(u.uGlowColorA, this.glowRgbA[0], this.glowRgbA[1], this.glowRgbA[2]);
    gl.uniform3f(u.uGlowColorB, this.glowRgbB[0], this.glowRgbB[1], this.glowRgbB[2]);
    gl.uniform2f(u.uGlowPos, glowGlX, glowGlY);
    const glowAngleRad = (params.glowAngle * Math.PI) / 180.0;
    gl.uniform1f(u.uGlowSize, params.glowSize);
    gl.uniform1f(u.uGlowStretch, params.glowStretch);
    gl.uniform2f(u.uGlowRot, Math.cos(glowAngleRad), Math.sin(glowAngleRad));
    gl.uniform1f(u.uGlowSoftness, params.glowSoftness);
    gl.uniform1f(u.uGlowIntensity, params.glowIntensity);

    const hoverGain = params.hoverEnabled ? params.hoverIntensity : 0;
    gl.uniform2f(u.uMousePos, mouseGlX, mouseGlY);
    gl.uniform1f(u.uHoverActive, this.hoverActive * hoverGain);
    gl.uniform1f(u.uHoverRipple, this.hoverRipple * hoverGain);
    gl.uniform2f(u.uSlosh, this.sloshX, this.sloshY);
    gl.uniform1f(u.uWobbleEnergy, this.wobbleEnergy);
    gl.uniform1f(u.uWobblePhase, this.wobblePhase);
    gl.uniform1f(u.uGrabbed, this.grabbedSmooth);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();

    const gl = this.gl;
    if (gl) {
      if (this.bgTexture) gl.deleteTexture(this.bgTexture);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
    }

    if (window.__AETHER_OPTICS__) {
      delete window.__AETHER_OPTICS__;
    }
  }
}
