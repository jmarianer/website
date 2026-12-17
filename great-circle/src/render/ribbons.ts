// Lines of constant on-screen width (routes, range rings, fold lines), drawn as one
// instanced quad per segment and widened in the vertex shader.

import {
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearSRGBColorSpace,
  Mesh,
  ShaderMaterial,
  Vector2
} from 'three';

const vertexShader = /* glsl */ `
attribute vec3 a;
attribute vec3 b;
attribute float s;
uniform vec2 res;
uniform float width;
varying float vs;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(a, 1.);
  vec4 q = projectionMatrix * modelViewMatrix * vec4(b, 1.);
  vec2 d = (q.xy / q.w - p.xy / p.w) * res;
  float l = length(d);
  d = l > 1e-4 ? d / l : vec2(1., 0.);
  vec4 c = mix(p, q, position.x);
  // Out sideways by half the width, and past each end by half as much to close the joins.
  vec2 o = (vec2(-d.y, d.x) * position.y + d * (position.x * 2. - 1.) * .5) * width;
  c.xy += o / res * c.w;
  vs = s;
  gl_Position = c;
}`;

// Routes carry their distance along the path in s, and a lighter pulse runs along them every
// 2,200 km. Segments with negative s don't get one.
const fragmentShader = /* glsl */ `
uniform vec3 colour;
uniform float alpha, flow, clock;
varying float vs;
void main() {
  float h = flow * smoothstep(.8, 1., fract(vs / 2.2e6 - clock * .35 + 1.)) * step(0., vs);
  gl_FragColor = vec4(mix(colour, vec3(1.), h * .6), alpha);
}`;

/** Shared by every ribbon: the canvas size in pixels, and seconds since starting. */
export const ribbonUniforms = { res: { value: new Vector2(1, 1) }, clock: { value: 0 } };

// x runs 0 → 1 along the segment, y from one side to the other.
const quad = new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3);
const quadIndex = new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);

export interface Segments {
  /** Each segment's start, three floats apiece. */
  a: Float32Array;
  /** Each segment's end. */
  b: Float32Array;
  /** Metres along the route at each segment's end, or -1. */
  s: Float32Array;
  /** Call after writing positions. */
  update(): void;
}

/**
 * One or more ribbons drawn over the same segments, such as a dark outline under a
 * coloured line. Later layers draw on top.
 */
export class RibbonSet {
  readonly meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];

  constructor(parent: Group, layers: { width: number; order: number; flow?: boolean }[]) {
    this.meshes = layers.map((l) => {
      const material = new ShaderMaterial({
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        uniforms: {
          ...ribbonUniforms,
          width: { value: l.width },
          colour: { value: new Color() },
          alpha: { value: 1 },
          flow: { value: l.flow ? 1 : 0 }
        },
        vertexShader,
        fragmentShader
      });
      const mesh = new Mesh(new InstancedBufferGeometry(), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = l.order;
      mesh.visible = false;
      parent.add(mesh);
      return mesh;
    });
  }

  /** One CSS colour per layer, bottom first. */
  setColours(colours: string[]) {
    // The colours are given as they should appear: no colour management.
    this.meshes.forEach((m, i) =>
      (m.material.uniforms.colour!.value as Color).setStyle(colours[i]!, LinearSRGBColorSpace)
    );
  }

  set alpha(a: number) {
    for (const m of this.meshes) m.material.uniforms.alpha!.value = a;
  }

  set visible(v: boolean) {
    for (const m of this.meshes) m.visible = v;
  }

  /** Makes room for n segments, discarding the old ones. */
  allocate(n: number): Segments {
    const starts = new Float32Array(n * 3);
    const ends = new Float32Array(n * 3);
    const distances = new Float32Array(n);
    const a = new InstancedBufferAttribute(starts, 3);
    const b = new InstancedBufferAttribute(ends, 3);
    const s = new InstancedBufferAttribute(distances, 1);
    for (const m of this.meshes) {
      const g = new InstancedBufferGeometry();
      g.setIndex(quadIndex);
      g.setAttribute('position', quad);
      g.setAttribute('a', a);
      g.setAttribute('b', b);
      g.setAttribute('s', s);
      g.instanceCount = n;
      m.geometry.dispose();
      m.geometry = g;
      m.visible = n > 0;
    }
    return {
      a: starts,
      b: ends,
      s: distances,
      update() {
        a.needsUpdate = b.needsUpdate = true;
      }
    };
  }
}
