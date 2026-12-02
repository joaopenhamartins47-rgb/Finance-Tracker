const currency = new Intl.NumberFormat("pt-BR", {style: "currency", currency: "BRL"});
const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

export function money(value) {
  return currency.format(value);
}

export function icon(name) {
  if (!/^[a-z0-9-]+$/.test(name)) {
    throw new Error("Nome de ícone inválido.");
  }
  return `<span class="icon" aria-hidden="true" style="--icon:url('/app/assets/icons/${name}.svg')"></span>`;
}

export function brand(href) {
  return `<a class="brand" href="${href}" aria-label="Finance Tracker"><img src="/app/assets/brand.svg" alt="" width="38" height="38">Finance Tracker</a>`;
}

export function passwordField(id, label, autocomplete, minimum = 0) {
  return `<div class="field"><label for="${id}">${label}</label><div class="input-with-action">
    <input type="password" id="${id}" name="${id}" autocomplete="${autocomplete}" required minlength="${minimum}">
    <button type="button" class="reveal" data-password="${id}" aria-label="Mostrar senha" aria-pressed="false">${icon("eye")}</button>
  </div></div>`;
}

export function bindPasswordButtons(root) {
  root.querySelectorAll("[data-password]").forEach(button => {
    button.addEventListener("click", () => {
      const input = root.querySelector("#" + button.dataset.password);
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      button.setAttribute("aria-pressed", String(reveal));
      button.setAttribute("aria-label", reveal ? "Ocultar senha" : "Mostrar senha");
      button.innerHTML = icon(reveal ? "eye-off" : "eye");
    });
  });
}

export function bindSubmit(form, action) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    const errorBox = form.querySelector("[role=alert]");
    if (!button.disabled) {
      button.disabled = true;
      form.setAttribute("aria-busy", "true");
      errorBox.textContent = "";
      try {
        await action(new FormData(form));
      } catch (error) {
        errorBox.textContent = error.message;
      } finally {
        button.disabled = false;
        form.removeAttribute("aria-busy");
      }
    }
  });
}
