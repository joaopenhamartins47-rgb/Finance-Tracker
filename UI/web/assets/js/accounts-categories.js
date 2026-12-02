import {request} from "./api.js";
import {escapeHtml, icon} from "./ui.js";
import {actionButton, openDialog} from "./operations-common.js";

function accountForm(root, ctx, account) {
    const isCredit = account?.account_type === "credit_card";
    openDialog(root, ctx, {
        title: account ? "Editar conta" : "Nova conta",
        content: `<label>Nome da conta <input name="name" minlength="3" maxlength="30"
                placeholder="Ex. Conta principal" value="${escapeHtml(account?.name || "")}" required></label>
            <label>Tipo de conta <select name="type">
                <option value="checking">Conta corrente</option>
                <option value="credit_card" ${isCredit ? "selected" : ""}>Cartão de crédito</option>
            </select></label>`,
        confirmLabel: "Salvar conta",
        successMessage: account ? "Conta atualizada." : "Conta criada.",
        save: data => {
            const name = data.get("name").trim();
            if (name.length < 3) {
                throw new Error("Use pelo menos três caracteres no nome da conta.");
            }
            return request(account ? `/account/${account.id}` : "/account/", {
                method: account ? "PUT" : "POST",
                body: {name, account_type: data.get("type")}
            });
        }
    });
}

function categoryForm(root, ctx, category) {
    openDialog(root, ctx, {
        title: category ? "Editar categoria" : "Nova categoria",
        content: `<label>Nome da categoria <input name="name" required placeholder="Ex. Viagens"
            value="${escapeHtml(category?.name || "")}"></label>`,
        confirmLabel: "Salvar categoria",
        successMessage: category ? "Categoria atualizada." : "Categoria criada.",
        save: data => {
            const name = data.get("name").trim();
            if (!name) {
                throw new Error("Informe o nome da categoria.");
            }
            return request(category ? `/category/${category.id}` : "/category/", {
                method: category ? "PUT" : "POST", body: {name}
            });
        }
    });
}

function deleteAccount(root, ctx, account) {
    const count = ctx.transactions.filter(tx => String(tx.account_id) === String(account.id)).length;
    const noun = count === 1 ? "transação vinculada" : "transações vinculadas";
    openDialog(root, ctx, {
        title: "Excluir conta?",
        content: `<p>A conta <strong>${escapeHtml(account.name)}</strong> e todas as suas transações
            serão excluídas permanentemente.</p><p class="op-guidance op-danger-note">${count} ${noun} a esta conta.</p>`,
        confirmLabel: "Excluir conta",
        destructive: true,
        successMessage: "Conta excluída.",
        fallbackFocus: "#op-new-account",
        save: () => request(`/account/${account.id}`, {method: "DELETE"})
    });
}

function deleteCategory(root, ctx, category, count) {
    if (count > 0) {
        openDialog(root, ctx, {
            title: "Categoria em uso",
            content: `<p><strong>${escapeHtml(category.name)}</strong> está vinculada a
                ${count} ${count === 1 ? "transação" : "transações"}. Altere a categoria dos lançamentos
                para poder excluí-la.</p><a href="#transacoes">Ver transações</a>`
        });
    } else {
        openDialog(root, ctx, {
            title: "Excluir categoria?",
            content: `<p>A categoria <strong>${escapeHtml(category.name)}</strong> será excluída permanentemente.</p>`,
            confirmLabel: "Excluir categoria",
            destructive: true,
            successMessage: "Categoria excluída.",
            fallbackFocus: "#op-new-category",
            save: () => request(`/category/${category.id}`, {method: "DELETE"})
        });
    }
}

function accountRow(account) {
    const isCredit = account.account_type === "credit_card";
    return `<li class="op-account-row"><span class="op-account-icon ${isCredit ? "credit" : ""}">
        ${icon(isCredit ? "credit-card" : "landmark")}</span>
        <div class="op-item-copy"><strong>${escapeHtml(account.name)}</strong>
            <small>${isCredit ? "Cartão de crédito" : "Conta corrente"}</small></div>
        <div class="op-row-actions">
            ${actionButton("edit-account", account.id, `Editar conta ${account.name}`, "pencil")}
            ${actionButton("delete-account", account.id, `Excluir conta ${account.name}`, "trash-2")}
        </div></li>`;
}

function categoryRow(category, counts) {
    const count = counts.get(String(category.id)) || 0;
    return `<li class="op-category-row"><div class="op-item-copy"><strong>${escapeHtml(category.name)}</strong>
        <small>${count} ${count === 1 ? "transação" : "transações"}</small></div>
        <div class="op-row-actions">
            ${actionButton("edit-category", category.id, `Editar categoria ${category.name}`, "pencil")}
            ${actionButton("delete-category", category.id, `Excluir categoria ${category.name}`, "trash-2")}
        </div></li>`;
}

export function renderAccounts(root, ctx) {
    const counts = new Map();
    for (const tx of ctx.transactions) {
        const key = String(tx.category_id);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    const accounts = [...ctx.accounts].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const categories = [...ctx.categories].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    root.innerHTML = `<header class="page-heading op-heading"><div><h1>Contas e categorias</h1>
        <p class="subtle">Gerencie as contas e categorias usadas nos seus lançamentos.</p></div></header>
        <div class="op-management">
        <section class="panel op-panel"><div class="op-panel-heading"><h2>Contas</h2>
            <button id="op-new-account" class="btn primary">${icon("plus")}Nova conta</button></div>
            ${accounts.length ? `<ul class="op-items">${accounts.map(accountRow).join("")}</ul>` :
                `<div class="empty op-empty">${icon("landmark")}<strong>Nenhuma conta cadastrada</strong>
                    <p>Adicione uma conta corrente ou um cartão de crédito.</p></div>`}</section>
        <section class="panel op-panel"><div class="op-panel-heading"><h2>Categorias</h2>
            <button id="op-new-category" class="btn secondary">${icon("plus")}Nova categoria</button></div>
            ${categories.length ? `<ul class="op-items">${categories.map(category => categoryRow(category, counts)).join("")}</ul>` :
                `<div class="empty op-empty">${icon("tags")}<strong>Nenhuma categoria cadastrada</strong>
                    <p>Crie uma categoria para organizar suas transações.</p></div>`}</section></div>`;
    root.querySelector("#op-new-account").addEventListener("click", () => accountForm(root, ctx));
    root.querySelector("#op-new-category").addEventListener("click", () => categoryForm(root, ctx));
    root.querySelector(".op-management").addEventListener("click", event => {
        const button = event.target.closest("[data-action]");
        if (button) {
            const id = button.dataset.id;
            if (button.dataset.action.endsWith("-account")) {
                const account = accounts.find(item => String(item.id) === id);
                if (button.dataset.action === "edit-account") {
                    accountForm(root, ctx, account);
                } else {
                    deleteAccount(root, ctx, account);
                }
            } else {
                const category = categories.find(item => String(item.id) === id);
                if (button.dataset.action === "edit-category") {
                    categoryForm(root, ctx, category);
                } else {
                    deleteCategory(root, ctx, category, counts.get(id) || 0);
                }
            }
        }
    });
}
