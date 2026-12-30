/* corswhy: read a CORS response the way the browser does, and name the rule that fails. */
(function (root) {
  'use strict';

  function parseHeaders(text) {
    const map = {};
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('HTTP/') || line.startsWith('#')) continue;
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const name = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      if (!name) continue;
      map[name] = map[name] ? map[name] + ', ' + value : value;
    }
    return map;
  }

  function listValues(value) {
    return String(value || '')
      .split(',')
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
  }

  const SAFELISTED = new Set(['accept', 'accept-language', 'content-language', 'content-type']);

  function diagnose(input) {
    const headers = parseHeaders(input.headersText);
    const origin = String(input.origin || '').trim();
    const method = String(input.method || 'GET').trim().toUpperCase();
    const credentials = Boolean(input.credentials);
    const requestHeader = String(input.requestHeader || '').trim().toLowerCase();

    const failures = [];
    const warnings = [];
    const allowOrigin = headers['access-control-allow-origin'];
    const allowCredentials = String(headers['access-control-allow-credentials'] || '').toLowerCase() === 'true';

    if (!allowOrigin) {
      failures.push({
        rule: 'missing-allow-origin',
        title: 'No Access-Control-Allow-Origin header',
        detail: 'The browser will block the response before your code sees it. This is the most common cause: the server answered, but without the header.'
      });
    } else if (allowOrigin.trim() === '*') {
      if (credentials) {
        failures.push({
          rule: 'wildcard-with-credentials',
          title: 'Wildcard origin with credentials',
          detail: 'Access-Control-Allow-Origin: * can never be used with credentials (cookies, Authorization). The browser rejects it outright, even though the header looks generous.'
        });
      }
    } else {
      const allowed = listValues(allowOrigin);
      if (origin && !allowed.includes(origin.toLowerCase())) {
        failures.push({
          rule: 'origin-mismatch',
          title: 'The allowed origin is not the origin that asked',
          detail: 'The server sent "' + allowOrigin.trim() + '" but the page is on "' + origin + '". CORS compares the full origin: scheme, host and port. http vs https and a trailing slash both count.'
        });
      }
      if (credentials && !allowCredentials) {
        failures.push({
          rule: 'missing-allow-credentials',
          title: 'Credentials requested but not allowed',
          detail: 'The request carries cookies or an Authorization header, so the response needs Access-Control-Allow-Credentials: true as well as an exact origin.'
        });
      }
      if (!headers['vary'] || !listValues(headers['vary']).includes('origin')) {
        warnings.push({
          rule: 'missing-vary-origin',
          title: 'Vary: Origin is missing',
          detail: 'With one fixed origin this works, but any cache in front of the server can serve the wrong origin header to the next caller. Add Vary: Origin.'
        });
      }
    }

    const needsPreflight = credentials || !SAFELISTED.has(requestHeader || '') && Boolean(requestHeader) || !['GET', 'HEAD', 'POST'].includes(method);
    if (needsPreflight) {
      const allowMethods = listValues(headers['access-control-allow-methods']);
      if (allowMethods.length > 0 && !allowMethods.includes(method.toLowerCase()) && method !== 'GET') {
        failures.push({
          rule: 'method-not-allowed',
          title: method + ' is not in Access-Control-Allow-Methods',
          detail: 'The preflight asked for ' + method + ' and the server listed: ' + headers['access-control-allow-methods'] + '.'
        });
      }
      if (requestHeader) {
        const allowHeaders = listValues(headers['access-control-allow-headers']);
        const allowedByList = allowHeaders.includes(requestHeader) || allowHeaders.includes('*');
        if (!allowedByList) {
          failures.push({
            rule: 'header-not-allowed',
            title: 'Request header "' + requestHeader + '" is not allowed',
            detail: allowHeaders.length
              ? 'Access-Control-Allow-Headers lists: ' + headers['access-control-allow-headers'] + '.'
              : 'There is no Access-Control-Allow-Headers header, so only the safelisted headers are allowed.'
          });
        }
      }
    }

    if (failures.length === 0 && allowOrigin && allowOrigin.trim() !== '*' && !headers['access-control-expose-headers']) {
      warnings.push({
        rule: 'no-expose-headers',
        title: 'Custom response headers are hidden from your code',
        detail: 'If you read a header like X-Request-Id in JavaScript, it needs to be listed in Access-Control-Expose-Headers.'
      });
    }

    return {
      ok: failures.length === 0,
      failures,
      warnings,
      headers,
      needsPreflight,
      summary: failures.length === 0
        ? (allowOrigin ? 'This response looks valid for that request.' : 'Paste the response headers to check them.')
        : failures[0].title + '.'
    };
  }

  const FIXES = {
    'missing-allow-origin': {
      express: "res.setHeader('Access-Control-Allow-Origin', origin); // echo the caller, do not hardcode *\nres.setHeader('Vary', 'Origin');",
      nginx: "add_header Access-Control-Allow-Origin $http_origin always;\nadd_header Vary Origin always;"
    },
    'wildcard-with-credentials': {
      express: "// * cannot be used with cookies: echo the origin and allow credentials\nres.setHeader('Access-Control-Allow-Origin', origin);\nres.setHeader('Access-Control-Allow-Credentials', 'true');\nres.setHeader('Vary', 'Origin');",
      nginx: "add_header Access-Control-Allow-Origin $http_origin always;\nadd_header Access-Control-Allow-Credentials true always;\nadd_header Vary Origin always;"
    },
    'origin-mismatch': {
      express: "// compare against an allowlist, and only echo what matches\nconst allowed = ['https://app.example.com'];\nif (allowed.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);",
      nginx: "map $http_origin $cors_ok {\n  default 0;\n  \"https://app.example.com\" 1;\n}\nadd_header Access-Control-Allow-Origin $http_origin always;"
    },
    'missing-allow-credentials': {
      express: "res.setHeader('Access-Control-Allow-Credentials', 'true');",
      nginx: "add_header Access-Control-Allow-Credentials true always;"
    },
    'method-not-allowed': {
      express: "res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');",
      nginx: "add_header Access-Control-Allow-Methods \"GET, POST, PUT, DELETE, OPTIONS\" always;"
    },
    'header-not-allowed': {
      express: "res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Request-Id');",
      nginx: "add_header Access-Control-Allow-Headers \"Content-Type, Authorization, X-Request-Id\" always;"
    },
    'missing-vary-origin': {
      express: "res.setHeader('Vary', 'Origin');",
      nginx: "add_header Vary Origin always;"
    },
    'no-expose-headers': {
      express: "res.setHeader('Access-Control-Expose-Headers', 'X-Request-Id');",
      nginx: "add_header Access-Control-Expose-Headers \"X-Request-Id\" always;"
    }
  };

  function fixFor(rule, flavour) {
    const entry = FIXES[rule];
    if (!entry) return null;
    return entry[flavour] || entry.express;
  }

  const api = { parseHeaders, diagnose, fixFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CorsWhy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
