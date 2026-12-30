# corswhy

**"Blocked by CORS policy" is not an error message. This page tells you which rule failed.**

Paste the response headers (from DevTools or `curl -I`) and the request that made them. You get the rule that failed, why the browser rejected it, and the exact header to add, in Express or nginx.

```
Wildcard origin with credentials.
Access-Control-Allow-Origin: * can never be used with credentials.
```

Live: **https://corswhy.pages.dev/** (mirror: https://mkprimestudio.github.io/corswhy/)

## Why this exists

Every CORS debugging session starts the same way: the console prints one vague sentence, the browser hides the real response, and you end up in a thread from 2016 comparing `*` with an origin you thought you had set. The rules themselves are short and exact — the hard part is seeing which one your server broke.

`corswhy` applies the Fetch rules to the headers you paste and stops at the first real failure, in order of how often it happens:

| Rule | What the browser checks |
| --- | --- |
| `missing-allow-origin` | there is an `Access-Control-Allow-Origin` at all |
| `wildcard-with-credentials` | `*` is never valid with cookies or `Authorization` |
| `origin-mismatch` | the allowed origin equals scheme + host + port of the caller |
| `missing-allow-credentials` | `true` is present when credentials are sent |
| `method-not-allowed` | the preflight method is listed |
| `header-not-allowed` | every custom request header is listed |
| `missing-vary-origin` | the echoed origin is cached safely |
| `no-expose-headers` | custom response headers are readable |

## Use it

Open the page, paste, read. Or open `index.html` locally: no build, no dependency, no network call.

The engine is a module too:

```js
const { diagnose, fixFor } = require('./logic.js');
const result = diagnose({
  origin: 'https://app.example.com',
  method: 'PUT',
  credentials: true,
  headersText: 'access-control-allow-origin: *\naccess-control-allow-credentials: true\n'
});
result.failures.map((f) => f.rule); // ['wildcard-with-credentials']
fixFor('wildcard-with-credentials', 'nginx');
```

## Limitations, honestly

- It reads the headers you give it. It does not send the request, so it cannot see a proxy that strips headers on the way out.
- Preflight caching (`Access-Control-Max-Age`), private network access and the newer `Access-Control-Allow-Private-Network` rules are not checked yet.
- It assumes the response is a simple or preflighted CORS request; for `<img>` and `<script>` (no-cors) the rules are different and this tool does not apply.
- The snippets are starting points, not a proxy: they assume you already have the `origin` value available in the request.

## Tests

```bash
npm test
```

Ten tests on the engine: header parsing with duplicates, a valid response, the missing header, wildcard plus credentials, an origin mismatch, missing allow-credentials, a `PUT` preflight without the method, a custom header without allow-headers (and the same request with it), `Vary` as a warning, and a check that every rule the tool can report has both fixes.

## License

MIT, see [`LICENSE`](LICENSE). Built by [Mohamed Kamal](https://github.com/mkprimestudio).

---

<div dir="rtl">

## بالعربي

**"Blocked by CORS policy" مش رسالة خطأ، دي لغز.** الصفحة دي بتقولك أنهي قاعدة بالظبط اللي كسرت، وبتديك الهيدر اللي تضيفه.

الصق هيدرات الرد (من DevTools أو `curl -I`) والطلب اللي عملها، وهي تطلعلك أول قاعدة فاشلة بالترتيب: مفيش `Access-Control-Allow-Origin`، أو `*` مع الكريدنشالز (وده مستحيل يشتغل)، أو الأوريجن مش مطابق، أو الميثود مش مسموح، أو هيدر مخصص مش مسموح. وكل قاعدة معاها سطر جاهز لـ Express و nginx.

كل حاجة بتحصل في المتصفح، مفيش رفع ولا سيرفر.

**اللينك:** https://corswhy.pages.dev/

</div>
