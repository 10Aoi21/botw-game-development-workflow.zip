import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** ブルーム + トーンマッピング + 色調整(ビネット・彩度・暖色) */
export class PostFX {
  composer: EffectComposer;
  enabled = true;
  private rendererRef: THREE.WebGLRenderer | null = null;
  private sceneRef: THREE.Scene | null = null;
  private cameraRef: THREE.Camera | null = null;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.34, 0.6, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uVig: { value: 0.42 },
        uSat: { value: 1.12 },
        uTint: { value: new THREE.Color(1.03, 1.0, 0.95) },
        uDamage: { value: 0 },
        uDusk: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uTime; uniform float uVig; uniform float uSat;
        uniform vec3 uTint; uniform float uDamage; uniform float uDusk;
        varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
          c.rgb = mix(vec3(l), c.rgb, uSat);
          c.rgb = mix(c.rgb, smoothstep(0.0, 1.0, c.rgb), 0.32);
          c.rgb *= mix(uTint, vec3(1.06, 0.97, 0.9), uDusk);
          float d = distance(vUv, vec2(0.5));
          c.rgb *= 1.0 - smoothstep(0.42, 0.98, d) * uVig;
          c.rgb = mix(c.rgb, vec3(0.65, 0.04, 0.04), smoothstep(0.30, 0.95, d) * uDamage);
          c.rgb += (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
          gl_FragColor = vec4(c.rgb, 1.0);
        }`,
    });
    this.composer.addPass(this.grade);
  }

  setSize(w: number, h: number, pr: number) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
  }

  update(time: number, damage: number, dusk: number) {
    const u = this.grade.uniforms;
    u.uTime.value = time % 100;
    u.uDamage.value = damage;
    u.uDusk.value = dusk;
  }

  render(dt: number) {
    if (!this.enabled) {
      if (this.rendererRef && this.sceneRef && this.cameraRef) this.rendererRef.render(this.sceneRef, this.cameraRef);
      return;
    }
    this.composer.render(dt);
  }
}
