import {request} from "./api.js";
import {escapeHtml, icon, money} from "./ui.js";
import {actionButton, idOptions, openDialog, showError} from "./operations-common.js";

const columns = [
    ["description", "Descrição"], ["date", "Data"], ["category", "Categoria"],
    ["account", "Conta"], ["amount", "Valor"]
];

function localToday() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function transactionForm(root, ctx) {
    openDialog(root, ctx, {
        title: "Nova transação",
        content: `<label>Descrição <input name="description" placeholder="Ex. Compra no mercado"></label>
            <div class="op-form-grid">
                <div class="field"><label for="tx-type">Tipo</label><select id="tx-type" name="type"><option value="expense">Despesa</option>
                    <option value="income">Receita</option></select></div>
                <label>Valor (R$) <input type="number" name="amount" min="0" max="9999999999.99"
                    step="0.01" inputmode="decimal" placeholder="0,00" required></label>
                <label>Data <input type="date" name="date" value="${localToday()}" required></label>
                <div class="field"><label for="tx-account">Conta</label><select id="tx-account" name="account" required>${idOptions(ctx.accounts)}</select></div>
            </div><div class="field"><label for="tx-category">Categoria</label><select id="tx-category" name="category" required>${idOptions(ctx.categories)}</select></div>`,
        confirmLabel: "Salvar transação",
        successMessage: "Transação salva.",
        save: data => {
            const account = ctx.accounts.find(item => String(item.id) === data.get("account"));
            let sign = data.get("type") === "expense" ? -1 : 1;
            if (account.account_type === "credit_card") {
                sign *= -1;
            }
            return request("/transactions/", {method: "POST", body: {
                account_id: Number(account.id),
                category_id: Number(data.get("category")),
                description: data.get("description").trim() || null,
                transaction_date: data.get("date"),
                amount: sign * Number(data.get("amount"))
            }});
        }
    });
}

function editCategory(root, ctx, row) {
    openDialog(root, ctx, {
        title: "Alterar categoria",
        content: `<p class="op-record-name">${escapeHtml(row.description)}</p>
            <div class="field"><label for="tx-new-category">Nova categoria</label><select id="tx-new-category" name="category" required>
                ${idOptions(ctx.categories, row.categoryId)}</select></div>`,
        confirmLabel: "Salvar categoria",
        successMessage: "Categoria da transação atualizada.",
        fallbackFocus: "#op-search",
        save: data => request(`/transactions/${row.id}`, {
            method: "PUT", body: {category_id: Number(data.get("category"))}
        })
    });
}

function deleteTransaction(root, ctx, row) {
    openDialog(root, ctx, {
        title: "Excluir transação?",
        content: `<p>A transação <strong>${escapeHtml(row.description)}</strong> de
            <strong>${money(Math.abs(row.amount))}</strong> será excluída permanentemente.</p>`,
        confirmLabel: "Excluir transação",
        destructive: true,
        successMessage: "Transação excluída.",
        fallbackFocus: "#op-search",
        save: () => request(`/transactions/${row.id}`, {method: "DELETE"})
    });
}

function tableRows(ctx) {
    const accounts = new Map(ctx.accounts.map(item => [String(item.id), item]));
    const categories = new Map(ctx.categories.map(item => [String(item.id), item.name]));
    return ctx.transactions.map(tx => {
        const account = accounts.get(String(tx.account_id)) || tx.account;
        const amount = Number(tx.amount);
        return {
            id: tx.id,
            description: tx.description || "Sem descrição",
            date: tx.transaction_date,
            account: account?.name || "Sem conta",
            category: categories.get(String(tx.category_id)) || tx.category?.name || "Sem categoria",
            categoryId: tx.category_id,
            amount: account?.account_type === "credit_card" ? -amount : amount
        };
    });
}

function rowMarkup(row) {
    const label = row.amount < 0 ? "expense" : "income";
    const sign = row.amount > 0 ? "+" : "";
    return `<tr><th scope="row">${escapeHtml(row.description)}</th>
        <td class="op-date">${escapeHtml(row.date.split("-").reverse().join("/"))}</td>
        <td><span class="op-category">${escapeHtml(row.category)}</span></td>
        <td>${escapeHtml(row.account)}</td>
        <td class="op-amount ${label}">${sign}${money(row.amount || 0)}</td>
        <td><div class="op-row-actions">
            ${actionButton("recategorize", row.id, `Alterar categoria de ${row.description}`, "pencil")}
            ${actionButton("delete-tx", row.id, `Excluir transação ${row.description}`, "trash-2")}
        </div></td></tr>`;
}

export function renderTransactions(root, ctx) {
    const rows = tableRows(ctx);
    const ready = ctx.accounts.length > 0 && ctx.categories.length > 0;
    const pending = ctx.transactions.filter(tx => !tx.is_classified).length;
    root.innerHTML = `<header class="page-heading op-heading"><div><h1>Transações</h1>
        <p class="subtle">Consulte e organize as entradas e saídas das suas contas.</p></div>
        <button class="btn primary" id="op-new-tx" ${ready ? "" : "disabled"}>${icon("plus")}Nova transação</button></header>
        ${ready ? "" : '<p class="op-guidance">Cadastre uma conta e uma categoria para lançar transações. <a href="#contas">Gerenciar contas e categorias</a></p>'}
        <section class="panel op-panel" aria-labelledby="op-ledger-title">
            <div class="op-panel-heading"><h2 id="op-ledger-title">Histórico de transações</h2>
                <button id="op-classify" class="btn secondary" ${pending ? "" : "disabled"}>
                    ${icon("list-checks")}Classificar pendentes</button></div>
            <div class="op-filter"><label class="op-search">${icon("search")}
                <input type="search" id="op-search" aria-label="Buscar por descrição" placeholder="Buscar por descrição"></label>
                <span id="op-count" class="subtle" role="status"></span></div>
            <p class="op-error" role="alert" hidden></p>
            <div class="table-wrap op-table-wrap" tabindex="0" role="region" aria-label="Histórico de transações">
                <table class="op-table"><thead><tr>${columns.map(([key, label]) =>
                    `<th scope="col"><button type="button" data-sort="${key}">${label}<span></span></button></th>`
                ).join("")}<th scope="col">Ações</th></tr></thead><tbody></tbody></table></div>
            <div class="empty op-empty" id="op-empty" hidden></div></section>`;
    const search = root.querySelector("#op-search");
    const tbody = root.querySelector("tbody");
    const table = root.querySelector(".op-table-wrap");
    const empty = root.querySelector("#op-empty");
    const sortButtons = root.querySelectorAll("[data-sort]");
    let sortKey = "date";
    let direction = -1;

    function refreshRows() {
        const term = search.value.trim().toLocaleLowerCase("pt-BR");
        const visible = rows.filter(row => row.description.toLocaleLowerCase("pt-BR").includes(term));
        visible.sort((a, b) => {
            let difference;
            if (sortKey === "amount") {
                difference = a.amount - b.amount;
            } else {
                difference = a[sortKey].localeCompare(b[sortKey], "pt-BR");
            }
            return difference * direction;
        });
        tbody.innerHTML = visible.map(rowMarkup).join("");
        table.hidden = visible.length === 0;
        empty.hidden = visible.length > 0;
        empty.innerHTML = rows.length ? `${icon("search")}<strong>Nenhuma transação encontrada</strong>
            <p>Tente buscar outra descrição.</p>` : `${icon("arrow-left-right")}<strong>Nenhuma transação ainda</strong>
            <p>Registre um lançamento ou <a href="#importar">importe um extrato CSV</a>.</p>`;
        root.querySelector("#op-count").textContent = `${visible.length} ${visible.length === 1 ? "transação" : "transações"}`;
        for (const button of sortButtons) {
            const active = sortKey === button.dataset.sort;
            button.parentElement.setAttribute("aria-sort", active ? (direction === 1 ? "ascending" : "descending") : "none");
            button.querySelector("span").innerHTML = active ? icon(direction === 1 ? "arrow-up" : "arrow-down") : "";
        }
    }
    for (const button of sortButtons) {
        button.addEventListener("click", () => {
            if (sortKey === button.dataset.sort) {
                direction *= -1;
            } else {
                sortKey = button.dataset.sort;
                direction = 1;
            }
            refreshRows();
        });
    }
    tbody.addEventListener("click", event => {
        const button = event.target.closest("[data-action]");
        if (button) {
            const row = rows.find(item => String(item.id) === button.dataset.id);
            if (button.dataset.action === "recategorize") {
                editCategory(root, ctx, row);
            } else {
                deleteTransaction(root, ctx, row);
            }
        }
    });
    search.addEventListener("input", refreshRows);
    root.querySelector("#op-new-tx").addEventListener("click", () => transactionForm(root, ctx));
    const classify = root.querySelector("#op-classify");
    classify.addEventListener("click", async () => {
        if (!classify.disabled) {
            const errorMessage = root.querySelector('[role="alert"]');
            classify.disabled = true;
            showError(errorMessage, "");
            try {
                const result = await request("/transactions/classify-pending", {method: "POST"});
                const count = result.classificadas;
                ctx.notify(`${count} ${count === 1 ? "transação classificada" : "transações classificadas"}.`);
                await ctx.reload();
            } catch (error) {
                showError(errorMessage, error.message);
                classify.disabled = false;
            }
        }
    });
    refreshRows();
}
