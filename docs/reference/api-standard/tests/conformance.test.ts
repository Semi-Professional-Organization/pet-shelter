import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lint, parseExemptions } from "../conformance";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "conformance-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** A POST with no Idempotency-Key handling, which breaks C9 and nothing else. */
function postRoute(name: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "route.ts"), "export async function POST() {}\n");
  return relative(process.cwd(), join(dir, "route.ts")).replace(/\\/g, "/");
}

const exemption = (route: string, rule = "C9") => ({ route, rule, reason: "replay-safe already" });

describe("lint", () => {
  it("reports a finding that nothing exempts", () => {
    postRoute("things");

    const result = lint([root], []);

    expect(result.scanned).toEqual([{ target: root, count: 1 }]);
    expect(result.findings.map((f) => f.rule)).toEqual(["C9"]);
    expect(result.exempted).toEqual([]);
  });

  it("moves an exempted finding out of the findings, keeping the reason", () => {
    const route = postRoute("things");

    const result = lint([root], [exemption(route)]);

    expect(result.findings).toEqual([]);
    expect(result.exempted).toMatchObject([{ rule: "C9", reason: "replay-safe already" }]);
    expect(result.stale).toEqual([]);
  });

  it("exempts only the named route and rule", () => {
    const route = postRoute("things");
    postRoute("others");

    const result = lint([root], [exemption(route)]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].file).toContain("others");
  });

  it("returns an exemption that matches no finding as stale", () => {
    const route = postRoute("things");
    const unused = exemption(route, "C5");

    const result = lint([root], [unused]);

    expect(result.stale).toEqual([unused]);
    expect(result.findings.map((f) => f.rule)).toEqual(["C9"]);
  });

  it("finds nothing to report in the kit's own route handlers", () => {
    const result = lint(["docs/reference/api-standard/app"], []);

    expect(result.scanned[0].count).toBeGreaterThan(0);
    expect(result.findings).toEqual([]);
  });
});

/** The rules one route file breaks, warnings included. */
function rulesFor(source: string): string[] {
  const dir = join(root, "probe");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "route.ts"), source);
  return lint([root], []).findings.map((f) => f.rule);
}

// PUT breaks no rule by itself outside a dynamic segment, so only the shape under test shows.
const put = (body: string) => `export async function PUT(request: Request) { ${body} }\n`;

describe("C5, ad-hoc error bodies", () => {
  it.each([
    ["is the first key", 'return Response.json({ error: "x" });'],
    ["follows another key", 'return Response.json({ success: false, error: "x" }, { status: 400 });'],
    ["is a variable", "const error = String(request.url); return Response.json({ ok: false, error });"],
    ["is quoted", "return Response.json({ 'error': String(request.url) });"],
    ["has a checked type", 'return Response.json({ error: "x" } satisfies Body);'],
    ["has a cast", 'return Response.json(({ error: "x" }) as Body);'],
  ])("reports a body whose error %s", (_label, body) => {
    expect(rulesFor(put(body))).toEqual(["C5"]);
  });

  it.each([
    ["a body with no error", "return Response.json({ success: true });"],
    ["an error nested in the data", 'return Response.json({ data: { error: "x" } });'],
    ["an object that is not a response", 'console.log({ error: "x" }); return Response.json({});'],
    ["a comment", '/* Response.json({ error: "x" }) */ return Response.json({});'],
  ])("says nothing about %s", (_label, body) => {
    expect(rulesFor(put(body))).toEqual([]);
  });
});

describe("exported handlers", () => {
  it.each([
    ["a function", "export async function POST() {}"],
    ["a const", "export const POST = async () => new Response();"],
    ["a const wrapped in a call", "export const POST = guard(async () => new Response());"],
    ["a destructured const", "export const { POST } = handlers;"],
    ["an alias", "async function handler() {}\nexport { handler as POST };"],
    ["a re-export", 'export { POST } from "./handler";'],
  ])("finds one declared as %s", (_label, source) => {
    expect(rulesFor(source)).toEqual(["C9"]);
  });

  it.each([
    ["is not exported", "async function POST() {}"],
    ["is exported under another name", "async function POST() {}\nexport { POST as handler };"],
    ["is a type", "type POST = string;\nexport type { POST };"],
  ])("ignores a POST that %s", (_label, source) => {
    expect(rulesFor(source)).toEqual([]);
  });
});

describe("C6, query parameters with no schema", () => {
  const url = "new URL(request.url).searchParams";

  it.each([
    ["get", put(`return Response.json(${url}.get("a"));`)],
    ["getAll", put(`return Response.json(${url}.getAll("a"));`)],
    ["has", put(`return Response.json(${url}.has("a"));`)],
    ["another name", put(`const { searchParams: q } = new URL(request.url); return Response.json(q.get("a"));`)],
    [
      "a handler beside one that validates",
      put(`return Response.json(${url}.get("a"));`) +
        `export async function OPTIONS(request: Request) { Schema.safeParse(Object.fromEntries(${url})); }\n`,
    ],
    ["a query marked as present", put('return Response.json(URL.parse(request.url)?.searchParams!.get("a"));')],
    ["URL.parse", put('return Response.json(URL.parse(request.url)?.searchParams.get("a"));')],
    [
      "a class",
      `class Query { static read(request: Request) { return ${url}.get("a"); } }\n` +
        put("return Response.json(Query.read(request));"),
    ],
    ["JSON.parse", put(`return Response.json(JSON.parse(String(${url}.get("filter"))));`)],
    [
      "a helper",
      `const read = (request: Request) => ${url}.get("a");\n` + put("return Response.json(read(request));"),
    ],
  ])("reports a read through %s", (_label, source) => {
    expect(rulesFor(source)).toEqual(["C6"]);
  });

  it.each([
    ["parsed in place", put(`return Response.json(Schema.safeParse(Object.fromEntries(${url})));`)],
    [
      "parsed after an assignment",
      put(`const { searchParams } = new URL(request.url); const input = [...searchParams.keys()]; return Response.json(Schema.safeParse(input));`),
    ],
    [
      "parsed by a helper",
      "const parse = (query: URLSearchParams) => Schema.safeParse(Object.fromEntries(query));\n" +
        put(`return Response.json(parse(${url}));`),
    ],
    ["parsed by parse", put(`return Response.json(Schema.parse(Object.fromEntries(${url})));`)],
    [
      "parsed by safeParseAsync",
      put(`return Response.json(await Schema.safeParseAsync(Object.fromEntries(${url})));`),
    ],
    [
      "parsed under another name",
      put("const { searchParams: q } = new URL(request.url); return Response.json(Schema.safeParse(Object.fromEntries(q)));"),
    ],
    [
      "copied in a loop, then parsed",
      put(`const input: Record<string, string> = {}; for (const [k, v] of ${url}) input[k] = v; return Response.json(Schema.safeParse(input));`),
    ],
    [
      "parsed together with the body",
      put(`const id = ${url}.get("id"); const body = await request.json(); return Response.json(Schema.safeParse({ ...body, id }));`),
    ],
    [
      "replaced by the body when empty, then parsed",
      put(`let input: unknown = Object.fromEntries(${url}); if (!input) input = await request.json(); return Response.json(Schema.safeParse(input));`),
    ],
    [
      "stored on the body, then parsed",
      put(`const body = await request.json(); body.id = ${url}.get("id"); return Response.json(Schema.safeParse(body));`),
    ],
    [
      "parsed value by value with the body",
      put(`const body = await request.json(); return Response.json(${url}.getAll("id").map((id) => Item.parse({ ...body, id })));`),
    ],
    ["parsed by a schema's method passed on", put(`return Response.json(${url}.getAll("id").map(Id.parse));`)],
    ["parsed by a bare safeParse", put(`return Response.json(safeParse(Schema, ${url}.get("a")));`)],
    ["parsed by a bare parse", put(`return Response.json(parse(Schema, ${url}.get("a")));`)],
    [
      "parsed by the kit's helper under a namespace",
      put(`const page = kit.parseCollectionQuery(Schema, request.url); return Response.json(${url}.has("cursor") ? page : null);`),
    ],
    [
      "read by an exported helper, then parsed",
      `export const read = (request: Request) => ${url}.get("a");\n` +
        put("return Response.json(Schema.parse(read(request)));"),
    ],
    ["passed whole to a function", put(`return Response.json(validate(${url}));`)],
    ["copied whole, then passed on", put(`const input = Object.fromEntries(${url}); return Response.json(validate(input));`)],
    ["copied from its entries", put(`return Response.json(schema.check({ ...Object.fromEntries(${url}.entries()) }));`)],
    ["refused when there is any", put(`return new Response(null, { status: ${url}.size > 0 ? 400 : 204 });`)],
    [
      "checked, then read under a key named like the query",
      put(`const params = ${url}; const { params: checked } = check(params); return Response.json(checked.get("a"));`),
    ],
    [
      "built for another site",
      put('const searchParams = new URLSearchParams(); searchParams.set("a", "b"); return fetch("https://x/?" + searchParams.toString());'),
    ],
    [
      "read by a helper that only shares the name of a method and a type's key",
      `const list = (request: Request) => ${url}.get("a");\n` +
        put("const body: { list: string } = { list() {} }; return Response.json(repo.list(body));"),
    ],
    ["only written", put(`const to = new URL(request.url); to.searchParams.set("a", "b"); return Response.redirect(to);`)],
  ])("says nothing about a query %s", (_label, source) => {
    expect(rulesFor(source)).toEqual([]);
  });
});

describe("parseExemptions", () => {
  const valid = exemption("src/app/api/upload/route.ts");

  it("accepts a well-formed list", () => {
    expect(parseExemptions(JSON.stringify([valid]))).toEqual([valid]);
  });

  it.each([
    ["is not a list", {}, /array/],
    ["has no reason", [{ route: valid.route, rule: "C9" }], /reason/],
    ["has a blank reason", [{ ...valid, reason: "  " }], /reason/],
    ["has no route", [{ rule: "C9", reason: "x" }], /route/],
    ["names a rule the linter does not have", [{ ...valid, rule: "C99" }], /C99/],
    ["repeats a route and rule", [valid, valid], /twice/],
  ])("rejects a file that %s", (_label, content, message) => {
    expect(() => parseExemptions(JSON.stringify(content))).toThrow(message);
  });
});

// Run as CI runs it. A script that never reached `main` would exit 0 having checked nothing.
// Each test starts node, tsx and TypeScript, which passes 5 seconds on a busy machine.
describe("the command line", { timeout: 20_000 }, () => {
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", "docs/reference/api-standard/conformance.ts", ...args],
      { encoding: "utf8" }
    );

  const exemptionFile = (content: unknown): string => {
    const file = join(root, "exemptions.json");
    writeFileSync(file, JSON.stringify(content));
    return file;
  };

  it("exits 1 on an error finding", () => {
    postRoute("things");

    const result = run(root);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("ERROR  C9");
  });

  it("still runs when the script is reached through a linked directory", () => {
    postRoute("things");
    const linked = join(root, "linked");
    // The kit itself, not a copy: a copy outside the repository cannot find `typescript`.
    // A junction needs no extra rights on Windows; elsewhere the type is ignored.
    symlinkSync(resolve("docs/reference/api-standard"), linked, "junction");

    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", join(linked, "conformance.ts"), join(root, "things")],
      { encoding: "utf8" }
    );
    unlinkSync(linked);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("ERROR  C9");
  });

  it("exits 0 when the finding is exempted, and prints the reason", () => {
    const route = postRoute("things");

    const result = run("--exemptions", exemptionFile([exemption(route)]), root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("replay-safe already");
  });

  it("exits 1 on a stale exemption", () => {
    const file = exemptionFile([exemption("src/app/api/gone/route.ts")]);

    const result = run("--exemptions", file, "docs/reference/api-standard/app");

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("STALE");
  });

  it("exits 2 on an exemption with no reason", () => {
    const file = exemptionFile([{ route: "a/route.ts", rule: "C9" }]);

    const result = run("--exemptions", file, root);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("reason");
  });
});
