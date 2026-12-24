import * as THREE from '../vendor/three.module.min.js';
import { SEA_LEVEL, getTerrainHeight } from './worldTerrain.js';
import { SUN_DIRECTION, HAZE_COLOR, FOG_DENSITY } from './skyAtmosphere.js';

// The Solmare sea: a depth map baked from the island heightfield tints lagoons turquoise and the open
// strait navy, rolls foam lines onto every beach and throws sun glitter that matches the sky's sun.

const DEPTH_SPAN = 720;
const DEPTH_RES = 256;
const DEPTH_MAX = 24;

function bakeSeaDepthTexture() {
  const data = new Uint8Array(DEPTH_RES * DEPTH_RES * 4);
  for (let j = 0; j < DEPTH_RES; j++) {
    const z = -DEPTH_SPAN / 2 + ((j + 0.5) / DEPTH_RES) * DEPTH_SPAN;
    for (let i = 0; i < DEPTH_RES; i++) {
      const x = -DEPTH_SPAN / 2 + ((i + 0.5) / DEPTH_RES) * DEPTH_SPAN;
      const depth = Math.max(0, Math.min(DEPTH_MAX, SEA_LEVEL - getTerrainHeight(x, z)));
      const k = (j * DEPTH_RES + i) * 4;
      data[k] = Math.round((depth / DEPTH_MAX) * 255);
      data[k + 1] = 0;
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, DEPTH_RES, DEPTH_RES, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createSeaSurface(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uDepthMap: { value: bakeSeaDepthTexture() },
    uSpan: { value: DEPTH_SPAN },
    uDepthMax: { value: DEPTH_MAX },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uHaze: { value: HAZE_COLOR.clone() },
    uSkyTint: { value: new THREE.Color('#5fb4e6') },
    uFogDensity: { value: FOG_DENSITY },
    uShallow: { value: new THREE.Color('#5fe3cf') },
    uLagoon: { value: new THREE.Color('#14b3bf') },
    uMid: { value: new THREE.Color('#0a7fb0') },
    uDeep: { value: new THREE.Color('#06427a') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 0.05 + uTime * 1.1) * 0.12 + cos(wp.z * 0.062 - uTime * 0.9) * 0.1;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime, uSpan, uDepthMax, uFogDensity;
      uniform sampler2D uDepthMap;
      uniform vec3 uSunDir, uHaze, uSkyTint, uShallow, uLagoon, uMid, uDeep;
      varying vec3 vWorldPos;
      vec2 waveSlope(vec2 p, vec2 dir, float freq, float speed, float amp) {
        float ph = dot(p, dir) * freq + uTime * speed;
        return dir * cos(ph) * freq * amp;
      }
      void main() {
        vec2 p = vWorldPos.xz;
        vec2 uv = p / uSpan + 0.5;
        float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float depth = mix(uDepthMax, texture2D(uDepthMap, clamp(uv, 0.0, 1.0)).r * uDepthMax, inside);
        float far = smoothstep(260.0, 600.0, length(p));
        depth = mix(depth, uDepthMax, far);

        vec3 col = mix(uShallow, uLagoon, smoothstep(0.0, 2.6, depth));
        col = mix(col, uMid, smoothstep(2.6, 9.0, depth));
        col = mix(col, uDeep, smoothstep(9.0, 22.0, depth));

        vec2 s = waveSlope(p, vec2(0.8, 0.6), 0.21, 1.7, 0.3)
               + waveSlope(p, vec2(-0.5, 0.86), 0.33, 2.1, 0.32)
               + waveSlope(p, vec2(0.96, -0.28), 0.57, 2.8, 0.16)
               + waveSlope(p, vec2(-0.2, -0.98), 1.13, 3.6, 0.07);
        vec3 N = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = mix(col, uSkyTint, fres * 0.45);
        vec3 H = normalize(uSunDir + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0);
        col += vec3(1.0, 0.96, 0.84) * spec * 0.9;

        float shore = 1.0 - smoothstep(0.0, 1.5, depth);
        float bands = 0.5 + 0.5 * sin(depth * 9.0 - uTime * 1.6 + sin(p.x * 0.11) * 1.3 + cos(p.y * 0.09));
        float foam = shore * smoothstep(0.55, 0.95, bands) + (1.0 - smoothstep(0.0, 0.28, depth));
        col = mix(col, vec3(0.97, 1.0, 0.99), clamp(foam, 0.0, 1.0) * 0.85);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uHaze, fogF);
        float alpha = mix(0.72, 0.97, smoothstep(0.0, 4.0, depth));
        alpha = max(alpha, clamp(foam, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const geo = new THREE.PlaneGeometry(2600, 2600, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SolmareSea';
  mesh.position.y = SEA_LEVEL;
  mesh.renderOrder = 1;
  scene.add(mesh);
  return {
    mesh,
    update(elapsed) {
      uniforms.uTime.value = elapsed;
    },
  };
}
