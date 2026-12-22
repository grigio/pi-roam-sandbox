#!/usr/bin/env node
// Let the project-local Pi Roam listen on 0.0.0.0 and accept direct HTTP
// requests by the host's LAN address, not only loopback. Also provide browser
// fallbacks for secure-context APIs on plain HTTP LAN origins.
// Usage: patch-lan-bind.mjs <pi-roam-install-root>

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const installArg = process.argv[2];
if (!installArg) {
  console.error("patch-lan-bind: missing Pi Roam install root");
  process.exit(2);
}

const root = resolve(installArg);
const pi = join(root, "node_modules/@earendil-works/pi-roam");
const chord = join(root, "node_modules/@earendil-works/chord");
const plans = new Map();

function replaceOnce(file, oldText, newText, label) {
  let entry = plans.get(file);
  if (!entry) {
    const original = readFileSync(file, "utf8");
    entry = { original, content: original, changed: false };
    plans.set(file, entry);
  }
  if (entry.content.includes(newText)) return;
  const count = entry.content.split(oldText).length - 1;
  if (count !== 1) {
    throw new Error(
      `patch-lan-bind: ${label}: expected one match in ${file}, found ${count} (unsupported Pi Roam version)`,
    );
  }
  entry.content = entry.content.replace(oldText, newText);
  entry.changed = true;
}

const mainFile = join(pi, "dist/main.js");
const serverFile = join(pi, "dist/src/server.js");
const admissionFile = join(chord, "dist/node/http/admission.js");
const webFile = join(chord, "dist/node/surfaces/web.js");

// Browsers only expose crypto.randomUUID, crypto.subtle, and navigator.clipboard
// in secure contexts (HTTPS or localhost). Provide small fallbacks so plain HTTP
// access from another device on the LAN behaves the same as localhost.
const secureContextPolyfill = `/* pi-roam-lan-bind: secure-context polyfill */
(() => {
  const c = globalThis.crypto;
  if (!c) return;
  if (typeof c.randomUUID !== "function" && typeof c.getRandomValues === "function") {
    try {
      Object.defineProperty(c, "randomUUID", {
        configurable: true,
        value() {
          const b = c.getRandomValues(new Uint8Array(16));
          b[6] = (b[6] & 15) | 64;
          b[8] = (b[8] & 63) | 128;
          let s = "";
          for (let i = 0; i < 16; i++) {
            s += (b[i] + 256).toString(16).slice(1);
            if (i === 3 || i === 5 || i === 7 || i === 9) s += "-";
          }
          return s;
        },
      });
    } catch {}
  }
  function sha256(bytes) {
    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const l = bytes.length;
    const total = Math.ceil((l + 9) / 64) * 64;
    const m = new Uint8Array(total);
    m.set(bytes);
    m[l] = 128;
    const view = new DataView(m.buffer);
    view.setUint32(total - 8, Math.floor(l / 536870912));
    view.setUint32(total - 4, (l << 3) >>> 0);
    const w = new Uint32Array(64);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15];
        const y = w[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h[0], b = h[1], cc = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + k[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & cc) ^ (b & cc);
        const t2 = (S0 + maj) >>> 0;
        hh = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = cc;
        cc = b;
        b = a;
        a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0;
      h[1] = (h[1] + b) >>> 0;
      h[2] = (h[2] + cc) >>> 0;
      h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0;
      h[5] = (h[5] + f) >>> 0;
      h[6] = (h[6] + g) >>> 0;
      h[7] = (h[7] + hh) >>> 0;
    }
    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) outView.setUint32(i * 4, h[i]);
    return out.buffer;
  }
  if (!c.subtle || typeof c.subtle.digest !== "function") {
    try {
      Object.defineProperty(c, "subtle", {
        configurable: true,
        value: {
          async digest(algorithm, data) {
            const name = typeof algorithm === "string" ? algorithm : algorithm && algorithm.name;
            if (String(name).toUpperCase() !== "SHA-256") throw new Error("unsupported digest algorithm");
            const bytes = data instanceof ArrayBuffer
              ? new Uint8Array(data)
              : ArrayBuffer.isView(data)
                ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
                : new Uint8Array(data);
            return sha256(bytes);
          },
        },
      });
    } catch {}
  }
  if (globalThis.navigator && !globalThis.navigator.clipboard) {
    try {
      Object.defineProperty(globalThis.navigator, "clipboard", {
        configurable: true,
        value: {
          writeText(text) {
            return new Promise((resolve, reject) => {
              try {
                const area = document.createElement("textarea");
                area.value = String(text);
                area.setAttribute("readonly", "");
                area.style.position = "fixed";
                area.style.opacity = "0";
                document.body.appendChild(area);
                area.select();
                const ok = document.execCommand("copy");
                area.remove();
                if (ok) resolve();
                else reject(new Error("copy failed"));
              } catch (error) {
                reject(error);
              }
            });
          },
          readText() {
            return Promise.reject(new Error("clipboard read unavailable"));
          },
        },
      });
    } catch {}
  }
})();`;

const mainBootstrapOld =
  'function pageBootstrap(hash,set){let styles=Object.fromEntries(set.plugins.flatMap(({name:name2,css})=>css===void 0?[]:[[name2,css]]));return`globalThis.chordPage=';
const mainBootstrapNew =
  'function pageBootstrap(hash,set){let styles=Object.fromEntries(set.plugins.flatMap(({name:name2,css})=>css===void 0?[]:[[name2,css]]));return ' +
  JSON.stringify(secureContextPolyfill) +
  '+`globalThis.chordPage=';
replaceOnce(mainFile, mainBootstrapOld, mainBootstrapNew, "bundled page bootstrap");

const webBootstrapOld =
  '    return `globalThis.chordPage=${page};${watching}globalThis.${REGISTER}=function(p,d,f){chordPage.queued.push([p,d,f])};`;';
const webBootstrapNew =
  '    return ' +
  JSON.stringify(secureContextPolyfill) +
  ' + `globalThis.chordPage=${page};${watching}globalThis.${REGISTER}=function(p,d,f){chordPage.queued.push([p,d,f])};`;';
replaceOnce(webFile, webBootstrapOld, webBootstrapNew, "page bootstrap");

replaceOnce(
  mainFile,
  'let listen2={host:"127.0.0.1",port:options.port}',
  'let listen2={host:"0.0.0.0",port:options.port}',
  "main server listen host",
);

const oldAdmitMain =
  'function admit3(request2,connection,hosts,relays){let host3=request2.header("host")?.toLowerCase();if(host3===void 0||host3===""||host3.includes(","))return REFUSED;let{localAddress,localPort}=connection;return isLoopbackName(host3,localPort)?localAddress===void 0||!isLoopbackAddress(localAddress)?REFUSED:request2.forwarded()?relayed(request2,relays):{kind:"admitted",provenance:LOCAL2,origin:`http://${host3}`,framer:void 0,allowed:void 0,relay:void 0}:hosts.has(host3)?{kind:"admitted",provenance:{kind:"remote",host:host3},origin:`https://${host3}`,framer:void 0,allowed:host3,relay:void 0}:REFUSED}';
const newAdmitMain = [
  'function directHTTP(host3,localPort){if(localPort===undefined)return false;try{let url2=new URL(`http://${host3}`);return url2.host===host3&&(url2.port===""?localPort===80:Number(url2.port)===localPort)}catch{return false}}',
  'function admit3(request2,connection,hosts,relays){',
  'let host3=request2.header("host")?.toLowerCase();',
  'if(host3===undefined||host3===""||host3.includes(","))return REFUSED;',
  'let{localAddress,localPort}=connection;',
  'if(isLoopbackName(host3,localPort))',
  'return localAddress===undefined||!isLoopbackAddress(localAddress)?REFUSED:request2.forwarded()?relayed(request2,relays):{kind:"admitted",provenance:LOCAL2,origin:`http://${host3}`,framer:undefined,allowed:undefined,relay:undefined};',
  'if(!request2.forwarded()&&localAddress!==undefined&&!isLoopbackAddress(localAddress)&&directHTTP(host3,localPort))',
  'return {kind:"admitted",provenance:LOCAL2,origin:`http://${host3}`,framer:undefined,allowed:undefined,relay:undefined};',
  'return hosts.has(host3)?{kind:"admitted",provenance:{kind:"remote",host:host3},origin:`https://${host3}`,framer:undefined,allowed:host3,relay:undefined}:REFUSED',
  '}',
].join("\n");
replaceOnce(mainFile, oldAdmitMain, newAdmitMain, "bundled HTTP admission");

replaceOnce(
  serverFile,
  'const listen = { host: "127.0.0.1", port: options.port };',
  'const listen = { host: "0.0.0.0", port: options.port };',
  "server listen host",
);

const directHTTPHelper = [
  "/** Whether `host` names this server with its listening port, for direct HTTP. */",
  "function directHTTP(host, port) {",
  "    if (port === undefined)",
  "        return false;",
  "    try {",
  "        const url = new URL(`http://${host}`);",
  "        return url.host === host && (url.port === \"\" ? port === 80 : Number(url.port) === port);",
  "    }",
  "    catch {",
  "        return false;",
  "    }",
  "}",
  "",
  "export function admit(request, connection, hosts, relays) {",
].join("\n");
replaceOnce(
  admissionFile,
  "export function admit(request, connection, hosts, relays) {",
  directHTTPHelper,
  "HTTP admission helper",
);

const directAdmit = [
  '    if (!request.forwarded() && localAddress !== undefined && !isLoopbackAddress(localAddress) && directHTTP(host, localPort))',
  '        return {',
  '            kind: "admitted",',
  '            provenance: LOCAL,',
  '            origin: `http://${host}`,',
  '            framer: undefined,',
  '            allowed: undefined,',
  '            relay: undefined,',
  '        };',
  '    if (!hosts.has(host))',
  '        return REFUSED;',
].join("\n");
replaceOnce(
  admissionFile,
  '    if (!hosts.has(host))\n        return REFUSED;',
  directAdmit,
  "HTTP admission direct LAN branch",
);

let changed = false;
for (const [file, entry] of plans) {
  if (!entry.changed || entry.content === entry.original) continue;
  writeFileSync(file, entry.content);
  changed = true;
}
if (!changed) process.exit(0);
