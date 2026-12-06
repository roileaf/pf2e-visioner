const CALENDARIA_ID = 'calendaria';
const SIMPLE_CALENDAR_ID = 'foundryvtt-simple-calendar-reborn';
const FULL_MOON_MIN_LIT = 0.75;
const HALF_MOON_MIN_LIT = 0.35;
const CRESCENT_MIN_LIT = 0.05;

const PHASE_NAME_LIT = [
  [/new/, 0],
  [/full/, 1],
  [/gibbous/, 0.85],
  [/quarter|half/, 0.5],
  [/crescent/, 0.15],
];

export function litFromPosition(position) {
  const value = Number(position);
  if (!Number.isFinite(value)) return null;
  return (1 - Math.cos(2 * Math.PI * value)) / 2;
}

export function litFromPhaseName(name) {
  const text = String(name ?? '').toLowerCase();
  if (!text) return null;
  const match = PHASE_NAME_LIT.find(([pattern]) => pattern.test(text));
  return match ? match[1] : null;
}

function safely(read) {
  try {
    return read();
  } catch {
    return null;
  }
}

function calendariaLit(api) {
  const all = safely(() => api.getAllMoonPhases?.());
  const phases = Array.isArray(all) && all.length ? all : [safely(() => api.getMoonPhase?.(0))];
  const lits = phases.map((phase) => litFromPosition(phase?.position)).filter((lit) => lit !== null);
  return lits.length ? Math.max(...lits) : null;
}

function simpleCalendarLit(api) {
  const phase = safely(() => api.getAllMoons?.()?.[0]?.currentPhase);
  return litFromPhaseName(phase?.icon) ?? litFromPhaseName(phase?.name);
}

export function calendarMoonLit({ modules = game.modules, globals = globalThis } = {}) {
  const active = (id) => modules?.get?.(id)?.active === true;
  if (active(CALENDARIA_ID) && globals.CALENDARIA?.api) return calendariaLit(globals.CALENDARIA.api);
  if (active(SIMPLE_CALENDAR_ID) && globals.SimpleCalendar?.api) return simpleCalendarLit(globals.SimpleCalendar.api);
  return null;
}

export function calendarMoonSky(lit) {
  if (!Number.isFinite(lit)) return null;
  return { moon: true, lit, strength: lit > 0 ? 1 : 0, toward: null };
}

export function skyPresetForMoonLit(lit) {
  if (!Number.isFinite(lit)) return null;
  if (lit >= FULL_MOON_MIN_LIT) return 'full';
  if (lit >= HALF_MOON_MIN_LIT) return 'half';
  if (lit >= CRESCENT_MIN_LIT) return 'crescent';
  return 'starlight';
}
