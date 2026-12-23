import type { Look } from '@/core/color/look';

/** A color table, ready for the graphics card. */
export interface LutTable {
  id: string;
  size: number;
  colors: Uint8Array<ArrayBuffer>;
}

const VERTEX = `#version 300 es
in vec2 corner;
uniform float flip;
out vec2 uv;
void main() {
  uv = vec2(corner.x, mix(corner.y, 1.0 - corner.y, flip));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv;
out vec4 result;
uniform sampler2D picture;
`;

/** Colors. Works on each pixel by itself, so the size of the picture makes no difference. */
const GRADE = `${HEAD}
uniform float exposure, brightness, contrast, saturation, temperature, tint, shadows, highlights, tone, lutAmount, lutSize;
uniform vec3 shadowColor, highlightColor, keyColor;
uniform vec4 keying; // on, similarity, softness, spill
uniform sampler3D lut;
const vec3 LIGHT = vec3(0.2126, 0.7152, 0.0722);
vec2 hue(vec3 c) { return vec2(dot(c, vec3(-0.1146, -0.3854, 0.5)), dot(c, vec3(0.5, -0.4542, -0.0458))); }
void main() {
  vec4 source = texture(picture, uv);
  float alpha = source.a;
  vec3 c = alpha > 0.0 ? source.rgb / alpha : vec3(0.0);
  if (keying.x > 0.5) {
    vec2 key = hue(keyColor);
    float away = distance(hue(c), key);
    float start = keying.y * 0.5;
    alpha *= smoothstep(start, start + 0.01 + keying.z * 0.4, away);
    // Light of the screen that falls on what is in front of it.
    float strength = length(key) > 0.001 ? max(0.0, dot(hue(c), key / length(key))) : 0.0;
    vec3 grey = vec3(dot(c, LIGHT));
    c = mix(c, mix(c, grey, clamp(strength * 4.0, 0.0, 1.0)), keying.w);
  }
  vec3 linear = pow(max(c, 0.0), vec3(2.2)) * exp2(exposure);
  linear *= vec3(1.0 + 0.45 * temperature, 1.0 - 0.3 * tint, 1.0 - 0.45 * temperature);
  c = pow(max(linear, 0.0), vec3(1.0 / 2.2));
  float light = clamp(dot(c, LIGHT), 0.0, 1.0);
  c += shadows * 0.5 * (1.0 - light) * (1.0 - light) * (light + 0.25) * 1.5;
  c += highlights * 0.5 * light * light * (1.25 - light) * 1.5;
  c = (c - 0.5) * (contrast < 0.0 ? 1.0 + contrast : 1.0 + 2.0 * contrast) + 0.5 + brightness * 0.5;
  c = mix(vec3(dot(c, LIGHT)), c, saturation < 0.0 ? 1.0 + saturation : 1.0 + 1.5 * saturation);
  c = clamp(c, 0.0, 1.0);
  if (tone > 0.0) {
    light = dot(c, LIGHT);
    vec3 dark = shadowColor - dot(shadowColor, LIGHT);
    vec3 bright = highlightColor - dot(highlightColor, LIGHT);
    c = clamp(c + tone * 0.6 * (dark * (1.0 - light) + bright * light), 0.0, 1.0);
  }
  if (lutAmount > 0.0) c = mix(c, texture(lut, (c * (lutSize - 1.0) + 0.5) / lutSize).rgb, lutAmount);
  result = vec4(c * alpha, alpha);
}`;

const BLUR = `${HEAD}
uniform vec2 step_;
uniform float sigma, level;
void main() {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  int reach = int(ceil(sigma * 3.0));
  for (int i = -reach; i <= reach; i++) {
    float weight = exp(-0.5 * float(i * i) / (sigma * sigma));
    sum += weight * textureLod(picture, uv + float(i) * step_, level);
    total += weight;
  }
  result = sum / total;
}`;

const FINISH = `${HEAD}
uniform sampler2D soft;
uniform float blurred, sharpen;
void main() {
  vec4 sharp = texture(picture, uv);
  vec4 smooth_ = texture(soft, uv);
  result = blurred > 0.5 ? smooth_ : sharp;
  if (sharpen > 0.0) result.rgb = clamp(sharp.rgb + sharpen * (sharp.rgb - smooth_.rgb), 0.0, sharp.a);
}`;

/** Strongest blur, as a part of the picture's height. */
const MAX_BLUR = 0.06;
const SHARPEN_RADIUS = 0.0022;
/** The blur is worked out on a smaller copy when it is wide. What is seen is the same, with far less work. */
const MAX_SIGMA = 4;

type Uniforms = Record<string, number | number[]>;
interface Target {
  texture: WebGLTexture;
  buffer: WebGLFramebuffer;
}

const rgb = (color: string) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);

/** Changes colors, blurs, sharpens and removes green screens on the graphics card. */
export class LookRenderer {
  readonly canvas = new OffscreenCanvas(1, 1);
  private readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, { program: WebGLProgram; places: Map<string, WebGLUniformLocation | null> }>();
  private readonly source: WebGLTexture;
  private readonly targets: Target[] = [];
  private readonly luts = new Map<string, WebGLTexture>();
  private readonly noLut: WebGLTexture;

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) throw new Error('Color effects need WebGL 2, which is not available in this browser.');
    this.gl = gl;
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.source = this.newTexture();
    for (let i = 0; i < 3; i++) this.targets.push({ texture: this.newTexture(), buffer: gl.createFramebuffer() });
    this.noLut = this.lutTexture({ id: '', size: 2, colors: new Uint8Array(24) });
  }

  get isLost(): boolean {
    return this.gl.isContextLost();
  }

  /** Returns `this.canvas` with the changed picture, which has the same size. Use it before calling this again. */
  apply(picture: OffscreenCanvas, look: Look, lut: LutTable | undefined): OffscreenCanvas {
    const { gl, canvas } = this;
    const { width, height } = picture;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

    const { key } = look;
    const grade: Uniforms = {
      ...{ exposure: look.exposure, brightness: look.brightness, contrast: look.contrast, saturation: look.saturation },
      ...{ temperature: look.temperature, tint: look.tint, shadows: look.shadows, highlights: look.highlights, tone: look.tone },
      ...{ shadowColor: rgb(look.shadowColor), highlightColor: rgb(look.highlightColor) },
      ...{ keyColor: rgb(key?.color ?? '#000000'), keying: [key ? 1 : 0, key?.similarity ?? 0, key?.softness ?? 0, key?.spill ?? 0] },
      ...{ lutAmount: lut ? (look.lut?.amount ?? 0) : 0, lutSize: lut?.size ?? 2 },
    };
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lut ? this.lutTexture(lut) : this.noLut);

    const wide = look.blur > 0;
    if (!wide && look.sharpen === 0) {
      this.run(GRADE, this.source, undefined, width, height, grade, { lut: 1 });
      return canvas;
    }
    const [graded, across, soft] = this.targets as [Target, Target, Target];
    this.run(GRADE, this.source, graded, width, height, grade, { lut: 1 });
    // Sliders feel even when small values change little.
    const sigma = Math.max(0.3, height * (wide ? MAX_BLUR * look.blur ** 1.5 : SHARPEN_RADIUS));
    const level = Math.max(0, Math.ceil(Math.log2(sigma / MAX_SIGMA)));
    const [w, h] = [Math.max(1, width >> level), Math.max(1, height >> level)];
    if (level > 0) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, graded.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, graded.texture);
    // Smaller copies are only there when they were just made.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, level > 0 ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR);
    const small = sigma / 2 ** level;
    this.run(BLUR, graded.texture, across, w, h, { step_: [1 / w, 0], sigma: small, level }, {});
    this.run(BLUR, across.texture, soft, w, h, { step_: [0, 1 / h], sigma: small, level: 0 }, {});
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, soft.texture);
    this.run(FINISH, graded.texture, undefined, width, height, { blurred: wide ? 1 : 0, sharpen: look.sharpen * 2.5 }, { soft: 2 });
    return canvas;
  }

  /** Runs a shader over a whole picture, into a texture or onto the canvas. */
  private run(fragment: string, from: WebGLTexture, to: Target | undefined, width: number, height: number, values: Uniforms, samplers: Record<string, number>) {
    const { gl } = this;
    const { program, places } = this.programFor(fragment);
    gl.useProgram(program);
    if (to) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, to.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.texture, 0);
      gl.bindTexture(gl.TEXTURE_2D, null);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    const place = (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    };
    for (const [name, unit] of Object.entries({ picture: 0, ...samplers })) gl.uniform1i(place(name), unit);
    // Textures begin with the top row, the canvas with the bottom one.
    const all: Uniforms = { ...values, flip: to ? 0 : 1 };
    for (const [name, value] of Object.entries(all)) {
      if (typeof value === 'number') gl.uniform1f(place(name), value);
      else if (value.length === 2) gl.uniform2fv(place(name), value);
      else if (value.length === 3) gl.uniform3fv(place(name), value);
      else gl.uniform4fv(place(name), value);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private programFor(fragment: string) {
    const known = this.programs.get(fragment);
    if (known) return known;
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('The graphics card is not available.');
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    const entry = { program, places: new Map<string, WebGLUniformLocation | null>() };
    this.programs.set(fragment, entry);
    return entry;
  }

  private newTexture(): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return texture;
  }

  private lutTexture({ id, size, colors }: LutTable): WebGLTexture {
    const known = this.luts.get(id);
    if (known) return known;
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, size, size, size, 0, gl.RGB, gl.UNSIGNED_BYTE, colors);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.luts.set(id, texture);
    return texture;
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
