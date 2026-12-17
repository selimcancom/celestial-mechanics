/**
 * Published IAU, SI, IERS, and WGS-84 astronomical and physical constants.
 */

/** Exact IAU 2012 Resolution B2 definition of the Astronomical Unit in kilometers. */
export const AU_KM = 149_597_870.7;

/** Exact SI speed of light in vacuum in kilometers per second. */
export const SPEED_OF_LIGHT_KM_PER_SEC = 299_792.458;

/** Seconds per Julian day (exact). */
export const SECONDS_PER_DAY = 86_400;

/** Julian days per Julian century (exact). */
export const DAYS_PER_JULIAN_CENTURY = 36_525;

/** Julian Date of the J2000.0 standard epoch (2000-01-01 12:00:00 TT/TDB). */
export const J2000_JD = 2_451_545.0;

/** Speed of light in Astronomical Units per Julian day. */
export const SPEED_OF_LIGHT_AU_PER_DAY = (SPEED_OF_LIGHT_KM_PER_SEC * SECONDS_PER_DAY) / AU_KM;

/**
 * Solar gravitational parameter GM_Sun in km^3 / s^2 (TDB-compatible value consistent
 * with IAU 2015 / JPL DE440/DE441).
 */
export const SUN_GM_KM3_PER_SEC2 = 1.327_124_400_419_393_8e11;

/** Solar Schwarzschild radius 2 * GM_Sun / c^2 in kilometers (~2.95325 km). */
export const SUN_SCHWARZSCHILD_RADIUS_KM =
  (2 * SUN_GM_KM3_PER_SEC2) / (SPEED_OF_LIGHT_KM_PER_SEC * SPEED_OF_LIGHT_KM_PER_SEC);

/** Solar Schwarzschild radius 2 * GM_Sun / c^2 in Astronomical Units. */
export const SUN_SCHWARZSCHILD_RADIUS_AU = SUN_SCHWARZSCHILD_RADIUS_KM / AU_KM;

/** Nominal solar photospheric radius in kilometers (IAU 2015 Resolution B3). */
export const SUN_RADIUS_KM = 695_700;

/** WGS-84 Earth equatorial semi-major axis in kilometers. */
export const WGS84_A_KM = 6_378.137;

/** WGS-84 Earth flattening factor (1 / 298.257223563). */
export const WGS84_FLATTENING = 1 / 298.257_223_563;

/** WGS-84 first eccentricity squared: f * (2 - f). */
export const WGS84_ECCENTRICITY_SQ = WGS84_FLATTENING * (2 - WGS84_FLATTENING);

/** WGS-84 Earth polar semi-minor axis in kilometers. */
export const WGS84_B_KM = WGS84_A_KM * (1 - WGS84_FLATTENING);

/**
 * Nominal mean angular velocity of Earth's rotation in radians per second
 * (IERS Conventions 2010: 7.292115146706979e-5 rad/s).
 */
export const EARTH_ROTATION_RAD_PER_SEC = 7.292_115_146_706_979e-5;

/** Earth-to-Moon mass ratio (IAU 2009 / JPL DE440/DE441 compatible). */
export const EARTH_MOON_MASS_RATIO = 81.300_568;

/** Arcseconds in one full 360-degree turn (1,296,000"). */
export const ARCSECONDS_PER_TURN = 1_296_000;

/** Radians per arcsecond. */
export const ARCSEC_TO_RAD = Math.PI / (180 * 3_600);

/** Radians per milliarcsecond. */
export const MAS_TO_RAD = ARCSEC_TO_RAD * 1e-3;

/** Arcseconds per radian. */
export const RAD_TO_ARCSEC = (180 * 3_600) / Math.PI;

/** Two times pi. */
export const TWO_PI = 2 * Math.PI;
