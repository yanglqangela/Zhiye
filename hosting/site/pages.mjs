// These documents are served without a client framework or third-party fonts.
const escape=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function page(title,body,assets=[]){
  const doc='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
   '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'+
   '<meta name="referrer" content="no-referrer"><title>'+escape(title)+'</title><link rel="icon" href="/xiansuo.svg">'+
   '<link rel="stylesheet" href="/site.css?v=060"><link rel="stylesheet" href="/exhibition.css?v=060">'+
   assets.map(file=>'<script defer src="/'+file+'?v=060"></script>').join("")+
   '</head><body>'+body+'<noscript>请用支持 JavaScript 的浏览器打开这个页面。</noscript></body></html>';
  return new Response(doc,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store, max-age=0",
    "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow, noarchive","Referrer-Policy":"no-referrer",
    "Content-Security-Policy":"default-src 'none'; script-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}});
}
const brand='<a class="sign" href="/"><img alt="" width="30" height="30" src="/xiansuo.svg">线索作品展</a>';
export function guest(){
  return page("作品展 · 线索",'<main id="wall"><div class="entry"><div role="status">正在打开作品展…</div></div></main>',['exhibition.js','visitor.js']);
}
export function connect(user,signIn,signOut){
  const account=user?'<a href="'+escape(signOut)+'" target="_top">退出登录</a>':'';
  return page("创作者中心 · 线索",'<main class="landing account"><header class="top">'+brand+account+
    '</header><section class="pair"><div><p class="eyebrow">创作者中心</p><h1>连接线索桌面版</h1>'+
    (user?'<p>已登录 '+escape(user.displayName)+ '。每次连接只需验证一次，以后从桌面直接发布。</p>':
     '<p>用 ChatGPT 验证创作者身份，获取一次性授权码。浏览朋友分享的作品无需登录。</p>')+
    '<ol class="steps"><li>在这里获取授权码。</li><li>回到桌面版的「分享作品展」，粘贴授权码。</li><li>核对展出内容后，点击「发布链接」。</li></ol></div>'+
    (user?'<section class="credential"><h2>授权这台电脑</h2><p>只在你自己的线索桌面版中输入。请勿转发授权码。</p>'+
     '<button type="button" class="primary" id="issue">获取一次性授权码</button>'+
     '<div id="token" hidden><label for="code">授权码</label><input id="code" readonly autocomplete="off" spellcheck="false"><p class="fine" id="life"></p><button class="primary" type="button" id="copy">复制授权码</button></div>'+
     '<p id="result" class="alert" role="status"></p></section>':
     '<section class="credential"><h2>登录后获取授权码</h2><p>本机口令只用于你的桌面版，网页不会索要它。连接本身不会上传资料。</p><a class="primary" target="_top" href="'+escape(signIn)+'">使用 ChatGPT 登录</a></section>')+
     '</section>'+(user?'<section class="console"><h2>在线分享</h2><p>仅显示当前账号仍有效的链接。即使原电脑不在身边，你也可以在这里撤回。</p><p id="notice" role="status"></p><div id="published"></div></section>':'')+
    '</main>',user?['account.js']:[]);
}
