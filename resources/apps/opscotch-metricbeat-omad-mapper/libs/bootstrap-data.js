/**
 * Read bootstrap deployment `data` fields from context.getData.
 * getData returns strings (or null); do not wrap with String().
 */

function dataString(key, fallback) {
  try {
    var value = context.getData(key);
    if (value == null || value.length === 0) return fallback;
    return value;
  } catch (error) {
    return fallback;
  }
}

function dataNumber(key, fallback) {
  try {
    var value = context.getData(key);
    if (value == null || value.length === 0) return fallback;
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  } catch (error) {
    return fallback;
  }
}

function dataJson(key, fallback) {
  try {
    var value = context.getData(key);
    if (value == null || value.length === 0) return fallback;
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}
