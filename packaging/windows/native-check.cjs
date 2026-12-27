"use strict";
// Exercise every bundled native binding without opening a user's data or browser.
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
  assert.equal(process.versions.node.split(".")[0],"24");
  const {DatabaseSync}=require("node:sqlite");
  const db=new DatabaseSync(":memory:");
  db.close();
  const sharp=require("sharp");
  await sharp({create:{width:1,height:1,channels:3,background:"#fff"}}).png().toBuffer();
  const ort=require("onnxruntime-node");
  assert.equal(typeof ort.InferenceSession.create,"function");
  for(const [name,hash] of Object.entries(require("./models/artifacts.json"))){
    const bytes=require("node:fs").readFileSync(path.join(__dirname,"models",name));
    assert.equal(require("node:crypto").createHash("sha256").update(bytes).digest("hex"),hash,name);
  }
  for(const f of Object.keys(require.cache)) assert(f.startsWith(__dirname+path.sep),"external dependency "+f);
})().catch(e=>{console.error(e);process.exitCode=1});
