const stances = [1, 2, 3, 4];
const find = (list, id) => list.find((x) => x.id === id),
  refs = (t) => [...t.matchAll(/【([0-9]+)】/g)].map((x) => x[1]);
function validate(d) {
  const fail = () => {
      throw Error("格式或关联不正确");
    },
    str = (s) => typeof s === "string",
    non = (s) => str(s) && s.trim(),
    num = (n) => Number.isSafeInteger(n) && n > 0 && n < 1e12;
  if (d?.v !== 1 || !Array.isArray(d.q) || !Array.isArray(d.m)) fail();
  if (d.folders === undefined) d.folders = [];
  if (
    !Array.isArray(d.folders) ||
    !d.folders.every(non) ||
    new Set(d.folders).size !== d.folders.length
  )
    fail();
  for (const m of d.m) {
    if (m.folder === undefined) m.folder = "";
    if (m.fav === undefined) m.fav = false;
    if (
      (m.folder !== "" && !d.folders.includes(m.folder)) ||
      typeof m.fav !== "boolean"
    )
      fail();
  }
  const ids = new Set();
  for (const x of [...d.m, ...d.q]) {
    if (
      !str(x.id) ||
      !/^[a-z0-9-]{1,60}$/.test(x.id) ||
      ids.has(x.id) ||
      typeof x.sample !== "boolean"
    )
      fail();
    ids.add(x.id);
  }
  for (const m of d.m)
    if (
      !str(m.text) ||
      !str(m.source) ||
      !(non(m.text) || non(m.source)) ||
      !Array.isArray(m.tags) ||
      !m.tags.every(non)
    )
      fail();
  const mids = new Set(d.m.map((m) => m.id));
  for (const q of d.q) {
    if (
      !non(q.title) ||
      !str(q.answer) ||
      typeof q.done !== "boolean" ||
      !num(q.next) ||
      !Array.isArray(q.links)
    )
      fail();
    const ns = new Set(),
      ms = new Set();
    for (const l of q.links) {
      if (
        !mids.has(l.id) ||
        ms.has(l.id) ||
        !num(l.n) ||
        l.n >= q.next ||
        ns.has(l.n) ||
        !Number.isInteger(l.s) ||
        !stances[l.s]
      )
        fail();
      ms.add(l.id);
      ns.add(l.n);
    }
    if (
      q.done &&
      (!non(q.answer) ||
        refs(q.answer).some((n) => !ns.has(+n) || String(+n) !== n))
    )
      fail();
  }
  return d;
}
module.exports = validate;
