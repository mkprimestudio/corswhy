# Changelog

## v1.0.0 — 2026-12-30

- First release: paste the response headers and the request, get the failing CORS rule named.
- Checks the missing or mismatched `Access-Control-Allow-Origin`, the wildcard-with-credentials trap, `Access-Control-Allow-Credentials`, preflight methods and headers, and `Vary: Origin`.
- Every failure comes with an Express and an nginx snippet.
- 10 tests on the rule engine.
