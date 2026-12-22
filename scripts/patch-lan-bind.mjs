#!/usr/bin/env node
// Let the project-local Pi Roam listen on 0.0.0.0 and accept direct HTTP
// requests by the host's LAN address, not only loopback.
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
