// esbuild injects this binding for free fetch references, including zip.js's
// optional WASM loader. PastChats only uses the browser's local deflate codec.
export function fetch() {
  throw new Error("Network access is disabled in the archive importer.");
}
