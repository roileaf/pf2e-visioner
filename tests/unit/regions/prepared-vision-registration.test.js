import { jest } from '@jest/globals';

const MODULE_PATH = '../../../scripts/regions/sense-suppression-vision-integration.js';

class SystemTokenDocument {
  constructor(flags = {}) {
    this.flags = flags;
    this.prepareData();
  }

  getFlag() {
    return this.flags;
  }

  _prepareDetectionModes() {
    this.detectionModes = { basicSight: { enabled: true, range: 0 } };
  }

  prepareData() {
    this._prepareDetectionModes();
    this.detectionModes.hearing = { enabled: true, range: Infinity };
  }

  reset() {
    this.prepareData();
  }
}

function wrapPrototype(DocumentClass) {
  return {
    register: (_moduleId, target, wrapper) => {
      const method = target.split('.').pop();
      const original = DocumentClass.prototype[method];
      DocumentClass.prototype[method] = function (...args) {
        return wrapper.call(this, original, ...args);
      };
    },
  };
}

async function registerFor(DocumentClass) {
  jest.resetModules();
  const hooks = { on: jest.fn() };
  const { registerSenseSuppressionVisionIntegration } = await import(MODULE_PATH);
  registerSenseSuppressionVisionIntegration({ libWrapperAdapter: wrapPrototype(DocumentClass), hooks });
  return hooks;
}

describe('prepared vision registration', () => {
  test('range limits survive hearing set by system effects after detection mode setup', async () => {
    class DocumentClass extends SystemTokenDocument {}
    await registerFor(DocumentClass);

    const limited = new DocumentClass({ rule: { detectionModeModifications: { hearing: { range: 10 } } } });

    expect(limited.detectionModes.hearing).toEqual({ enabled: true, range: 10 });
  });

  test('a suppression region change fully prepares scene tokens again', async () => {
    class DocumentClass extends SystemTokenDocument {}
    const hooks = await registerFor(DocumentClass);
    const document = new DocumentClass();
    document.detectionModes.hearing.range = 5;
    global.canvas.tokens = { placeables: [{ document, initializeVisionSource: jest.fn() }] };

    const onDeleted = hooks.on.mock.calls.find(([hook]) => hook === 'deleteRegionBehavior')[1];
    onDeleted({ type: 'pf2e-visioner.Pf2eVisionerSenseSuppression' });
    await Promise.resolve();
    await Promise.resolve();

    expect(document.detectionModes.hearing.range).toBe(Infinity);
  });
});
