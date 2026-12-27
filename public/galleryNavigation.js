function casePath(slug        , category = "") {
  const query = category ? "?" + new URLSearchParams({ category }) : "";
  return `/project/${encodeURIComponent(slug)}${query}`;
}

function galleryPath(slug        , category = "") {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  params.set("project", slug);
  return `/projects?${params}`;
}
