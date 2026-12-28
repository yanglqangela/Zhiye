"use strict";
const fs=require("node:fs"),path=require("node:path");
module.exports=async function icon(work,deps) {
  const sharp = require(path.join(deps,"sharp"));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
    '<defs><linearGradient id="blue" x2=".6" y2="1"><stop stop-color="#567fff"/><stop offset="1" stop-color="#2046d8"/></linearGradient></defs>' +
    '<g transform="translate(0,14) skewY(-5)">' +
    '<rect x="12" y="28" width="202" height="202" rx="47" fill="#b2c9ff"/>' +
    '<rect x="36" y="8" width="208" height="204" rx="47" fill="url(#blue)"/>' +
    '<path d="M87 81H193M87 130H151" fill="none" stroke="white" stroke-width="18" stroke-linecap="round"/></g></svg>');
  const sizes=[16,24,32,48,64,128,256];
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
  fs.writeFileSync(path.join(work,"Zhiye.ico"),Buffer.concat(chunks));
};
