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

var HOP_BY_HOP_HEADERS = {
    "connection": true,
    "keep-alive": true,
    "proxy-authenticate": true,
    "proxy-authorization": true,
    "te": true,
    "trailer": true,
    "transfer-encoding": true,
    "upgrade": true,
    "host": true,
    "content-length": true
};

function normalizeHeaderName(name) {
    return String(name || "").trim().toLowerCase();
}

function isHopByHopHeader(name) {
    return HOP_BY_HOP_HEADERS[normalizeHeaderName(name)] === true;
}

function readBootstrapData() {
    try {
        return JSON.parse(context.getData() || "{}");
    } catch (e) {
        return {};
    }
}

/**
 * Return null when the allowlist is omitted, otherwise the unique
 * case-insensitive names that are safe to forward.
 */
function readAllowlist(data, key) {
    if (!data || !Object.prototype.hasOwnProperty.call(data, key) || data[key] == null) {
        return null;
    }
    if (!Array.isArray(data[key])) {
        return [];
    }
    var names = [];
    var seen = {};
    for (var i = 0; i < data[key].length; i++) {
        var name = normalizeHeaderName(data[key][i]);
        if (!name || seen[name] || isHopByHopHeader(name)) {
            continue;
        }
        seen[name] = true;
        names.push(name);
    }
    return names;
}

function headerValuesIgnoreCase(name) {
    var values = headerValues(name);
    if (values.length) {
        return values;
    }
    var lower = normalizeHeaderName(name);
    if (lower && lower !== name) {
        return headerValues(lower);
    }
    return values;
}

function wrapperHeaderValues(request, name) {
    var headers = request && request.headers;
    if (!headers || typeof headers !== "object") {
        return [];
    }
    var wanted = normalizeHeaderName(name);
    var keys = Object.keys(headers);
    for (var i = 0; i < keys.length; i++) {
        if (normalizeHeaderName(keys[i]) !== wanted) {
            continue;
        }
        var value = headers[keys[i]];
        if (value == null || value === "") {
            return [];
        }
        if (Array.isArray(value)) {
            return value.map(function (entry) { return String(entry); });
        }
        return [String(value)];
    }
    return [];
}

function captureHeaderValues(name, request) {
    var values = headerValuesIgnoreCase(name);
    if (values.length) {
        return values;
    }
    return wrapperHeaderValues(request, name);
}

function captureHeaders(names, request) {
    var captured = {};
    for (var i = 0; i < names.length; i++) {
        var name = normalizeHeaderName(names[i]);
        if (!name || isHopByHopHeader(name)) {
            continue;
        }
        var values = captureHeaderValues(name, request);
        if (values.length) {
            captured[name] = values;
        }
    }
    return captured;
}

function applyHeaderMap(headerMap) {
    var names = Object.keys(headerMap || {});
    for (var i = 0; i < names.length; i++) {
        var values = headerMap[names[i]] || [];
        for (var j = 0; j < values.length; j++) {
            context.setHeader(names[i], values[j]);
        }
    }
}

function readJsonProperty(name) {
    try {
        var parsed = JSON.parse(context.getProperty(name) || "{}");
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
        return {};
    }
}

/**
 * Drop inbound values that are still present after the backend call.
 * If every current value matches the inbound request, keep the current
 * values so an identical backend header is still forwarded.
 */
function backendHeaderValues(name, inboundValues) {
    var current = headerValuesIgnoreCase(name);
    var remaining = (inboundValues || []).slice();
    var backend = [];
    for (var i = 0; i < current.length; i++) {
        var index = remaining.indexOf(current[i]);
        if (index >= 0) {
            remaining.splice(index, 1);
        } else {
            backend.push(current[i]);
        }
    }
    return backend.length ? backend : current;
}
