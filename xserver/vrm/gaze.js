import * as THREE from 'three';
import { VRMLookAt, VRMLookAtBoneApplier, VRMLookAtRangeMap } from '@pixiv/three-vrm';

// VRM1 math adapted from UniVRM (MIT), Copyright (c) 2020 VRM Consortium.
// See vendor/UniVRM-LICENSE.txt and README for exact source file references.
// glTF -> Unity reflects X: Unity yaw changes sign; pitch-up does not.
const states = new WeakMap(), lookNames = ['lookLeft', 'lookRight', 'lookUp', 'lookDown'];
const degrees = THREE.MathUtils.RAD2DEG, radians = THREE.MathUtils.DEG2RAD;
const mapAngle = (map, angle) => THREE.MathUtils.clamp(angle / Math.max(.001, map.inputMaxValue), 0, 1) * map.outputScale;

export function cameraGazeMode(vrm) { return states.get(vrm)?.mode ?? null; }

export function ensureGaze(vrm) {
  if (states.has(vrm)) return true;
  const head = vrm.humanoid.getRawBoneNode('head');
  if (!head) return false;
  const bones = ['leftEye', 'rightEye'].map(name => vrm.humanoid.getRawBoneNode(name));
  vrm.scene.updateMatrixWorld(true);
  if (!vrm.lookAt) {
    if (bones.some(bone => !bone)) return false;
    const map = () => new VRMLookAtRangeMap(90, 10);
    vrm.lookAt = new VRMLookAt(vrm.humanoid, new VRMLookAtBoneApplier(vrm.humanoid, map(), map(), map(), map()));
    vrm.lookAt.offsetFromHeadBone.copy(head.worldToLocal(bones[0].getWorldPosition(new THREE.Vector3()).add(bones[1].getWorldPosition(new THREE.Vector3())).multiplyScalar(.5)));
  }
  const mode = vrm.lookAt.applier instanceof VRMLookAtBoneApplier ? 'bone' : 'expression';
  if (mode === 'bone' && bones.every(bone => !bone)) return false;
  const root = vrm.scene.getWorldQuaternion(new THREE.Quaternion());
  const inverseRoot = root.clone().invert();
  const originRotation = head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(root);
  const eyes = bones.filter(Boolean).map(bone => {
    const post = inverseRoot.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    return { bone, side: bones[0] === bone ? 'left' : 'right', pre: bone.quaternion.clone().multiply(post.clone().invert()), post,
      normalized: vrm.humanoid.getNormalizedBoneNode(bones[0] === bone ? 'leftEye' : 'rightEye'), saved: new THREE.Quaternion() };
  });
  states.set(vrm, {
    head, eyes, mode, native: vrm.meta?.metaVersion !== '1', enabled: false, fixed: null, strength: 1,
    origin: new THREE.Matrix4().compose(vrm.lookAt.offsetFromHeadBone, originRotation, new THREE.Vector3(1, 1, 1)),
    matrix: new THREE.Matrix4(), target: new THREE.Vector3(), direction: new THREE.Vector3(),
    rotation: new THREE.Quaternion(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), savedLook: [0, 0, 0, 0],
  });
  vrm.lookAt.target = undefined; vrm.lookAt.autoUpdate = false;
  nativeApply(vrm, states.get(vrm), 0);
  vrm.humanoid.update();
  return true;
}

export function setCameraGazeStrength(vrm, percent) {
  const s = states.get(vrm);
  if (s && Number.isFinite(percent)) s.strength = THREE.MathUtils.clamp(percent, 50, 400) / 100;
}

// Legacy three-vrm can write normalized eye bones. Preserve imported pose data.
function nativeApply(vrm, s, deltaTime) {
  s.eyes.forEach(eye => { if (eye.normalized) eye.saved.copy(eye.normalized.quaternion); });
  vrm.lookAt.update(deltaTime);
  s.eyes.forEach(eye => { if (eye.normalized) eye.normalized.quaternion.copy(eye.saved); });
}

export function setCameraGaze(vrm, camera, enabled, { freeze = false } = {}) {
  if (!vrm || !ensureGaze(vrm)) return;
  const s = states.get(vrm);
  if (enabled && !s.enabled && !s.fixed && s.mode === 'expression') {
    s.savedLook = lookNames.map(name => vrm.expressionManager?.getValue(name) ?? 0);
  }
  if (!enabled && freeze && s.enabled) {
    s.fixed = s.mode === 'bone'
      ? s.eyes.map(eye => eye.bone.quaternion.clone())
      : lookNames.map(name => vrm.expressionManager?.getValue(name) ?? 0);
  }
  s.enabled = enabled;
  if (enabled) s.fixed = null;
  if (enabled || s.fixed) { updateCameraGaze(vrm, camera); return; }
  if (s.native) { vrm.lookAt.reset(); nativeApply(vrm, s, 0); }
  if (s.mode === 'expression') lookNames.forEach((name, i) => vrm.expressionManager?.setValue(name, s.savedLook[i]));
  vrm.humanoid.update();
}

export function updateCameraGaze(vrm, camera, deltaTime = 0) {
  const s = states.get(vrm);
  if (s?.fixed) {
    // Humanoid updates rewrite raw eye bones, so reapply the fixed local rotations each frame.
    if (s.mode === 'bone') s.eyes.forEach((eye, i) => eye.bone.quaternion.copy(s.fixed[i]));
    else lookNames.forEach((name, i) => vrm.expressionManager?.setValue(name, s.fixed[i]));
    return;
  }
  if (!s?.enabled) return;
  vrm.scene.updateMatrixWorld(true); camera.updateWorldMatrix(true, false); camera.getWorldPosition(s.target);
  if (s.native) {
    vrm.lookAt.lookAt(s.target); vrm.lookAt.yaw *= s.strength; vrm.lookAt.pitch *= s.strength;
    nativeApply(vrm, s, deltaTime); return;
  }
  // UniVRM LookAtOriginTransform.worldToLocalMatrix.MultiplyPoint(target).
  s.matrix.multiplyMatrices(s.head.matrixWorld, s.origin).invert();
  s.direction.copy(s.target).applyMatrix4(s.matrix);
  if (s.direction.lengthSq() < 1e-12) return;
  const yaw = Math.atan2(s.direction.x, s.direction.z) * degrees * s.strength;
  const pitchUp = Math.atan2(s.direction.y, Math.hypot(s.direction.x, s.direction.z)) * degrees * s.strength;
  const a = vrm.lookAt.applier;
  const vertical = pitchUp < 0 ? a.rangeMapVerticalDown : a.rangeMapVerticalUp;
  const pitch = -Math.sign(pitchUp) * mapAngle(vertical, Math.abs(pitchUp));
  if (s.mode === 'expression') {
    const horizontal = mapAngle(a.rangeMapHorizontalOuter, Math.abs(yaw));
    const upDown = THREE.MathUtils.clamp(mapAngle(vertical, Math.abs(pitchUp)), 0, 1);
    vrm.expressionManager?.setValue('lookLeft', yaw > 0 ? Math.min(1, horizontal) : 0);
    vrm.expressionManager?.setValue('lookRight', yaw < 0 ? Math.min(1, horizontal) : 0);
    vrm.expressionManager?.setValue('lookUp', pitchUp > 0 ? upDown : 0);
    vrm.expressionManager?.setValue('lookDown', pitchUp < 0 ? upDown : 0);
    return;
  }
  for (const eye of s.eyes) {
    const horizontal = (yaw >= 0) === (eye.side === 'left') ? a.rangeMapHorizontalOuter : a.rangeMapHorizontalInner;
    const eyeYaw = Math.sign(yaw) * mapAngle(horizontal, Math.abs(yaw));
    s.rotation.setFromEuler(s.euler.set(pitch * radians, eyeYaw * radians, 0, 'YXZ'));
    eye.bone.quaternion.copy(eye.pre).multiply(s.rotation).multiply(eye.post).normalize();
  }
}
