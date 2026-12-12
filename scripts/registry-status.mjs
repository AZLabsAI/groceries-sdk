import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, readdirSync, unlinkSync } from "node:fs";
import { pathToFileURL } from "node:url";

export async function metadata(url, request = fetch) {
  const response = await request(url, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Registry check failed (${response.status}) at ${url}`);
  return response.json();
}

export function needsUpload(file, data, digest, registry) {
  if (digest === null) return true;
  const checksum = registry === "npm"
    ? "sha512-" + createHash("sha512").update(data).digest("base64")
    : createHash("sha256").update(data).digest("hex");
  if (checksum !== digest) throw new Error(`Cannot reuse ${file}. Published checksum is missing or different.`);
  console.log(`Already published with the same checksum: ${file}`);
  return false;
}

async function plan(registry) {
  const output = (key, value) => {
    console.log(`${key}=${value}`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  };

  if (registry === "npm") {
    for (const dir of ["sdk-ts", "mcp"]) {
      const { name, version } = JSON.parse(readFileSync(`packages/${dir}/package.json`, "utf8"));
      const file = `release/${name.slice(1).replace("/", "-")}-${version}.tgz`;
      const info = await metadata(`https://registry.npmjs.org/${name.replace("/", "%2F")}/${version}`);
      const pending = needsUpload(file, readFileSync(file), info === null ? null : info.dist?.integrity ?? "", "npm");
      output(dir === "mcp" ? "mcp" : "sdk", pending ? file : "");
    }
  } else if (registry === "pypi") {
    const version = readFileSync("packages/sdk-py/pyproject.toml", "utf8").match(/^version = "([0-9.]+)"$/m)?.[1];
    if (!version) throw new Error("Missing Python release version");
    const files = readdirSync("release/python").filter((name) => name !== ".gitignore");
    const base = `azlabs_groceries-${version}`;
    if (files.length !== 2 || !files.includes(base + ".tar.gz") || !files.includes(base + "-py3-none-any.whl")) {
      throw new Error("Expected exactly the versioned Python wheel and sdist");
    }
    const info = await metadata(`https://pypi.org/pypi/azlabs-groceries/${version}/json`);
    if (info !== null && !Array.isArray(info.urls)) throw new Error("Invalid PyPI response");
    let pending = 0;
    for (const name of files) {
      const file = "release/python/" + name;
      const match = info?.urls.find((item) => item.filename === name);
      if (needsUpload(file, readFileSync(file), match ? match.digests?.sha256 ?? "" : null, "pypi")) pending++;
      else if (process.env.GITHUB_OUTPUT) unlinkSync(file); // Only prune the job's downloaded copies.
    }
    output("python", pending);
  } else throw new Error("Expected npm or pypi");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await plan(process.argv[2]);
