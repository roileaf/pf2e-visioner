import { createPeripheralVisionFilter } from './peripheral-vision-shader.js';
import { toColumnMajor, VISION_PROFILES } from './vision-profiles.js';

const INNER_RADIUS_FRACTION = 0.55;
const OUTER_RADIUS_FRACTION = 2;

const NEUTRAL_VIEW_STATE = Object.freeze({
  peripheralStrength: 0,
  profile: VISION_PROFILES.default,
  exposure: 1,
});

export function resolveFocusToken({ tokensLayer, user }) {
  const controlled = tokensLayer?.controlled ?? [];
  if (controlled.length) return controlled[0];
  if (!user || user.isGM) return null;
  const characterId = user.character?.id;
  if (!characterId) return null;
  return (
    (tokensLayer?.placeables ?? []).find(
      (token) => token?.actor?.id === characterId && token.isOwner,
    ) ?? null
  );
}

export function computeVignetteUniforms({ screenPoint, screenWidth, screenHeight, strength, focus = 1 }) {
  const base = Math.min(screenWidth, screenHeight) / 2;
  return {
    center: [screenPoint.x, screenPoint.y],
    innerRadius: base * INNER_RADIUS_FRACTION * focus,
    outerRadius: base * OUTER_RADIUS_FRACTION * focus,
    strength,
  };
}

export function viewStateIsNeutral({ peripheralStrength, profile, exposure }) {
  return (
    peripheralStrength <= 0 &&
    Math.abs(exposure - 1) < 0.001 &&
    (!profile || profile === VISION_PROFILES.default || profileIsNeutral(profile))
  );
}

function profileIsNeutral(profile) {
  const identity = profile.colorMatrix.every((value, index) => value === (index % 4 === 0 ? 1 : 0));
  return identity && profile.saturation === 1 && profile.tintStrength === 0;
}

export function resolveFilterHost(canvasRef) {
  return canvasRef?.environment ?? canvasRef?.primary ?? null;
}

const ANIMATER_ROOF_LAYER_NAME = 'animater.paintedRoofs';

export function findAnimaterRoofLayer(canvasRef) {
  for (const parent of [canvasRef?.interface, canvasRef?.effects]) {
    const layer = parent?.children?.find?.((child) => child?.name === ANIMATER_ROOF_LAYER_NAME);
    if (layer && !layer.destroyed) return layer;
  }
  return null;
}

export function attachFilter(host, filter) {
  if (!host || !filter) return;
  const filters = host.filters ?? [];
  if (filters.includes(filter)) return;
  host.filters = [...filters, filter];
}

export function detachFilter(host, filter) {
  if (!host?.filters || !filter) return;
  const remaining = host.filters.filter((entry) => entry !== filter);
  host.filters = remaining.length ? remaining : null;
}

function tokenScreenPoint(token, canvasRef) {
  const center = token?.center;
  if (!center || !canvasRef?.stage?.worldTransform) return null;
  return canvasRef.stage.worldTransform.apply(center);
}

function applyVignetteUniforms(filter, uniforms) {
  filter.uniforms.center[0] = uniforms.center[0];
  filter.uniforms.center[1] = uniforms.center[1];
  filter.uniforms.innerRadius = uniforms.innerRadius;
  filter.uniforms.outerRadius = uniforms.outerRadius;
  filter.uniforms.strength = uniforms.strength;
}

function applyProfileUniforms(filter, profile, exposure) {
  filter.uniforms.colorMatrix.set(toColumnMajor(profile.colorMatrix));
  filter.uniforms.tint.set(profile.tint);
  filter.uniforms.saturation = profile.saturation;
  filter.uniforms.tintStrength = profile.tintStrength;
  filter.uniforms.exposure = exposure;
}

export class PeripheralVisionController {
  constructor({
    canvasRef = () => globalThis.canvas,
    pixi = () => globalThis.PIXI,
    user = () => globalThis.game?.user,
    viewState = () => NEUTRAL_VIEW_STATE,
  } = {}) {
    this.canvasRef = canvasRef;
    this.pixi = pixi;
    this.user = user;
    this.viewState = viewState;
    this.filter = null;
    this.host = null;
    this.roofHost = null;
    this.tick = () => this.update();
  }

  enable() {
    const canvasRef = this.canvasRef();
    if (!canvasRef?.ready) return;
    this.filter ??= createPeripheralVisionFilter(this.pixi());
    if (!this.filter) return;
    this.#moveToHost(resolveFilterHost(canvasRef));
    canvasRef.app?.ticker?.remove(this.tick);
    canvasRef.app?.ticker?.add(this.tick);
    this.update();
  }

  disable() {
    this.canvasRef()?.app?.ticker?.remove(this.tick);
    detachFilter(this.host, this.filter);
    detachFilter(this.roofHost, this.filter);
    this.host = null;
    this.roofHost = null;
  }

  update() {
    if (!this.filter) return;
    const canvasRef = this.canvasRef();
    const token = resolveFocusToken({ tokensLayer: canvasRef?.tokens, user: this.user() });
    const screenPoint = token ? tokenScreenPoint(token, canvasRef) : null;
    const screen = canvasRef?.app?.screen;
    const state = token ? this.viewState(token) : NEUTRAL_VIEW_STATE;
    if (!screenPoint || !screen || viewStateIsNeutral(state)) {
      this.filter.enabled = false;
      return;
    }
    this.filter.enabled = true;
    this.#syncRoofHost(canvasRef);
    const profile = state.profile ?? VISION_PROFILES.default;
    applyVignetteUniforms(
      this.filter,
      computeVignetteUniforms({
        screenPoint,
        screenWidth: screen.width,
        screenHeight: screen.height,
        strength: state.peripheralStrength,
        focus: profile.focus,
      }),
    );
    applyProfileUniforms(this.filter, profile, state.exposure);
  }

  #syncRoofHost(canvasRef) {
    const roofHost = findAnimaterRoofLayer(canvasRef);
    if (roofHost === this.roofHost && roofHost?.filters?.includes(this.filter)) return;
    if (this.roofHost && this.roofHost !== roofHost && !this.roofHost.destroyed) {
      detachFilter(this.roofHost, this.filter);
    }
    this.roofHost = roofHost;
    attachFilter(roofHost, this.filter);
  }

  #moveToHost(host) {
    if (this.host && this.host !== host) detachFilter(this.host, this.filter);
    this.host = host;
    attachFilter(host, this.filter);
  }
}
