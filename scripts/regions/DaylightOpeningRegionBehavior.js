const RegionBehaviorBase =
  typeof foundry !== 'undefined' && foundry.data?.regionBehaviors?.RegionBehaviorType
    ? foundry.data.regionBehaviors.RegionBehaviorType
    : class {};

const PREFIX = 'PF2E_VISIONER.REGION_BEHAVIOR.DAYLIGHT_OPENING';

export class DaylightOpeningRegionBehavior extends RegionBehaviorBase {
  static LOCALIZATION_PREFIXES = ['PF2E_VISIONER.REGION_BEHAVIOR'];

  static defineSchema() {
    const fields = foundry.data.fields;
    return {
      events: this._createEventsField({ events: [] }),
      direction: new fields.AngleField({
        initial: 0,
        label: `${PREFIX}.DIRECTION.label`,
        hint: `${PREFIX}.DIRECTION.hint`,
      }),
      followSun: new fields.BooleanField({
        initial: true,
        label: `${PREFIX}.FOLLOW_SUN.label`,
        hint: `${PREFIX}.FOLLOW_SUN.hint`,
      }),
      reach: new fields.NumberField({
        required: true,
        initial: 30,
        min: 5,
        max: 240,
        step: 5,
        label: `${PREFIX}.REACH.label`,
        hint: `${PREFIX}.REACH.hint`,
      }),
      spread: new fields.NumberField({
        required: true,
        initial: 90,
        min: 10,
        max: 360,
        step: 5,
        label: `${PREFIX}.SPREAD.label`,
        hint: `${PREFIX}.SPREAD.hint`,
      }),
      brightFraction: new fields.AlphaField({
        initial: 0.4,
        label: `${PREFIX}.BRIGHT_FRACTION.label`,
        hint: `${PREFIX}.BRIGHT_FRACTION.hint`,
      }),
      color: new fields.ColorField({
        initial: '#fff1d0',
        label: `${PREFIX}.COLOR.label`,
      }),
      maxOutdoorDarkness: new fields.AlphaField({
        initial: 0.5,
        label: `${PREFIX}.MAX_OUTDOOR_DARKNESS.label`,
        hint: `${PREFIX}.MAX_OUTDOOR_DARKNESS.hint`,
      }),
    };
  }
}
