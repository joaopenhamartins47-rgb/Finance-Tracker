import {escapeHtml, icon} from "./ui.js";

export function idOptions(items, selectedId) {
    const names = new Map();
    for (const item of items) {
        names.set(item.name, (names.get(item.name) || 0) + 1);
    }
    const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return sorted.map(item => {
        const selected = String(item.id) === String(selectedId) ? " selected" : "";
        let label = item.name;
        if (names.get(item.name) > 1) {
            label += ` (#${item.id})`;
        }
        return `<option value="${escapeHtml(String(item.id))}"${selected}>${escapeHtml(label)}</option>`;
    }).join("");
}

export function actionButton(action, id, label, iconName) {
    const title = escapeHtml(label);
    const buttonId = escapeHtml(`op-${action}-${id}`);
    return `<button type="button" class="btn icon-button op-action" id="${buttonId}"
        data-action="${action}" data-id="${escapeHtml(String(id))}"
        aria-label="${title}" title="${title}">${icon(iconName)}</button>`;
}

export function showError(element, message) {
    element.textContent = message;
    element.hidden = !message;
}

export function openDialog(root, ctx, options) {
    const trigger = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "op-dialog";
    dialog.setAttribute("aria-labelledby", "op-dialog-title");
    dialog.innerHTML = `<form>
        <header><h2 id="op-dialog-title">${escapeHtml(options.title)}</h2>
            <button type="button" class="btn icon-button" data-close aria-label="Fechar">${icon("x")}</button></header>
        <div class="op-dialog-body">${options.content}
            <p class="op-error" role="alert" hidden></p></div>
        <footer><button type="button" class="btn secondary" data-close>${options.save ? "Cancelar" : "Voltar"}</button>
            ${options.save ? `<button type="submit" class="btn ${options.destructive ? "op-danger" : "primary"}">
                ${escapeHtml(options.confirmLabel)}</button>` : ""}</footer>
    </form>`;
    const form = dialog.querySelector("form");
    const submit = form.querySelector('[type="submit"]');
    const errorMessage = form.querySelector('[role="alert"]');
    let busy = false;

    dialog.addEventListener("cancel", event => {
        if (busy) {
            event.preventDefault();
        }
    });
    dialog.addEventListener("close", () => dialog.remove(), {once: true});
    for (const button of dialog.querySelectorAll("[data-close]")) {
        button.addEventListener("click", () => {
            if (!busy) {
                dialog.close();
            }
        });
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!busy && options.save) {
            busy = true;
            submit.disabled = true;
            showError(errorMessage, "");
            form.setAttribute("aria-busy", "true");
            const data = new FormData(form);
            try {
                await options.save(data);
            } catch (error) {
                showError(errorMessage, error.message);
                busy = false;
            }
            if (busy) {
                const restoreId = trigger?.id;
                const route = location.hash;
                dialog.close();
                ctx.notify(options.successMessage);
                await ctx.reload();
                if (location.hash === route) {
                    const target = document.getElementById(restoreId) || document.querySelector(
                        "#conteudo " + (options.fallbackFocus || "h1")
                    );
                    target?.focus({preventScroll: true});
                }
            } else {
                submit.disabled = false;
                form.removeAttribute("aria-busy");
            }
        }
    });
    root.append(dialog);
    dialog.showModal();
    const firstControl = options.destructive ? form.querySelector("footer [data-close]") : form.querySelector("input, select, a");
    firstControl?.focus();
}
