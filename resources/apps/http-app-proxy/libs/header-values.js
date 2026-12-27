/**
 * Read a context header as a list of string values.
 * The runtime returns a JSON array string; the unit-test shim may return an
 * array or a plain header value.
 */
function headerValues(name) {
    var raw = context.getHeader(name);
    if (raw == null || raw === "") {
        return [];
    }
    if (Array.isArray(raw)) {
        return raw.map(function (value) { return String(value); });
    }
    var text = String(raw);
    try {
        var parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
            return parsed.map(function (value) { return String(value); });
        }
    } catch (e) {
        // Keep the plain header value.
    }
    return [text];
}
