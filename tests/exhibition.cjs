"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const {mount, publicURL, mediaURL} = require("../public/exhibition.js");

test("展览脚本及样式可直接离线嵌入，经典脚本不依赖工作区", () => {
  const read = ext => fs.readFileSync(path.resolve(__dirname, "../public/exhibition." + ext), "utf8");
  const script = read("js"), css = read("css");
  assert.doesNotMatch(script + css, /<\/(script|style)\b/i);
  assert.doesNotMatch(script, /\b(innerHTML|outerHTML|fetch|XMLHttpRequest|eval)\b/);
  assert.doesNotMatch(css, /@import|url\(/i);
  const window = {};
  vm.runInNewContext(script, {window, URL});
  assert.deepEqual(Object.keys(window.XiansuoExhibition), ["mount"]);
});

test("只展示公开 HTTP 链接，图片限同源与内嵌图像", () => {
  const origin = "http://127.0.0.1:4321/showcase";
  for (const bad of ["javascript:alert(1)", "data:text/html,abc", "//example.org", "file:///test",
    "https://user:password@example.org/", "http://127.1", "http://192.168.1.1", "https://app.local"]) {
    assert.equal(publicURL(bad), "", bad);
  }
  assert.equal(publicURL("https://example.org/work?q=1#demo"), "https://example.org/work?q=1#demo");
  assert.equal(mediaURL("/0.jpg", origin), "http://127.0.0.1:4321/0.jpg");
  assert.equal(mediaURL("//outside.example/1.jpg", origin), "");
  assert.equal(mediaURL("data:text/html,abc", origin), "");
  assert.equal(mediaURL("data:image/png;base64,AAAA", "file:///local.html"), "data:image/png;base64,AAAA");
});

// Deterministic DOM events for the controller. Native modal handling, actual
// layout, touch panning and focus trapping are exercised in the browser.
function surface() {
  const doc = {baseURI:"https://example.org/u/author", createElement:tag => new Element(tag)};
  class Element {
    constructor(tag) {
      this.ownerDocument = doc;
      this.tag = tag;
      this.children = [];
      this.dataset = {};
      this.handlers = {};
      this.attributes = {};
      const classes = new Set();
      this.classList = {
        contains:name => classes.has(name), remove:name => classes.delete(name),
        toggle:name => classes.has(name) ? !classes.delete(name) : !!classes.add(name)
      };
    }
    get childElementCount() { return this.children.length }
    append(...items) { for (const el of items) {el.parent=this; this.children.push(el)} }
    replaceChildren(...items) { this.children=[]; this.append(...items) }
    remove() { this.parent.children = this.parent.children.filter(el => el !== this) }
    all() { return [this, ...this.children.flatMap(el => el.all())] }
    find(name) { return this.all().filter(el => el.className === "xs-" + name) }
    contains(other) { return this.all().includes(other) }
    setAttribute(key, value) { this.attributes[key] = value }
    addEventListener(name, fn) { this.handlers[name] = fn }
    fire(name, props={}) {
      this.handlers[name]({currentTarget:this, target:this, preventDefault(){}, stopPropagation(){}, ...props});
    }
    focus() { doc.activeElement = this }
    showModal() { this.open = true }
    close() { this.open = false }
  }
  return doc.createElement("div");
}

test("作者资料与所有公开细节可读，忽略私有字段，项目切换与大图分层退出", () => {
  const root = surface(), opened = [];
  const code = '<span title="a">示例</span>';
  const work = {
    id:"a", title:"文字项目", category:"研究", year:"2026", description:"一段介绍",
    role:"项目负责人", team:"独立", stack:"SQLite", problem:"背景", plan:"方案", challenge:"难点",
    result:"成果", verification:"验证范围", code, sections:[{title:"自定章节", body:"章节内容"}],
    proofLabel:"第三方结果", proofUrl:"https://example.org/proof", repo:"https://example.org/source",
    url:"https://example.org/app", demoUrl:"https://example.org/demo", docs:"https://example.org/docs",
    privateUrl:"https://private.example.org", notes:["不可展示"]
  };
  const gallery = {
    theme:"graphite", title:"公开展览", name:"作者", bio:"作者简介", skills:"研究, 记录",
    sites:["javascript:alert(1)", "https://example.org/home"],
    works:[work, {id:"b",title:"摄影",cover:"first",images:["first","next"]}]
  };
  const unmount = mount(root, gallery, {image:id => "/images/" + id, onOpen:id => opened.push(id)});
  assert.equal(root.find("exhibition")[0].dataset.xsTheme, "graphite");
  const [first, second] = root.find("open");
  first.fire("click");
  const [detail] = root.find("detail"), [lightbox] = root.find("lightbox");
  assert.equal(detail.open, true);
  const labels = root.all().map(el => el.textContent).filter(Boolean);
  for (const value of [gallery.title, gallery.name, gallery.bio, work.title, work.description, work.role, work.team,
    work.stack, work.problem, work.plan, work.challenge, work.result, work.verification, code, "章节内容", work.proofLabel]) {
    assert.ok(labels.includes(value), value);
  }
  assert.ok(!labels.includes("不可展示"));
  assert.equal(root.find("link").length, 6);
  for (const a of root.find("link")) {
    assert.equal(a.rel, "noopener noreferrer");
    assert.match(a.href, /^https:\/\/example\.org\//);
  }
  detail.fire("keydown", {key:"ArrowRight"});
  assert.deepEqual(opened, ["a", "b"]);
  assert.equal(detail.find("view-image").length, 2);
  const [photo] = detail.find("view-image");
  photo.fire("click");
  assert.equal(lightbox.open, true);
  lightbox.fire("keydown", {key:"ArrowRight"});
  assert.match(lightbox.find("photo")[0].src, /\/next$/);
  const [zoom] = lightbox.find("zoom");
  zoom.fire("click");
  assert.equal(zoom.attributes["aria-pressed"], "true");
  lightbox.fire("keydown", {key:"Escape"});
  assert.equal(lightbox.open, false);
  assert.equal(detail.open, true);
  assert.equal(root.ownerDocument.activeElement, photo);
  detail.fire("cancel");
  assert.equal(root.ownerDocument.activeElement, second);
  unmount();
  assert.equal(root.childElementCount, 0);
});

test("不同展览互不影响，旧清理函数不会清空重建后的根节点", () => {
  const root = surface(), other = surface();
  const cleanup = mount(root, {works:[{id:"only",title:"文字项目"}]});
  root.find("open")[0].fire("click");
  assert.equal(root.find("controls")[0].hidden, true);
  const detach = mount(other, {theme:"iris",works:[]});
  assert.equal(other.find("empty").length, 1);
  cleanup();
  const remove = mount(root, {theme:"classic",works:[]});
  cleanup();
  assert.equal(root.find("exhibition")[0].dataset.xsTheme, "classic");
  assert.equal(other.find("exhibition")[0].dataset.xsTheme, "iris");
  detach(); remove();
});
