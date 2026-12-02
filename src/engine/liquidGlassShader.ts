export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

out vec2 vUv;

void main() {
  // Full-screen oversized triangle via gl_VertexID (no vertex buffer needed)
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uBgTex;
uniform vec2 uResolution;
uniform float uDpr;
uniform float uTime;

// Geometry & transform
uniform int uShape;            // 0 = Crystal Slab, 1 = Crystal Sphere (3D), 2 = Liquid Pill, 3 = 3D Solid Slab, 4 = 3D Solid Pill, 5 = Classic Glass Marble
uniform vec2 uGlassCenter;     // Physical pixels (bottom-left origin)
uniform vec2 uGlassHalfSize;   // Base half-extents in physical pixels
uniform float uCornerRadius;   // Normalized [0..1]

// Optical material parameters
uniform float uIor;            // [1.05 .. 2.20]
uniform float uBevel;          // [0.08 .. 1.00]
uniform float uDispersion;     // [0.00 .. 0.18]
uniform float uFrost;          // [0.00 .. 1.00]
uniform float uRipple;         // [0.00 .. 1.00]
uniform float uIdlePhase;      // Smoothly integrated idle light orbit phase
uniform float uShadowCaustics; // [0.00 .. 1.00] Translucent glass shadow & surface-reactive caustics
uniform float uSmokedDensity;  // [0.00 .. 1.00] Clear crystal -> rich obsidian smoked glass
uniform float uEdgeCatchGlow;  // [0.00 .. 1.00] Dynamic bevel rim light-catching ignition
uniform float uMicroGrain;     // [0.00 .. 0.25] Ultra-fine tactile film grain inside glass
uniform vec3 uTintColor;       // Linear/sRGB tint color [0..1]
uniform float uTintOpacity;    // [0.00 .. 0.45]

// Real-Time Analytical Backlit Glow Engine
uniform float uGlowEnabled;    // 0.0 or 1.0
uniform vec3 uGlowColorA;      // Primary vivid neon/warm glow color
uniform vec3 uGlowColorB;      // Secondary aura accent blend color
uniform vec2 uGlowPos;         // Live glow center in physical pixels (bottom-left origin)
uniform float uGlowSize;       // Normalized radius/spread [0.20 .. 1.25]
uniform float uGlowStretch;    // 0.0 = circular orb -> 1.0 = elongated diagonal light beam
uniform vec2 uGlowRot;         // Precomputed (cos(angle), sin(angle)) on CPU for 60fps speed
uniform float uGlowSoftness;   // Falloff feather [0.10 .. 1.00]
uniform float uGlowIntensity;  // Luminous power [0.00 .. 2.00]

// Interactive pointer & spring-damped liquid physics
uniform vec2 uMousePos;        // Physical pixels (bottom-left origin)
uniform float uHoverActive;    // Smoothed [0..1] cursor highlight presence
uniform float uHoverRipple;    // Smoothed hover optical ripple energy
uniform vec2 uSlosh;           // Spring-damped 2D drag velocity / slosh vector
uniform float uWobbleEnergy;   // Spring-damped drag wobble amplitude
uniform float uWobblePhase;    // Continuous drag wobble phase
uniform float uGrabbed;        // Smoothed [0..1] lift when grabbed

struct GlassGeom {
  float d;           // Exact signed distance in physical pixels (< 0 inside)
  float h;           // Physical front surface height in pixels
  float hMax;        // Peak surface height in pixels
  vec3 baseNormal;   // Exact analytical 3D unit outward normal (NO dFdx/dFdy)
  float edgeProx;    // 0 in center, 1 near outer curved rim
};

// NaN-safe power helper (GLSL ES 3.00 pow(0.0, y) can produce NaN on some D3D11/ANGLE drivers)
float safePow(float x, float y) {
  return (x <= 1e-6) ? 0.0 : pow(x, y);
}

// Interleaved gradient noise for banding-free rotated Vogel disk frost sampling
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

// ── REAL-TIME ANALYTICAL BACKLIT GLOW FIELD (ZERO CANVAS REDRAW, 60 FPS) ────
// Evaluates a velvety, volumetric multi-tone emissive aura / soft studio beam at samplePx.
// blurCssPx analytically widens the bloom envelope when sampled through optical frost.
vec3 evalBacklitGlowAtPx(vec2 samplePx, float blurCssPx) {
  if (uGlowEnabled < 0.5 || uGlowIntensity <= 0.001) {
    return vec3(0.0);
  }

  float minDimCss = min(uResolution.x, uResolution.y) / max(uDpr, 1.0);
  float baseRadius = max(minDimCss * (0.10 + uGlowSize * 0.26), 48.0);
  float halfLen = baseRadius * 1.38 * uGlowStretch;

  // Fast squared-distance bounding cull for far background pixels (huge 60fps win)
  vec2 delta = (samplePx - uGlowPos) / max(uDpr, 1.0);
  float maxReach = halfLen + baseRadius * 3.8 + blurCssPx * 2.5;
  if (dot(delta, delta) > maxReach * maxReach) {
    return vec3(0.0);
  }

  vec2 r = vec2(
    delta.x * uGlowRot.x + delta.y * uGlowRot.y,
    -delta.x * uGlowRot.y + delta.y * uGlowRot.x
  );

  // Smooth transition from lush circular aura (0) to velvety elongated studio light beam (1)
  float perpBase = baseRadius * mix(1.0, 0.50, uGlowStretch);
  float perpRadius = sqrt(perpBase * perpBase + blurCssPx * blurCssPx * 1.25);
  float capBase = baseRadius * mix(1.0, 0.68, uGlowStretch);
  float capRadius = sqrt(capBase * capBase + blurCssPx * blurCssPx * 1.10);

  vec2 segPt = vec2(clamp(r.x, -halfLen, halfLen), 0.0);
  vec2 dSeg = r - segPt;
  float distNorm = length(vec2(dSeg.x / max(capRadius, 1.0), dSeg.y / max(perpRadius, 1.0)));

  // Rich multi-tone color gradient across beam length + radial atmospheric outer aura
  float axisMix = clamp(0.5 + r.x / max(halfLen * 2.2 + baseRadius * 1.4, 1.0), 0.0, 1.0);
  float radialMix = smoothstep(0.18, 1.55, distNorm);
  vec3 auraColor = mix(uGlowColorA, uGlowColorB, clamp(axisMix * 0.58 + radialMix * 0.52, 0.0, 1.0));

  // Velvety volumetric multi-lobe falloff (NO hard lightsaber edges — smooth studio aura!)
  float softness = clamp(uGlowSoftness, 0.10, 1.0);
  float kCore = mix(2.2, 0.52, softness);
  float core = exp(-distNorm * distNorm * kCore);
  float bloom = exp(-distNorm * mix(1.65, 0.72, softness)) * 0.62;
  float halo = exp(-distNorm * 0.48) * (0.14 + 0.18 * softness);
  float energy = (core * 0.76 + bloom * 0.58 + halo) * uGlowIntensity;

  // Restrained, photographic core luminance lift (keeps rich neon saturation instead of flat white)
  vec3 hotColor = mix(auraColor, vec3(1.0, 0.96, 0.99), smoothstep(0.95, 2.45, core * uGlowIntensity) * 0.30);
  return hotColor * energy;
}

// Sample background texture + live backlit glow composited BEFORE Snell's law refraction
vec3 sampleSceneClear(vec2 uv) {
  vec3 col = textureLod(uBgTex, uv, 0.0).rgb;
  if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
    vec3 glow = evalBacklitGlowAtPx(uv * uResolution, 0.0);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    // Radiates smoothly AND makes dark dot-matrix points sparkle where the beam passes
    col += glow * (0.82 + luma * 1.45);
  }
  return col;
}

// Smoked Dark Glass absorption: transitions from clear crystal (0) to rich obsidian smoked glass (1)
vec3 applySmokedDarkGlass(vec3 glassColor, float edgeProx) {
  if (uSmokedDensity <= 0.001) return glassColor;

  // Deep velvety obsidian interior with smooth edge lift (zero inner gray step)
  float edgeLift = smoothstep(0.35, 0.98, edgeProx) * 0.14;
  float baseTrans = mix(1.0, 0.16 + edgeLift, uSmokedDensity);
  // Allow intense backlit light to bloom warmly & saturated through smoked frosted glass
  float luma = dot(glassColor, vec3(0.299, 0.587, 0.114));
  float glowPunch = smoothstep(0.14, 1.15, luma) * 0.48 * (1.0 - uSmokedDensity * 0.20);
  float effectiveTrans = clamp(baseTrans + glowPunch, 0.0, 1.0);

  vec3 obsidianBase = vec3(0.020, 0.022, 0.032);
  vec3 smoked = mix(obsidianBase, glassColor, effectiveTrans);
  // Whisper-soft frosted dark acrylic sheen
  smoked += vec3(0.014, 0.016, 0.024) * uSmokedDensity * (0.30 + 0.70 * uFrost);
  return smoked;
}

// Dynamic Edge-Catching Bevel Optics + Whisper Hairline + Tactile Micro Grain (ALL 6 Shapes)
vec3 applyEdgeCatchAndGrain(
  vec3 glassColor,
  vec2 fragPx,
  vec3 N,
  float dEdge,
  float edgeProx,
  bool isSphere
) {
  vec3 col = glassColor;

  // Early-skip expensive edge sampling deep inside flat glass center (> 42px from rim)
  float nearRimPx = 42.0 * uDpr;
  if (dEdge > -nearRimPx) {
    // Whisper-thin dark-glass hairline border so unlit smoked edges stay sleek against matte obsidian
    if (uSmokedDensity > 0.02 || uEdgeCatchGlow > 0.02) {
      float subtleRim = exp(-abs(dEdge + 1.0 * uDpr) / (1.55 * uDpr));
      float borderAlpha = max(uSmokedDensity, uEdgeCatchGlow * 0.6) * 0.125;
      col += vec3(0.84, 0.89, 1.0) * subtleRim * borderAlpha;
    }

    // Dynamic Edge-Catching Bevel Ignition: edges near the backlit glow ignite razor-bright!
    if (uEdgeCatchGlow > 0.001) {
      vec3 edgeLight = vec3(0.0);
      if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
        // 2 fast optical edge-coupling samples (at bevel + outward along bevel normal)
        vec3 gAt = evalBacklitGlowAtPx(fragPx, 3.0);
        vec3 gOut = evalBacklitGlowAtPx(fragPx + N.xy * (34.0 * uDpr), 2.5);
        edgeLight = gAt * 0.56 + gOut * 0.56;
      } else {
        vec2 sampleOutUv = clamp((fragPx + N.xy * (20.0 * uDpr)) / uResolution, vec2(0.001), vec2(0.999));
        vec3 bgNear = textureLod(uBgTex, sampleOutUv, 1.5).rgb;
        float bgLum = dot(bgNear, vec3(0.299, 0.587, 0.114));
        edgeLight = bgNear * smoothstep(0.25, 0.95, bgLum) * 0.55;
      }

      float edgeEnergy = dot(edgeLight, vec3(0.32, 0.42, 0.36));
      if (edgeEnergy > 0.002) {
        float bevelMask = isSphere ? smoothstep(0.30, 0.96, edgeProx) : smoothstep(0.04, 0.82, edgeProx);

        // 1. Razor-sharp luminous rim right along the outer curved bevel
        float rimRazor = exp(-abs(dEdge + 1.15 * uDpr) / (2.35 * uDpr));
        // 2. Blazing white-hot core inside the brightest ignited bevel segment
        float hotRidge = exp(-abs(dEdge + 0.90 * uDpr) / (1.35 * uDpr));
        float whiteHotMask = smoothstep(0.22, 0.95, edgeEnergy) * hotRidge;
        // 3. Soft inward caustic light bleed glowing into the frosted curved bevel shoulder
        float inwardBleed = exp(min(dEdge, 0.0) / (24.0 * uDpr)) * (0.28 + 0.72 * bevelMask);

        vec3 normEdgeHue = edgeLight / max(max(edgeLight.r, max(edgeLight.g, edgeLight.b)), 0.001);
        vec3 vividLight = mix(edgeLight, normEdgeHue * max(edgeEnergy, 0.38), 0.28);

        col += vividLight * rimRazor * (1.45 * uEdgeCatchGlow);
        col += vec3(1.0, 0.975, 0.995) * whiteHotMask * (1.28 * uEdgeCatchGlow);
        col += edgeLight * inwardBleed * (0.62 * uEdgeCatchGlow);
      }
    }
  }

  // Gentle saturation-preserving highlight shoulder when glow/edge-catch drives HDR luminance
  if (uGlowEnabled > 0.5 || uEdgeCatchGlow > 0.001) {
    float peak = max(col.r, max(col.g, col.b));
    if (peak > 0.94) {
      float compressed = 0.94 + (peak - 0.94) / (1.0 + (peak - 0.94) * 1.55);
      col *= (compressed / peak);
    }
  }

  // Ultra-fine tactile GPU film grain inside glass (eliminates dark frost gradient banding)
  if (uMicroGrain > 0.0005) {
    float g1 = ign(fragPx + vec2(17.3, 41.7));
    float g2 = ign(fragPx * 0.5 + vec2(93.1, 11.9));
    float grain = (g1 * 0.72 + g2 * 0.28) - 0.5;
    col += vec3(grain * uMicroGrain * 0.36);
  }

  return col;
}

// Physically realistic translucent glass shadow:
// Darker along the grazing Fresnel/TIR rim, lighter/translucent through clear core,
// and subtly Beer-Lambert tinted when Glass Tint Absorption > 0.
vec3 applyTranslucentGlassShadow(
  vec3 bgColor,
  float dContact,
  float dShadow,
  float lift,
  float strength
) {
  if (strength <= 0.001) return bgColor;

  // Tight grounded contact ambient occlusion directly beneath the glass lip
  float contactAO = exp(-max(dContact, 0.0) / (7.5 * uDpr * lift)) * (0.34 - uGrabbed * 0.14);

  // Translucent directional shadow: rim-weighted where glass blocks light, clear core transmits
  float outerEnv = exp(-max(dShadow, 0.0) / (22.0 * uDpr * lift));
  float rimDark = exp(-abs(dShadow) / (15.0 * uDpr * lift));
  float interiorTrans = mix(0.24, 0.72, uFrost);
  float glassShadow = outerEnv * mix(interiorTrans, 1.0, rimDark) * (0.36 - uGrabbed * 0.06);

  float totalDark = clamp((contactAO + glassShadow) * strength, 0.0, 0.62);

  // Subtle Beer-Lambert shadow tinting proportional to Tint Absorption
  vec3 shadowTarget = mix(vec3(0.36), uTintColor * 0.72, clamp(uTintOpacity * 2.1, 0.0, 0.85));
  vec3 shadowFilter = mix(vec3(1.0), shadowTarget, totalDark);
  return bgColor * shadowFilter;
}

// Surface-reactive optical caustic illumination (ZERO milky white fog on dark/black backgrounds):
// Illuminates the underlying background albedo + restrained physical surface sheen.
vec3 applySurfaceReactiveCaustic(
  vec3 bgColor,
  vec3 causticRgb,
  float strength
) {
  if (strength <= 0.001) return bgColor;

  // Frost scatters light and smoothly diffuses/diminishes sharp caustic focusing
  float frostAtten = (1.0 - uFrost * 0.84) * (1.0 - uFrost * 0.35);
  float iorNorm = clamp((uIor - 1.05) / 1.15, 0.0, 1.0);
  vec3 tint = mix(vec3(1.0, 0.996, 0.988), uTintColor, clamp(uTintOpacity * 1.6 + 0.10, 0.0, 0.72));
  vec3 c = causticRgb * tint * (strength * frostAtten * (0.50 + 0.64 * iorNorm));

  // Illuminate existing background albedo strongly + very restrained micro-sheen spill
  float bgLuma = dot(bgColor, vec3(0.299, 0.587, 0.114));
  vec3 albedoLit = bgColor * (c * 1.90);
  vec3 microSheen = c * (0.040 + 0.095 * smoothstep(0.03, 0.42, bgLuma));
  return bgColor + albedoLit + microSheen;
}

// 2D rounded-box SDF (used for curved studio softbox window reflections on 3D sphere)
float sdRoundBox2D(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Evaluate a curved rectangular studio softbox reflected off a 3D crystal sphere
float evalCurvedSoftbox(vec3 R_env, vec3 L_dir, vec2 halfExtents, float cornerR, float frost) {
  float rDotL = dot(R_env, L_dir);
  if (rDotL <= 0.10) return 0.0;

  vec3 refUp = (abs(L_dir.y) > 0.94) ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 winRight = normalize(cross(refUp, L_dir));
  vec3 winUp = cross(L_dir, winRight);

  vec2 wp = vec2(dot(R_env, winRight), dot(R_env, winUp)) / rDotL;
  float dWin = sdRoundBox2D(wp, halfExtents, cornerR);
  float edgeSoft = mix(0.018, 0.24, frost);
  float mask = smoothstep(edgeSoft, -edgeSoft, dWin);

  // Subtle top-to-bottom studio softbox luminance falloff
  float grad = 0.76 + 0.24 * smoothstep(-halfExtents.y, halfExtents.y, wp.y);
  return mask * grad * smoothstep(0.10, 0.34, rDotL);
}

// GGX microfacet specular lobe (sharp curved crystal glint, never a blurry plastic blob)
float evalGGX(vec3 N, vec3 V, vec3 L, float roughness) {
  vec3 H = normalize(L + V);
  float NdotH = max(dot(N, H), 0.0);
  float NdotL = max(dot(N, L), 0.0);
  if (NdotH <= 1e-4 || NdotL <= 1e-4) return 0.0;
  float a = max(roughness * roughness, 0.0025);
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / max(3.14159265 * denom * denom, 1e-5);
  return min(D * 0.065 * NdotL, 2.2);
}

// Analytical liquid capillary waves + hover ripple + drag inertia slosh gradient
vec2 evalLiquidWaveGradient(vec2 fragPx, vec2 pRaw, vec2 sloshAxis, float sloshMag) {
  vec2 gradWave = vec2(0.0);
  vec2 lp = pRaw / max(uDpr, 1.0);

  // 1. Ambient liquid capillary motion (prominent in Liquid Water mood)
  float ambientAmp = safePow(uRipple, 1.45) * 0.088;
  if (ambientAmp > 0.0004) {
    vec2 k1 = vec2(0.031, 0.020);
    vec2 k2 = vec2(-0.023, 0.036);
    vec2 k3 = vec2(0.014, -0.042);
    float ph1 = dot(lp, k1) - uTime * 2.10;
    float ph2 = dot(lp, k2) + uTime * 1.62;
    float ph3 = dot(lp, k3) - uTime * 2.65;
    gradWave += (cos(ph1) * k1 * 1.10 + cos(ph2) * k2 * 0.85 + cos(ph3) * k3 * 0.60) * (ambientAmp * 26.0);
  }

  // 2. Smooth singularity-free hover optical ripple (strictly 0 when Hover Reactivity is OFF)
  float hoverAmp = uHoverRipple * (0.24 + 0.76 * uRipple);
  if (hoverAmp > 0.001) {
    vec2 dp = (fragPx - uMousePos) / max(uDpr, 1.0);
    float dist2 = dot(dp, dp);
    float sigma = 68.0;
    float env = exp(-dist2 / (2.0 * sigma * sigma));
    float rSmooth = sqrt(dist2 + 196.0); // Smooth core r0 = 14 CSS px -> zero singularity
    float freq = 0.145;
    float phase = rSmooth * freq - uTime * 7.4;
    float factor = -hoverAmp * 0.88 * env * (cos(phase) / (sigma * sigma) + (freq * sin(phase)) / rSmooth);
    gradWave += dp * factor;
  }

  // 3. Spring-damped drag inertia liquid slosh & traveling surface wave
  float sloshGain = 0.26 + 0.74 * uRipple;
  if (uWobbleEnergy > 0.001) {
    vec2 sDir = (sloshMag > 1e-4) ? sloshAxis : vec2(1.0, 0.0);
    vec2 sPerp = vec2(-sDir.y, sDir.x);
    float proj = dot(lp, sDir);
    float crossProj = dot(lp, sPerp);
    float wave1 = cos(proj * 0.036 - uWobblePhase) * 0.036;
    float wave2 = cos(crossProj * 0.026 + uWobblePhase * 0.82) * 0.026;
    gradWave += (sDir * wave1 * 3.6 + sPerp * wave2 * 2.0) * (uWobbleEnergy * sloshGain);
    gradWave += uSlosh * (0.12 * sloshGain);
  }

  return gradWave;
}

// Analytical 2-interface 3D solid sphere ray-trace for a single wavelength (iorVal).
// Entry (air -> glass) at P_front, exact back-wall intersection (t_exit = -2*dot(P_front, T1)),
// exit (glass -> air) with N_back = -normalize(P_back), realistic TIR detection, and
// projection onto the background plane behind the sphere at z = zPlane.
vec2 traceSphereChannel(
  vec3 P_front,
  vec3 N_front,
  float iorVal,
  float zPlane,
  float radiusPx,
  out float exitTransmission,
  out float internalPathLen
) {
  vec3 I = vec3(0.0, 0.0, -1.0);
  float nGlass = max(iorVal, 1.005);
  vec3 T1 = refract(I, N_front, 1.0 / nGlass);

  // Analytical ray-sphere intersection with back interior wall (|P_front| = 1, |T1| = 1)
  float tExit = max(-2.0 * dot(P_front, T1), 0.02);
  internalPathLen = tExit;
  vec3 P_back = P_front + T1 * tExit;
  vec3 N_back = -normalize(P_back); // Inward-pointing back-wall normal

  // Exit refraction: glass (nGlass) -> air (1.0)
  vec3 T2 = refract(T1, N_back, nGlass);
  float t2Len2 = dot(T2, T2);

  // Total Internal Reflection (TIR) or grazing upward critical exit near sphere rim
  if (t2Len2 < 0.001 || T2.z >= -0.04) {
    exitTransmission = 0.0;
    vec3 R_tir = reflect(T1, N_back);
    vec2 tirPx = uGlassCenter + (P_back.xy + R_tir.xy * 1.15) * radiusPx;
    return clamp(tirPx / uResolution, vec2(0.001), vec2(0.999));
  }

  // Exit-interface Fresnel reflectance -> realistic dark/chromatic rim contrast band
  float cosExit = clamp(dot(T2, -N_back), 0.0, 1.0);
  float omExit = 1.0 - cosExit;
  float om2 = omExit * omExit;
  float fExit = mix(0.04, 1.0, om2 * om2);
  float zFade = smoothstep(-0.04, -0.24, T2.z);
  exitTransmission = (1.0 - fExit * 0.78) * zFade;

  // Project exit ray T2 from P_back onto the background plane z = zPlane
  float sPlane = clamp((zPlane - P_back.z) / T2.z, 0.0, 4.2);
  vec2 hitPx = uGlassCenter + (P_back.xy + T2.xy * sPlane) * radiusPx;
  return clamp(hitPx / uResolution, vec2(0.0005), vec2(0.9995));
}

// Sample 2-interface refracted background for 3D Crystal Sphere with spectral dispersion & Vogel frost
vec3 sampleSphereRefracted(
  vec3 P_front,
  vec3 N_front,
  float zPlane,
  float radiusPx,
  out float avgTransmission,
  out float avgPathLen
) {
  float disp = uDispersion;

  // Clear crystal fast path (zero blur)
  if (uFrost < 0.004) {
    if (disp < 0.001) {
      float tr, pl;
      vec2 uv = traceSphereChannel(P_front, N_front, uIor, zPlane, radiusPx, tr, pl);
      avgTransmission = tr;
      avgPathLen = pl;
      vec3 col = sampleSceneClear(uv);
      // TIR rim carries attenuated internal reflection instead of flat solid color
      return col * mix(0.24, 1.0, tr);
    }

    // 5-band continuous spectral ray-trace through BOTH sphere interfaces
    float tr0, pl0, tr1, pl1, tr2, pl2, tr3, pl3, tr4, pl4;
    vec2 uv0 = traceSphereChannel(P_front, N_front, max(1.01, uIor - disp * 1.0), zPlane, radiusPx, tr0, pl0);
    vec2 uv1 = traceSphereChannel(P_front, N_front, max(1.01, uIor - disp * 0.5), zPlane, radiusPx, tr1, pl1);
    vec2 uv2 = traceSphereChannel(P_front, N_front, uIor, zPlane, radiusPx, tr2, pl2);
    vec2 uv3 = traceSphereChannel(P_front, N_front, uIor + disp * 0.5, zPlane, radiusPx, tr3, pl3);
    vec2 uv4 = traceSphereChannel(P_front, N_front, uIor + disp * 1.0, zPlane, radiusPx, tr4, pl4);

    vec3 c0 = sampleSceneClear(uv0) * mix(0.22, 1.0, tr0);
    vec3 c1 = sampleSceneClear(uv1) * mix(0.22, 1.0, tr1);
    vec3 c2 = sampleSceneClear(uv2) * mix(0.22, 1.0, tr2);
    vec3 c3 = sampleSceneClear(uv3) * mix(0.22, 1.0, tr3);
    vec3 c4 = sampleSceneClear(uv4) * mix(0.22, 1.0, tr4);

    avgTransmission = (tr0 + tr1 + tr2 + tr3 + tr4) * 0.2;
    avgPathLen = pl2;

    float r = c0.r * 0.55 + c1.r * 0.45;
    float g = c1.g * 0.30 + c2.g * 0.40 + c3.g * 0.30;
    float b = c3.b * 0.45 + c4.b * 0.55;
    return vec3(r, g, b);
  }

  // Silky optical frost path: 16-tap rotated Vogel disk blur in 2-interface refracted UV space
  float trR, plR, trG, plG, trB, plB;
  vec2 uvR = traceSphereChannel(P_front, N_front, max(1.01, uIor - disp), zPlane, radiusPx, trR, plR);
  vec2 uvG = traceSphereChannel(P_front, N_front, uIor, zPlane, radiusPx, trG, plG);
  vec2 uvB = traceSphereChannel(P_front, N_front, uIor + disp, zPlane, radiusPx, trB, plB);

  avgTransmission = (trR + trG + trB) * (1.0 / 3.0);
  avgPathLen = plG;

  float blurPx = (uFrost * uFrost * 0.58 + uFrost * 0.42) * 24.0 * uDpr;
  float blurCssPx = blurPx / max(uDpr, 1.0);
  vec2 radiusUv = vec2(blurPx) / uResolution;
  float lod = uFrost * 3.35;

  float baseAngle = ign(gl_FragCoord.xy) * 6.2831853;
  const float GOLDEN_ANGLE = 2.39996323;
  vec3 accum = vec3(0.0);

  if (disp < 0.001) {
    for (int i = 0; i < 16; i++) {
      float rad = sqrt((float(i) + 0.5) / 16.0);
      float ang = float(i) * GOLDEN_ANGLE + baseAngle;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
      accum += textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).rgb;
    }
    vec3 blurred = accum * (1.0 / 16.0);
    if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
      blurred += evalBacklitGlowAtPx(uvG * uResolution, blurCssPx);
    }
    return blurred * mix(0.28, 1.0, trG);
  }

  for (int i = 0; i < 16; i++) {
    float rad = sqrt((float(i) + 0.5) / 16.0);
    float ang = float(i) * GOLDEN_ANGLE + baseAngle;
    vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
    float r = textureLod(uBgTex, clamp(uvR + off, vec2(0.001), vec2(0.999)), lod).r;
    float g = textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).g;
    float b = textureLod(uBgTex, clamp(uvB + off, vec2(0.001), vec2(0.999)), lod).b;
    accum += vec3(r, g, b);
  }
  vec3 blurred = accum * (1.0 / 16.0);
  if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
    float gr = evalBacklitGlowAtPx(uvR * uResolution, blurCssPx).r;
    float gg = evalBacklitGlowAtPx(uvG * uResolution, blurCssPx).g;
    float gb = evalBacklitGlowAtPx(uvB * uResolution, blurCssPx).b;
    blurred += vec3(gr, gg, gb);
  }
  vec3 tintScale = vec3(mix(0.26, 1.0, trR), mix(0.26, 1.0, trG), mix(0.26, 1.0, trB));
  return blurred * tintScale;
}

// Dedicated 3D Solid Crystal Sphere renderer (Glass Marble: uShape == 1)
vec3 renderCrystalSphere3D(
  vec2 fragPx,
  vec2 pRaw,
  vec2 p,
  vec2 sloshAxis,
  float sloshMag,
  float stretchFactor,
  float lift,
  vec3 bgBase
) {
  float radius = min(uGlassHalfSize.x, uGlassHalfSize.y) * 1.18;
  float rLen = length(p);
  float d = rLen - radius;
  vec3 bgColor = bgBase;

  // Orbiting upper-left studio window light (~54 deg off view axis so it hugs the curved shoulder!)
  vec3 L_win = normalize(vec3(
    cos(uIdlePhase) * 0.76,
    sin(uIdlePhase * 0.77) * 0.38 + 0.50,
    0.56
  ));
  vec2 winDirXY = normalize(L_win.xy + vec2(1e-5, 0.0));

  // ── TRANSLUCENT GLASS SHADOW + CRISP CRESCENT / PINPOINT CAUSTIC FLARE ───
  if (uShadowCaustics > 0.001 && d < radius * 1.95) {
    vec2 shadowDir = -normalize(vec2(L_win.x * 0.94, L_win.y * 0.78 + 0.18));
    vec2 shadowPerp = vec2(-shadowDir.y, shadowDir.x);

    // Subtle directional rim-weighted translucent sphere shadow opposite studio light
    vec2 shadowCenter = shadowDir * (radius * (0.34 + 0.16 * lift));
    vec2 sp = p - shadowCenter;
    float sAlong = dot(sp, shadowDir) / max(radius * (1.14 + 0.08 * lift), 1.0);
    float sAcross = dot(sp, shadowPerp) / max(radius * (0.94 + 0.04 * lift), 1.0);
    float dShadow = (sqrt(sAlong * sAlong + sAcross * sAcross) - 1.0) * radius;

    bgColor = applyTranslucentGlassShadow(bgColor, d, dShadow, lift, uShadowCaustics);

    // Tight focused pinpoint caustic flare + delicate bright crescent rim arc opposite light
    vec2 focusCenter = shadowDir * (radius * (1.03 + 0.10 * lift));
    float sharpSpread = max(radius * (0.088 + uFrost * 0.22) * lift, 2.5 * uDpr);
    vec2 fp = p - focusCenter;

    float dispPx = uDispersion * 10.0 * uDpr;
    float alongG = dot(fp, shadowDir);
    float acrossG = dot(fp, shadowPerp);

    float pR = exp(-((alongG - dispPx) * (alongG - dispPx) * 2.4 + acrossG * acrossG * 1.05) / (sharpSpread * sharpSpread));
    float pG = exp(-(alongG * alongG * 2.4 + acrossG * acrossG * 1.05) / (sharpSpread * sharpSpread));
    float pB = exp(-((alongG + dispPx) * (alongG + dispPx) * 2.4 + acrossG * acrossG * 1.05) / (sharpSpread * sharpSpread));

    // Delicate bright crescent rim arc hugging the sunlit lower shadow silhouette
    float arcAngle = smoothstep(0.30, 0.96, dot(normalize(p + vec2(1e-4)), shadowDir));
    float arcWidth = max((4.4 + uFrost * 12.0) * uDpr * lift, 1.2);
    float arcTargetR = radius * (1.03 + 0.07 * lift);
    float aR = exp(-((rLen - (arcTargetR + dispPx * 0.65)) * (rLen - (arcTargetR + dispPx * 0.65))) / (arcWidth * arcWidth));
    float aG = exp(-((rLen - arcTargetR) * (rLen - arcTargetR)) / (arcWidth * arcWidth));
    float aB = exp(-((rLen - (arcTargetR - dispPx * 0.65)) * (rLen - (arcTargetR - dispPx * 0.65))) / (arcWidth * arcWidth));

    vec3 causticRgb = vec3(pR + aR * arcAngle * 0.58, pG + aG * arcAngle * 0.58, pB + aB * arcAngle * 0.58);
    bgColor = applySurfaceReactiveCaustic(bgColor, causticRgb, uShadowCaustics);
  }

  // Early exit outside anti-aliased sphere silhouette
  if (d > 1.5) {
    return bgColor;
  }

  // ── TRUE 3D SOLID SPHERE GEOMETRY ─────────────────────────────────────────
  vec2 u = p / max(radius, 1.0);
  float r2 = dot(u, u);
  float rNorm = sqrt(min(r2, 1.0));
  float zFront = sqrt(max(1.0 - r2, 1e-5));
  vec3 P_front = vec3(u, zFront);

  // Transform geometric normal back through exact elastic drag Jacobian if stretched
  vec3 N_geom = P_front;
  if (abs(stretchFactor - 1.0) > 1e-4) {
    vec2 perpAxis = vec2(-sloshAxis.y, sloshAxis.x);
    float nAlong = dot(N_geom.xy, sloshAxis) / stretchFactor;
    float nAcross = dot(N_geom.xy, perpAxis) * stretchFactor;
    N_geom = normalize(vec3(sloshAxis * nAlong + perpAxis * nAcross, N_geom.z));
  }

  // Apply analytical liquid ripples + hover ripple (0 when OFF) + drag slosh waves
  vec2 gradWave = evalLiquidWaveGradient(fragPx, pRaw, sloshAxis, sloshMag);
  vec3 N_front = normalize(N_geom + vec3(-gradWave * (0.28 + 0.72 * zFront), 0.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 I = vec3(0.0, 0.0, -1.0);

  // Background plane distance behind unit sphere back pole (z = -1.0)
  float zPlane = -1.05 - uBevel * 0.28 - uGrabbed * 0.16;

  // ── DUAL-SURFACE 3D SPHERE RAY-TRACE (ENTRY + EXIT + TIR + DISPERSION) ───
  float avgTransmission = 1.0;
  float avgPathLen = 2.0;
  vec3 refracted = sampleSphereRefracted(
    P_front,
    N_front,
    zPlane,
    radius,
    avgTransmission,
    avgPathLen
  );

  // ── PHYSICAL VOLUME DEPTH (BEER-LAMBERT ABSORPTION) + DARK CONTRAST RIM ───
  // Solid sphere depth: thicker glass core & oblique rim absorption
  float volumeDepth = 0.45 + 0.55 * avgPathLen;
  vec3 beerAbsorption = exp(-(vec3(1.0) - uTintColor) * (uTintOpacity * 2.25) * volumeDepth);
  // Subtle natural soda-lime/flint edge density tinting
  vec3 edgeDensity = mix(vec3(1.0), vec3(0.84, 0.90, 0.96), smoothstep(0.62, 0.97, rNorm) * 0.24);
  vec3 glassColor = refracted * beerAbsorption * edgeDensity;

  // Crisp subtle dark contrast band right inside the outer rim so sphere pops off light & dark backdrops
  float innerContrastBand = smoothstep(0.76, 0.935, rNorm) * (1.0 - smoothstep(0.955, 1.0, rNorm));
  glassColor *= (1.0 - innerContrastBand * (0.30 - uFrost * 0.12));

  // Silky satin frosted micro-scatter (adapts cleanly to smoked obsidian glass)
  if (uFrost > 0.005) {
    vec3 clearScatter = mix(vec3(0.92, 0.96, 1.0), uTintColor, 0.45);
    vec3 frostScatter = mix(clearScatter, vec3(0.055, 0.058, 0.082), uSmokedDensity);
    glassColor = mix(glassColor, frostScatter, uFrost * 0.13);
  }

  // Smoked dark obsidian glass transmission density
  glassColor = applySmokedDarkGlass(glassColor, rNorm);

  // ── REALISTIC 3D CRYSTAL STUDIO LIGHTING (ZERO FLAT PLASTIC DOT) ──────────
  vec3 R_env = reflect(I, N_front);
  float NdotV = max(dot(N_front, V), 0.0);
  float omNdotV = max(1.0 - NdotV, 0.0);
  float fresnel = omNdotV * omNdotV * omNdotV;
  float fresnelRim = safePow(omNdotV, 4.6);

  // 1. Primary curved studio softbox window bent naturally across upper-left sphere shoulder
  float softboxPrimary = evalCurvedSoftbox(R_env, L_win, vec2(0.30, 0.17), 0.055, uFrost);
  // Subtle crisp secondary vertical studio rim strip on opposing studio wall
  vec3 L_strip = normalize(vec3(-L_win.x * 0.86, -L_win.y * 0.45 + 0.18, 0.32));
  float softboxStrip = evalCurvedSoftbox(R_env, L_strip, vec2(0.085, 0.34), 0.03, uFrost) * 0.36;

  // Tight GGX studio sparkle embedded cleanly in the curved window reflection
  float roughness = mix(0.055, 0.34, uFrost);
  float ggxKey = evalGGX(N_front, V, L_win, roughness) * mix(0.55, 0.20, uFrost);

  // 2. Hover curved reflection accent (STRICTLY 0 when Hover Reactivity is OFF!)
  float hoverSoftbox = 0.0;
  float hoverRimBoost = 0.0;
  if (uHoverActive > 0.001) {
    vec2 cursorRel = (uMousePos - uGlassCenter) / max(radius * 1.15, 1.0);
    vec2 cursorDir = (length(cursorRel) > 0.05) ? normalize(cursorRel) : vec2(-0.6, 0.8);
    // Keep hover light at an angled studio shoulder (~50 deg off view) — never a center dot
    vec3 L_hover = normalize(vec3(cursorDir * clamp(length(cursorRel), 0.45, 1.05), 0.62));
    hoverSoftbox = evalCurvedSoftbox(R_env, L_hover, vec2(0.18, 0.11), 0.04, uFrost) * 0.48 * uHoverActive;
    hoverRimBoost = smoothstep(-0.10, 0.92, dot(N_front.xy, cursorDir)) * uHoverActive;
  }

  // 3. Secondary internal bounce crescent near opposite lower-right inner edge
  // (light refracting through the crystal sphere & bouncing off interior back wall)
  vec2 oppDir = -winDirXY;
  float oppAlign = smoothstep(0.28, 0.98, dot(N_geom.xy, oppDir));
  float bounceBand = exp(-((rNorm - 0.83) * (rNorm - 0.83)) / (2.0 * 0.072 * 0.072));
  float internalBounce = oppAlign * bounceBand * (0.64 - uFrost * 0.38);
  vec3 bouncePrism = vec3(
    1.0 + uDispersion * 2.2 * (rNorm - 0.80),
    1.0,
    1.0 - uDispersion * 2.2 * (rNorm - 0.80)
  );
  vec3 bounceColor = mix(vec3(0.95, 0.98, 1.0), uTintColor, 0.40) * clamp(bouncePrism, vec3(0.65), vec3(1.45));

  // 4. Razor-thin bright Fresnel silhouette rim catching the upper studio light
  float upperSil = smoothstep(-0.18, 0.95, dot(N_front.xy, winDirXY));
  float razorSil = smoothstep(0.87, 0.988, rNorm) * (0.34 + 0.66 * upperSil + 0.28 * hoverRimBoost);

  // Subtle prismatic rim sheen scaled by dispersion
  vec3 prismRim = vec3(
    1.0 + uDispersion * 1.6 * clamp(N_front.x, -1.0, 1.0),
    1.0 + uDispersion * 0.25,
    1.0 - uDispersion * 1.6 * clamp(N_front.x, -1.0, 1.0)
  );
  vec3 rimTint = mix(vec3(0.94, 0.98, 1.0), uTintColor, 0.32) * clamp(prismRim, vec3(0.72), vec3(1.38));

  vec3 lighting = vec3(0.0);
  // Curved studio window reflections (attenuated gently when frosted)
  float reflScale = mix(0.86, 0.34, uFrost);
  lighting += vec3(1.0, 0.995, 0.99) * (softboxPrimary * reflScale + ggxKey);
  lighting += mix(vec3(0.88, 0.95, 1.0), uTintColor, 0.3) * softboxStrip * reflScale;
  lighting += vec3(0.92, 0.97, 1.0) * hoverSoftbox * reflScale;
  // Secondary internal back-wall bounce glow
  lighting += bounceColor * internalBounce * (0.58 + 0.32 * (1.0 - avgTransmission));
  // Crisp Fresnel silhouette & grazing edge
  lighting += rimTint * fresnel * (0.18 + 0.42 * upperSil + 0.24 * hoverRimBoost);
  lighting += vec3(1.0) * (fresnelRim * 0.46 + razorSil * 0.56);

  // Energy-preserving highlight rolloff (gently restrained on deep smoked dark glass)
  float smokeLightDamp = mix(1.0, 0.44, uSmokedDensity * (0.35 + 0.65 * uFrost));
  glassColor += lighting * smokeLightDamp * (1.0 - clamp(glassColor, 0.0, 1.0) * 0.22);

  // Dynamic edge-catching bevel ignition + whisper border + tactile micro grain
  glassColor = applyEdgeCatchAndGrain(glassColor, fragPx, N_front, d, rNorm, true);

  // Ultra-crisp outer glass edge definition against light gallery backgrounds
  float edgeHairline = smoothstep(-2.2 * uDpr, 0.0, d) * (1.0 - smoothstep(-0.3, 0.6, d));
  glassColor = mix(glassColor, glassColor * 0.84 + vec3(0.16), edgeHairline * 0.42 * (1.0 - uSmokedDensity * 0.75));

  float alpha = smoothstep(1.0, -1.0, d);
  return mix(bgColor, glassColor, alpha);
}

// ══════════════════════════════════════════════════════════════════════════════
// 3D PHYSICAL SOLID RAY-TRACING: 3D SOLID SLAB (uShape == 3) & 3D SOLID PILL (uShape == 4)
// Genuine 2-interface (air -> solid glass -> air) bounded SDF sphere-tracing
// ══════════════════════════════════════════════════════════════════════════════

// Exact 3D horizontal capsule SDF (unit radius cylinder + two true 3D hemispheres)
float sdCapsule3D(vec3 pos, float halfLen) {
  vec3 q = pos;
  q.x -= clamp(pos.x, -halfLen, halfLen);
  return length(q) - 1.0;
}

// Exact 3D thick beveled rounded-box SDF (independent XY corner radius + 3D edge bevel)
float sdBeveledSlab3D(vec3 pos, vec2 halfXY, float halfZ, float cornerR, float bevelR) {
  vec2 bXY = max(halfXY - vec2(cornerR), vec2(0.0));
  vec2 qXY = abs(pos.xy) - bXY;
  float dXY = length(max(qXY, 0.0)) + min(max(qXY.x, qXY.y), 0.0) - cornerR;
  vec2 w = vec2(dXY + bevelR, abs(pos.z) - (halfZ - bevelR));
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - bevelR;
}

float evalSolidSdf3D(
  vec3 pos,
  bool isPill,
  vec2 halfXY,
  float halfZ,
  float cornerR,
  float bevelR,
  float halfLen
) {
  if (isPill) {
    return sdCapsule3D(pos, halfLen);
  }
  return sdBeveledSlab3D(pos, halfXY, halfZ, cornerR, bevelR);
}

// Exact 4-tap tetrahedron 3D SDF normal (artifact-free, ZERO dFdx/dFdy)
vec3 calcNormalSolid3D(
  vec3 pos,
  bool isPill,
  vec2 halfXY,
  float halfZ,
  float cornerR,
  float bevelR,
  float halfLen
) {
  const float e = 0.0012;
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * evalSolidSdf3D(pos + k.xyy * e, isPill, halfXY, halfZ, cornerR, bevelR, halfLen) +
    k.yyx * evalSolidSdf3D(pos + k.yyx * e, isPill, halfXY, halfZ, cornerR, bevelR, halfLen) +
    k.yxy * evalSolidSdf3D(pos + k.yxy * e, isPill, halfXY, halfZ, cornerR, bevelR, halfLen) +
    k.xxx * evalSolidSdf3D(pos + k.xxx * e, isPill, halfXY, halfZ, cornerR, bevelR, halfLen)
  );
}

// Single-wavelength 2-interface interior march + exit refraction + authentic TIR mirror bounce
vec2 traceSolidChannel3D(
  vec3 P_front,
  vec3 N_front,
  float iorVal,
  bool isPill,
  vec2 halfXY,
  float halfZ,
  float cornerR,
  float bevelR,
  float halfLen,
  float zPlane,
  float scalePx,
  out float exitTransmission,
  out float internalPathLen,
  out float tirBounceFlag
) {
  vec3 I = vec3(0.0, 0.0, -1.0);
  float nGlass = max(iorVal, 1.005);
  vec3 T1 = refract(I, N_front, 1.0 / nGlass);
  tirBounceFlag = 0.0;

  // O(1) exact fast path through the flat crystal core of 3D Solid Slab
  if (!isPill && abs(T1.x) < 0.0018 && abs(T1.y) < 0.0018 && P_front.z > halfZ - 0.006) {
    internalPathLen = 2.0 * halfZ;
    exitTransmission = 0.96;
    vec2 hitPx = uGlassCenter + P_front.xy * scalePx;
    return clamp(hitPx / uResolution, vec2(0.0005), vec2(0.9995));
  }

  // Bounded 28-step interior sphere-trace through -sdSolid to find exact back/side exit hit
  float t = 0.022;
  vec3 P_back = P_front + T1 * t;
  for (int i = 0; i < 28; i++) {
    float negDist = -evalSolidSdf3D(P_back, isPill, halfXY, halfZ, cornerR, bevelR, halfLen);
    if (negDist < 0.0014) break;
    t += max(negDist, 0.004);
    P_back = P_front + T1 * t;
    if (t > 4.6) break;
  }
  internalPathLen = t;

  // Inward-pointing back-wall normal (ensuring dot(T1, N_back) < 0 for GLSL refract)
  vec3 N_back = -calcNormalSolid3D(P_back, isPill, halfXY, halfZ, cornerR, bevelR, halfLen);
  if (dot(T1, N_back) > 0.0) {
    N_back = -N_back;
  }

  // Exit refraction: solid glass (nGlass) -> air (1.0)
  vec3 T2 = refract(T1, N_back, nGlass);
  float t2Len2 = dot(T2, T2);

  // Total Internal Reflection (TIR) or grazing critical exit along curved bevel / side walls
  if (t2Len2 < 0.001 || T2.z >= -0.04) {
    vec3 R_tir = reflect(T1, N_back);

    // Authentic 3D Solid Slab double-edge internal mirror reflection off beveled side walls
    if (!isPill && R_tir.z < -0.10) {
      float tBounce = clamp((-halfZ - P_back.z) / R_tir.z, 0.0, 2.4);
      vec3 P_bounce = P_back + R_tir * tBounce;
      vec3 T3 = refract(R_tir, vec3(0.0, 0.0, 1.0), nGlass);
      if (dot(T3, T3) > 0.001 && T3.z < -0.05) {
        tirBounceFlag = 1.0;
        exitTransmission = 0.56;
        internalPathLen += tBounce;
        float sBounce = clamp((zPlane - P_bounce.z) / T3.z, 0.0, 3.8);
        vec2 bouncePx = uGlassCenter + (P_bounce.xy + T3.xy * sBounce) * scalePx;
        return clamp(bouncePx / uResolution, vec2(0.0005), vec2(0.9995));
      }
    }

    // Grazing dark/chromatic TIR crystal rim band
    exitTransmission = 0.0;
    vec2 tirPx = uGlassCenter + (P_back.xy + R_tir.xy * 1.12) * scalePx;
    return clamp(tirPx / uResolution, vec2(0.001), vec2(0.999));
  }

  // Exit-interface Fresnel reflectance -> natural heavy crystal edge darkening
  float cosExit = clamp(dot(T2, -N_back), 0.0, 1.0);
  float omExit = 1.0 - cosExit;
  float om2 = omExit * omExit;
  float fExit = mix(0.04, 1.0, om2 * om2);
  float zFade = smoothstep(-0.04, -0.24, T2.z);
  exitTransmission = (1.0 - fExit * 0.78) * zFade;

  // Project exit ray T2 onto background plane at z = zPlane
  float sPlane = clamp((zPlane - P_back.z) / T2.z, 0.0, 4.2);
  vec2 hitPx = uGlassCenter + (P_back.xy + T2.xy * sPlane) * scalePx;
  return clamp(hitPx / uResolution, vec2(0.0005), vec2(0.9995));
}

// Sample refracted background through 2-interface 3D Solid Slab or 3D Solid Pill
// with spectral RGB dispersion (5-band smooth spectrum from 3 exact traces) & 16-tap Vogel frost
vec3 sampleSolidRefracted3D(
  vec3 P_front,
  vec3 N_front,
  bool isPill,
  vec2 halfXY,
  float halfZ,
  float cornerR,
  float bevelR,
  float halfLen,
  float zPlane,
  float scalePx,
  out float avgTransmission,
  out float avgPathLen,
  out float avgTirBounce
) {
  float disp = uDispersion;

  // Crisp clear optical lens fast path (zero blur)
  if (uFrost < 0.004) {
    if (disp < 0.001) {
      float tr, pl, tb;
      vec2 uv = traceSolidChannel3D(
        P_front, N_front, uIor, isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, tr, pl, tb
      );
      avgTransmission = tr;
      avgPathLen = pl;
      avgTirBounce = tb;
      return sampleSceneClear(uv) * mix(0.24, 1.0, tr);
    }

    // 3 exact 2-interface RGB ray-traces + interpolated amber/cyan bands -> 5-band velvety prism at 60fps
    float trR, plR, tbR, trG, plG, tbG, trB, plB, tbB;
    vec2 uvR = traceSolidChannel3D(
      P_front, N_front, max(1.01, uIor - disp), isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trR, plR, tbR
    );
    vec2 uvG = traceSolidChannel3D(
      P_front, N_front, uIor, isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trG, plG, tbG
    );
    vec2 uvB = traceSolidChannel3D(
      P_front, N_front, uIor + disp, isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trB, plB, tbB
    );

    vec2 uvY = mix(uvR, uvG, 0.5);
    vec2 uvC = mix(uvG, uvB, 0.5);
    float trY = mix(trR, trG, 0.5);
    float trC = mix(trG, trB, 0.5);

    vec3 c0 = sampleSceneClear(uvR) * mix(0.22, 1.0, trR);
    vec3 c1 = sampleSceneClear(uvY) * mix(0.22, 1.0, trY);
    vec3 c2 = sampleSceneClear(uvG) * mix(0.22, 1.0, trG);
    vec3 c3 = sampleSceneClear(uvC) * mix(0.22, 1.0, trC);
    vec3 c4 = sampleSceneClear(uvB) * mix(0.22, 1.0, trB);

    avgTransmission = (trR + trG + trB) * (1.0 / 3.0);
    avgPathLen = plG;
    avgTirBounce = max(tbG, max(tbR, tbB));

    float r = c0.r * 0.55 + c1.r * 0.45;
    float g = c1.g * 0.30 + c2.g * 0.40 + c3.g * 0.30;
    float b = c3.b * 0.45 + c4.b * 0.55;
    return vec3(r, g, b);
  }

  // Silky optical frost path: 16-tap IGN-rotated Vogel disk blur with mipmap LOD bias
  float trR, plR, tbR, trG, plG, tbG, trB, plB, tbB;
  vec2 uvG = traceSolidChannel3D(
    P_front, N_front, uIor, isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trG, plG, tbG
  );

  float blurPx = (uFrost * uFrost * 0.58 + uFrost * 0.42) * 24.0 * uDpr;
  float blurCssPx = blurPx / max(uDpr, 1.0);
  vec2 radiusUv = vec2(blurPx) / uResolution;
  float lod = uFrost * 3.35;

  float baseAngle = ign(gl_FragCoord.xy) * 6.2831853;
  const float GOLDEN_ANGLE = 2.39996323;
  vec3 accum = vec3(0.0);

  if (disp < 0.001) {
    avgTransmission = trG;
    avgPathLen = plG;
    avgTirBounce = tbG;
    for (int i = 0; i < 16; i++) {
      float rad = sqrt((float(i) + 0.5) / 16.0);
      float ang = float(i) * GOLDEN_ANGLE + baseAngle;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
      accum += textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).rgb;
    }
    vec3 blurred = accum * (1.0 / 16.0);
    if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
      blurred += evalBacklitGlowAtPx(uvG * uResolution, blurCssPx);
    }
    return blurred * mix(0.28, 1.0, trG);
  }

  vec2 uvR = traceSolidChannel3D(
    P_front, N_front, max(1.01, uIor - disp), isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trR, plR, tbR
  );
  vec2 uvB = traceSolidChannel3D(
    P_front, N_front, uIor + disp, isPill, halfXY, halfZ, cornerR, bevelR, halfLen, zPlane, scalePx, trB, plB, tbB
  );

  avgTransmission = (trR + trG + trB) * (1.0 / 3.0);
  avgPathLen = plG;
  avgTirBounce = max(tbG, max(tbR, tbB));

  for (int i = 0; i < 16; i++) {
    float rad = sqrt((float(i) + 0.5) / 16.0);
    float ang = float(i) * GOLDEN_ANGLE + baseAngle;
    vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
    float r = textureLod(uBgTex, clamp(uvR + off, vec2(0.001), vec2(0.999)), lod).r;
    float g = textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).g;
    float b = textureLod(uBgTex, clamp(uvB + off, vec2(0.001), vec2(0.999)), lod).b;
    accum += vec3(r, g, b);
  }
  vec3 blurred = accum * (1.0 / 16.0);
  if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
    float gr = evalBacklitGlowAtPx(uvR * uResolution, blurCssPx).r;
    float gg = evalBacklitGlowAtPx(uvG * uResolution, blurCssPx).g;
    float gb = evalBacklitGlowAtPx(uvB * uResolution, blurCssPx).b;
    blurred += vec3(gr, gg, gb);
  }
  vec3 tintScale = vec3(mix(0.26, 1.0, trR), mix(0.26, 1.0, trG), mix(0.26, 1.0, trB));
  return blurred * tintScale;
}

// Dedicated 3D Physical Solid renderer for 3D Solid Slab (uShape == 3) & 3D Solid Pill (uShape == 4)
vec3 renderSolidRaytraced3D(
  vec2 fragPx,
  vec2 pRaw,
  vec2 p,
  vec2 sloshAxis,
  float sloshMag,
  float stretchFactor,
  float lift,
  vec3 bgBase,
  bool isPill
) {
  vec3 bgColor = bgBase;

  // Orbiting upper-left studio window light (matching Crystal Sphere studio rig)
  vec3 L_win = normalize(vec3(
    cos(uIdlePhase) * 0.76,
    sin(uIdlePhase * 0.77) * 0.38 + 0.50,
    0.56
  ));
  vec2 winDirXY = normalize(L_win.xy + vec2(1e-5, 0.0));
  vec2 shadowDir = -normalize(vec2(L_win.x * 0.94, L_win.y * 0.78 + 0.18));

  // Derive normalized 3D solid parameters & exact 2D footprint SDF (in pixels)
  float scalePx;
  vec2 halfXY = vec2(1.0);
  float halfZ;
  float cornerR = 0.0;
  float bevelR = 0.0;
  float halfLen = 0.0;
  float d2D;
  vec2 uXY;
  float edgeProx; // 0 in interior, 1 near outer silhouette

  if (isPill) {
    // ── 3D SOLID PILL: True 3D glass capsule ────────────────────────────────
    float pillH = uGlassHalfSize.y * (0.66 + 0.22 * uCornerRadius);
    float pillW = uGlassHalfSize.x * 1.24;
    float spineHalfPx = max(pillW - pillH, 0.0);
    scalePx = max(pillH, 1.0);
    halfLen = spineHalfPx / scalePx;
    halfZ = 1.0;

    vec2 spinePt = vec2(clamp(p.x, -spineHalfPx, spineHalfPx), 0.0);
    vec2 pa = p - spinePt;
    float distSpine = length(pa);
    d2D = distSpine - pillH;
    edgeProx = clamp(distSpine / scalePx, 0.0, 1.0);

    // Clamp AA fringe pixels infinitesimally inside silhouette so front ray always hits cleanly
    vec2 pHit = (distSpine > pillH * 0.994 && distSpine > 1e-4)
      ? (spinePt + (pa / distSpine) * (pillH * 0.994))
      : p;
    uXY = pHit / scalePx;

    // ── TRANSLUCENT GLASS SHADOW + SLEEK NARROW TAPERED CAUSTIC FILAMENT ──
    if (uShadowCaustics > 0.001 && d2D < pillH * 1.95) {
      vec2 shadowShift = shadowDir * (pillH * (0.32 + 0.16 * lift));
      vec2 ps = p - shadowShift;
      vec2 paS = ps - vec2(clamp(ps.x, -spineHalfPx, spineHalfPx), 0.0);
      float dShadow = length(paS) - pillH * (0.98 + 0.04 * lift);

      bgColor = applyTranslucentGlassShadow(bgColor, d2D, dShadow, lift, uShadowCaustics);

      // Sleek narrow tapered focal light filament along the cylinder's lower focal axis
      vec2 focusShift = shadowDir * (pillH * (0.94 + 0.11 * lift));
      vec2 pc = p - focusShift;
      float streakHalf = spineHalfPx * 0.92;
      float clampedX = clamp(pc.x, -streakHalf, streakHalf);
      float taperNorm = abs(clampedX) / max(streakHalf, 1.0);
      float taper = 1.0 - 0.38 * taperNorm * taperNorm;
      float filW = max(pillH * (0.064 + uFrost * 0.20) * lift, 2.2 * uDpr) * taper;

      vec2 dispPx = shadowDir * (uDispersion * 9.0 * uDpr);
      vec2 pcR = pc - dispPx;
      vec2 pcB = pc + dispPx;

      vec2 dVecR = vec2((pcR.x - clamp(pcR.x, -streakHalf, streakHalf)) * 1.25, pcR.y);
      vec2 dVecG = vec2((pc.x - clampedX) * 1.25, pc.y);
      vec2 dVecB = vec2((pcB.x - clamp(pcB.x, -streakHalf, streakHalf)) * 1.25, pcB.y);

      float nR = length(dVecR) / filW;
      float nG = length(dVecG) / filW;
      float nB = length(dVecB) / filW;

      // Crisp focused core filament + subtle fine focal lip
      float fR = exp(-nR * nR * 2.1) + exp(-nR * 1.65) * 0.14;
      float fG = exp(-nG * nG * 2.1) + exp(-nG * 1.65) * 0.14;
      float fB = exp(-nB * nB * 2.1) + exp(-nB * 1.65) * 0.14;

      bgColor = applySurfaceReactiveCaustic(bgColor, vec3(fR, fG, fB), uShadowCaustics);
    }
  } else {
    // ── 3D SOLID SLAB: Thick beveled crystal block ─────────────────────────
    float minHalfPx = max(min(uGlassHalfSize.x, uGlassHalfSize.y), 1.0);
    scalePx = minHalfPx;
    halfXY = uGlassHalfSize / scalePx;
    float rPx = clamp(uCornerRadius * minHalfPx * 0.92, 6.0 * uDpr, minHalfPx * 0.95);
    cornerR = rPx / scalePx;
    halfZ = 0.24 + uBevel * 0.44;
    bevelR = clamp(uBevel * 0.44, 0.06, halfZ * 0.90);

    vec2 bPx = max(uGlassHalfSize - vec2(rPx), vec2(0.0));
    vec2 qPx = abs(p) - bPx;
    d2D = length(max(qPx, 0.0)) + min(max(qPx.x, qPx.y), 0.0) - rPx;
    float bevelPx = max(bevelR * scalePx, 1.0);
    edgeProx = clamp(1.0 - max(-d2D, 0.0) / bevelPx, 0.0, 1.0);

    // Clamp AA fringe pixels slightly inside silhouette along exact 2D gradient
    vec2 pHit = p;
    if (d2D > -0.006 * scalePx) {
      vec2 spSign = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
      vec2 g2D;
      if (qPx.x > 0.0 && qPx.y > 0.0) {
        g2D = normalize(qPx) * spSign;
      } else if (qPx.x > qPx.y) {
        g2D = vec2(spSign.x, 0.0);
      } else {
        g2D = vec2(0.0, spSign.y);
      }
      pHit = p - g2D * (d2D + 0.006 * scalePx);
    }
    uXY = pHit / scalePx;

    // ── TRANSLUCENT GLASS SHADOW + CRISP THIN BEVEL CAUSTIC RIBBONS ────────
    if (uShadowCaustics > 0.001 && d2D < minHalfPx * 1.35) {
      vec2 shadowShift = shadowDir * (minHalfPx * (0.12 + 0.16 * halfZ) * lift);
      vec2 ps = p - shadowShift;
      vec2 qs = abs(ps) - bPx;
      float dShadow = length(max(qs, 0.0)) + min(max(qs.x, qs.y), 0.0) - rPx;

      bgColor = applyTranslucentGlassShadow(bgColor, d2D, dShadow, lift, uShadowCaustics);

      // Crisp thin caustic light ribbons hugging ONLY the far sunlit beveled outer edge
      vec2 causticShift = shadowShift * 1.06;
      vec2 pc = p - causticShift;
      vec2 qc = abs(pc) - bPx;
      float dC = length(max(qc, 0.0)) + min(max(qc.x, qc.y), 0.0) - rPx;

      vec2 dispPx = shadowDir * (uDispersion * 7.5 * uDpr);
      vec2 qcR = abs(pc - dispPx) - bPx;
      vec2 qcB = abs(pc + dispPx) - bPx;
      float dCR = length(max(qcR, 0.0)) + min(max(qcR.x, qcR.y), 0.0) - rPx;
      float dCB = length(max(qcB, 0.0)) + min(max(qcB.x, qcB.y), 0.0) - rPx;

      // Exact outward edge direction so ribbons hug the light-exit bevel cleanly
      vec2 sSign = vec2(pc.x >= 0.0 ? 1.0 : -1.0, pc.y >= 0.0 ? 1.0 : -1.0);
      vec2 edgeDir;
      if (qc.x > 0.0 && qc.y > 0.0) {
        edgeDir = normalize(qc) * sSign;
      } else if (qc.x > qc.y) {
        edgeDir = vec2(sSign.x, 0.0);
      } else {
        edgeDir = vec2(0.0, sSign.y);
      }
      float farFacing = smoothstep(0.05, 0.88, dot(edgeDir, shadowDir));

      float ribbonW = max((3.6 + uFrost * 12.0) * uDpr * lift, 1.2);
      float innerW = max((6.2 + uFrost * 14.0) * uDpr * lift, 1.5);
      float off1 = 3.5 * uDpr * lift;
      float off2 = 10.5 * uDpr * lift;

      float rR = exp(-((dCR - off1) * (dCR - off1)) / (ribbonW * ribbonW)) + exp(-((dCR - off2) * (dCR - off2)) / (innerW * innerW)) * 0.34;
      float rG = exp(-((dC - off1) * (dC - off1)) / (ribbonW * ribbonW)) + exp(-((dC - off2) * (dC - off2)) / (innerW * innerW)) * 0.34;
      float rB = exp(-((dCB - off1) * (dCB - off1)) / (ribbonW * ribbonW)) + exp(-((dCB - off2) * (dCB - off2)) / (innerW * innerW)) * 0.34;

      bgColor = applySurfaceReactiveCaustic(bgColor, vec3(rR, rG, rB) * farFacing * 0.88, uShadowCaustics);
    }
  }

  // Zero ray-marching outside the 2px anti-aliased silhouette!
  if (d2D > 1.5) {
    return bgColor;
  }

  // ── BOUNDED 28-STEP FRONT SURFACE SPHERE-TRACE ────────────────────────────
  float tFront = 0.0;
  float zStart = halfZ + 0.04;
  for (int i = 0; i < 28; i++) {
    vec3 pos = vec3(uXY, zStart - tFront);
    float dist = evalSolidSdf3D(pos, isPill, halfXY, halfZ, cornerR, bevelR, halfLen);
    if (dist < 0.0008) break;
    tFront += dist;
    if (tFront > halfZ + 0.14) break;
  }
  vec3 P_front = vec3(uXY, zStart - tFront);

  // Exact 4-tap tetrahedron front 3D normal
  vec3 N_geom = calcNormalSolid3D(P_front, isPill, halfXY, halfZ, cornerR, bevelR, halfLen);

  // Transform geometric normal back through exact elastic drag Jacobian if stretched
  if (abs(stretchFactor - 1.0) > 1e-4) {
    vec2 perpAxis = vec2(-sloshAxis.y, sloshAxis.x);
    float nAlong = dot(N_geom.xy, sloshAxis) / stretchFactor;
    float nAcross = dot(N_geom.xy, perpAxis) * stretchFactor;
    N_geom = normalize(vec3(sloshAxis * nAlong + perpAxis * nAcross, N_geom.z));
  }

  // Analytical liquid ripples + hover ripple (0 when OFF) + drag slosh waves
  vec2 gradWave = evalLiquidWaveGradient(fragPx, pRaw, sloshAxis, sloshMag);
  vec3 N_front = normalize(N_geom + vec3(-gradWave * (0.30 + 0.70 * max(N_geom.z, 0.0)), 0.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 I = vec3(0.0, 0.0, -1.0);

  // Background plane distance behind solid back wall (-halfZ)
  float zPlane = isPill
    ? (-1.05 - uBevel * 0.28 - uGrabbed * 0.16)
    : (-halfZ - (0.08 + uBevel * 0.24 + uGrabbed * 0.16));

  // ── 2-INTERFACE 3D SOLID RAY-TRACE (ENTRY + INTERIOR MARCH + EXIT + TIR) ──
  float avgTransmission = 1.0;
  float avgPathLen = 2.0 * halfZ;
  float avgTirBounce = 0.0;
  vec3 refracted = sampleSolidRefracted3D(
    P_front,
    N_front,
    isPill,
    halfXY,
    halfZ,
    cornerR,
    bevelR,
    halfLen,
    zPlane,
    scalePx,
    avgTransmission,
    avgPathLen,
    avgTirBounce
  );

  // ── BEER-LAMBERT VOLUME DEPTH ABSORPTION & HEAVY EDGE DENSITY ─────────────
  float normPath = clamp(avgPathLen / max(2.0 * halfZ, 0.3), 0.2, 2.2);
  float edgeVol = isPill ? smoothstep(0.62, 0.97, edgeProx) : smoothstep(0.12, 0.96, edgeProx);
  vec3 beerAbsorption = exp(-(vec3(1.0) - uTintColor) * (uTintOpacity * (1.85 + 0.65 * edgeVol)) * normPath);
  // Subtle green-blue optical glass edge density inside thick beveled crystal walls
  vec3 edgeDensity = mix(vec3(1.0), vec3(0.84, 0.91, 0.97), edgeVol * (isPill ? 0.22 : 0.28));
  vec3 glassColor = refracted * beerAbsorption * edgeDensity;

  // Crisp subtle dark contrast band inside the outer bevel rim (3D block & capsule solidity)
  float innerBand = smoothstep(0.74, 0.935, edgeProx) * (1.0 - smoothstep(0.955, 1.0, edgeProx));
  glassColor *= (1.0 - innerBand * (0.28 - uFrost * 0.12));

  // Subtle bright silver-crystal sheen on 3D Solid Slab TIR double-edge mirror reflections
  if (!isPill && avgTirBounce > 0.1) {
    glassColor += mix(vec3(0.06, 0.08, 0.11), uTintColor * 0.10, 0.5) * avgTirBounce * (1.0 - uFrost * 0.65);
  }

  // Silky satin frosted micro-scatter (adapts cleanly to smoked obsidian glass)
  if (uFrost > 0.005) {
    vec3 clearScatter = mix(vec3(0.92, 0.96, 1.0), uTintColor, 0.45);
    vec3 frostScatter = mix(clearScatter, vec3(0.055, 0.058, 0.082), uSmokedDensity);
    glassColor = mix(glassColor, frostScatter, uFrost * 0.125);
  }

  // Smoked dark obsidian glass transmission density
  glassColor = applySmokedDarkGlass(glassColor, edgeProx);

  // ── REALISTIC 3D CRYSTAL STUDIO LIGHTING ──────────────────────────────────
  vec3 R_env = reflect(I, N_front);
  float NdotV = max(dot(N_front, V), 0.0);
  float omNdotV = max(1.0 - NdotV, 0.0);
  float fresnel = omNdotV * omNdotV * omNdotV;
  float fresnelRim = safePow(omNdotV, 4.6);

  // Curved studio softbox reflection: stretches cleanly along upper capsule ridge & upper slab bevel!
  vec2 winSize = isPill ? vec2(0.38, 0.16) : vec2(0.34, 0.18);
  float softboxPrimary = evalCurvedSoftbox(R_env, L_win, winSize, 0.05, uFrost);
  // On 3D Solid Slab flat center, keep studio window crisp on curved bevels (not overpowering flat core)
  float bevelSurfaceMask = isPill ? 1.0 : smoothstep(0.02, 0.22, edgeProx);
  softboxPrimary *= mix(0.18, 1.0, bevelSurfaceMask);

  // Secondary vertical studio rim strip on opposing studio wall
  vec3 L_strip = normalize(vec3(-L_win.x * 0.86, -L_win.y * 0.45 + 0.18, 0.32));
  float softboxStrip = evalCurvedSoftbox(R_env, L_strip, vec2(0.09, 0.34), 0.03, uFrost) * 0.36 * mix(0.12, 1.0, bevelSurfaceMask);

  // Tight GGX studio sparkle along curved ridge / upper bevel
  float roughness = mix(0.055, 0.34, uFrost);
  float ggxKey = evalGGX(N_front, V, L_win, roughness) * mix(0.55, 0.20, uFrost) * mix(0.25, 1.0, bevelSurfaceMask);

  // Hover curved reflection accent (STRICTLY 0 when Hover Reactivity is OFF!)
  float hoverSoftbox = 0.0;
  float hoverRimBoost = 0.0;
  if (uHoverActive > 0.001) {
    float maxDim = max(uGlassHalfSize.x, uGlassHalfSize.y);
    vec2 cursorRel = (uMousePos - uGlassCenter) / max(maxDim * 1.1, 1.0);
    vec2 cursorDir = (length(cursorRel) > 0.05) ? normalize(cursorRel) : vec2(-0.6, 0.8);
    vec3 L_hover = normalize(vec3(cursorDir * clamp(length(cursorRel), 0.45, 1.05), 0.62));
    hoverSoftbox = evalCurvedSoftbox(R_env, L_hover, vec2(0.20, 0.11), 0.04, uFrost) * 0.46 * uHoverActive * mix(0.22, 1.0, bevelSurfaceMask);
    hoverRimBoost = smoothstep(-0.10, 0.92, dot(N_front.xy, cursorDir)) * uHoverActive;
  }

  // Secondary internal bounce / bottom-edge light catch opposite main studio light
  vec2 oppDir = -winDirXY;
  vec2 nXYDir = (length(N_geom.xy) > 1e-4) ? normalize(N_geom.xy) : vec2(0.0);
  float oppAlign = smoothstep(0.20, 0.96, dot(nXYDir, oppDir));
  float bounceBand = isPill
    ? exp(-((edgeProx - 0.82) * (edgeProx - 0.82)) / (2.0 * 0.078 * 0.078))
    : (smoothstep(0.22, 0.78, edgeProx) * (1.0 - smoothstep(0.92, 1.0, edgeProx)));
  float internalBounce = oppAlign * bounceBand * (0.64 - uFrost * 0.38);
  vec3 bouncePrism = vec3(
    1.0 + uDispersion * 2.1 * (edgeProx - 0.72),
    1.0,
    1.0 - uDispersion * 2.1 * (edgeProx - 0.72)
  );
  vec3 bounceColor = mix(vec3(0.95, 0.98, 1.0), uTintColor, 0.38) * clamp(bouncePrism, vec3(0.65), vec3(1.45));

  // Razor-thin bright Fresnel silhouette rim along upper edge
  float upperSil = smoothstep(-0.18, 0.95, dot(N_front.xy, winDirXY));
  float razorSil = smoothstep(0.86, 0.988, edgeProx) * (0.34 + 0.66 * upperSil + 0.28 * hoverRimBoost);

  vec3 prismRim = vec3(
    1.0 + uDispersion * 1.5 * clamp(N_front.x, -1.0, 1.0),
    1.0 + uDispersion * 0.25,
    1.0 - uDispersion * 1.5 * clamp(N_front.x, -1.0, 1.0)
  );
  vec3 rimTint = mix(vec3(0.94, 0.98, 1.0), uTintColor, 0.32) * clamp(prismRim, vec3(0.72), vec3(1.38));

  vec3 lighting = vec3(0.0);
  float reflScale = mix(0.88, 0.34, uFrost);
  lighting += vec3(1.0, 0.995, 0.99) * (softboxPrimary * reflScale + ggxKey);
  lighting += mix(vec3(0.88, 0.95, 1.0), uTintColor, 0.3) * softboxStrip * reflScale;
  lighting += vec3(0.92, 0.97, 1.0) * hoverSoftbox * reflScale;
  lighting += bounceColor * internalBounce * (0.56 + 0.32 * (1.0 - avgTransmission));
  lighting += rimTint * fresnel * (0.18 + 0.44 * upperSil + 0.24 * hoverRimBoost);
  lighting += vec3(1.0) * (fresnelRim * 0.44 + razorSil * 0.56);

  // Energy-preserving highlight rolloff (gently restrained on deep smoked dark glass)
  float smokeLightDamp = mix(1.0, 0.44, uSmokedDensity * (0.35 + 0.65 * uFrost));
  glassColor += lighting * smokeLightDamp * (1.0 - clamp(glassColor, 0.0, 1.0) * 0.22);

  // Dynamic edge-catching bevel ignition + whisper border + tactile micro grain
  glassColor = applyEdgeCatchAndGrain(glassColor, fragPx, N_front, d2D, edgeProx, false);

  // Ultra-crisp outer glass edge boundary against light gallery backgrounds
  float edgeHairline = smoothstep(-2.2 * uDpr, 0.0, d2D) * (1.0 - smoothstep(-0.3, 0.6, d2D));
  glassColor = mix(glassColor, glassColor * 0.84 + vec3(0.16), edgeHairline * 0.42 * (1.0 - uSmokedDensity * 0.75));

  float alpha = smoothstep(1.0, -1.0, d2D);
  return mix(bgColor, glassColor, alpha);
}

// Fast exact SDF distance only (used for shadow & caustic projection on Classic shapes)
float evalShapeDist(vec2 p) {
  if (uShape == 5) {
    // Classic Glass Marble (thin-lens sphere)
    float radius = min(uGlassHalfSize.x, uGlassHalfSize.y) * 1.18;
    return length(p) - radius;
  } else if (uShape == 2) {
    // Classic Liquid Pill (elongated capsule)
    float pillH = uGlassHalfSize.y * (0.66 + 0.22 * uCornerRadius);
    float pillW = uGlassHalfSize.x * 1.24;
    float spineHalf = max(pillW - pillH, 0.0);
    vec2 pa = p - vec2(clamp(p.x, -spineHalf, spineHalf), 0.0);
    return length(pa) - pillH;
  } else {
    // Classic Crystal Slab (rounded rectangle)
    float minHalf = min(uGlassHalfSize.x, uGlassHalfSize.y);
    float r = clamp(uCornerRadius * minHalf * 0.92, 6.0 * uDpr, minHalf * 0.95);
    vec2 b = max(uGlassHalfSize - vec2(r), vec2(0.0));
    vec2 q = abs(p) - b;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
}

// Exact analytical SDF + height profile + analytical 3D normal (ZERO dFdx/dFdy)
GlassGeom evalGlassGeometry(vec2 p) {
  GlassGeom g;

  if (uShape == 5) {
    // ── CLASSIC GLASS MARBLE: Original single-surface convex dome lens ─────
    float radius = min(uGlassHalfSize.x, uGlassHalfSize.y) * 1.18;
    float rLen = length(p);
    g.d = rLen - radius;
    vec2 gradD = (rLen > 1e-4) ? (p / rLen) : vec2(0.0);

    float rNorm = clamp(rLen / max(radius, 1.0), 0.0, 0.975);
    float zSphere = sqrt(max(1.0 - rNorm * rNorm, 1e-4));

    // Spherical cap height & exact analytical surface normal
    g.hMax = radius * (0.58 + 0.62 * uBevel);
    g.h = g.hMax * zSphere;
    float slope = g.hMax / max(radius, 1.0);
    g.baseNormal = normalize(vec3(gradD * (slope * rNorm), zSphere));
    g.edgeProx = rNorm;
    return g;
  }

  if (uShape == 2) {
    // ── LIQUID PILL: Elongated capsule with cylindrical optical curvature ──
    float pillH = uGlassHalfSize.y * (0.66 + 0.22 * uCornerRadius);
    float pillW = uGlassHalfSize.x * 1.24;
    float spineHalf = max(pillW - pillH, 0.0);

    vec2 pa = p - vec2(clamp(p.x, -spineHalf, spineHalf), 0.0);
    float distSpine = length(pa);
    g.d = distSpine - pillH;
    vec2 gradD = (distSpine > 1e-4) ? (pa / distSpine) : vec2(0.0);

    float rNorm = clamp(distSpine / max(pillH, 1.0), 0.0, 0.972);
    // Cylindrical dome across the capsule, transitioning smoothly to soft flat crest at low bevel
    float flatFrac = clamp((1.0 - uBevel) * 0.44, 0.0, 0.42);
    float s = clamp((rNorm - flatFrac) / max(1.0 - flatFrac, 0.01), 0.0, 0.972);
    float pCurve = mix(2.35, 2.0, uBevel);

    float spow = safePow(s, pCurve);
    float oneMinus = max(1.0 - spow, 1e-4);

    g.hMax = pillH * (0.56 + 0.54 * uBevel);
    g.h = g.hMax * safePow(oneMinus, 1.0 / pCurve);

    float effectiveSpan = max(pillH * (1.0 - flatFrac), 1.0);
    float slopeFactor = (g.hMax / effectiveSpan) * safePow(s, pCurve - 1.0);
    float zTerm = safePow(oneMinus, 1.0 - 1.0 / pCurve);

    g.baseNormal = normalize(vec3(gradD * slopeFactor, zTerm));
    g.edgeProx = s;
    return g;
  }

  // ── CRYSTAL SLAB: Flat optical core + C2 smooth convex superellipse bevel ──
  float minHalf = min(uGlassHalfSize.x, uGlassHalfSize.y);
  float r = clamp(uCornerRadius * minHalf * 0.92, 6.0 * uDpr, minHalf * 0.95);
  vec2 b = max(uGlassHalfSize - vec2(r), vec2(0.0));
  vec2 q = abs(p) - b;
  vec2 sp = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);

  g.d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;

  // Compute smooth inward edge distance u and exact crease-free analytical gradient
  float u;
  vec2 gradOut;

  if (q.x > 0.0 || q.y > 0.0) {
    u = max(-g.d, 0.0);
    if (q.x > 0.0 && q.y > 0.0) {
      gradOut = normalize(q) * sp;
    } else if (q.x > 0.0) {
      gradOut = vec2(sp.x, 0.0);
    } else {
      gradOut = vec2(0.0, sp.y);
    }
  } else {
    // Deep interior: power-mean (m = 4) eliminates 45-degree miter crease cleanly
    float ax = max(-q.x, 1e-5);
    float ay = max(-q.y, 1e-5);
    float sc = max(ax, ay);
    float nx = ax / sc;
    float ny = ay / sc;
    float nx2 = nx * nx;
    float ny2 = ny * ny;
    float denom = sqrt(sqrt(nx2 * nx2 + ny2 * ny2));
    float uIn = sc * (nx * ny) / max(denom, 1e-5);
    u = r + uIn;

    // Exact analytical partial derivatives of uIn with respect to ax, ay
    float rx = clamp(uIn / ax, 0.0, 1.0);
    float ry = clamp(uIn / ay, 0.0, 1.0);
    float rx2 = rx * rx;
    float ry2 = ry * ry;
    float duDx = rx2 * rx2 * rx;
    float duDy = ry2 * ry2 * ry;
    gradOut = vec2(duDx, duDy) * sp;
  }

  float bevelW = clamp(uBevel * minHalf * 0.78, 12.0 * uDpr, minHalf * 0.94);
  float t = clamp(u / max(bevelW, 1.0), 0.0, 1.0);
  float s = (1.0 - t) * 0.968;

  // Superellipse profile (p = 2.45): C2 smooth kiss with flat core -> zero inner crease
  const float pCurve = 2.45;
  float spow = safePow(s, pCurve);
  float oneMinus = max(1.0 - spow, 1e-4);

  g.hMax = bevelW * (0.62 + 0.44 * uBevel);
  g.h = g.hMax * safePow(oneMinus, 1.0 / pCurve);

  float slopeFactor = (g.hMax / max(bevelW, 1.0)) * 0.968 * safePow(s, pCurve - 1.0);
  float zTerm = safePow(oneMinus, 1.0 - 1.0 / pCurve);

  g.baseNormal = normalize(vec3(gradOut * slopeFactor, zTerm));
  g.edgeProx = s;
  return g;
}

// Compute refracted UV using genuine Snell's Law (refract) scaled by optical thickness
vec2 refractUv(vec3 N, float iorVal, float opticalDepth) {
  vec3 I = vec3(0.0, 0.0, -1.0);
  vec3 R = refract(I, N, 1.0 / max(iorVal, 1.005));
  vec2 offsetPx = (R.xy / max(-R.z, 0.24)) * opticalDepth;
  return clamp((gl_FragCoord.xy + offsetPx) / uResolution, vec2(0.0005), vec2(0.9995));
}

// Sample refracted background with spectral RGB prism dispersion & optional 16-tap Vogel frost blur
vec3 sampleRefractedBackground(vec3 N, float opticalDepth) {
  float disp = uDispersion;

  // Crisp clear optical lens fast path (zero blur)
  if (uFrost < 0.004) {
    if (disp < 0.001) {
      vec2 uv = refractUv(N, uIor, opticalDepth);
      return sampleSceneClear(uv);
    }

    // 5-band continuous physical spectral dispersion (Red -> Amber -> Green -> Cyan -> Indigo)
    // Column weight sums equal exactly (1.0, 1.0, 1.0) for accurate neutral color at flat core
    vec3 c0 = sampleSceneClear(refractUv(N, max(1.01, uIor - disp * 1.0), opticalDepth));
    vec3 c1 = sampleSceneClear(refractUv(N, max(1.01, uIor - disp * 0.5), opticalDepth));
    vec3 c2 = sampleSceneClear(refractUv(N, uIor, opticalDepth));
    vec3 c3 = sampleSceneClear(refractUv(N, uIor + disp * 0.5, opticalDepth));
    vec3 c4 = sampleSceneClear(refractUv(N, uIor + disp * 1.0, opticalDepth));

    float r = c0.r * 0.55 + c1.r * 0.45;
    float g = c1.g * 0.30 + c2.g * 0.40 + c3.g * 0.30;
    float b = c3.b * 0.45 + c4.b * 0.55;
    return vec3(r, g, b);
  }

  // Silky optical frost path: 16-tap rotated Vogel disk blur with mipmap LOD bias
  vec2 uvR = refractUv(N, max(1.01, uIor - disp), opticalDepth);
  vec2 uvG = refractUv(N, uIor, opticalDepth);
  vec2 uvB = refractUv(N, uIor + disp, opticalDepth);

  float blurPx = (uFrost * uFrost * 0.58 + uFrost * 0.42) * 24.0 * uDpr;
  float blurCssPx = blurPx / max(uDpr, 1.0);
  vec2 radiusUv = vec2(blurPx) / uResolution;
  float lod = uFrost * 3.35;

  float baseAngle = ign(gl_FragCoord.xy) * 6.2831853;
  const float GOLDEN_ANGLE = 2.39996323;
  vec3 accum = vec3(0.0);

  if (disp < 0.001) {
    for (int i = 0; i < 16; i++) {
      float rad = sqrt((float(i) + 0.5) / 16.0);
      float ang = float(i) * GOLDEN_ANGLE + baseAngle;
      vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
      accum += textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).rgb;
    }
    vec3 blurred = accum * (1.0 / 16.0);
    if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
      blurred += evalBacklitGlowAtPx(uvG * uResolution, blurCssPx);
    }
    return blurred;
  }

  for (int i = 0; i < 16; i++) {
    float rad = sqrt((float(i) + 0.5) / 16.0);
    float ang = float(i) * GOLDEN_ANGLE + baseAngle;
    vec2 off = vec2(cos(ang), sin(ang)) * rad * radiusUv;
    float r = textureLod(uBgTex, clamp(uvR + off, vec2(0.001), vec2(0.999)), lod).r;
    float g = textureLod(uBgTex, clamp(uvG + off, vec2(0.001), vec2(0.999)), lod).g;
    float b = textureLod(uBgTex, clamp(uvB + off, vec2(0.001), vec2(0.999)), lod).b;
    accum += vec3(r, g, b);
  }
  vec3 blurred = accum * (1.0 / 16.0);
  if (uGlowEnabled > 0.5 && uGlowIntensity > 0.001) {
    float gr = evalBacklitGlowAtPx(uvR * uResolution, blurCssPx).r;
    float gg = evalBacklitGlowAtPx(uvG * uResolution, blurCssPx).g;
    float gb = evalBacklitGlowAtPx(uvB * uResolution, blurCssPx).b;
    blurred += vec3(gr, gg, gb);
  }
  return blurred;
}

void main() {
  vec2 fragPx = gl_FragCoord.xy;
  vec2 pRaw = fragPx - uGlassCenter;

  // Subtle spring-damped elastic liquid stretch along drag velocity (exact analytical Jacobian)
  vec2 p = pRaw;
  vec2 sloshAxis = vec2(1.0, 0.0);
  float stretchFactor = 1.0;
  float sloshMag = length(uSlosh);
  float elasticGain = uWobbleEnergy * (0.20 + 0.80 * uRipple);

  if (sloshMag > 1e-4 && elasticGain > 0.002) {
    sloshAxis = uSlosh / sloshMag;
    stretchFactor = 1.0 + clamp(elasticGain * 0.055, 0.0, 0.075) * cos(uWobblePhase);
    vec2 perpAxis = vec2(-sloshAxis.y, sloshAxis.x);
    float along = dot(pRaw, sloshAxis) / stretchFactor;
    float across = dot(pRaw, perpAxis) * stretchFactor;
    p = sloshAxis * along + perpAxis * across;
  }

  // Background pixel (unrefracted base + live analytical backlit glow behind glass)
  vec3 bgColor = sampleSceneClear(vUv);

  float lift = 1.0 + uGrabbed * 0.42;

  // Dedicated 2-interface 3D solid crystal sphere path for Crystal Sphere (uShape == 1)
  if (uShape == 1) {
    vec3 marbleColor = renderCrystalSphere3D(
      fragPx,
      pRaw,
      p,
      sloshAxis,
      sloshMag,
      stretchFactor,
      lift,
      bgColor
    );
    fragColor = vec4(marbleColor, 1.0);
    return;
  }

  // Dedicated 2-interface 3D solid ray-tracing for 3D Solid Slab (3) & 3D Solid Pill (4)
  if (uShape == 3 || uShape == 4) {
    vec3 solidColor = renderSolidRaytraced3D(
      fragPx,
      pRaw,
      p,
      sloshAxis,
      sloshMag,
      stretchFactor,
      lift,
      bgColor,
      uShape == 4
    );
    fragColor = vec4(solidColor, 1.0);
    return;
  }

  // Orbiting ambient key light & secondary cursor light (Crystal Slab & Liquid Pill)
  vec3 L_idle = normalize(vec3(
    cos(uIdlePhase) * 0.74,
    sin(uIdlePhase * 0.77) * 0.56 + 0.24,
    0.84
  ));
  vec3 L_fill = normalize(vec3(-L_idle.x * 0.78, -L_idle.y * 0.62, 0.58));

  // Evaluate exact glass geometry & analytical 3D normal (Crystal Slab & Liquid Pill)
  GlassGeom geom = evalGlassGeometry(p);

  // Transform baseNormal.xy back through exact symmetric Jacobian if elastic stretch active
  vec3 baseN = geom.baseNormal;
  if (abs(stretchFactor - 1.0) > 1e-4) {
    vec2 perpAxis = vec2(-sloshAxis.y, sloshAxis.x);
    float nAlong = dot(baseN.xy, sloshAxis) / stretchFactor;
    float nAcross = dot(baseN.xy, perpAxis) * stretchFactor;
    baseN = normalize(vec3(sloshAxis * nAlong + perpAxis * nAcross, baseN.z));
  }

  // ── TRANSLUCENT GLASS SHADOW & SURFACE-REACTIVE CAUSTICS (CLASSIC SHAPES) ─
  float maxDim = max(uGlassHalfSize.x, uGlassHalfSize.y);
  if (uShadowCaustics > 0.001 && geom.d < maxDim * 0.75) {
    vec2 shadowDir = -normalize(vec2(L_idle.x * 0.90, L_idle.y * 0.72 + 0.35));
    vec2 shadowOffset = shadowDir * (14.0 * uDpr * lift);
    float dShadow = evalShapeDist(p - shadowOffset);

    bgColor = applyTranslucentGlassShadow(bgColor, geom.d, dShadow, lift, uShadowCaustics);

    // Delicate surface-reactive bevel caustic ribbon opposite overhead light
    vec2 causticOffset = shadowDir * (17.0 * uDpr * lift);
    vec2 dispPx = shadowDir * (uDispersion * 7.0 * uDpr);
    float dCR = evalShapeDist(p - causticOffset - dispPx);
    float dCG = evalShapeDist(p - causticOffset);
    float dCB = evalShapeDist(p - causticOffset + dispPx);

    float farFace = smoothstep(-0.10, 0.88, dot(normalize(p + vec2(1e-4)), shadowDir));
    float ribW = max((4.2 + uFrost * 12.0) * uDpr * lift, 1.2);
    float offR = 3.0 * uDpr * lift;
    float cR = exp(-((dCR - offR) * (dCR - offR)) / (ribW * ribW));
    float cG = exp(-((dCG - offR) * (dCG - offR)) / (ribW * ribW));
    float cB = exp(-((dCB - offR) * (dCB - offR)) / (ribW * ribW));

    bgColor = applySurfaceReactiveCaustic(bgColor, vec3(cR, cG, cB) * farFace * 0.72, uShadowCaustics);
  }

  // Early exit outside anti-aliased edge for maximum GPU speed
  if (geom.d > 1.5) {
    fragColor = vec4(bgColor, 1.0);
    return;
  }

  // ── ANALYTICAL LIQUID RIPPLE & DRAG WOBBLE SURFACE GRADIENT ───────────────
  vec2 gradWave = evalLiquidWaveGradient(fragPx, pRaw, sloshAxis, sloshMag);

  // Combine exact analytical shape normal with analytical liquid wave gradient
  vec3 N = normalize(baseN + vec3(-gradWave * (0.35 + 0.65 * baseN.z), 0.0));
  vec3 V = vec3(0.0, 0.0, 1.0);

  // ── TRUE SNELL'S LAW REFRACTION + THICK-EDGE WRAPPING ─────────────────────
  float baseElevation = (uShape == 5)
    ? (geom.hMax * 0.16 + 6.0 * uDpr * lift)
    : (geom.hMax * 0.50 + 12.0 * uDpr * lift);
  float refractionGain = (uShape == 5) ? 0.94 : (uShape == 2 ? 1.46 : 1.42);
  float opticalDepth = (geom.h + baseElevation) * refractionGain;

  vec3 refracted = sampleRefractedBackground(N, opticalDepth);

  // ── INTERNAL TINT ABSORPTION & FROSTED SCATTERING ─────────────────────────
  float thickNorm = clamp(geom.h / max(geom.hMax, 1.0), 0.0, 1.0);
  // Beer-Lambert-inspired absorption: thicker core & curved rim tint smoothly
  vec3 tintFilter = mix(vec3(1.0), uTintColor, uTintOpacity * (0.55 + 0.45 * (1.0 - thickNorm * 0.4)));
  vec3 glassColor = refracted * tintFilter;

  // Frosted satin milky micro-scatter (adapts cleanly to smoked obsidian glass)
  if (uFrost > 0.005) {
    vec3 clearScatter = mix(vec3(0.92, 0.96, 1.0), uTintColor, 0.45);
    vec3 frostScatter = mix(clearScatter, vec3(0.055, 0.058, 0.082), uSmokedDensity);
    glassColor = mix(glassColor, frostScatter, uFrost * 0.11);
  }

  // Smoked dark obsidian glass transmission density
  glassColor = applySmokedDarkGlass(glassColor, geom.edgeProx);

  // Subtle ambient rim brightening / dark bevel internal edge contrast for 3D solidity
  float NdotV = max(dot(N, V), 0.0);
  float oneMinusNdotV = max(1.0 - NdotV, 0.0);
  float fresnel = oneMinusNdotV * oneMinusNdotV * oneMinusNdotV;
  float fresnelSharp = safePow(oneMinusNdotV, 5.2);

  // ── SPECULAR HIGHLIGHTS: IDLE ORBITING LIGHT + INTERACTIVE CURSOR LIGHT ───
  float specExpKey = mix(320.0, 20.0, uFrost);
  float specExpCursor = mix(220.0, 24.0, uFrost);
  float specIntensity = mix(1.0, 0.36, uFrost);

  // Primary slow-drifting overhead light
  vec3 H_idle = normalize(L_idle + V);
  float specIdle = safePow(max(dot(N, H_idle), 0.0), specExpKey) * (0.98 * specIntensity);

  // Opposing subtle rim fill light (gives classic twin-bevel crystal glint)
  vec3 H_fill = normalize(L_fill + V);
  float specFill = safePow(max(dot(N, H_fill), 0.0), specExpKey * 0.42) * (0.34 * specIntensity);

  // Secondary interactive cursor specular chasing the pointer across the bevel
  vec2 cursorRel = (uMousePos - uGlassCenter) / max(maxDim, 1.0);
  vec3 L_cursor = normalize(vec3(clamp(cursorRel, vec2(-1.35), vec2(1.35)), 0.86));
  vec3 H_cursor = normalize(L_cursor + V);
  float specCursor = safePow(max(dot(N, H_cursor), 0.0), specExpCursor) * (0.64 * specIntensity) * uHoverActive;

  // Directional Fresnel rim lighting wrapping crisply along the bevel
  float rimDirIdle = smoothstep(-0.25, 0.95, dot(N.xy, L_idle.xy));
  float rimDirFill = smoothstep(-0.15, 0.95, dot(N.xy, L_fill.xy));
  float rimDirCursor = smoothstep(-0.15, 0.95, dot(N.xy, L_cursor.xy)) * uHoverActive;

  // Subtle internal back-bevel bounce reflection (thick crystal depth cue)
  float internalBounce = safePow(max(dot(-N, normalize(-L_idle + V)), 0.0), 10.0) * fresnel * (0.28 * (1.0 - uFrost * 0.6));

  // Subtle chromatic prism sheen along the sharpest grazing rim
  vec3 prismRimColor = vec3(
    1.0 + uDispersion * 1.4 * clamp(N.x, -1.0, 1.0),
    1.0 + uDispersion * 0.3,
    1.0 - uDispersion * 1.4 * clamp(N.x, -1.0, 1.0)
  );
  vec3 rimTint = mix(vec3(0.94, 0.98, 1.0), uTintColor, 0.35) * clamp(prismRimColor, vec3(0.75), vec3(1.35));

  vec3 lighting = vec3(0.0);
  // Crisp Fresnel rim glow
  lighting += rimTint * fresnel * (0.22 + 0.54 * rimDirIdle + 0.22 * rimDirFill + 0.34 * rimDirCursor);
  // Razor-thin outer crystal highlight hairline
  lighting += vec3(1.0) * fresnelSharp * (0.50 + 0.52 * rimDirIdle + 0.32 * rimDirCursor);
  // Direct specular highlights
  lighting += vec3(1.0, 0.99, 0.98) * (specIdle + specFill);
  lighting += mix(vec3(0.86, 0.96, 1.0), vec3(1.0), 0.5) * specCursor;
  // Internal bounce glow
  lighting += rimTint * internalBounce;

  // Energy-preserving highlight rolloff (gently restrained on deep smoked dark glass)
  float smokeLightDamp = mix(1.0, 0.42, uSmokedDensity * (0.35 + 0.65 * uFrost));
  glassColor += lighting * smokeLightDamp * (1.0 - clamp(glassColor, 0.0, 1.0) * 0.28);

  // Dynamic edge-catching bevel ignition + whisper border + tactile micro grain
  glassColor = applyEdgeCatchAndGrain(glassColor, fragPx, N, geom.d, geom.edgeProx, uShape == 5);

  // Subtle thin inner dark glass-edge boundary for high-contrast visibility on light backgrounds
  float edgeHairline = smoothstep(-2.4 * uDpr, 0.0, geom.d) * (1.0 - smoothstep(-0.3, 0.6, geom.d));
  glassColor = mix(glassColor, glassColor * 0.86 + vec3(0.14), edgeHairline * 0.45 * (1.0 - uSmokedDensity * 0.78));

  // Clean 2-pixel physical anti-aliased composite
  float alpha = smoothstep(1.0, -1.0, geom.d);
  vec3 finalColor = mix(bgColor, glassColor, alpha);

  fragColor = vec4(finalColor, 1.0);
}
`;
