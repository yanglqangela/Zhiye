"use strict";
// Test-only. Never import the archived application before validating its bytes.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");

const repo = "yanglqangela/Zhiye";
const tag = "baseline-b10";
const asset = "zhiye-baseline-b10.tar.gz";
const archiveHash = "87de89623eedea510a843fb0c8bc8001cd5c1a6329ad67d1272656d0d87d9c81";
const manifestHash = "8ceaac2354ef91389807207d49ab2dc583d67f88d6ef81ed06e9955db240dc74";
const cache = path.resolve(__dirname, "../../.cache/regression");
const dest = path.join(cache, archiveHash.slice(0, 16));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

function verify(dir) {
  const manifest = fs.readFileSync(path.join(dir, "manifest/Atelier-SHA256.txt"));
  assert.equal(hash(manifest), manifestHash, "历史基线清单指纹不一致");
  const files = manifest.toString("utf8").trim().split(/\r?\n/);
  assert.equal(files.length, 182);
  for (const entry of files) {
    const [, digest, rel] = entry.match(/^([a-f0-9]{64})  (Atelier\/.+)$/);
    assert.equal(hash(fs.readFileSync(path.join(dir, rel))), digest, rel);
  }
}

function restore() {
  fs.mkdirSync(cache, { recursive: true });
  const work = fs.mkdtempSync(path.join(cache, "restore-"));
  try {
    const input = process.env.ZHIYE_BASELINE_ARCHIVE;
    const file = path.join(work, asset);
    const options = { windowsHide: true, timeout: 180000, stdio: ["ignore", "ignore", "inherit"] };
    if (input) {
      fs.copyFileSync(path.resolve(input), file);
    } else {
      try {
        execFileSync("gh", ["release", "download", tag, "--repo", repo, "--pattern", asset, "--dir", work], options);
      } catch (cause) {
        throw new Error("无法下载历史基线。请使用有仓库权限的 GitHub CLI，或将 ZHIYE_BASELINE_ARCHIVE 设为本地 " + asset + " 的路径。", { cause });
      }
    }
    assert.equal(hash(fs.readFileSync(file)), archiveHash, "基线压缩包校验失败，已拒绝解压");
    const next = path.join(work, "verified");
    fs.mkdirSync(next);
    execFileSync("tar", ["-xzf", file, "-C", next], options);
    verify(next);
    // A concurrent test may have installed the identical baseline first.
    try { fs.renameSync(next, dest); }
    catch (error) { if (!fs.existsSync(dest)) throw error; }
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}

let ready;
function baseline() {
  if (!ready) {
    if (!fs.existsSync(dest)) restore();
    verify(dest);
    ready = path.join(dest, "Atelier/discovery.cjs");
  }
  return ready;
}
module.exports = () => require(baseline());
if (require.main === module) {
  baseline();
  console.log("历史回归基线的清单及 182 个文件均通过 SHA-256 校验。");
}
