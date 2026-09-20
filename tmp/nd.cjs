var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// plugins/note-dates.ts
var note_dates_exports = {};
__export(note_dates_exports, {
  buildDateMap: () => buildDateMap,
  noteDatesPlugin: () => noteDatesPlugin
});
module.exports = __toCommonJS(note_dates_exports);
var import_node_child_process = require("node:child_process");
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);

// src/utils/assetMap.ts
function parseOrderPrefix(segment) {
  const match = /^(\d+)[-_. ]+(.+)$/.exec(segment);
  if (!match) return { order: Number.MAX_SAFE_INTEGER, name: segment };
  return { order: Number(match[1]), name: match[2] };
}

// src/utils/noteMeta.ts
var NOTE_SOURCE_EXTENSIONS = [".txt", ".md"];

// plugins/note-dates.ts
var CONTENT_DIRS = ["src/notes", "src/projects"];
var CACHE_FILE = "src/generated/noteDates.json";
function git(root, args) {
  try {
    return (0, import_node_child_process.execFileSync)("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"]
    });
  } catch {
    return null;
  }
}
function listContentFiles(root) {
  const found = [];
  const walk = (relDir) => {
    const abs = import_node_path.default.join(root, relDir);
    if (!import_node_fs.default.existsSync(abs)) return;
    for (const entry of import_node_fs.default.readdirSync(abs, { withFileTypes: true })) {
      if (entry.name.startsWith("_")) continue;
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (NOTE_SOURCE_EXTENSIONS.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
        found.push(rel);
      }
    }
  };
  for (const dir of CONTENT_DIRS) walk(dir);
  return found;
}
function normalizeKey(repoPath) {
  const slash = repoPath.lastIndexOf("/");
  const dir = slash === -1 ? "" : repoPath.slice(0, slash);
  const base = slash === -1 ? repoPath : repoPath.slice(slash + 1);
  return `${dir}/${parseOrderPrefix(base).name}`;
}
function collectFromGit(root) {
  const out = git(root, [
    "-c",
    "core.quotePath=false",
    "log",
    "--no-merges",
    "-M",
    "--name-status",
    "--format=%x00%ct"
  ]);
  if (!out) return {};
  const created = {};
  const updated = {};
  const alias = /* @__PURE__ */ new Map();
  const touch = (p, ts) => {
    created[p] = ts;
    if (updated[p] === void 0) updated[p] = ts;
  };
  for (const chunk of out.split("\0")) {
    if (!chunk.trim()) continue;
    const newline = chunk.indexOf("\n");
    const timestamp = Number(newline === -1 ? chunk : chunk.slice(0, newline));
    if (!Number.isFinite(timestamp)) continue;
    if (newline === -1) continue;
    for (const line of chunk.slice(newline + 1).split("\n")) {
      if (!line.trim()) continue;
      const parts = line.split("	");
      const status = parts[0];
      if (status.startsWith("R") && parts.length >= 3) {
        const [, from, to] = parts;
        const canonical = alias.get(to) ?? to;
        alias.set(from, canonical);
        touch(canonical, timestamp);
      } else if (status.startsWith("C") && parts.length >= 3) {
        const to = parts[2];
        touch(alias.get(to) ?? to, timestamp);
      } else if (parts.length >= 2) {
        const filePath = parts[1];
        touch(alias.get(filePath) ?? filePath, timestamp);
      }
    }
  }
  const result = {};
  for (const filePath of Object.keys(created)) {
    result[filePath] = { c: created[filePath], u: updated[filePath] ?? created[filePath] };
  }
  return result;
}
function readCache(root) {
  try {
    const raw = import_node_fs.default.readFileSync(import_node_path.default.join(root, CACHE_FILE), "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}
function mtimeSeconds(root, relPath) {
  try {
    return Math.floor(import_node_fs.default.statSync(import_node_path.default.join(root, relPath)).mtimeMs / 1e3);
  } catch {
    return void 0;
  }
}
function serialize(map) {
  const sorted = {};
  for (const key of Object.keys(map).sort()) sorted[key] = map[key];
  return `${JSON.stringify(sorted, null, 2)}
`;
}
function buildDateMap(root) {
  const cache = readCache(root);
  const fromGit = collectFromGit(root);
  const files = listContentFiles(root);
  const byNormalized = /* @__PURE__ */ new Map();
  for (const [filePath, entry] of Object.entries(fromGit)) {
    if (!CONTENT_DIRS.some((dir) => filePath.startsWith(`${dir}/`))) continue;
    byNormalized.set(normalizeKey(filePath), entry);
  }
  const merged = {};
  for (const file of files) {
    const gitEntry = fromGit[file] ?? byNormalized.get(normalizeKey(file));
    const cached = cache[file];
    const mtime = mtimeSeconds(root, file);
    const createdCandidates = [cached?.c, gitEntry?.c, mtime].filter(
      (value) => typeof value === "number" && Number.isFinite(value)
    );
    const updatedCandidates = [cached?.u, gitEntry?.u].filter(
      (value) => typeof value === "number" && Number.isFinite(value)
    );
    if (createdCandidates.length === 0) continue;
    const c = Math.min(...createdCandidates);
    const u = updatedCandidates.length > 0 ? Math.max(...updatedCandidates) : mtime ?? c;
    merged[file] = { c, u: Math.max(u, c) };
  }
  return merged;
}
function noteDatesPlugin() {
  let root = process.cwd();
  const regenerate = () => {
    const merged = serialize(buildDateMap(root));
    const target = import_node_path.default.join(root, CACHE_FILE);
    let existing = null;
    try {
      existing = import_node_fs.default.readFileSync(target, "utf8");
    } catch {
      existing = null;
    }
    if (existing === merged) return;
    import_node_fs.default.mkdirSync(import_node_path.default.dirname(target), { recursive: true });
    import_node_fs.default.writeFileSync(target, merged, "utf8");
  };
  return {
    name: "note-dates",
    configResolved(config) {
      root = config.root;
    },
    // buildStart runs before Rollup resolves the module graph, so the client's
    // import of the cache file always sees the fresh data.
    buildStart() {
      regenerate();
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  buildDateMap,
  noteDatesPlugin
});
