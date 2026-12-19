import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const Module = require("node:module");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(rootDir, "src");
const nodeModulesSeg = `${path.sep}node_modules${path.sep}`;

function resolveWithExtension(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
  ];
  return candidates.find((candidate) => existsSync(candidate) && !statSync(candidate).isDirectory());
}

function isProjectSourceFile(filePath) {
  return (
    typeof filePath === "string" &&
    filePath.startsWith(rootDir + path.sep) &&
    !filePath.includes(nodeModulesSeg)
  );
}

function transpileCjs(filePath) {
  const source = readFileSync(filePath, "utf8");
  return ts.transpileModule(source, {
    fileName: filePath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
}

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (typeof request === "string" && request.startsWith("file://")) {
    return origResolveFilename.call(this, fileURLToPath(request), parent, isMain, options);
  }
  if (request.startsWith("@/")) {
    const target = resolveWithExtension(path.join(srcDir, request.slice(2)));
    if (target && target.startsWith(srcDir + path.sep)) {
      return origResolveFilename.call(this, target, parent, isMain, options);
    }
  }
  if ((request.startsWith("./") || request.startsWith("../")) && isProjectSourceFile(parent?.filename)) {
    const target = resolveWithExtension(path.resolve(path.dirname(parent.filename), request));
    if (target) return origResolveFilename.call(this, target, parent, isMain, options);
  }
  return origResolveFilename.call(this, request, parent, isMain, options);
};

for (const ext of [".ts", ".tsx"]) {
  Module._extensions[ext] = function (mod, filename) {
    mod._compile(transpileCjs(filename), filename);
  };
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith("@/")) {
      const target = resolveWithExtension(path.join(srcDir, specifier.slice(2)));
      if (target && target.startsWith(srcDir + path.sep)) {
        return nextResolve(pathToFileURL(target).href, context);
      }
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file://")
    ) {
      const parentFile = fileURLToPath(context.parentURL);
      if (isProjectSourceFile(parentFile)) {
        const target = resolveWithExtension(path.resolve(path.dirname(parentFile), specifier));
        if (target) return nextResolve(pathToFileURL(target).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file://") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
      const code = transpileCjs(fileURLToPath(url));
      const inject = 'require = require("node:module").createRequire(__filename);\n';
      const source = code.startsWith('"use strict";')
        ? '"use strict";\n' + inject + code.slice('"use strict";'.length)
        : inject + code;
      return { format: "commonjs", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
