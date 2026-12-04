import fs from "node:fs";
import path from "node:path";
// The native TypeScript CLI has no AST API; keep the audit parser independent.
import ts from "typescript-ast";

export type Endpoint = { method: string; path: string; access: "Public" | "Authenticated" | "Admin"; guard: string; source: string };
export function routeInventory(): Endpoint[] {
  const endpoints: Endpoint[] = [];
  const source = fs.readFileSync("httpApp.ts", "utf8");
  const imports = new Map([...source.matchAll(/import (\w+) from "\.\/(routes\/[^"]+)\.js"/g)].map((m) => [m[1], m[2] + ".ts"]));
  const tree = ts.createSourceFile("httpApp.ts", source, ts.ScriptTarget.Latest, true);
  function readRouter(file: string, prefix: string, inherited: string) {
    const code = fs.readFileSync(file, "utf8");
    const ast = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
    const routerGuard = /router.use\(checkAuth\)/.test(code) ? " checkAuth" : "";
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(ast) === "router") {
        const method = node.expression.name.text;
        const [url, ...handlers] = node.arguments;
        if (url && ts.isStringLiteral(url)) {
          if (method === "use" && url.text === "/uploads") readRouter("routes/uploads.route.ts", prefix + url.text, inherited);
          if (["get", "post", "patch", "put", "delete", "head", "options"].includes(method)) {
            const guard = inherited + routerGuard + " " + handlers.map((arg) => arg.getText(ast)).join(", ");
            const fullPath = (prefix + (url.text === "/" ? "" : url.text)) || "/";
            endpoints.push({ method: method.toUpperCase(), path: fullPath,
              access: /adminVerify/.test(guard) ? "Admin" : /\bcheckAuth\b/.test(guard) ? "Authenticated" : "Public", guard, source: file });
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(tree) === "app") {
      const [url, ...handlers] = node.arguments;
      if (url && ts.isStringLiteral(url)) {
        const router = handlers.map((arg) => arg.getText(tree)).find((name) => imports.has(name));
        if (router) readRouter(imports.get(router)!, url.text, handlers.filter((arg) => arg.getText(tree) !== router).map((arg) => arg.getText(tree)).join(", "));
        else if (node.expression.name.text === "get") endpoints.push({ method: "GET", path: url.text, access: "Authenticated", guard: "checkAuth", source: "httpApp.ts" });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return endpoints.sort((a,b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

export function frontendInventory(dir = "../client/app"): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? frontendInventory(path.join(dir, entry.name)) : /^(page|layout|route)\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name).replaceAll("\\", "/")] : []);
}
