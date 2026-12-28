"use strict";
// Minimal deterministic D1/R2 bindings for exercising the production handler
// locally. All tables come from the same migrations deployed with the site.
const {DatabaseSync}=require("node:sqlite");
const fs=require("node:fs"),path=require("node:path");

function createHost() {
  const sqlite=new DatabaseSync(":memory:");
  const directory=path.resolve(__dirname,"../../hosting/drizzle");
  for(const name of fs.readdirSync(directory).filter(name=>name.endsWith(".sql")).sort())
    sqlite.exec(fs.readFileSync(path.join(directory,name),"utf8"));

  function prepare(sql,args=[]) {
    const statement=sqlite.prepare(sql);
    function run() {
      const {changes,lastInsertRowid}=statement.run(...args);
      return {success:true,results:[],meta:{changes,last_row_id:lastInsertRowid}};
    }
    function all() {
      const results=statement.all(...args).map(row=>({...row}));
      return {success:true,results,meta:{rows_read:results.length}};
    }
    return {
      bind:(...values)=>prepare(sql,values),
      async first(column) {
        const row=statement.get(...args);
        if(!row) return null;
        return column===undefined?{...row}:row[column];
      },
      async all() {return all()},
      async run() {return run()},
      execute:()=>statement.columns().length?all():run(),
    };
  }
  const DB={
    prepare,
    async batch(statements) {
      // Do not yield between statements: D1 commits a batch atomically.
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results=statements.map(s=>s.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch(error) {sqlite.exec("ROLLBACK");throw error}
    },
  };
  const objects=new Map();
  const BUCKET={
    get size() {return objects.size},
    async put(key,value,options={}) {
      const data=Buffer.from(await new Response(value).arrayBuffer());
      objects.set(key,{data,httpMetadata:options.httpMetadata});
      return {key,size:data.length};
    },
    async get(key,{range}={}) {
      const file=objects.get(key);
      if(!file) return null;
      const size=file.data.length;
      const start=range?.suffix===undefined?range?.offset||0:Math.max(0,size-range.suffix);
      const length=range?.length??(size-start);
      const bytes=Uint8Array.from(file.data.subarray(start,start+length));
      return {key,size,httpMetadata:file.httpMetadata,body:bytes,async arrayBuffer(){return bytes.buffer}};
    },
    async delete(keys) {
      for(const key of Array.isArray(keys)?keys:[keys]) objects.delete(key);
    },
  };
  return {DB,BUCKET,close(){objects.clear();sqlite.close()}};
}
module.exports={createHost};
