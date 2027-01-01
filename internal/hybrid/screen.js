"use strict";
const byId = id => document.getElementById(id);
const initial = JSON.parse(byId("initial").textContent);
const buttons = [...document.querySelectorAll("button")];

function add(parent, tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function order(target, deck) {
  target.replaceChildren();
  deck.forEach(({ title, score, minutes }, index) => {
    const row = add(target, "article");
    add(row, "strong", (index + 1) + ". " + title);
    add(row, "p", "Priority " + score + " · " + minutes + " min");
  });
}

function render(data, mode, pending = false) {
  const { predictions, rules, hybrid } = data;
  const ready = predictions.length > 0;
  const offline = mode === "offline";
  buttons.forEach(button => {
    button.disabled = pending;
    button.setAttribute("aria-pressed", String(button.id === mode));
  });
  const name = byId(mode).textContent;
  byId("status").textContent = pending ? name + " · Requesting predictions…"
    : offline ? "Offline · Local rules only. No inference requested."
    : ready ? name + " · " + data.model : name + " unavailable · Rules-only fallback";
  byId("source").textContent = ready ? "Hybrid ranking" : "Rules only";
  order(byId("final"), hybrid);
  const forest = byId("forest");
  forest.replaceChildren();
  byId("why").textContent = "Rules determine eligibility. ML can only separate challenges with the same priority.";
  if (!ready) {
    add(forest, "p", pending ? "Waiting for all candidates…" : "No predictions applied.");
    return;
  }
  const labels = rules.map(({ id, title }) => {
    const { values, label } = predictions.find(p => p.id === id);
    const row = add(forest, "article");
    add(row, "strong", title + " · " + label);
    values.forEach((value, i) => {
      const line = add(row, "label", ["Easy", "Medium", "Hard"][i]);
      add(line, "progress").value = value;
      add(line, "span", (value * 100).toFixed(2) + "%");
    });
    return label;
  });
  const same = rules.every(({ id }, i) => hybrid[i].id === id);
  const tie = rules[1].score === rules[2].score && labels[1] === labels[2];
  byId("why").textContent = !same ? "ML resolved a rule priority tie. Eligibility and unequal priorities remain fixed."
    : tie ? `Order unchanged. ${rules[1].title} and ${rules[2].title} share priority ${rules[1].score} and both predict ${labels[1]}. Confidence differences do not break ties. The shorter task stays first.`
    : "Order unchanged. The predicted classes did not reverse any tied priorities.";
}

byId("time").textContent = initial.minutes;
order(byId("rules"), initial.rules);
for (const { title, reason } of initial.excluded) {
  const row = add(byId("excluded"), "div");
  add(row, "strong", title);
  add(row, "p", reason);
}
render(initial, "offline");
for (const button of buttons) {
  button.onclick = async () => {
    const mode = button.id;
    if (mode === "offline") return render(initial, mode);
    render(initial, mode, true);
    try {
      const response = await fetch("/" + mode, {
        method: "POST", headers: { "X-GreenQuest": "present" },
        signal: AbortSignal.timeout(110000), redirect: "error", credentials: "omit",
      });
      render(response.ok ? await response.json() : initial, mode);
    } catch {
      render(initial, mode);
    }
  };
}
