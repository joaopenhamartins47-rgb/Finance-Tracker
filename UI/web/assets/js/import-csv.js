import {request} from "./api.js";
import {escapeHtml, icon} from "./ui.js";
import {idOptions, showError} from "./operations-common.js";

function previewRows(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    let index = 0;
    while (index < text.length && rows.length < 6) {
        const char = text[index];
        if (char === '"') {
            if (quoted && text[index + 1] === '"') {
                field += '"';
                index += 1;
            } else if (quoted || field === "") {
                quoted = !quoted;
            } else {
                field += char;
            }
        } else if (!quoted && char === ",") {
            row.push(field);
            field = "";
        } else if (!quoted && (char === "\n" || char === "\r")) {
            row.push(field);
            if (row.length > 1 || row[0].trim()) rows.push(row);
            row = [];
            field = "";
            if (char === "\r" && text[index + 1] === "\n") index += 1;
        } else {
            field += char;
        }
        index += 1;
    }
    if (quoted) throw new Error("Confira as aspas nas colunas do CSV.");
    if (rows.length < 6 && (row.length || field.trim())) rows.push([...row, field]);
    return rows;
}

function makePreview(rows) {
    const headers = rows[0] || [];
    const columns = [["date", "Data"], ["title", "Descrição"], ["amount", "Valor"]];
    const positions = columns.map(([key]) => headers.indexOf(key));
    if (positions.includes(-1)) throw new Error("Use um extrato CSV com as colunas date, title e amount.");
    if (rows.length === 1) throw new Error("O arquivo contém o cabeçalho e nenhuma transação.");
    const body = rows.slice(1).map(row => `<tr>${positions.map(position =>
        `<td>${escapeHtml(row[position])}</td>`).join("")}</tr>`).join("");
    return `<div class="table-wrap" tabindex="0" role="region" aria-label="Amostra do extrato">
        <table class="op-table" aria-label="Amostra do extrato"><thead><tr>${columns.map(([, label]) =>
        `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function renderImport(root, context) {
    root.innerHTML = `<header class="page-heading"><div><h1>Importar extrato</h1>
        <p class="subtle">Adicione os lançamentos de um extrato CSV do Nubank.</p></div></header>
        ${context.accounts.length ? `<div class="import-grid"><section class="panel import-panel">
        <h2>Selecionar arquivo</h2><form>
            <div class="field"><label for="import-account">Conta de destino</label>
                <select id="import-account" name="account_id" required>${idOptions(context.accounts)}</select></div>
            <label class="import-drop">${icon("file-spreadsheet")}<strong data-filename>Escolher extrato CSV</strong>
                <small>Selecione ou arraste um arquivo .csv</small>
                <input aria-label="Selecionar extrato CSV" type="file" accept=".csv,text/csv"></label>
            <p class="op-error" role="alert" hidden></p>
            <button type="submit" class="btn primary" disabled>${icon("upload")}Confirmar importação</button>
        </form><div class="import-result" role="status" hidden></div></section>
        <section class="panel import-panel import-preview"><h2>Prévia da importação</h2>
            <div data-preview><p class="subtle">As primeiras linhas do extrato aparecem aqui.</p></div>
        </section></div>` : `<section class="panel empty op-empty">${icon("landmark")}<h2>Adicione uma conta primeiro</h2>
            <p>O extrato será vinculado à conta selecionada.</p>
            <a class="btn primary" href="#contas">Gerenciar contas</a></section>`}`;

    const form = root.querySelector("form");
    if (form) {
        const input = form.querySelector("input");
        const drop = form.querySelector(".import-drop");
        const filename = form.querySelector("[data-filename]");
        const preview = root.querySelector("[data-preview]");
        const submit = form.querySelector("button");
        const errorBox = form.querySelector("[role=alert]");
        const resultBox = root.querySelector(".import-result");
        let selectedFile = null;
        let revision = 0;
        let busy = false;

        async function selectFile(file) {
            const selection = ++revision;
            selectedFile = null;
            submit.disabled = true;
            resultBox.hidden = true;
            showError(errorBox, "");
            filename.textContent = file?.name || "Escolher extrato CSV";
            preview.innerHTML = '<p class="subtle">As primeiras linhas do extrato aparecem aqui.</p>';
            if (file) {
                try {
                    if (!file.name.toLowerCase().endsWith(".csv")) throw new Error("Selecione um arquivo .csv.");
                    const rows = previewRows(await file.text());
                    if (selection === revision) {
                        preview.innerHTML = makePreview(rows);
                        selectedFile = file;
                        submit.disabled = false;
                    }
                } catch (error) {
                    if (selection === revision) showError(errorBox, error.message);
                }
            }
        }

        input.addEventListener("change", () => selectFile(input.files[0]));
        drop.addEventListener("dragover", event => {
            event.preventDefault();
            if (!busy) drop.classList.add("dragging");
        });
        drop.addEventListener("dragleave", () => drop.classList.remove("dragging"));
        drop.addEventListener("drop", event => {
            event.preventDefault();
            drop.classList.remove("dragging");
            if (!busy) selectFile(event.dataTransfer.files[0]);
        });
        form.addEventListener("submit", async event => {
            event.preventDefault();
            if (selectedFile && !busy) {
                const body = new FormData(form);
                body.set("file", selectedFile);
                busy = true;
                input.disabled = true;
                submit.disabled = true;
                form.setAttribute("aria-busy", "true");
                showError(errorBox, "");
                try {
                    const {importadas, duplicadas} = await request("/transactions/import-csv", {method:"POST", body});
                    resultBox.hidden = false;
                    resultBox.innerHTML = `${icon("check-check")}<div><strong>Importação concluída</strong>
                        <p>${importadas} ${importadas === 1 ? "transação importada" : "transações importadas"} ·
                        ${duplicadas} ${duplicadas === 1 ? "duplicada" : "duplicadas"}</p>
                        <a href="#transacoes">Ver transações</a></div>`;
                    input.value = "";
                    selectedFile = null;
                } catch (error) {
                    showError(errorBox, error.message);
                } finally {
                    busy = false;
                    input.disabled = false;
                    submit.disabled = !selectedFile;
                    form.removeAttribute("aria-busy");
                }
            }
        });
    }
}
