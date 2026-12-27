'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync, backup } = require('node:sqlite');
const version = 5;
const primary = path.join(__dirname, '../data/studio.sqlite');

function inspect(db) {
  if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('SQLite 完整性检查失败');
  const schema = db.prepare('PRAGMA user_version').get().user_version;
  if(schema>version)throw Error('数据库版本比本程序新，停止写入');
  const media = db.prepare('SELECT length(data) AS bytes FROM media WHERE id=? AND owner=?');
  let users=0, references=0;
  for (const r of db.prepare('SELECT id,state FROM users').iterate()) {
    users++;
    const s = JSON.parse(r.state);
    if(!Array.isArray(s.works)||!Array.isArray(s.notes?.m)||!Array.isArray(s.notes?.q))throw Error('资料结构不完整');
    for(const id of [s.avatar,s.banner,...s.notes.m.map(m=>m.image),...(s.drafts||[]).map(m=>m.image),...s.works.flatMap(w=>[w.cover,...(w.images||[])])].filter(Boolean)){
      if(!media.get(id,r.id)?.bytes)throw Error('图片引用缺失，未执行升级或恢复');
      references++;
    }
  }
  return {schema,users,references,media:db.prepare('SELECT count(*) AS n FROM media').get().n};
}
function verify(file){
  const copy=new DatabaseSync(file,{readOnly:true});
  try{return inspect(copy)}finally{copy.close()}
}
function directory(file) {
  return path.join(path.dirname(path.resolve(file)),'.folio-snapshots');
}
async function snapshot(file,reason='manual'){
  const source=new DatabaseSync(file,{readOnly:true});
  const dir=directory(file);
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const dest=path.join(dir,reason+'-'+stamp+'-'+randomUUID()+'.sqlite');
  try{
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    await backup(source,dest+'.partial');
    const checked=verify(dest+'.partial');
    fs.renameSync(dest+'.partial',dest);
    return {dest,...checked};
  }finally{source.close()}
}
async function restore(source,target){
  if(!target||fs.existsSync(target)||['-wal','-shm','-journal'].some(s=>fs.existsSync(target+s)))throw Error('恢复仅接受不存在的目标文件，现有数据库不会被覆盖');
  verify(source);
  const input=new DatabaseSync(source,{readOnly:true});
  const temp=path.join(path.dirname(target),randomUUID()+'.partial');
  try{
    await backup(input,temp);
    const result=verify(temp);
    fs.copyFileSync(temp,target,fs.constants.COPYFILE_EXCL);
    const checked=verify(target);
    if(JSON.stringify(result)!==JSON.stringify(checked))throw Error('副本复核失败');
    fs.unlinkSync(temp);
    return checked;
  }finally{input.close()}
}
async function openDatabase(file){
  if(file!==':memory:'&&fs.existsSync(file)&&fs.statSync(file).size){
    const prev=new DatabaseSync(file,{readOnly:true});
    let old;
    try{old=prev.prepare('PRAGMA user_version').get().user_version}finally{prev.close()}
    if(old>version)throw Error('请使用更高版本打开这个库');
    if(old<version)await snapshot(file,'before-v'+version);
  }
  const db=new DatabaseSync(file);
  try{
    db.exec('PRAGMA busy_timeout=3000');
    if(db.prepare('PRAGMA user_version').get().user_version<version){
      db.exec('BEGIN IMMEDIATE');
      db.exec('CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,login TEXT UNIQUE,salt TEXT,password BLOB,rev INTEGER,state TEXT); CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,owner TEXT,data BLOB); CREATE TABLE IF NOT EXISTS social(actor TEXT,author TEXT,target TEXT,PRIMARY KEY(actor,author,target))');
      // Legacy device credentials are exactly the reserved prefix and the SHA-256
      // capability digest. Expanded case folds can exceed the old login limit.
      if(!db.prepare("PRAGMA table_info(users)").all().some(x=>x.name==="kind")){
        db.exec("ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'account' CHECK(kind IN ('account','device'))");
        const mark=db.prepare("UPDATE users SET kind='device' WHERE id=?");
        for(const row of db.prepare("SELECT id,login FROM users").all())
          if(/^local:[0-9a-f]{64}$/.test(row.login))mark.run(row.id);
      }
      db.exec('PRAGMA user_version='+version);
      db.exec('COMMIT');
    }
    return db;
  }catch(e){db.close();throw e}
}
module.exports={openDatabase,snapshot,verify,restore};
if(require.main===module){
  const [op,file,target]=process.argv.slice(2);
  (async()=>{
    if(op==='backup'&&!file)return snapshot(primary);
    if(op==='verify'&&file)return verify(file);
    if(op==='restore'&&file&&target)return restore(file,target);
    throw Error('node maintenance.cjs backup | verify <快照> | restore <快照> <新文件>');
  })().then(console.log).catch(e=>{console.error(e.message);process.exitCode=1});
}


