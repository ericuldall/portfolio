// three r128 (pinned) as one namespace object, so the scene's `THREE.X` / `const T=THREE` code ports unchanged.
// Only ever loaded through a dynamic import() from the homepage, so no other page downloads three.
// Named imports (not `import * as`) so Rollup can drop the parts of three the scene never touches.
// Every `T.X` in scene.js must be listed here; check with:
//   grep -oE '\b(T|THREE|this\.T)\.[A-Za-z][A-Za-z0-9]*' scene.js | sed -E 's/^(this\.T|THREE|T)\.//' | sort -u
import {
  ACESFilmicToneMapping, AdditiveBlending, AlphaFormat, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture,
  CircleGeometry, Color, CylinderGeometry, DepthTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, ExtrudeGeometry,
  Group, HalfFloatType, InstancedMesh, LatheGeometry, LinearEncoding, LinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter, NoToneMapping, Object3D, PCFSoftShadowMap, PMREMGenerator, Path,
  PerspectiveCamera, Plane, PlaneGeometry, Quaternion, RGBAFormat, Raycaster, RepeatWrapping, Scene, ShaderMaterial, Shape,
  ShapeGeometry, Sphere, SphereGeometry, SpotLight, TorusGeometry, UniformsUtils, UnsignedByteType, UnsignedIntType,
  UnsignedShortType, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, sRGBEncoding,
} from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
// r128 EffectComposer.js carries its own copy of Pass/FullScreenQuad; ShaderPass and UnrealBloomPass use the ones in Pass.js
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'

export const THREE = {
  ACESFilmicToneMapping, AdditiveBlending, AlphaFormat, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture,
  CircleGeometry, Color, CylinderGeometry, DepthTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, ExtrudeGeometry,
  Group, HalfFloatType, InstancedMesh, LatheGeometry, LinearEncoding, LinearFilter, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NearestFilter, NoToneMapping, Object3D, PCFSoftShadowMap, PMREMGenerator, Path,
  PerspectiveCamera, Plane, PlaneGeometry, Quaternion, RGBAFormat, Raycaster, RepeatWrapping, Scene, ShaderMaterial, Shape,
  ShapeGeometry, Sphere, SphereGeometry, SpotLight, TorusGeometry, UniformsUtils, UnsignedByteType, UnsignedIntType,
  UnsignedShortType, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, sRGBEncoding,
  EffectComposer, ShaderPass, UnrealBloomPass, FullScreenQuad, FXAAShader,
}
