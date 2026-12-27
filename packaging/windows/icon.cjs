"use strict";
const fs=require("node:fs"),path=require("node:path");
module.exports=async function icon(work,deps) {
  const sharp = require(path.join(deps,"sharp"));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
    '<defs><linearGradient id="sky" x2=".84" y2="1"><stop stop-color="#246979"/><stop offset="1" stop-color="#0c293f"/></linearGradient></defs>' +
    '<rect x="6" y="6" width="244" height="244" rx="58" fill="url(#sky)"/>' +
    '<path fill="#8cd7c8" d="M46 72Q83 68 119 99V205Q91 182 46 183Z"/>' +
    '<path fill="#fcf7e6" d="M137 112Q172 85 210 88V184Q171 180 137 205Z"/>' +
    '<path fill="#ffd482" d="M137 26C144 61 147 64 180 70C149 77 143 81 137 112C130 81 125 77 93 70C125 64 130 59 137 26Z"/></svg>');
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
