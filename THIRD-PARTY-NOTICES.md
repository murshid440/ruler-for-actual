# Third-party notices

Ruler’s [MIT licence](LICENSE) covers its own code. Dependencies keep their own terms. Preserve the applicable copyrights, licences and NOTICE files with redistributed copies. This inventory covers npm lockfiles and the bundled font. Container base images and operating system packages need their own review.

## Actual Budget

The ledger uses Actual’s SDK. The API and CRDT packages and the QA sync server declare MIT. The core package declares ISC. Preserve the [upstream MIT notice](https://github.com/actualbudget/actual/blob/HEAD/LICENSE.txt) and all original package notices when redistributing Actual.

### Actual Budget MIT licence

Copyright (c) Actual Budget contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Fonts

Ruler embeds the Latin variable weight file from `@fontsource-variable/manrope` in the sample and serves it as WOFF2 in the web build. The builds include the [Manrope copyright and SIL Open Font License 1.1](web/Manrope-LICENSE.txt) in the HTML. Other CSS font choices use the device’s fonts.

## Redistribution review

The ledger’s production dependency chain includes `@actual-app/api` → `@actual-app/core` → both packages below. They also appear in QA. Review these before publishing a ledger binary or container.

- **hyperformula 3.5.0** declares GPL-3.0-only. An MIT source release can keep its licence. When conveying a combined work covered by the GPL, comply with GPLv3 for the combination, including licence, notices and corresponding source, or obtain separate rights. Private use alone does not trigger distribution duties.
- **absurd-sql 0.0.54** has no licence field in either lockfile. Permission is unresolved. Check the exact upstream package and retain its terms or exclude it from redistribution until rights are confirmed.

Other terms in the locks are compatible with keeping Ruler’s own source under MIT.

- **MPL-2.0** covers `lightningcss` and its 11 platform packages (1.33.0, web development) and `axe-core` (4.14.1, QA). Running these tools imposes no licence on ordinary output. If distributing covered files, retain notices and make their source, including changes, available under MPL.
- **BlueOak-1.0.0** covers `lru-cache` 11.6.0 and `sax` 1.8.1 in ledger and QA. Include the licence text or a link with copies or substantial portions.
- **Unlicense** covers `@rschedule/core` and `@rschedule/standard-date-adapter` 1.5.0 in ledger and QA. This public-domain dedication has no copyleft requirement. Keep its dedication and disclaimer for provenance.
- **0BSD** covers both gateway copies of `tslib` (1.14.1 and 2.9.1). This permissive licence requires no attribution.
- **Apache-2.0 AND BSD-3-Clause** covers `@bufbuild/protobuf` 2.17.0 in ledger and QA. Satisfy both licences. Retain copyright, disclaimers and applicable notices, mark changes and observe the non-endorsement restriction.

## Locked packages

Each row groups identical package, version and licence records. Scope follows lockfile flags, including optional packages for other platforms. A runtime entry need not appear in a final browser bundle. Run `python3 qa/notices.py` to check this inventory offline.

<!-- inventory -->

| Package | Version | Licence | Scope |
| --- | --- | --- | --- |
| `@actual-app/api` | 26.12.0 | MIT | ledger, qa (dev) |
| `@actual-app/core` | 26.12.0 | ISC | ledger, qa (dev) |
| `@actual-app/crdt` | 3.1.4 | MIT | ledger, qa (dev) |
| `@actual-app/sync-server` | 26.12.0 | MIT | qa (dev) |
| `@actual-app/web` | 26.12.0 | MIT | qa (dev) |
| `@bufbuild/protobuf` | 2.17.0 | (Apache-2.0 AND BSD-3-Clause) | ledger, qa (dev) |
| `@colors/colors` | 1.6.0 | MIT | qa (dev) |
| `@colors/colors` | 1.6.1 | MIT | qa (dev) |
| `@dabh/diagnostics` | 2.0.9 | MIT | qa (dev) |
| `@epic-web/invariant` | 1.0.0 | MIT | qa (dev) |
| `@esbuild/aix-ppc64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/android-arm` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/android-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/android-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/darwin-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/darwin-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/freebsd-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/freebsd-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-arm` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-ia32` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-loong64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-mips64el` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-ppc64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-riscv64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-s390x` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/linux-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/netbsd-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/netbsd-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/openbsd-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/openbsd-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/openharmony-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/sunos-x64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/win32-arm64` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/win32-ia32` | 0.28.2 | MIT | ledger (dev) |
| `@esbuild/win32-x64` | 0.28.2 | MIT | ledger (dev) |
| `@fastify/ajv-compiler` | 4.0.9 | MIT | gateway, ledger |
| `@fastify/cookie` | 11.1.6 | MIT | gateway |
| `@fastify/deepmerge` | 3.2.4 | MIT | gateway, ledger |
| `@fastify/error` | 4.3.0 | MIT | gateway, ledger |
| `@fastify/fast-json-stringify-compiler` | 5.2.0 | MIT | gateway, ledger |
| `@fastify/forwarded` | 3.1.2 | MIT | gateway, ledger |
| `@fastify/merge-json-schemas` | 0.2.2 | MIT | gateway, ledger |
| `@fastify/proxy-addr` | 5.1.3 | MIT | gateway, ledger |
| `@fastify/rate-limit` | 11.3.0 | MIT | gateway |
| `@fontsource-variable/manrope` | 5.3.2 | OFL-1.1 | web |
| `@hexagon/base64` | 1.1.28 | MIT | gateway |
| `@jlongster/sql.js` | 1.6.7 | MIT | ledger, qa (dev) |
| `@jridgewell/gen-mapping` | 0.3.13 | MIT | web |
| `@jridgewell/remapping` | 2.3.5 | MIT | web |
| `@jridgewell/resolve-uri` | 3.1.3 | MIT | web |
| `@jridgewell/sourcemap-codec` | 1.6.0 | MIT | web |
| `@jridgewell/trace-mapping` | 0.3.31 | MIT | web |
| `@levischuck/tiny-cbor` | 0.2.13 | MIT | gateway |
| `@lukeed/ms` | 2.0.2 | MIT | gateway |
| `@oxc-project/types` | 0.163.0 | MIT | web (dev) |
| `@peculiar/asn1-android` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-asym-key` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-cms` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-csr` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-ecc` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-pfx` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-pkcs8` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-pkcs9` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-rsa` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-schema` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-x509` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-x509-attr` | 2.11.1 | MIT | gateway |
| `@peculiar/asn1-x509-post-quantum` | 2.11.1 | MIT | gateway |
| `@peculiar/utils` | 2.0.3 | MIT | gateway |
| `@peculiar/x509` | 2.2.0 | MIT | gateway |
| `@phc/format` | 1.0.0 | MIT | qa (dev) |
| `@pinojs/redact` | 0.4.0 | MIT | gateway, ledger |
| `@rolldown/binding-android-arm-eabi` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-android-arm64` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-darwin-arm64` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-darwin-x64` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-freebsd-x64` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-arm-gnueabihf` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-arm64-gnu` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-arm64-musl` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-ppc64-gnu` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-s390x-gnu` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-x64-gnu` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-linux-x64-musl` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-openharmony-arm64` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-wasm32-wasi` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-win32-arm64-msvc` | 1.5.1 | MIT | web (dev) |
| `@rolldown/binding-win32-x64-msvc` | 1.5.1 | MIT | web (dev) |
| `@rolldown/pluginutils` | 1.1.2 | MIT | web (dev) |
| `@rschedule/core` | 1.5.0 | Unlicense | ledger, qa (dev) |
| `@rschedule/standard-date-adapter` | 1.5.0 | Unlicense | ledger, qa (dev) |
| `@simplewebauthn/browser` | 14.2.0 | MIT | web |
| `@simplewebauthn/server` | 14.2.1 | MIT | gateway |
| `@sinclair/typebox` | 0.34.52 | MIT | ledger |
| `@sindresorhus/is` | 4.6.0 | MIT | qa (dev) |
| `@so-ric/colorspace` | 1.1.6 | MIT | qa (dev) |
| `@sqlite.org/sqlite-wasm` | 3.54.1-build1 | Apache-2.0 | ledger, qa (dev) |
| `@sveltejs/acorn-typescript` | 1.0.13 | MIT | web |
| `@sveltejs/load-config` | 0.2.4 | MIT | web (dev) |
| `@sveltejs/vite-plugin-svelte` | 7.3.3 | MIT | web (dev) |
| `@szmarczak/http-timer` | 4.0.6 | MIT | qa (dev) |
| `@types/better-sqlite3` | 9.6.0 | MIT | ledger (dev) |
| `@types/cacheable-request` | 6.0.3 | MIT | qa (dev) |
| `@types/estree` | 1.0.11 | MIT | web |
| `@types/http-cache-semantics` | 4.2.0 | MIT | qa (dev) |
| `@types/keyv` | 3.1.4 | MIT | qa (dev) |
| `@types/node` | 22.20.8 | MIT | ledger (dev), web (dev) |
| `@types/node` | 26.6.12 | MIT | qa (dev) |
| `@types/responselike` | 1.0.3 | MIT | qa (dev) |
| `@types/triple-beam` | 1.3.5 | MIT | qa (dev) |
| `abstract-logging` | 2.0.1 | MIT | gateway, ledger |
| `absurd-sql` | 0.0.54 | Missing | ledger, qa (dev) |
| `accepts` | 2.0.0 | MIT | qa (dev) |
| `acorn` | 8.19.2 | MIT | web |
| `agent-base` | 6.0.2 | MIT | qa (dev) |
| `ajv` | 8.20.0 | MIT | gateway, ledger |
| `ajv-formats` | 3.0.1 | MIT | gateway, ledger |
| `akahu` | 2.6.0 | ISC | qa (dev) |
| `ansi-styles` | 3.2.1 | MIT | qa (dev) |
| `ansi-styles` | 4.3.0 | MIT | qa (dev) |
| `argon2` | 0.45.3 | MIT | qa (dev) |
| `aria-query` | 5.3.1 | Apache-2.0 | web |
| `asn1js` | 3.1.0 | BSD-3-Clause | gateway |
| `async` | 3.2.6 | MIT | qa (dev) |
| `asynckit` | 0.4.0 | MIT | qa (dev) |
| `atomic-sleep` | 1.0.0 | MIT | gateway, ledger |
| `avvio` | 9.3.1 | MIT | gateway, ledger |
| `axe-core` | 4.14.1 | MPL-2.0 | qa (dev) |
| `axios` | 1.22.0 | MIT | qa (dev) |
| `axobject-query` | 4.1.0 | Apache-2.0 | web |
| `balanced-match` | 1.0.2 | MIT | qa (dev) |
| `bcrypt` | 6.0.0 | MIT | qa (dev) |
| `better-sqlite3` | 13.2.0 | MIT | ledger, qa (dev) |
| `body-parser` | 2.4.0 | MIT | qa (dev) |
| `brace-expansion` | 2.1.8 | MIT | qa (dev) |
| `buffer-equal-constant-time` | 1.0.1 | BSD-3-Clause | qa (dev) |
| `bytes` | 3.1.2 | MIT | qa (dev) |
| `cacheable-lookup` | 5.0.4 | MIT | qa (dev) |
| `cacheable-request` | 7.0.4 | MIT | qa (dev) |
| `call-bind-apply-helpers` | 1.0.2 | MIT | qa (dev) |
| `call-bound` | 1.0.4 | MIT | qa (dev) |
| `chalk` | 2.4.2 | MIT | qa (dev) |
| `chalk` | 4.1.2 | MIT | qa (dev) |
| `chevrotain` | 6.5.0 | Apache-2.0 | ledger, qa (dev) |
| `chokidar` | 4.0.3 | MIT | web (dev) |
| `clone-response` | 1.0.3 | MIT | qa (dev) |
| `clsx` | 2.1.1 | MIT | web |
| `color` | 5.0.3 | MIT | qa (dev) |
| `color-convert` | 1.9.3 | MIT | qa (dev) |
| `color-convert` | 2.0.1 | MIT | qa (dev) |
| `color-convert` | 3.1.3 | MIT | qa (dev) |
| `color-name` | 1.1.3 | MIT | qa (dev) |
| `color-name` | 1.1.4 | MIT | qa (dev) |
| `color-name` | 2.1.1 | MIT | qa (dev), qa (dev) |
| `color-string` | 2.1.4 | MIT | qa (dev) |
| `combined-stream` | 1.0.8 | MIT | qa (dev) |
| `commander` | 2.20.3 | MIT | qa (dev) |
| `compare-versions` | 6.1.1 | MIT | ledger, qa (dev) |
| `content-disposition` | 2.0.1 | MIT | qa (dev) |
| `content-type` | 2.1.0 | MIT | qa (dev) |
| `convict` | 6.2.5 | Apache-2.0 | qa (dev) |
| `cookie` | 0.7.2 | MIT | qa (dev) |
| `cookie` | 2.0.2 | MIT | gateway, ledger |
| `cookie-signature` | 1.2.2 | MIT | qa (dev) |
| `cors` | 2.8.6 | MIT | qa (dev) |
| `cross-env` | 10.1.0 | MIT | qa (dev) |
| `cross-spawn` | 7.1.2 | MIT | qa (dev) |
| `csv-parse` | 7.0.3 | MIT | ledger, qa (dev) |
| `csv-stringify` | 6.9.0 | MIT | ledger, qa (dev) |
| `date-fns` | 4.4.0 | MIT | ledger, qa (dev) |
| `dateformat` | 4.6.3 | MIT | qa (dev) |
| `debug` | 4.4.3 | MIT | qa (dev) |
| `decompress-response` | 6.0.0 | MIT | qa (dev) |
| `defer-to-connect` | 2.0.1 | MIT | qa (dev) |
| `delayed-stream` | 1.0.0 | MIT | qa (dev) |
| `depd` | 2.0.0 | MIT | qa (dev) |
| `dequal` | 2.0.3 | MIT | gateway, ledger |
| `detect-libc` | 2.1.2 | Apache-2.0 | web (dev) |
| `devalue` | 6.0.4 | MIT | web |
| `dotenv` | 16.6.1 | BSD-2-Clause | qa (dev) |
| `dunder-proto` | 1.0.1 | MIT | qa (dev) |
| `ecdsa-sig-formatter` | 1.0.11 | Apache-2.0 | qa (dev) |
| `ee-first` | 1.1.1 | MIT | qa (dev) |
| `enabled` | 2.0.0 | MIT | qa (dev) |
| `encodeurl` | 2.0.3 | MIT | qa (dev) |
| `end-of-stream` | 1.4.5 | MIT | qa (dev) |
| `es-define-property` | 1.0.1 | MIT | qa (dev) |
| `es-errors` | 1.3.0 | MIT | qa (dev) |
| `es-object-atoms` | 1.1.2 | MIT | qa (dev) |
| `es-set-tostringtag` | 2.1.0 | MIT | qa (dev) |
| `es-toolkit` | 1.54.0 | MIT | ledger, qa (dev) |
| `esbuild` | 0.28.2 | MIT | ledger (dev) |
| `escape-html` | 1.0.3 | MIT | qa (dev) |
| `escape-string-regexp` | 1.0.5 | MIT | qa (dev) |
| `esm-env` | 1.2.2 | MIT | web |
| `esrap` | 2.4.2 | MIT | web |
| `etag` | 1.8.1 | MIT | qa (dev) |
| `express` | 5.3.0 | MIT | qa (dev) |
| `express-rate-limit` | 8.7.6 | MIT | qa (dev) |
| `express-winston` | 4.2.0 | MIT | qa (dev) |
| `fast-decode-uri-component` | 1.0.1 | MIT | gateway, ledger |
| `fast-deep-equal` | 3.1.3 | MIT | gateway, ledger |
| `fast-json-stringify` | 7.4.2 | MIT | gateway, ledger |
| `fast-querystring` | 1.1.2 | MIT | gateway, ledger |
| `fast-uri` | 3.1.9 | BSD-3-Clause | gateway, ledger |
| `fast-uri` | 4.2.4 | BSD-3-Clause | gateway, ledger |
| `fastify` | 5.12.10 | MIT | gateway, ledger |
| `fastify-plugin` | 6.0.1 | MIT | gateway |
| `fastq` | 1.20.5 | ISC | gateway, ledger |
| `fdir` | 6.5.0 | MIT | web (dev) |
| `fecha` | 4.2.3 | MIT | qa (dev) |
| `fflate` | 0.8.4 | MIT | ledger, qa (dev) |
| `finalhandler` | 2.1.1 | MIT | qa (dev) |
| `find-my-way` | 9.10.2 | MIT | gateway, ledger |
| `fn.name` | 1.1.0 | MIT | qa (dev) |
| `follow-redirects` | 1.16.3 | MIT | qa (dev) |
| `form-data` | 4.0.7 | MIT | qa (dev) |
| `forwarded` | 0.2.0 | MIT | qa (dev) |
| `fresh` | 2.0.0 | MIT | qa (dev) |
| `fsevents` | 2.3.3 | MIT | ledger (dev), web (dev) |
| `function-bind` | 1.1.2 | MIT | qa (dev) |
| `get-intrinsic` | 1.3.0 | MIT | qa (dev) |
| `get-proto` | 1.0.1 | MIT | qa (dev) |
| `get-stream` | 5.2.0 | MIT | qa (dev) |
| `gopd` | 1.2.0 | MIT | qa (dev) |
| `got` | 11.8.6 | MIT | qa (dev) |
| `handlebars` | 4.7.10 | MIT | ledger, qa (dev) |
| `has-flag` | 3.0.0 | MIT | qa (dev) |
| `has-flag` | 4.0.0 | MIT | qa (dev) |
| `has-symbols` | 1.1.0 | MIT | qa (dev) |
| `has-tostringtag` | 1.0.2 | MIT | qa (dev) |
| `hasown` | 2.0.4 | MIT | qa (dev) |
| `http-cache-semantics` | 4.3.0 | BSD-2-Clause | qa (dev) |
| `http-errors` | 2.0.1 | MIT | qa (dev) |
| `http2-wrapper` | 1.0.3 | MIT | qa (dev) |
| `https-proxy-agent` | 5.0.1 | MIT | qa (dev) |
| `hyperformula` | 3.5.0 | GPL-3.0-only | ledger, qa (dev) |
| `iconv-lite` | 0.7.3 | MIT | qa (dev) |
| `inherits` | 2.0.4 | ISC | qa (dev) |
| `ip-address` | 10.7.7 | MIT | gateway, qa (dev) |
| `ipaddr.js` | 1.9.1 | MIT | qa (dev) |
| `ipaddr.js` | 2.5.0 | MIT | gateway, ledger, qa (dev) |
| `is-promise` | 4.0.0 | MIT | qa (dev) |
| `is-reference` | 3.0.3 | MIT | web |
| `is-stream` | 2.0.1 | MIT | qa (dev) |
| `isexe` | 2.0.0 | ISC | qa (dev) |
| `jose` | 4.15.9 | MIT | qa (dev) |
| `json-buffer` | 3.0.1 | MIT | qa (dev) |
| `json-schema-ref-resolver` | 3.0.1 | MIT | gateway, ledger |
| `json-schema-traverse` | 1.0.0 | MIT | gateway, ledger |
| `jsonwebtoken` | 9.0.3 | MIT | qa (dev) |
| `jwa` | 2.0.1 | MIT | qa (dev) |
| `jws` | 4.0.1 | MIT | qa (dev) |
| `keyv` | 4.5.4 | MIT | qa (dev) |
| `kuler` | 2.0.0 | MIT | qa (dev) |
| `light-my-request` | 6.8.4 | BSD-3-Clause | gateway, ledger |
| `lightningcss` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-android-arm64` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-darwin-arm64` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-darwin-x64` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-freebsd-x64` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-linux-arm-gnueabihf` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-linux-arm64-gnu` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-linux-arm64-musl` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-linux-x64-gnu` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-linux-x64-musl` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-win32-arm64-msvc` | 1.33.0 | MPL-2.0 | web (dev) |
| `lightningcss-win32-x64-msvc` | 1.33.0 | MPL-2.0 | web (dev) |
| `locate-character` | 3.0.0 | MIT | web |
| `lodash` | 4.18.1 | MIT | qa (dev) |
| `lodash.clonedeep` | 4.5.0 | MIT | qa (dev) |
| `lodash.includes` | 4.3.0 | MIT | qa (dev) |
| `lodash.isboolean` | 3.0.3 | MIT | qa (dev) |
| `lodash.isinteger` | 4.0.4 | MIT | qa (dev) |
| `lodash.isnumber` | 3.0.3 | MIT | qa (dev) |
| `lodash.isplainobject` | 4.0.6 | MIT | qa (dev) |
| `lodash.isstring` | 4.0.1 | MIT | qa (dev) |
| `lodash.once` | 4.1.1 | MIT | qa (dev) |
| `logform` | 2.7.0 | MIT | qa (dev) |
| `lowercase-keys` | 2.0.0 | MIT | qa (dev) |
| `lru-cache` | 11.6.0 | BlueOak-1.0.0 | ledger, qa (dev) |
| `lru-cache` | 6.0.0 | ISC | qa (dev) |
| `magic-string` | 0.30.21 | MIT | web |
| `math-intrinsics` | 1.1.0 | MIT | qa (dev) |
| `media-typer` | 1.1.1 | MIT | qa (dev) |
| `merge-descriptors` | 2.0.0 | MIT | qa (dev) |
| `migrate` | 2.1.0 | MIT | qa (dev) |
| `mime-db` | 1.52.0 | MIT | qa (dev) |
| `mime-db` | 1.54.0 | MIT | qa (dev) |
| `mime-types` | 2.1.35 | MIT | qa (dev) |
| `mime-types` | 3.0.2 | MIT | qa (dev) |
| `mimic-response` | 1.0.1 | MIT | qa (dev) |
| `mimic-response` | 3.1.0 | MIT | qa (dev) |
| `minimatch` | 9.0.9 | ISC | qa (dev) |
| `minimist` | 1.2.8 | MIT | ledger, qa (dev) |
| `mitt` | 3.0.1 | MIT | ledger, qa (dev) |
| `mkdirp` | 3.0.1 | MIT | qa (dev) |
| `mri` | 1.2.0 | MIT | web (dev) |
| `ms` | 2.1.3 | MIT | qa (dev) |
| `murmurhash` | 2.0.1 | MIT | ledger, qa (dev) |
| `nanoid` | 3.3.20 | MIT | web (dev) |
| `napi-windows-process-start-time` | 0.1.0 | MIT | web (dev) |
| `negotiator` | 1.1.0 | MIT | qa (dev) |
| `neo-async` | 2.6.2 | MIT | ledger, qa (dev) |
| `node-addon-api` | 8.9.2 | MIT | ledger, qa (dev) |
| `node-gyp-build` | 4.8.4 | MIT | qa (dev) |
| `normalize-url` | 6.1.0 | MIT | qa (dev) |
| `object-assign` | 4.1.1 | MIT | qa (dev) |
| `object-hash` | 2.2.0 | MIT | qa (dev) |
| `object-inspect` | 1.14.0 | MIT | qa (dev) |
| `obug` | 3.0.0 | MIT | web (dev) |
| `oidc-token-hash` | 5.2.0 | MIT | qa (dev) |
| `on-exit-leak-free` | 2.1.2 | MIT | gateway, ledger |
| `on-finished` | 2.4.2 | MIT | qa (dev) |
| `once` | 1.4.0 | ISC | qa (dev) |
| `one-time` | 1.0.0 | MIT | qa (dev) |
| `openid-client` | 5.7.1 | MIT | qa (dev) |
| `p-cancelable` | 2.1.1 | MIT | qa (dev) |
| `parseurl` | 1.3.3 | MIT | qa (dev) |
| `path-key` | 3.1.1 | MIT | qa (dev) |
| `path-to-regexp` | 8.4.2 | MIT | qa (dev) |
| `picocolors` | 1.1.1 | ISC | web (dev) |
| `picomatch` | 4.0.7 | MIT | web (dev) |
| `pino` | 10.4.0 | MIT | gateway, ledger |
| `pino-abstract-transport` | 3.0.0 | MIT | gateway, ledger |
| `pino-std-serializers` | 7.1.0 | MIT | gateway, ledger |
| `playwright-core` | 1.58.2 | Apache-2.0 | qa (dev) |
| `pluggy-sdk` | 0.92.0 | MIT | qa (dev) |
| `postcss` | 8.5.35 | MIT | web (dev) |
| `process-warning` | 5.1.1 | MIT | gateway, ledger |
| `proxy-addr` | 2.0.8 | MIT | qa (dev) |
| `pump` | 3.0.4 | MIT | qa (dev) |
| `pvtsutils` | 1.3.6 | MIT | gateway |
| `pvutils` | 1.2.0 | MIT | gateway |
| `qs` | 6.17.2 | BSD-3-Clause | qa (dev) |
| `quick-format-unescaped` | 4.0.4 | MIT | gateway, ledger |
| `quick-lru` | 5.1.1 | MIT | qa (dev) |
| `range-parser` | 1.3.0 | MIT | qa (dev) |
| `raw-body` | 3.0.2 | MIT | qa (dev) |
| `readable-stream` | 3.6.2 | MIT | qa (dev) |
| `readdirp` | 4.1.2 | MIT | web (dev) |
| `real-require` | 1.0.0 | MIT | gateway, ledger |
| `reflect-metadata` | 0.2.2 | Apache-2.0 | gateway |
| `regexp-to-ast` | 0.4.0 | MIT | ledger, qa (dev) |
| `require-from-string` | 2.0.2 | MIT | gateway, ledger |
| `resolve-alpn` | 1.2.1 | MIT | qa (dev) |
| `responselike` | 2.0.1 | MIT | qa (dev) |
| `ret` | 0.5.1 | MIT | gateway, ledger |
| `reusify` | 1.1.0 | MIT | gateway, ledger |
| `rfdc` | 1.4.1 | MIT | gateway, ledger |
| `rolldown` | 1.5.1 | MIT | web (dev) |
| `router` | 2.3.0 | MIT | qa (dev) |
| `sade` | 1.8.1 | MIT | web (dev) |
| `safari-14-idb-fix` | 1.0.6 | Apache-2.0 | ledger, qa (dev) |
| `safe-buffer` | 5.2.1 | MIT | qa (dev) |
| `safe-regex2` | 5.1.2 | MIT | gateway, ledger |
| `safe-stable-stringify` | 2.5.0 | MIT | gateway, ledger, qa (dev) |
| `safer-buffer` | 2.1.2 | MIT | qa (dev) |
| `sax` | 1.8.1 | BlueOak-1.0.0 | ledger, qa (dev) |
| `secure-json-parse` | 4.1.1 | BSD-3-Clause | gateway, ledger |
| `semver` | 7.8.6 | ISC | gateway, ledger, qa (dev) |
| `send` | 1.2.1 | MIT | qa (dev) |
| `serve-static` | 2.2.1 | MIT | qa (dev) |
| `set-cookie-parser` | 4.1.0 | MIT | gateway, ledger |
| `setprototypeof` | 1.2.0 | ISC | qa (dev) |
| `shebang-command` | 2.0.0 | MIT | qa (dev) |
| `shebang-regex` | 3.0.0 | MIT | qa (dev) |
| `side-channel` | 1.1.1 | MIT | qa (dev) |
| `side-channel-list` | 1.0.1 | MIT | qa (dev) |
| `side-channel-map` | 1.0.1 | MIT | qa (dev) |
| `side-channel-weakmap` | 1.0.2 | MIT | qa (dev) |
| `slug` | 8.2.3 | MIT | qa (dev) |
| `sonic-boom` | 4.2.1 | MIT | gateway, ledger |
| `source-map` | 0.6.1 | BSD-3-Clause | ledger, qa (dev) |
| `source-map-js` | 1.3.0 | BSD-3-Clause | web (dev) |
| `split2` | 4.2.0 | ISC | gateway, ledger |
| `stack-trace` | 0.0.10 | MIT | qa (dev) |
| `statuses` | 2.0.2 | MIT | qa (dev) |
| `string_decoder` | 1.4.0 | MIT | qa (dev) |
| `supports-color` | 5.5.0 | MIT | qa (dev) |
| `supports-color` | 7.2.0 | MIT | qa (dev) |
| `svelte` | 5.61.1 | MIT | web |
| `svelte-check` | 4.8.1 | MIT | web (dev) |
| `text-hex` | 1.0.0 | MIT | qa (dev) |
| `thread-stream` | 4.2.1 | MIT | gateway, ledger |
| `tiny-emitter` | 2.1.0 | MIT | ledger, qa (dev) |
| `tinyglobby` | 0.2.17 | MIT | web (dev) |
| `toad-cache` | 3.7.4 | MIT | gateway, ledger |
| `toidentifier` | 1.0.1 | MIT | qa (dev) |
| `triple-beam` | 1.4.1 | MIT | qa (dev) |
| `tslib` | 1.14.1 | 0BSD | gateway |
| `tslib` | 2.9.1 | 0BSD | gateway |
| `tsx` | 4.23.16 | MIT | ledger (dev) |
| `tsyringe` | 4.10.0 | MIT | gateway |
| `type-is` | 2.1.0 | MIT | qa (dev) |
| `typescript` | 5.9.3 | Apache-2.0 | ledger (dev), web (dev) |
| `uglify-js` | 3.19.3 | BSD-2-Clause | ledger, qa (dev) |
| `undici` | 8.14.1 | MIT | qa (dev) |
| `undici-types` | 6.21.0 | MIT | ledger (dev), web (dev) |
| `undici-types` | 8.9.0 | MIT | qa (dev) |
| `unpipe` | 1.0.0 | MIT | qa (dev) |
| `util-deprecate` | 1.0.2 | MIT | qa (dev) |
| `uuid` | 14.0.3 | MIT | ledger, qa (dev) |
| `vary` | 1.1.2 | MIT | qa (dev) |
| `vite` | 8.4.4 | MIT | web (dev) |
| `vitefu` | 1.1.4 | MIT | web (dev) |
| `which` | 2.0.2 | ISC | qa (dev) |
| `winston` | 3.19.0 | MIT | qa (dev) |
| `winston-transport` | 4.9.0 | MIT | qa (dev) |
| `wordwrap` | 1.0.0 | MIT | ledger, qa (dev) |
| `wrappy` | 1.0.2 | ISC | qa (dev) |
| `xml2js` | 0.6.2 | MIT | ledger, qa (dev) |
| `xmlbuilder` | 11.0.1 | MIT | ledger, qa (dev) |
| `yallist` | 4.0.0 | ISC | qa (dev) |
| `yargs-parser` | 20.2.9 | ISC | qa (dev) |
| `zimmerframe` | 1.1.5 | MIT | web |
