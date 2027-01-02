export const TEMPERATURE_SENSE = 'temperature-sense';

const DEFAULT_RANGE = 30;
const DETAILS_PATTERN = /\btemperature[\s-]sense\b(?:\s*\((precise|imprecise)\))?(?:\s*(\d+)\s*(?:feet|ft))?/i;

export function getTemperatureSenseFromDetails(actor) {
  const match = DETAILS_PATTERN.exec(String(actor?.system?.perception?.details ?? ''));
  if (!match) return null;
  return {
    type: TEMPERATURE_SENSE,
    acuity: match[1]?.toLowerCase() ?? 'imprecise',
    range: Number(match[2]) || DEFAULT_RANGE,
  };
}

export function canTemperatureSenseDetect(target) {
  const traits = Array.isArray(target?.traits) ? target.traits : [];
  if (traits.includes('fire')) return true;
  return !traits.includes('undead') && !traits.includes('construct');
}
