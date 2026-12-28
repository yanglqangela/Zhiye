export default function Home(){
  return <main className="landing">
    <header className="top"><div className="sign"><img alt="" width="32" height="32" src="/xiansuo.svg"/>线索作品展</div>
      <a href="/connect">创作者中心</a></header>
    <section className="hero">
      <div><p className="eyebrow">线索 · 作品分享</p>
        <h1>给作品一个<br/>独立的展厅。</h1>
        <p>从电脑上选出想让对方看到的作品。发一个链接，朋友就能在手机和电脑上浏览。</p>
        <div className="controls"><a className="primary" href="/s/demo">浏览示例展</a><a className="secondary" href="/connect">连接桌面端</a></div>
      </div>
      <figure><a href="/s/demo" aria-label="打开建筑影像示例"><img src="/0.jpg" alt="海边建筑的开口框住远处的海岸，一位红衣人站在阳光下"/></a>
        <figcaption>海的取景框 <span>建筑影像 · AI 生成示例</span></figcaption>
      </figure>
    </section>
    <section className="about"><div><h2>收到朋友的邀请？</h2><p>打开朋友发来的完整链接，或扫描对应的二维码。这里不会列出任何人的私人展厅。</p></div>
      <div><h2>准备自己的展览</h2><p>在<a href="https://github.com/yanglqangela/Zhiye/releases/latest" rel="noreferrer">线索桌面版</a>选择作品，确认访客预览，可设置密码和有效期。也可随时撤回在线链接。</p></div>
    </section>
  </main>
}
