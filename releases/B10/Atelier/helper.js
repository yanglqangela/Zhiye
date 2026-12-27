(() => {
  const notes = ["/notes","/materials","/questions"].includes(location.pathname),
    privateMode = notes || location.pathname === "/studio",
    panel = document.createElement("dialog");
  panel.id = "helper";
  document.body.append(panel);
  let last = [],
    focus = "",
    data,
    epoch = 0;
  const el = (s) => panel.querySelector(s),
    esc = (s) =>
      String(s ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
  const post = async (path, body) => {
    const ticket=access.epoch;
    if(privateMode)access.requireActive(ticket);
    let r = await fetch("/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        id: data.id,
        author: data.id,
        rev: data.rev,
      }),
    });
    let out = await r.json();
    if(privateMode)access.requireActive(ticket);
    if (!r.ok) throw Error(out.error);
    return out;
  };
  function clear() {
    epoch++;
    last = [];
    panel.replaceChildren();
  }
  panel.onclose = clear;
  function open(button) {
    clear();
    data = notes ? owner : privateMode ? db : gallery;
    focus =
      button.dataset.helper || (notes && view === "work" ? "q" + current : "");
    const settings = privateMode ? data.agent || {} : {};
    panel.innerHTML =
      '<div class="bar"><strong>' +
      esc(privateMode ? settings.name || "个人助手" : "问问作者的助手") +
      '</strong><button id="leave">关闭 ×</button></div><small>本地检索与摘编　/　' +
      (privateMode ? "仅本人可见" : "只查本展厅公开资料") +
      "</small>" +
      (privateMode
        ? '<label>围绕<select id="scope"><option value="">我的全部内容</option>' +
          data.works
            .map(
              (w) =>
                '<option value="w' +
                w.id +
                '">作品 · ' +
                esc(w.title) +
                "</option>",
            )
            .join("") +
          (data.published||data.notes.q).filter(q=>q.done)
            .map(
              (q) =>
                '<option value="q' +
                q.id +
                '">问题 · ' +
                esc(q.title) +
                "</option>",
            )
            .join("") +
          '</select></label><details><summary>助手设置</summary><label>称呼<input id="nickname" maxlength="30" value="' +
          esc(settings.name) +
          '"></label><label>创作偏好 · 模型润色时使用<textarea id="preference" maxlength="180">' +
          esc(settings.preference) +
          '</textarea></label><label>本机 Ollama 模型 · 留空使用摘编<input id="model" maxlength="80" placeholder="已安装模型名，含版本标签" value="' +
          esc(settings.model) +
          '"></label><button id="settings">保存设置</button></details>'
        : "") +
      '<div id="history"></div><div id="compose"><textarea id="asktext" rows="2" maxlength="500" placeholder="' +
      (privateMode
        ? "搜索笔记、作品或追问刚才的材料"
        : "例如，有哪些建筑作品？") +
      '"></textarea><div class="bar"><button id="suggest">' +
      (privateMode && focus ? "找出关联笔记" : "有哪些作品？") +
      '</button><button id="run">提问 ↗</button></div>' +
      (settings.model
        ? '<label><input type="checkbox" id="local"> 摘编时使用本机 Ollama</label>'
        : "") +
      '</div><div role="alert"></div>';
    if (privateMode) {
      el("#scope").value = focus;
      el("#scope").onchange = (e) => {
        focus = e.target.value;
        epoch++;
        last = [];
        el("#history").replaceChildren();
        el("#suggest").textContent = focus ? "找出关联笔记" : "有哪些作品？";
      };
      el("#settings").onclick = () =>
        guard(async () => {
          await post("settings", {
            name: el("#nickname").value,
            model: el("#model").value,
            preference: el("#preference").value,
          });
          location.reload();
        });
    }
    el("#leave").onclick = () => panel.close();
    el("#run").onclick = () => ask(el("#asktext").value);
    el("#suggest").onclick = () => ask(el("#suggest").textContent);
    el("#asktext").onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        ask(e.target.value);
      }
    };
    panel.showModal();
    el("#asktext").focus();
  }
  async function guard(fn) {
    try {
      await fn();
    } catch (e) {
      if (panel.open) el("[role=alert]").textContent = e.message;
    }
  }
  function ask(t) {
    if (!t.trim() || el("#run").disabled) return;
    const token = epoch;
    el("#run").disabled = true;
    el("#run").textContent = "检索中…";
    guard(async () => {
      const r = await post(privateMode ? "ask" : "visitor", {
        focus,
        text: t,
        last,
        model: el("#local")?.checked,
      });
      if (epoch !== token) return;
      last = r.sources.map((x) => x.id);
      el("#asktext").value = "";
      const div = document.createElement("section");
      div.innerHTML =
        "<h3>" +
        esc(t) +
        "</h3><small>" +
        esc(r.mode) +
        "</small>" +
        (last.length ? "" : "<p>没有找到依据。请换个关键词或检查关联。</p>") +
        r.sources
          .map(
            (x, i) =>
              '<button class="hit" data-source="' +
              x.id +
              '">[' +
              (i + 1) +
              "] " +
              esc(x.label) +
              " ↗</button><p>" +
              esc(x.excerpt) +
              "</p>",
          )
          .join("") +
        (r.draft
          ? '<label>摘编草稿 · 可修改<textarea rows="6">' +
            esc(r.draft) +
            '</textarea></label><button class="discard">取消</button><button class="store">另存为私密笔记</button>'
          : "");
      el("#history").append(div);
      if (r.draft) {
        div.querySelector(".discard").onclick = () => div.remove();
        div.querySelector(".store").onclick = () =>
          guard(async () => {
            const text = div.querySelector("textarea").value.trim();
            if (!text || !confirm("确认新增私密笔记？原作品和原文不会修改。"))
              return;
            await post("clip", {
              text:
                text +
                "\n\n来源\n" +
                r.sources
                  .map((x, i) => "[" + (i + 1) + "] " + x.label.slice(0, 100))
                  .join("\n"),
            });
            location.href = "/materials";
            if (notes) location.reload();
          });
      }
      if (privateMode && last.length)
        el("#suggest").textContent = "用这些材料整理一段作品介绍";
      panel.scrollTop = panel.scrollHeight;
    }).finally(() => {
      if (el("#run")) {
        el("#run").disabled = false;
        el("#run").textContent = "提问 ↗";
      }
    });
  }
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-helper]");
    if (trigger) return open(trigger);
    const src = e.target.closest("[data-source]");
    if (!src) return;
    let id = src.dataset.source,
      k = id[0],
      raw = id.slice(1);
    if (id === "bio") {
      alert(data.bio);
      return;
    }
    if (privateMode) {
      window.open(
        k === "w" ? "/studio?preview#w" + raw : "/notes#" + raw,
        "_blank",
        "noopener",
      );
      return;
    }
    const w = data.works.find((x) => x.id === raw);
    if (!w) return;
    panel.close();
    const filter = document.querySelector("#category")?.value;
    if (filter && filter !== w.category) {
      history.replaceState(null, "", location.pathname);
      document.querySelector("main").innerHTML =
        document.querySelector("header").outerHTML + catalogue(data);
    }
    const list = data.works.filter(
      (x) =>
        !document.querySelector("#category")?.value ||
        x.category === document.querySelector("#category").value,
    );
    document.querySelectorAll("main .piece")[list.indexOf(w)]?.click();
  });

})();
