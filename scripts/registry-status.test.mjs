import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { metadata, needsUpload } from "./registry-status.mjs";

test("only a 404 is treated as an unpublished version", async () => {
  const response = (status) => async () => new Response("{}", { status });
  assert.equal(await metadata("registry", response(404)), null);
  for (const status of [401, 403, 429, 500]) await assert.rejects(metadata("registry", response(status)), /Registry check failed/);
  assert.deepEqual(await metadata("registry", response(200)), {});
});

test("matching versions skip safely and mismatched or missing hashes stop a rerun", () => {
  const data = Buffer.from("immutable release");
  const hashes = {
    npm: "sha512-" + createHash("sha512").update(data).digest("base64"),
    pypi: createHash("sha256").update(data).digest("hex"),
  };
  for (const [registry, digest] of Object.entries(hashes)) {
    assert.equal(needsUpload("artifact", data, null, registry), true);
    assert.equal(needsUpload("artifact", data, digest, registry), false);
    assert.throws(() => needsUpload("artifact", data, undefined, registry), /checksum/);
    assert.throws(() => needsUpload("artifact", "changed", digest, registry), /checksum/);
  }
});
