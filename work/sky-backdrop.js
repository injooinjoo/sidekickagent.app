// The web /work/ shell's background: the app's '사무실 창밖 하늘' (design system decision 35, #7339), not a web look of its own.
// Every rule and number is the app's, copied by scripts/site_sky_data.mjs into ./sky/ (do not edit those copies):
//   colour   data/stageSky.stageSkyFrame: the real sun altitude for the device time zone's approximate place (no location
//            permission), night / dawn-dusk / morning / midday blended in OKLab, a 240 s breath; dark = the night sky.
//   weather  GET /sky/now (the server route the app calls: Apple WeatherKit behind our key, 0.1° cell), every 30 minutes
//            while the page shows; data/stageWeather knobs (cloud amount, rain/snow/fog as saturation and contrast,
//            gentle particles, lightning) blended over STAGE_WEATHER.blendSec. No answer = a clear, sun-only sky.
//   picture  the app's sky shader (components/stageLight/skyShader) in WebGL with the same two cloud textures; stars,
//            rain and snow on a 2D layer from data/stageWeather.weatherParticleXform; STAGE_AMBIENT.fps frames a second.
//   text     data/onSkyText: words placed on the sky without a card ([data-on-sky]) get the ink with at least 4.5:1 over
//            the sky in their own band, and the faintest scrim only where neither ink reaches it.
// Reduced motion draws one still frame (no clock, no particles). Without WebGL the three sky colours are a CSS gradient.
// The only lines here that are not copies: the app's small glue around them (AmbientLight's layer drift, skyFrame's
// frame assembly, the weather hook's coordinates), rewritten for the browser with the same numbers.
import { hexToOklab, oklabToHex } from './sky/stage-color.js';
import { deviceTimeZone, stageSkyConfig, stageSkyCoords, stageSkyFrame } from './sky/stage-sky.js';
import { stageWeatherColours, stageWeatherFlash, weatherParticleXform } from './sky/stage-weather.js';
import { setStageWeatherAnswer, stageWeatherKnobsNow, subscribeStageWeather } from './sky/stage-weather-store.js';
import { onSkyText } from './sky/on-sky-text.js';
import { STAGE_STAR_CATALOG } from './sky/stage-star-catalog.js';
import { ON_SKY_INKS, STAGE_SKY, STAGE_SKY_FPS, STAGE_WEATHER } from './sky/sky-values.js';
import { SKY_FIELD_GLSL, SKY_TEXTURE_SIZE } from './sky/sky-shader.js';

const SKY_CONFIG = stageSkyConfig(STAGE_SKY, hexToOklab);
const DUST_LAB = hexToOklab(STAGE_WEATHER.dustTint);
const WEATHER_EVERY_MS = 30 * 60 * 1000;
const TAU = Math.PI * 2;
const round1 = (value) => Math.round(value * 10) / 10;

/** The device's approximate place: the app's time-zone table, never a location permission. */
export function skyPlace(nowMs = Date.now()) {
  const zone = deviceTimeZone(nowMs);
  return { zone, coords: stageSkyCoords(zone) };
}

/** GET /sky/now for that place, rounded to the app's 0.1° cell. */
export function skyNowPath({ zone, coords }) {
  const query = new URLSearchParams({ lat: String(round1(coords.lat)), lon: String(round1(coords.lon)) });
  if (zone.timeZone) query.set('tz', zone.timeZone);
  return `/sky/now?${query}`;
}

/** The sky now, as the app's skyFrame.currentSkyFrame draws it. */
export function skyFrameAt(nowMs, scheme) {
  return stageSkyFrame({
    ms: nowMs,
    coords: skyPlace(nowMs).coords,
    scheme,
    config: SKY_CONFIG,
    breathSec: nowMs / 1000,
    positionStepMs: STAGE_SKY.positionMs,
    weather: stageWeatherKnobsNow(STAGE_WEATHER, nowMs),
    applyWeather: (colours, knobs) => stageWeatherColours(colours, knobs, DUST_LAB),
    stars: STAGE_STAR_CATALOG,
  });
}

/** One cloud layer's [x, y offset (texels), texels per point, opacity] at flow second sec (AmbientLight.skyLayerValue). */
function layerValue(layer, index, sec) {
  const tpp = SKY_TEXTURE_SIZE / Math.max(layer.tilePt, 1);
  const wrap = (v) => ((v * tpp) % SKY_TEXTURE_SIZE + SKY_TEXTURE_SIZE) % SKY_TEXTURE_SIZE;
  return [wrap(layer.flowPtPerSec * sec), wrap(layer.driftPt * Math.sin((TAU * sec) / layer.periodSec + index * 2.1)), tpp, layer.opacity];
}

/** The app's shader uniforms (skyShader.skyFieldUniforms) for a frame on a width × height (CSS px = points) window. */
function uniforms(frame, sec, width, height, flash) {
  const night = frame.night || 0;
  const band = (layer) => [layer.bandCentre, layer.bandHalf, layer.haze || 0, layer.widen || 0];
  const day = STAGE_SKY.moonDayOpacity;
  return {
    uLayerA: layerValue(STAGE_SKY.layers[0], 0, sec), uLayerB: layerValue(STAGE_SKY.layers[1], 1, sec),
    uBandA: band(STAGE_SKY.layers[0]), uBandB: band(STAGE_SKY.layers[1]),
    uSkyTop: frame.colours[0], uSkyMid: frame.colours[1], uSkyBottom: frame.colours[2], uCloud: frame.colours[3],
    uHorizon: [frame.horizon], uSize: [width, height],
    uSun: frame.sun ? [frame.sun.x * width, frame.sun.y * height, STAGE_SKY.sunGlowPt, frame.sun.strength] : [0, 0, 1, 0],
    uMoon: frame.moon ? [frame.moon.x * width, frame.moon.y * height, STAGE_SKY.moonRadiusPt, day + (1 - day) * night] : [0, 0, 1, 0],
    uMoonPhase: [frame.moon?.phase ?? 0.5, night],
    uWeather: [frame.weather?.cover || 0, frame.weather?.fog || 0, flash, STAGE_SKY.cloudEdge],
    uShade: [STAGE_SKY.shade.shadeL, STAGE_SKY.shade.silver, STAGE_SKY.shade.litLift, 1 - STAGE_SKY.nightCloudFade * night],
  };
}

function glSky(canvas, window) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const shader = (type, source) => {
    const made = gl.createShader(type);
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return gl.getShaderParameter(made, gl.COMPILE_STATUS) ? made : null;
  };
  const vertex = shader(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }');
  const fragment = shader(gl.FRAGMENT_SHADER, SKY_FIELD_GLSL);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const slot = (name) => gl.getUniformLocation(program, name);
  let ready = 0;
  ['sky-cloud-back', 'sky-cloud-front'].forEach((name, unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.uniform1i(slot(unit ? 'uTexB' : 'uTexA'), unit);
    const image = new window.Image();
    image.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      ready += 1;
      canvas.dispatchEvent(new window.Event('sky-texture'));
    };
    image.src = `/work/img/sky/${name}.png`;
  });
  return {
    ready: () => ready === 2,
    draw(values, ptPerUnit) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(slot('uCanvasHeight'), canvas.height);
      gl.uniform1f(slot('uPtPerUnit'), ptPerUnit);
      for (const [name, value] of Object.entries(values)) {
        const location = slot(name);
        if (!location) continue;
        [null, gl.uniform1fv, gl.uniform2fv, gl.uniform3fv, gl.uniform4fv][value.length].call(gl, location, value);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

// The app's particle pictures (WeatherParticles.makeSprite): a vertical streak fading upward, a snow flake full to its core.
function sprites(document) {
  const make = (width, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 32;
    paint(canvas.getContext('2d'));
    return canvas;
  };
  return {
    streak: make(3, (ctx) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,0)');
      gradient.addColorStop(1, 'rgba(255,255,255,1)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 3, 32);
    }),
    flake: make(32, (ctx) => {
      const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(STAGE_WEATHER.snow.flakeCore, 'rgba(255,255,255,1)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 32, 32);
    }),
  };
}

function drawOverlay(ctx, frame, sec, width, height, art, still) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const scale = ctx.canvas.width / Math.max(width, 1);
  // Stars: points in the window from the app's catalogue, brighter for a lower magnitude.
  ctx.fillStyle = '#FFFFFF';
  for (const star of frame.starPoints || []) {
    ctx.globalAlpha = Math.min(1, Math.max(0.15, (4.5 - star.mag) / 4)) * star.visibility;
    ctx.beginPath();
    ctx.arc(star.x * width * scale, star.y * height * scale, Math.max(0.6, 1.6 - star.mag * 0.25) * scale, 0, TAU);
    ctx.fill();
  }
  const knobs = frame.weather;
  if (still || !knobs?.particleKind || !(knobs.particleCount > 0)) { ctx.globalAlpha = 1; return; }
  const image = knobs.particleKind === 'dot' ? art.flake : art.streak;
  const live = { kind: knobs.particleKind, count: knobs.particleCount, slantDeg: knobs.slantDeg, fallPtPerSec: knobs.fallPtPerSec };
  const view = { width, height, streak: STAGE_WEATHER.streak, snow: STAGE_WEATHER.snow, spriteLength: 32 };
  ctx.globalAlpha = knobs.particleAlpha;
  for (let i = 0; i < STAGE_WEATHER.maxParticles; i += 1) {
    const [scos, ssin, tx, ty] = weatherParticleXform(i, sec, live, view);
    if (!scos && !ssin) continue;
    ctx.setTransform(scos * scale, ssin * scale, -ssin * scale, scos * scale, tx * scale, ty * scale);
    ctx.drawImage(image, 0, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}

/** Colour every [data-on-sky] word by the app's on-sky rule for its own band of the window. */
export function paintOnSky(document, window, frame) {
  const height = window.innerHeight || 1;
  for (const node of document.querySelectorAll('[data-on-sky]')) {
    const box = node.getBoundingClientRect();
    if (!box.height) continue;
    const band = [Math.max(0, box.top / height), Math.min(1, box.bottom / height)];
    const token = onSkyText(frame, band, { sky: STAGE_SKY, inks: ON_SKY_INKS });
    node.style.setProperty('--on-sky-ink', token.primary);
    node.style.setProperty('--on-sky-ink-2', token.secondary);
    node.style.setProperty('--on-sky-scrim', token.scrim ? `rgba(${token.scrim.colour},${token.scrim.alpha})` : 'transparent');
    node.dataset.onSky = token.tone;
  }
}

/**
 * Mount the sky behind the page. api(path) reads our server (the page's auth.api); now() is the clock (tests fix it).
 * Returns { frame(), stop() }.
 */
export function mountSky({ document, window, api, now = () => Date.now() }) {
  const media = (query) => window.matchMedia?.(query) || { matches: false, addEventListener() {} };
  const darkQuery = media('(prefers-color-scheme: dark)');
  const stillQuery = media('(prefers-reduced-motion: reduce)');
  const scheme = () => (darkQuery.matches ? 'dark' : 'light');
  const field = document.createElement('canvas');
  field.className = 'work-sky';
  field.setAttribute('aria-hidden', 'true');
  const overlay = document.createElement('canvas');
  overlay.className = 'work-sky work-sky-over';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.prepend(field, overlay);
  const gl = glSky(field, window);
  const art = sprites(document);
  const overlayCtx = overlay.getContext('2d');
  const started = now();
  let frame = skyFrameAt(started, scheme());
  let frameAt = 0;
  let drawnAt = 0;
  let raf = 0;
  let stopped = false;

  const size = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    // The app's field is fieldPixelsPerPoint device pixels a point at most (AmbientLight layoutScale).
    const perPoint = Math.min(STAGE_SKY.fieldPixelsPerPoint, window.devicePixelRatio || 1);
    for (const canvas of [field, overlay]) {
      const w = Math.round(width * perPoint);
      const h = Math.round(height * perPoint);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }
    return { width, height, perPoint };
  };
  const draw = (still) => {
    const t = now();
    if (t - frameAt >= STAGE_SKY.colourMs || still) {
      frame = skyFrameAt(t, scheme());
      frameAt = t;
      const hex = frame.colours.slice(0, 3).map((lab) => oklabToHex(lab));
      // Under the canvas (and instead of it without WebGL): the same three colours, top to bottom.
      document.documentElement.style.background = `linear-gradient(${hex[0]}, ${hex[1]} ${Math.round(frame.horizon * 100)}%, ${hex[2]})`;
      paintOnSky(document, window, frame);
    }
    const { width, height, perPoint } = size();
    const sec = still ? 0 : (t - started) / 1000;
    const flash = !still && frame.weather?.flash > 0 ? frame.weather.flash * stageWeatherFlash(sec, STAGE_WEATHER.flashEverySec) : 0;
    if (gl?.ready()) gl.draw(uniforms(frame, sec, width, height, flash), 1 / perPoint);
    field.hidden = !gl?.ready();
    drawOverlay(overlayCtx, frame, sec, width, height, art, still);
    document.body.dataset.sky = gl?.ready() ? 'drawn' : 'still';
  };
  const loop = (time) => {
    if (stopped) return;
    raf = window.requestAnimationFrame(loop);
    if (time - drawnAt < 1000 / STAGE_SKY_FPS) return;
    drawnAt = time;
    draw(false);
  };
  const start = () => {
    window.cancelAnimationFrame(raf);
    if (stopped) return;
    if (stillQuery.matches) draw(true);
    else raf = window.requestAnimationFrame(loop);
  };
  const redraw = () => { frameAt = 0; if (stillQuery.matches) draw(true); };

  const readWeather = async () => {
    let answer = null;
    try { answer = await api(skyNowPath(skyPlace(now()))); } catch { answer = null; }
    setStageWeatherAnswer(answer, STAGE_WEATHER, now());
  };
  const offWeather = subscribeStageWeather(redraw);
  field.addEventListener('sky-texture', redraw);
  window.addEventListener('resize', redraw);
  darkQuery.addEventListener?.('change', redraw);
  stillQuery.addEventListener?.('change', start);
  const weatherTimer = window.setInterval(() => { if (document.visibilityState !== 'hidden') readWeather(); }, WEATHER_EVERY_MS);
  readWeather();
  start();
  return {
    frame: () => frame,
    redraw,
    stop() {
      stopped = true;
      window.cancelAnimationFrame(raf);
      window.clearInterval(weatherTimer);
      offWeather();
    },
  };
}
