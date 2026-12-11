import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import ts from "typescript";

const keyPattern = /^[a-z][a-z\d-]{0,63}$/;
const digest = (text) => createHash("sha256").update(text).digest("hex");

function jsxEntries(file, source) {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX,
  );
  const entries = [];
  function visit(node) {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      /^[a-z][a-z\d-]*$/.test(node.tagName.getText(tree))
    ) {
      const keyAttributes = node.attributes.properties.filter(
        (attr) =>
          ts.isJsxAttribute(attr) &&
          attr.name.getText(tree) === "data-lumorca-key",
      );
      const initializer = keyAttributes[0]?.initializer;
      if (
        keyAttributes.length === 1 &&
        initializer &&
        ts.isStringLiteral(initializer) &&
        !node.attributes.properties.some(
          (attr) =>
            ts.isJsxSpreadAttribute(attr) ||
            attr.name.getText(tree) === "data-lumorca-source",
        ) &&
        keyPattern.test(initializer.text)
      ) {
        entries.push({
          key: initializer.text,
          line:
            tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
          insert: node.attributes.end,
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return entries;
}

function staticEntries(source) {
  // The experiment accepts only the explicit single-line fixture form.
  // General HTML needs a source-location-aware parser.
  const lines = source
    .replace(
      /<!--[\s\S]*?-->|<(script|style|textarea|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      (ignored) => ignored.replace(/[^\r\n]/g, " "),
    )
    .split(/\r?\n/);
  return lines.flatMap((line, number) => {
    const match = line.match(
      /^\s*<[a-z][a-z\d-]* data-lumorca-key="([a-z][a-z\d-]{0,63})">/,
    );
    return match ? [{ key: match[1], line: number + 1 }] : [];
  });
}

export async function provenanceFor(workspace) {
  const root = await realpath(workspace);
  const records = new Map();
  async function local(file) {
    const real = await realpath(file).catch(() => undefined);
    if (!real) return;
    const path = relative(root, real);
    if (!path || isAbsolute(path) || path.split(sep).includes("..")) return;
    return { real, path: path.split(sep).join("/") };
  }

  async function index(file, incoming, kind) {
    const location = await local(file);
    if (!location) return [];
    for (const [id, value] of records)
      if (value.file === location.path) records.delete(id);
    const source = await readFile(location.real, "utf8");
    // Resolve against disk bytes, not a transformed module or an arbitrary caller-provided reference.
    if (incoming !== undefined && source !== incoming) return [];
    const entries =
      kind === "html"
        ? staticEntries(source)
        : jsxEntries(location.path, source);
    return entries.flatMap((entry) => {
      if (
        entries.filter((candidate) => candidate.key === entry.key).length !== 1
      )
        return [];
      const id = digest(JSON.stringify([location.path, entry.key])).slice(
        0,
        24,
      );
      records.set(id, {
        file: location.path,
        line: entry.line,
        hash: digest(source),
        real: location.real,
      });
      return [{ ...entry, id }];
    });
  }

  return {
    indexStatic: (file) => index(file, undefined, "html"),
    async resolve(id, instances = 1) {
      const value = records.get(id);
      if (!value) return { status: "unavailable" };
      const current = await local(value.real);
      if (
        !current ||
        current.path !== value.file ||
        (await readFile(current.real, "utf8")
          .then(digest)
          .catch(() => undefined)) !== value.hash
      )
        return {
          status: "uncertain",
          reason: "source changed or is inaccessible",
        };
      if (instances !== 1)
        return {
          status: "uncertain",
          reason: "rendered instances share a declaration",
        };
      return { status: "verified", file: value.file, line: value.line };
    },
    plugin: {
      name: "lumorca-provenance-prototype",
      apply: "serve",
      enforce: "pre",
      async transform(source, id) {
        if (!/\.[jt]sx$/.test(id)) return;
        const entries = await index(id, source, "jsx");
        if (!entries.length) return;
        let code = source;
        for (const entry of entries.sort((a, b) => b.insert - a.insert)) {
          code =
            code.slice(0, entry.insert) +
            ` data-lumorca-source="${entry.id}"` +
            code.slice(entry.insert);
        }
        return { code, map: null };
      },
    },
  };
}
