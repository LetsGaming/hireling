// Mockup behaviour only: back, closing the header menu, and filtering a list while typing.
document.addEventListener("click", (event) => {
  const back = event.target.closest("a[data-back]");
  if (back && history.length > 1) {
    event.preventDefault();
    history.back();
  }
  for (const menu of document.querySelectorAll("details.menu[open]")) {
    if (!menu.contains(event.target) || event.target.closest("a")) menu.open = false;
  }
});

document.addEventListener("input", (event) => {
  const box = event.target.closest("input[data-filter]");
  if (!box) return;
  const scope = box.closest(".screen");
  const query = box.value.trim().toLowerCase();
  const results = scope.querySelector("[data-results]");
  const idle = scope.querySelector("[data-idle]");
  let hits = 0;
  for (const row of results.querySelectorAll("li")) {
    row.hidden = !query || !row.textContent.toLowerCase().includes(query);
    if (!row.hidden) hits += 1;
  }
  results.hidden = !query;
  if (idle) idle.hidden = Boolean(query);
  scope.querySelector("[data-none]").hidden = !query || hits > 0;
});
