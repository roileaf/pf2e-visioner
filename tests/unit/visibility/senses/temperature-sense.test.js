import '../../../setup.js';
import {
  canTemperatureSenseDetect,
  getTemperatureSenseFromDetails,
} from '../../../../scripts/visibility/temperature-sense.js';
import { calculateVisibility } from '../../../../scripts/visibility/StatelessVisibilityCalculator.js';
import { VisionAnalyzer } from '../../../../scripts/visibility/auto-visibility/VisionAnalyzer.js';

function makeThermatrod(details = 'temperature sense (precise) 60 feet', senses = []) {
  return { system: { perception: { details, senses, vision: false } }, itemTypes: {} };
}

function visibilityOf({ traits = ['humanoid'], hasLineOfSight = true } = {}) {
  return calculateVisibility({
    target: { lightingLevel: 'bright', traits },
    observer: {
      precise: { 'temperature-sense': { range: 60 } },
      imprecise: { hearing: { range: Infinity } },
    },
    hasLineOfSight,
  }).state;
}

describe('temperature sense', () => {
  test.each([
    ['temperature sense (precise) 60 feet', 'precise', 60],
    ['<p>Temperature Sense (imprecise) 30 feet</p>', 'imprecise', 30],
    ['darkvision, temperature sense (precise) 100 feet', 'precise', 100],
  ])('reads "%s"', (details, acuity, range) => {
    expect(getTemperatureSenseFromDetails(makeThermatrod(details))).toEqual({
      type: 'temperature-sense',
      acuity,
      range,
    });
  });

  test.each(['', 'goldsense (precise) 120 feet', 'ironsense (precise) 30 feet'])(
    'ignores "%s"',
    (details) => {
      expect(getTemperatureSenseFromDetails(makeThermatrod(details))).toBeNull();
    },
  );

  test('a sightless creature gains it as a precise sense', () => {
    const token = {
      id: 'thermatrod',
      document: { id: 'thermatrod', detectionModes: [] },
      actor: makeThermatrod(),
    };
    const capabilities = new VisionAnalyzer().getVisionCapabilities(token);
    expect(capabilities.hasVision).toBe(false);
    expect(capabilities.sensingSummary.precise).toContainEqual({
      type: 'temperature-sense',
      range: 60,
    });
  });

  test('an explicitly configured sense wins over the details text', () => {
    const senses = [{ type: 'temperature-sense', acuity: 'imprecise', range: 20 }];
    const token = {
      id: 'configured',
      document: { id: 'configured', detectionModes: [] },
      actor: makeThermatrod(undefined, senses),
    };
    const capabilities = new VisionAnalyzer().getVisionCapabilities(token);
    expect(capabilities.imprecise['temperature-sense']).toBe(20);
    expect(capabilities.precise['temperature-sense']).toBeUndefined();
  });

  test.each([
    [['humanoid'], true],
    [['undead'], false],
    [['construct'], false],
    [['construct', 'fire'], true],
  ])('traits %j are detectable: %s', (traits, expected) => {
    expect(canTemperatureSenseDetect({ traits })).toBe(expected);
  });

  test('observes living creatures without vision', () => {
    expect(visibilityOf()).toBe('observed');
  });

  test('leaves cold targets and targets behind walls to hearing', () => {
    expect(visibilityOf({ traits: ['undead'] })).toBe('hidden');
    expect(visibilityOf({ hasLineOfSight: false })).toBe('hidden');
  });
});
