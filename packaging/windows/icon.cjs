"use strict";
const fs=require("node:fs"),path=require("node:path");
module.exports=async function icon(work,deps) {
  const sharp = require(path.join(deps,"sharp"));
  // Use the exact same outline as the web app. Include native Windows DPI steps.
  const svg=fs.readFileSync(path.resolve(__dirname,"../../public/xiansuo.svg"));
  const sizes=[16,20,24,28,32,36,40,48,60,64,72,80,96,128,256];
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
  const chunks=[header];let offset=header.length;
  for(const [i,n] of sizes.entries()){
    const img=await sharp(svg).resize(n).png().toBuffer(),p=6+16*i;
    header[p]=header[p+1]=n&255;
    header.writeUInt16LE(1,p+4);header.writeUInt16LE(32,p+6);
    header.writeUInt32LE(img.length,p+8);header.writeUInt32LE(offset,p+12);
    chunks.push(img);offset+=img.length;
  }
  fs.writeFileSync(path.join(work,"Xiansuo.ico"),Buffer.concat(chunks));
};
