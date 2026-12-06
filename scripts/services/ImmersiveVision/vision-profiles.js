import { IDENTITY_COLOR_MATRIX } from './peripheral-vision-shader.js';

const DEUTERANOPE_MATRIX = [
  0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
];
const PROTANOPE_MATRIX = [
  0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
];

const NEUTRAL_TINT = [1, 1, 1];

export const VISION_PROFILES = Object.freeze({
  default: {
    colorMatrix: IDENTITY_COLOR_MATRIX,
    saturation: 1,
    tint: NEUTRAL_TINT,
    tintStrength: 0,
    focus: 1,
    adaptationRate: 1,
  },
  human: {
    colorMatrix: IDENTITY_COLOR_MATRIX,
    saturation: 1,
    tint: NEUTRAL_TINT,
    tintStrength: 0,
    focus: 1,
    adaptationRate: 1,
  },
  elf: {
    colorMatrix: IDENTITY_COLOR_MATRIX,
    saturation: 1.08,
    tint: [0.94, 1, 1.08],
    tintStrength: 0.2,
    focus: 1.15,
    adaptationRate: 1.5,
  },
  dwarf: {
    colorMatrix: IDENTITY_COLOR_MATRIX,
    saturation: 0.8,
    tint: [1.08, 1, 0.88],
    tintStrength: 0.25,
    focus: 0.9,
    adaptationRate: 2,
  },
  canid: {
    colorMatrix: DEUTERANOPE_MATRIX,
    saturation: 0.9,
    tint: NEUTRAL_TINT,
    tintStrength: 0,
    focus: 1.4,
    adaptationRate: 2.5,
  },
  felid: {
    colorMatrix: PROTANOPE_MATRIX,
    saturation: 0.7,
    tint: [0.96, 1, 1.04],
    tintStrength: 0.15,
    focus: 1.2,
    adaptationRate: 3,
  },
  owl: {
    colorMatrix: IDENTITY_COLOR_MATRIX,
    saturation: 0.35,
    tint: [0.9, 0.97, 1.1],
    tintStrength: 0.3,
    focus: 0.6,
    adaptationRate: 4,
  },
});

export const VISION_PROFILE_KEYS = Object.freeze(['auto', ...Object.keys(VISION_PROFILES)]);

const TRAIT_PROFILES = [
  ['elf', 'elf'],
  ['dwarf', 'dwarf'],
  ['canine', 'canid'],
  ['feline', 'felid'],
];

function actorTraits(actor) {
  const traits = actor?.system?.traits?.value;
  return Array.isArray(traits) ? traits.map((trait) => String(trait).toLowerCase()) : [];
}

export function profileKeyFromTraits(actor) {
  const traits = actorTraits(actor);
  const match = TRAIT_PROFILES.find(([trait]) => traits.includes(trait));
  return match ? match[1] : 'default';
}

export function resolveProfileKey({ token, worldDefault = 'auto', flagKey = 'visionProfile', moduleId }) {
  const tokenChoice = token?.document?.getFlag?.(moduleId, flagKey);
  const choice = tokenChoice && tokenChoice !== 'auto' ? tokenChoice : worldDefault;
  if (VISION_PROFILES[choice]) return choice;
  return profileKeyFromTraits(token?.actor);
}

export function resolveProfile(options) {
  return VISION_PROFILES[resolveProfileKey(options)] ?? VISION_PROFILES.default;
}

export function toColumnMajor(matrix) {
  return [
    matrix[0], matrix[3], matrix[6],
    matrix[1], matrix[4], matrix[7],
    matrix[2], matrix[5], matrix[8],
  ];
}
