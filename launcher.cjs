'use strict'
// Windows local preview. Own data root and local control channel, no PID killing.
const fs=require('node:fs'), path=require('node:path'), net=require('node:net')
const root=fs.realpathSync(__dirname)
// The installed app owns a separate service and keeps user data outside app/.
const installed=process.execPath.toLowerCase()===path.join(root,'runtime','node.exe').toLowerCase()
const data=path.join(installed?path.dirname(root):root,'data')
const port=installed?4494:4493
const db=path.join(data,'studio.sqlite'), origin='http://127.0.0.1:'+port
const landing=installed&&fs.existsSync(path.join(root,'models','lite'))?'/studio#records':'/relations'
const pipe='\\\\.\\pipe\\wenjian-local-'+require('node:crypto').createHash('sha256').update(root.toLowerCase()).digest('hex')
const mode=process.argv[2]||'open'
function message(s){ console.log(s) }
function fail(s){console.error(s);process.exitCode=1}
function show(){
 message(origin+'/relations');message(origin+'/studio#records')
 message(origin+'/explore#graph')
 if(mode==='open')require('./src/control.cjs').openScreen(origin+landing)
}
function begin(){
 if(process.arch!=='x64'||process.platform!=='win32'||process.versions.node.split('.')[0]!=='24')return fail('请使用 Windows x64 和 Node.js 24 x64。')
 if(!fs.existsSync(data))fs.mkdirSync(data)
 if(fs.lstatSync(data).isSymbolicLink()||!fs.statSync(data).isDirectory())return fail('数据文件夹不符合要求。')
 if(fs.existsSync(db)){
  const st=fs.lstatSync(db)
  if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1)return fail('请勿链接其他数据库。')
  const probe=new (require('node:sqlite').DatabaseSync)(db,{readOnly:true})
  try{ if(probe.prepare('PRAGMA user_version').get().user_version!==5)return fail('此处只允许已建好的本机试用库，不自动升级。') } finally {probe.close()}
 }
 process.env.ATELIER_PORT=String(port)
 process.env.ATELIER_DB=db
 const before=process.listenerCount('SIGINT')
 require('./src/server.cjs')
 // The packaged application attaches its graceful shutdown only after
 // confirming the listener and completing database initialization.
 const timer=setInterval(()=>{
  if(process.listenerCount('SIGINT')<=before)return
  clearInterval(timer)
  let stopped=false
  const service=net.createServer(client=>{
   let input=''
   client.setEncoding('utf8').setTimeout(2000,()=>client.destroy()).on('error',()=>{})
   client.on('data',s=>{
    input+=s
    if(input.length>20)return client.destroy()
    if(!input.endsWith('\n')||client.writableEnded)return
    input=input.trim()
    if(input==='stop'&&!stopped){stopped=true;client.end('stopping');process.emit('SIGINT')}
    else client.end(input==='status'&&!stopped?'ready':'busy')
   })
  })
  process.once('SIGINT',()=>service.close())
  service.once('error',()=>{fail('未能取得本目录控制权。');process.emit('SIGINT')})
  service.listen(pipe,()=>{message('织页 · 本机关联试用。使用示例资料，无需配置模型。');show()})
 },75)
 timer.unref()
}
if(!['preview','open','status','stop'].includes(mode))throw Error('unknown action')
let connected=false,reply=''
const c=net.connect(pipe,()=>{connected=true;c.write((mode==='stop'?'stop':'status')+'\n')})
c.setTimeout(3000,()=>c.destroy(new Error('timeout'))).setEncoding('utf8')
c.on('data',s=>reply+=s)
c.once('end',()=>{
 if(reply==='ready')show()
 else if(reply==='stopping')message('已通知织页 完成写入并退出。')
 else fail('本目录实例未就绪，请稍后再试。')
})
c.once('error',e=>{
 if(!connected&&e.code==='ENOENT'){
  if(mode==='open'||mode==='preview')return begin()
  if(mode==='stop')return message('织页 已停止。')
 }
 fail('未能确认本目录的织页 实例。')
})
