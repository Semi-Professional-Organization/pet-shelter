import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { writeFile, unlink } from "fs/promises";
import { ROLES } from "@/lib/security/permissions";
import { getAuditLogs } from "@/lib/domain/auditLog";
import { DELETE, POST } from "@/app/api/upload/route";
import { findMemberRow, identityForRole, signInAs } from "../setup/authSession";

/**
 * What `/api/upload` refuses, with the real session check (#147).
 *
 * `upload.test.ts` and `uploadContentEditorPdf.test.ts` double `verifyAdminSession`, so they
 * cannot see the route's own refusals. The files here are valid PDFs on purpose: an image from a
 * caller without pet media is also refused by the PDF-only rule further down, which hid a missing
 * first check from the one test that posted without a session.
 */
vi.mock("fs/promises", () => ({
  writeFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
  unlink: vi.fn().mockResolvedValue(undefined),
}));

// The member re-read the session check makes, answered with the row of whoever signed in.
const memberLookup = vi.hoisted(() => ({
  findUnique: vi.fn((args?: { where?: { id?: string } }) => findMemberRow(args)),
}));

vi.mock("@/lib/server/prisma", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/prisma")>();
  const prisma = new Proxy(actual.prisma, {
    get: (target, key) => (key === "user" ? memberLookup : Reflect.get(target, key)),
  });
  return { ...actual, prisma, default: prisma };
});

const URL = "http://localhost:3000/api/upload";
const PDF = [0x25, 0x50, 0x44, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47];

function post(name: string, type: string, firstBytes: number[], size = 1024): NextRequest {
  const bytes = new Uint8Array(size);
  bytes.set(firstBytes, 0);
  const body = new FormData();
  body.append("file", new File([bytes], name, { type }));
  return new NextRequest(URL, { method: "POST", body });
}

const fileAudits = () => getAuditLogs(500).filter((entry) => entry.entity === "File");

beforeEach(() => {
  vi.mocked(writeFile).mockClear();
  vi.mocked(unlink).mockClear();
});

describe("POST /api/upload without the permission", () => {
  it("refuses a report PDF from nobody signed in, and stores nothing", async () => {
    const response = await POST(post("audit.pdf", "application/pdf", PDF));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "forbidden" });
    expect(writeFile).not.toHaveBeenCalled();
    expect(fileAudits()).toEqual([]);
  });

  it("refuses a report PDF from a signed-in volunteer, and stores nothing", async () => {
    await signInAs(ROLES.VOLUNTEER);

    const response = await POST(post("audit.pdf", "application/pdf", PDF));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "forbidden" });
    expect(writeFile).not.toHaveBeenCalled();
    expect(fileAudits()).toEqual([]);
  });

  it("stores the same PDF for an administrator", async () => {
    // The positive control: a route that refused everyone would pass the two cases above.
    await signInAs(identityForRole(ROLES.ADMIN));

    const response = await POST(post("audit.pdf", "application/pdf", PDF));

    expect(response.status).toBe(200);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(fileAudits().map((entry) => entry.action)).toEqual(["FILE_UPLOADED"]);
  });
});

describe("DELETE /api/upload without the permission", () => {
  it("refuses nobody signed in, and deletes nothing", async () => {
    const response = await DELETE(new NextRequest(`${URL}?filename=pet.jpg`, { method: "DELETE" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "forbidden" });
    expect(unlink).not.toHaveBeenCalled();
    expect(fileAudits()).toEqual([]);
  });

  it("refuses a signed-in volunteer, and deletes nothing", async () => {
    await signInAs(ROLES.VOLUNTEER);

    const response = await DELETE(new NextRequest(`${URL}?filename=pet.jpg`, { method: "DELETE" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "forbidden" });
    expect(unlink).not.toHaveBeenCalled();
    expect(fileAudits()).toEqual([]);
  });

  it("deletes the file for an administrator", async () => {
    await signInAs(identityForRole(ROLES.ADMIN));

    const response = await DELETE(new NextRequest(`${URL}?filename=pet.jpg`, { method: "DELETE" }));

    expect(response.status).toBe(200);
    expect(unlink).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/upload with bytes that are not the type the file claims", () => {
  beforeEach(async () => {
    await signInAs(identityForRole(ROLES.ADMIN));
  });

  it.each([
    ["a page of HTML sent as a PNG", "cat.png", "image/png", [0x3c, 0x68, 0x74, 0x6d]],
    ["a PNG sent as a PDF", "audit.pdf", "application/pdf", PNG],
    ["a PDF sent as a JPEG", "cat.jpg", "image/jpeg", PDF],
    ["zero bytes sent as a GIF", "cat.gif", "image/gif", []],
    ["an empty file sent as a GIF", "cat.gif", "image/gif", [], 0],
  ])("refuses %s, and stores nothing", async (_what, name, type, firstBytes, size?: number) => {
    const response = await POST(post(name, type, firstBytes, size));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "signature_mismatch" });
    expect(writeFile).not.toHaveBeenCalled();
    expect(fileAudits()).toEqual([]);
  });

  it("stores a PNG whose bytes are a PNG", async () => {
    // The positive control for the cases above.
    const response = await POST(post("cat.png", "image/png", PNG));

    expect(response.status).toBe(200);
    expect(writeFile).toHaveBeenCalledTimes(1);
  });
});
