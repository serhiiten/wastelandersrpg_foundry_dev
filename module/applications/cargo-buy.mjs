/**
 * «Купити вантаж» (author, 2026-12-15; mockup Б): the caravan's «Купити» opens this window instead of the old «+ Рядок».
 * «Назва», «Кількість», «Ціна», «Примітка»; a receipt (price × quantity, the budget before → after or what it lacks);
 * «Купити за N(к)» takes the cost off the budget (off when the budget is short), «Просто додати» takes nothing.
 * The type, «Далека» and «Пошк.» are set on the card afterwards.
 *   await askCargoBuy({ have: 40 }) → { pay: "1" | "0", name, qty, price, note } | null (× / Esc)
 */
const whole = (v, def) => {
  const t = String(v ?? "").trim();
  if (t === "") return def;
  const n = Math.round(Number(t.replace(",", ".")));
  return Number.isFinite(n) ? Math.max(0, n) : def;
};

/** What the window shows for the typed price and quantity (pure, testable): the cost, short or not, the receipt and the
 *  label of the paying button */
export function cargoBuyState({ price = "", qty = "", have = 0 } = {}) {
  const unit = whole(price, 0);
  const n = whole(qty, 1);
  const cost = unit * n;
  const caps = Math.max(0, parseInt(have, 10) || 0);
  const short = cost > caps;
  const line = (l, r, cls = "") => `<div class="pust-rcpt-ln${cls}"><span>${l}</span><i aria-hidden="true"></i><span>${r}</span></div>`;
  const budget = short
    ? `<b class="pust-spend-short">${caps}(к): бракує ${cost - caps}(к)</b>`
    : `${caps} → <b class="pust-spend-left">${caps - cost}(к)</b>`;
  return {
    cost, short, lack: short ? cost - caps : 0,
    label: `Купити за ${cost}(к)`,
    tip: short ? `У бюджеті бракує ${cost - caps}(к)` : cost > 0 ? `Списати ${cost}(к) з бюджету каравану` : "Ціни немає: нічого не списується",
    receipt: line(n > 1 ? `${unit}(к) × ${n}` : "Ціна", `Разом <b>${cost}(к)</b>`, " pust-rcpt-tot") + line("Бюджет", budget),
  };
}

/** The window's fields (pure) */
export function cargoBuyHtml(have) {
  const st = cargoBuyState({ have });
  return `<div class="pust-cgbuy">
  <label class="pust-cgbuy-f"><span>Назва</span><input type="text" name="name" placeholder="Що везете" autofocus></label>
  <div class="pust-cgbuy-two">
    <label class="pust-cgbuy-f"><span>Кількість</span><input type="text" name="qty" value="1" inputmode="numeric"></label>
    <label class="pust-cgbuy-f"><span>Ціна</span><input type="text" name="price" placeholder="за одиницю, (к)" inputmode="numeric"></label>
  </div>
  <label class="pust-cgbuy-f"><span>Примітка</span><input type="text" name="note" placeholder="Куди, кому, умови"></label>
  <div class="pust-rcpt pust-cgbuy-rcpt">${st.receipt}</div>
  <p class="pust-cgbuy-hint">Тип, «Далека» і «Пошк.» поставите на картці.</p>
</div>`;
}

export async function askCargoBuy({ have = 0 } = {}) {
  const read = (dialog) => {
    const f = dialog.element.querySelector("form") ?? dialog.element;
    const v = (n) => String(f.querySelector(`[name="${n}"]`)?.value ?? "");
    return { name: v("name"), qty: v("qty"), price: v("price"), note: v("note") };
  };
  const r = await foundry.applications.api.DialogV2.wait({
    window: { title: "Купити вантаж", icon: "fa-solid fa-coins" },
    position: { width: 400 },
    classes: ["wastelanders", "pust-spend-ask", "pust-cargo-buy"],
    content: cargoBuyHtml(have),
    modal: true,
    rejectClose: false,
    buttons: [
      { action: "pay", label: "Купити за 0(к)", icon: "fa-solid fa-coins", class: "pust-buy", default: true, callback: (ev, b, d) => ({ pay: "1", ...read(d) }) },
      { action: "free", label: "Просто додати", callback: (ev, b, d) => ({ pay: "0", ...read(d) }) },
    ],
    // the receipt and «Купити за N(к)» follow what is typed
    render: (ev, dialog) => {
      const root = dialog.element;
      const pay = root.querySelector('button[data-action="pay"]');
      const upd = () => {
        const { price, qty } = read(dialog);
        const st = cargoBuyState({ price, qty, have });
        root.querySelector(".pust-cgbuy-rcpt").innerHTML = st.receipt;
        if (pay) {
          const span = pay.querySelector("span") ?? pay;
          span.textContent = st.label;
          pay.disabled = st.short;
          pay.dataset.tooltip = st.tip;
        }
      };
      root.querySelectorAll('input[name="qty"], input[name="price"]').forEach((el) => el.addEventListener("input", upd));
      upd();
    },
  });
  if (!r || typeof r !== "object") return null;
  // Enter on a short budget would press the disabled «Купити»: the controller refuses it too, but nothing is added here
  if (r.pay === "1" && cargoBuyState({ price: r.price, qty: r.qty, have }).short) return null;
  return r;
}
