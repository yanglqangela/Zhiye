// Shared by the public page, the author's preview and the self-contained export.
// Only projected public fields are read. No dependency on studio state or routing.
(function () {
  "use strict";

  const text = value => typeof value === "string" ? value.trim() : "";
  const list = value => Array.isArray(value) ? value : [];
  const themes = ["azure", "graphite", "iris", "classic"];
  const fields = [
    ["role", "本人职责与贡献"], ["team", "团队"], ["stack", "技术栈"],
    ["problem", "背景与问题"], ["plan", "方案与选型"], ["challenge", "难点与解决方式"],
    ["result", "成果与衡量"], ["verification", "验证方式与适用边界"], ["code", "代码片段"]
  ];

  function publicURL(value) {
    const raw = text(value);
    if (!/^https?:\/\//i.test(raw)) return "";
    try {
      const url = new URL(raw), host = url.hostname.replace(/\.$/, "");
      if (url.username || url.password || !host.includes(".") ||
          /(^|\.)(localhost|internal|local|lan)$/.test(host) ||
          /^(0|127|10|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[78]\d|9\d|1[01]\d|12[0-7]))\./.test(host)) return "";
      return url.href;
    } catch { return "" }
  }

  function mediaURL(value, base) {
    if (typeof value !== "string" || !value) return "";
    if (/^data:image\/(?:jpeg|png|webp|avif|gif|svg\+xml)[;,]/i.test(value)) return value;
    try {
      const url = new URL(value, base);
      if (/^https?:$/.test(url.protocol) && url.origin === new URL(base).origin &&
          !url.username && !url.password) return url.href;
    } catch { /* Missing or stale image. Render the text instead. */ }
    return "";
  }

  function mount(root, gallery, {image, logo, onOpen, backNavigation=false} = {}) {
    const doc = root.ownerDocument;
    const make = (tag, name, label) => {
      const node = doc.createElement(tag);
      if (name) node.className = "xs-" + name;
      if (label) node.textContent = label;
      return node;
    };
    const block = name => make("div", name);
    const inline = (name, label) => make("span", name, label);
    const button = (name, label, fn) => {
      const node = make("button", name, label);
      node.type = "button";
      node.addEventListener("click", fn);
      return node;
    };
    const photo = (url, alt, lazy = false) => {
      const img = make("img", "photo");
      img.alt = alt;
      img.decoding = "async";
      if (lazy) img.loading = "lazy";
      img.src = url;
      return img;
    };
    const source = id => text(id) && typeof image === "function" && !id.startsWith("note-")
      ? mediaURL(image(id), doc.baseURI) : "";
    function links(parent, items) {
      const group = block("links");
      for (const [value, caption] of items) {
        const url = publicURL(value);
        if (!url) continue;
        const link = make("a", "link", caption || url.replace(/^https?:\/\//i, "").replace(/\/$/, ""));
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        group.append(link);
      }
      if (group.childElementCount) parent.append(group);
    }

    const shell = block("exhibition"), stage = block("stage");
    shell.dataset.xsTheme = themes.includes(gallery.theme) ? gallery.theme : "azure";
    const works = list(gallery.works).map(work => ({
      work, title: text(work.title) || "未命名作品",
      meta: [text(work.category), text(work.year)].filter(Boolean).join("　·　"),
      photos: [...new Set([work.cover, ...list(work.images)].filter(Boolean))].map(source).filter(Boolean)
    }));
    const heading = text(gallery.title), name = text(gallery.name);
    const portrait = source(gallery.avatar), banner = source(gallery.banner);
    const profile = block("profile"), identity = block("identity"), info = block("info");
    const title = make("h1", "title", heading || name || "作品集");
    if (heading) identity.append(title);
    const author = block("author");
    if (portrait) author.append(photo(portrait, "作者头像"));
    if (!heading) author.append(title);
    else if (name && name !== heading) author.append(inline("name", name));
    author.append(block("follow-slot"));
    identity.append(author);
    if (text(gallery.skills)) {
      const skills = gallery.skills.split(/[,，、;；]/).map(text).filter(Boolean);
      if (skills.length) identity.append(make("p", "skills", skills.join("　·　")));
    }
    if (text(gallery.bio)) info.append(make("p", "bio", gallery.bio));
    links(info, list(gallery.sites).map(url => [url]));
    const intro = block("intro");
    intro.append(identity, info);
    profile.append(intro);
    if (banner) {
      const scene = photo(banner, "");
      scene.addEventListener("error", () => scene.remove());
      profile.append(scene);
    }
    const collection = block("collection"), footer = block("footer");
    const brand = mediaURL(logo, doc.baseURI);
    if (brand) footer.append(photo(brand, ""));
    footer.append(inline("signature", "线索"));
    stage.append(profile, block("actions-slot"), collection, footer);
    shell.append(stage);

    // Native modal dialogs keep focus inside the active layer, including
    // when this component is itself mounted inside a desktop preview dialog.
    let current = 0, frame = 0, imageTrigger, disposed = false;
    // Only the standalone viewer owns its history. A phone's Back button
    // should close the enlarged image first, then return to the exhibition.
    const win=backNavigation?doc.defaultView:null;
    const session=Date.now().toString(36);
    let restoring=false;
    function remember(layer,opening) {
      if(!win || restoring || disposed)return;
      try {
        const history=win.history;
        if(!opening && history.state?.xs!==session)return;
        history[opening?"pushState":"replaceState"]({xs:session,layer,current,frame},"");
      } catch { /* Embedded browsers may disable the History API. */ }
    }
    function viewer(name, previous, next, move, restore) {
      const modal = make("dialog", name), bar = block("bar"), viewport = block("viewport");
      const status = inline("status");
      status.setAttribute("aria-live", "polite");
      status.setAttribute("aria-atomic", "true");
      function dismiss() {
        if (!modal.open) return;
        modal.close();
        if(win && !restoring && !disposed){
          try{
            const state=win.history.state;
            if(state?.xs===session && state.layer===name)win.history.back();
          }catch{}
        }
        viewport.replaceChildren();
        if (!disposed) restore()?.focus();
      }
      const controls = block("controls");
      controls.append(button("control", previous, () => move(-1)), button("control", next, () => move(1)));
      const close = button("close", "关闭", dismiss);
      close.autofocus = true;
      bar.append(status, controls, close);
      viewport.tabIndex = 0;
      modal.append(bar, viewport);
      shell.append(modal);
      modal.addEventListener("cancel", event => { event.preventDefault(); dismiss() });
      modal.addEventListener("click", event => {
        if (event.target === modal) dismiss();
      });
      modal.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey ||
            event.ctrlKey || event.shiftKey) return;
        if (event.key === "Escape") {
          event.preventDefault(); event.stopPropagation(); dismiss();
        } else if (["ArrowLeft", "ArrowRight"].includes(event.key) &&
            !controls.hidden && !viewport.classList.contains("xs-enlarged")) {
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }
      });
      function show(label, position, count, content) {
        const refocus = !modal.open || viewport.contains(doc.activeElement);
        modal.setAttribute("aria-label", label);
        status.textContent = count > 1 ? label + "　" + (position + 1) + " / " + count : label;
        controls.hidden = count < 2;
        viewport.replaceChildren(content);
        remember(name,!modal.open);
        if (!modal.open) modal.showModal();
        viewport.scrollTop = viewport.scrollLeft = 0;
        if (refocus) close.focus({preventScroll:true});
      }
      return {show, dismiss, controls, viewport};
    }
    const detail = viewer("detail", "上一件", "下一件", step => openWork(current + step), () => openers[current]);
    const lightbox = viewer("lightbox", "上一张", "下一张", step => openImage(frame + step), () => imageTrigger);
    function navigate(event) {
      if(disposed)return;
      const state=event.state?.xs===session?event.state:null;
      restoring=true;
      try{
        lightbox.dismiss();
        if(!state||!works[state.current])return detail.dismiss();
        if(!detail.viewport.parentElement?.open || current!==state.current)openWork(state.current);
        if(state.layer==="lightbox" && works[current].photos[state.frame]){
          imageTrigger=detail.viewport.querySelectorAll(".xs-view-image")[state.frame];
          openImage(state.frame);
        }
      }finally{restoring=false}
    }
    win?.addEventListener("popstate",navigate);

    function openImage(index) {
      const {title, photos} = works[current];
      frame = (index + photos.length) % photos.length;
      const viewport = lightbox.viewport;
      viewport.classList.remove("xs-enlarged");
      const zoom = button("zoom", "", () => {
        const enlarged = viewport.classList.toggle("xs-enlarged");
        zoom.setAttribute("aria-pressed", String(enlarged));
        viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
        viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
      });
      zoom.setAttribute("aria-label", "放大图片");
      zoom.setAttribute("aria-pressed", "false");
      zoom.append(photo(photos[frame], title + " · 配图 " + (frame + 1)));
      lightbox.show(title, frame, photos.length, zoom);
    }
    let start;
    lightbox.viewport.addEventListener("touchstart", event => {
      start = event.touches.length === 1 && !lightbox.viewport.classList.contains("xs-enlarged")
        ? event.touches[0] : null;
    }, {passive:true});
    lightbox.viewport.addEventListener("touchend", event => {
      if (!start || lightbox.controls.hidden) return;
      const end = event.changedTouches[0], dx = end.clientX - start.clientX, dy = end.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > Math.max(44, 1.5 * Math.abs(dy))) openImage(frame + (dx > 0 ? -1 : 1));
    }, {passive:true});

    function openWork(index) {
      if (disposed) return;
      current = (index + works.length) % works.length;
      const {work, title, meta, photos} = works[current];
      const content = block("reading");
      if (meta) content.append(make("p", "meta", meta));
      content.append(make("h2", "work-title", title));
      if (text(work.description)) content.append(make("p", "lead", work.description));
      for (const [i, url] of photos.entries()) {
        const view = button("view-image", "", event => {
          imageTrigger = event.currentTarget;
          openImage(i);
        });
        view.setAttribute("aria-label", "查看大图 · " + title + " · 配图 " + (i + 1));
        view.setAttribute("aria-haspopup", "dialog");
        view.append(photo(url, title, i > 0));
        content.append(view);
      }
      const sections = fields.map(([key, label]) => [label, work[key], key === "code"]);
      for (const part of list(work.sections)) sections.push([part.title, part.body, false]);
      for (const [label, body, code] of sections) {
        if (!text(body)) continue;
        if (text(label)) content.append(make("h3", "subhead", label));
        content.append(make(code ? "pre" : "p", code ? "code" : "prose", body));
      }
      links(content, [
        [work.proofUrl, text(work.proofLabel) || "公开验证材料"], [work.url, "访问作品"],
        [work.repo, "代码仓库"], [work.demoUrl, "在线演示"], [work.docs, "项目文档"]
      ]);
      detail.show(title, current, works.length, content);
      if(!restoring)onOpen?.(work.id);
    }

    function entry({work, title, meta, photos}, index, solo) {
      const item = block("entry");
      const open = button("open", "", () => openWork(index));
      open.dataset.workId = work.id;
      open.setAttribute("aria-haspopup", "dialog");
      open.setAttribute("aria-label", ["查看作品", title, meta].filter(Boolean).join(" · "));
      if (photos.length) {
        const art = inline("art");
        const img = photo(photos[0], "", index > 1);
        img.addEventListener("error", () => art.remove());
        art.append(img);
        open.append(art);
      }
      const caption = inline("caption");
      if (meta) caption.append(inline("meta", meta));
      caption.append(make("strong", "headline", title));
      if (!photos.length || solo) {
        const excerpt = [work.description, work.result, work.problem, work.role].map(text).find(Boolean);
        if (excerpt) caption.append(inline("summary", excerpt));
        if (text(work.stack)) caption.append(inline("stack", work.stack));
        caption.append(inline("read", "查看作品"));
      }
      open.append(caption);
      openers.push(open);
      const like = block("like-slot");
      like.dataset.workId = work.id;
      item.append(open, like);
      return item;
    }

    // Keep the author's order. Neighbouring photographs share a spread.
    // Text-only projects use a full line when there is no photograph beside them.
    const openers = [];
    for (let i = 0; i < works.length;) {
      const left = works[i], right = works[i + 1];
      const pair = right && (left.photos.length || right.photos.length);
      const spread = block("spread");
      spread.append(entry(left, i++, !pair));
      if (pair) spread.append(entry(right, i++, false));
      collection.append(spread);
    }
    if (!works.length) collection.append(make("p", "empty", "暂时没有展出的作品。"));
    root.replaceChildren(shell);
    return function unmount() {
      if (disposed) return;
      disposed = true;
      win?.removeEventListener("popstate",navigate);
      lightbox.dismiss();
      detail.dismiss();
      shell.remove();
    };
  }

  if (typeof window !== "undefined") window.XiansuoExhibition = Object.freeze({mount});
  if (typeof module !== "undefined" && module.exports) module.exports = {mount, publicURL, mediaURL};
})();
