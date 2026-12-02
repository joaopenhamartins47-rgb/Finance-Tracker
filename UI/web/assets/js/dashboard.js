import { escapeHtml, icon, money } from "./ui.js";
import { calculateDashboard, movementByMonth, normalizeTransactions } from "./dashboard-data.js";

const calendarDay = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const fullCalendarDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const calendarMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const compareText = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const pine = "#1e5a46";
const copper = "#b56843";
const palette = [pine, "#b77952", "#748b74", "#e1b27d"];
const dayMilliseconds = 86400000;
let chartLoader;
let charts = [];
let renderVersion = 0;

function currency(cents) {
    return money(cents / 100);
}

function dateText(value) {
    const parts = value.split("-");
    return parts.length === 3 ? [parts[2], parts[1], parts[0]].join("/") : "Sem data";
}

function datedPoints(days) {
    return days.map(day => ({...day, x: Date.parse(day.name + "T00:00:00Z") / dayMilliseconds}));
}

function cashTimeline(points) {
    const timeline = [];
    let previous;
    for (const point of points) {
        if (previous && point.x - previous.x > 1) {
            timeline.push({x: previous.x + 1, income: 0, expenses: 0, count: 0});
            if (point.x - previous.x > 2) {
                timeline.push({x: point.x - 1, income: 0, expenses: 0, count: 0});
            }
        }
        timeline.push(point);
        previous = point;
    }
    return timeline;
}

function monthText(value) {
    return calendarMonth.format(new Date(value + "-01T12:00:00"));
}

function countText(count, singular, plural) {
    return count + " " + (count === 1 ? singular : plural);
}

function loadCharts() {
    if (!chartLoader) {
        chartLoader = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "/app/assets/vendor/chart.umd.min.js";
            script.onload = () => resolve(window.Chart);
            script.onerror = () => {
                chartLoader = undefined;
                script.remove();
                reject(new Error("Falha ao carregar os gráficos."));
            };
            document.head.append(script);
        });
    }
    return chartLoader;
}

export function clearDashboard() {
    renderVersion += 1;
    charts.forEach(chart => chart.destroy());
    charts = [];
}

function heading(months, selectedMonth) {
    const options = [...months].reverse().map(month =>
        `<option value="${escapeHtml(month.name)}" ${selectedMonth === month.name ? "selected" : ""}>${escapeHtml(monthText(month.name))}</option>`
    ).join("");
    const filter = months.length ? `
        <label class="dash-period">
            ${icon("calendar-days")}
            <span class="dash-sr">Período do painel</span>
            <select data-period><option value="">Todo o período</option>${options}</select>
            ${icon("chevron-down")}
        </label>` : "";
    return `<div class="dash-heading"><div><h1>Visão geral</h1>
        <p>Resumo da movimentação das suas contas.</p></div>${filter}</div>`;
}

function summaryMetric(label, value, glyph, tone, caption) {
    return `<div class="dash-metric ${tone}">
        <div class="dash-metric-label"><span>${icon(glyph)}</span>${label}</div>
        <strong>${value}</strong><small>${caption}</small></div>`;
}

function summary(report) {
    return `<section class="dash-summary" aria-label="Resumo financeiro">
        ${summaryMetric("Saldo líquido", currency(report.balance), "wallet", "dash-balance", "Entradas menos saídas")}
        <div class="dash-secondary-metrics">
            ${summaryMetric("Entradas", currency(report.income), "arrow-down-left", "dash-income", "Receitas e pagamentos")}
            ${summaryMetric("Saídas", currency(report.expenses), "arrow-up-right", "dash-expense", countText(report.expenseCount, "despesa", "despesas"))}
            ${summaryMetric("Taxa de poupança", percent.format(report.savingRate), "piggy-bank", "dash-saving", "Do total de entradas")}
        </div></section>`;
}

function emptyDashboard(hasAccount) {
    const next = hasAccount ? "#transacoes" : "#contas";
    const label = hasAccount ? "Lançar transação" : "Criar conta";
    const description = hasAccount ? "Registre uma transação ou importe o extrato da sua conta para acompanhar suas finanças."
        : "Crie sua primeira conta para registrar transações e acompanhar suas finanças.";
    return `<section class="panel dash-empty"><div class="dash-empty-art" aria-hidden="true">
        <span>${icon("chart-no-axes-combined")}</span></div>
        <div><h2>Nenhuma movimentação ainda</h2><p>${description}</p>
        <div class="dash-actions"><a class="btn primary" href="${next}">${icon("plus")}${label}</a>
        ${hasAccount ? `<a class="btn secondary" href="#importar">${icon("upload")}Importar CSV</a>` : ""}
        </div></div></section>`;
}

function dataTable(label, headers, rows) {
    const cells = rows.map(row => `<tr>${row.map(value => `<td>${escapeHtml(String(value))}</td>`).join("")}</tr>`).join("");
    return `<div class="table-wrap dash-table-wrap" tabindex="0" role="region" aria-label="${label}">
        <table aria-label="${label}"><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join("")}</tr></thead>
        <tbody>${cells}</tbody></table></div>`;
}

function sourceTable(label, headers, rows) {
    return `<details class="dash-source"><summary>${icon("table-2")}Ver dados em tabela</summary>${dataTable(label, headers, rows)}</details>`;
}

function legend(entries) {
    return `<div class="dash-legend">${entries.map(([color, name]) =>
        `<span><i aria-hidden="true" style="--series-color:${color}"></i>${escapeHtml(name)}</span>`
    ).join("")}</div>`;
}

function chartFrame(id, name, style = "") {
    return `<div class="dash-chart ${style}"><canvas data-chart="${id}" role="img" aria-label="${name}"></canvas></div>`;
}

function cashFlow(report) {
    const rows = report.days.map(day => [dateText(day.name), currency(day.income), currency(day.expenses)]);
    return `<section class="panel dash-chart-panel dash-flow">
        <div class="dash-panel-header"><div><h2>Fluxo de caixa</h2><p>Entradas e saídas por dia</p></div></div>
        ${legend([[pine, "Entradas"], [copper, "Saídas"]])}
        ${chartFrame("cash", "Evolução diária de entradas e saídas")}
        ${sourceTable("Fluxo de caixa por dia", ["Data", "Entradas", "Saídas"], rows)}</section>`;
}

function categorySlices(categories) {
    const slices = categories.slice(0, 4);
    if (categories.length > 4) {
        const remaining = categories.slice(3);
        slices.splice(3, 1, {
            name: `Demais categorias (${remaining.length})`,
            total: remaining.reduce((total, category) => total + category.total, 0)
        });
    }
    return slices;
}

function categoriesPanel(report, slices) {
    const entries = slices.map((category, index) =>
        `<li><i style="--series-color:${palette[index]}"></i><span>${escapeHtml(category.name)}</span>
            <strong title="${currency(category.total)}">${percent.format(category.total / report.expenses)}</strong></li>`
    ).join("");
    const chart = `<div class="dash-ring">${chartFrame("categories", "Participação de cada categoria nas despesas", "dash-donut")}
        <div class="dash-ring-label"><small>Total de saídas</small><strong>${currency(report.expenses)}</strong></div></div>
        <ul class="dash-series">${entries}</ul><a class="dash-inline-link" href="#dash-category-detail" data-category-detail>
            Detalhar categorias ${icon("arrow-down")}</a>`;
    return `<section class="panel dash-chart-panel dash-category">
        <div class="dash-panel-header"><div><h2>Despesas por categoria</h2><p>Distribuição das saídas</p></div></div>
        ${report.expenses ? chart : '<p class="dash-inline-empty">Nenhuma despesa no período.</p>'}</section>`;
}

function statistics(report) {
    const facts = [
        ["Maior despesa", currency(report.topExpenses[0]?.cents ?? 0)],
        ["Menor despesa", currency(report.smallestExpense)],
        ["Média por despesa", currency(report.averageExpense)],
        ["Número de despesas", report.expenseCount],
        ["Média por transação", currency(report.average)],
        ["Maior transação", currency(report.largest?.cents ?? 0), report.largest?.description],
        ["Dias com movimentação", report.days.length],
        ["Transações por dia ativo", decimal.format(report.dailyAverage)]
    ];
    return `<section class="panel dash-report"><h2>Estatísticas do período</h2><dl class="dash-facts">${facts.map(([label, value, hint]) =>
        `<div><dt>${label}</dt><dd>${value}${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</dd></div>`
    ).join("")}</dl></section>`;
}

function categoryDetail(report) {
    const rows = report.categories.map(entry => [entry.name, entry.count, currency(entry.total), currency(entry.max), currency(entry.total / entry.count)]);
    const facts = rows.length ? `<div class="dash-pair"><div>Mais frequente <strong>${escapeHtml(report.frequentCategory)}</strong></div>
        <div>Maior gasto total <strong>${escapeHtml(report.largestCategory)}</strong></div></div>` : "";
    return `<section class="panel dash-report" id="dash-category-detail" tabindex="-1"><h2>Análise por categoria</h2>
        ${facts}${rows.length ? dataTable("Análise de despesas por categoria", ["Categoria", "Despesas", "Total", "Maior gasto", "Média"], rows)
            : '<p class="dash-inline-empty">Nenhuma despesa no período.</p>'}</section>`;
}

function changeText(previous, current) {
    let change = "Sem base";
    if (previous > 0) {
        const ratio = (current - previous) / previous;
        change = (ratio > 0 ? "+" : "") + percent.format(ratio);
    }
    return change;
}

function monthlyComparison(months, selected) {
    const eligible = months.filter(month => !selected || month.name <= selected);
    const [before, current] = eligible.slice(-2);
    let content = '<p class="dash-inline-empty">A comparação aparece quando há movimentação em pelo menos dois meses.</p>';
    if (before && current) {
        const values = [["Entradas", "income"], ["Saídas", "expenses"]].map(([label, key]) =>
            [label, currency(before[key]), currency(current[key]), changeText(before[key], current[key])]
        );
        const titles = ["Natureza", escapeHtml(monthText(before.name)), escapeHtml(monthText(current.name)), "Variação"];
        content = dataTable("Comparativo entre os dois meses mais recentes com movimentação", titles, values);
    }
    return `<section class="panel dash-report"><h2>Comparativo mensal</h2>${content}</section>`;
}

function topExpenses(report) {
    const rows = report.topExpenses.map(row => [dateText(row.date), row.description, row.category, row.account, currency(row.cents)]);
    return `<section class="panel dash-report"><h2>As cinco maiores despesas</h2>
        ${rows.length ? dataTable("As cinco maiores despesas", ["Data", "Descrição", "Categoria", "Conta", "Valor"], rows)
            : '<p class="dash-inline-empty">Nenhuma despesa no período.</p>'}</section>`;
}

function activityPanels(report) {
    const volumeRows = report.days.map(day => [dateText(day.name), day.count]);
    const accountRows = report.accounts.map(account => [account.name, currency(account.income), currency(account.expenses)]);
    const manual = report.count - report.classified;
    return `<div class="dash-analytics-grid">
        <section class="panel dash-chart-panel"><h2>Volume diário</h2><p class="dash-caption">Quantidade de transações</p>
        ${chartFrame("volume", "Quantidade de transações em cada dia", "dash-short")}
        ${sourceTable("Volume diário de transações", ["Data", "Transações"], volumeRows)}</section>
        <section class="panel dash-chart-panel"><h2>Movimentação por conta</h2>
        ${legend([[pine, "Entradas"], [copper, "Saídas"]])}
        <div class="dash-account-scroll" tabindex="0" role="region" aria-label="Gráfico de movimentação por conta">
        <div style="--account-chart-height:${Math.max(166, report.accounts.length * 44 + 45)}px">
        ${chartFrame("accounts", "Entradas e saídas por conta", "dash-accounts-chart")}</div></div>
        ${sourceTable("Movimentação por conta", ["Conta", "Entradas", "Saídas"], accountRows)}</section></div>
        <section class="panel dash-report dash-classification"><div><h2>Classificação automática</h2>
        <dl class="dash-class-list"><div><dt><i style="--series-color:${pine}"></i>Automática</dt><dd>${countText(report.classified, "transação", "transações")}</dd></div>
        <div><dt><i style="--series-color:#c6cabe"></i>Manual ou pendente</dt><dd>${countText(manual, "transação", "transações")}</dd></div></dl></div>
        <div class="dash-ring">${chartFrame("classification", "Proporção entre classificação automática e manual ou pendente", "dash-donut")}
        <div class="dash-ring-label"><strong>${percent.format(report.classified / report.count)}</strong><small>Automática</small></div></div></section>`;
}

const ledgerColumns = [
    ["date", "Data"], ["description", "Descrição"], ["category", "Categoria"],
    ["account", "Conta"], ["nature", "Natureza"], ["cents", "Valor"]
];

function ledgerPanel() {
    return `<section class="panel dash-report"><div class="dash-panel-header"><h2>Análise de transações</h2>
        <label class="dash-search">${icon("search")}<span class="dash-sr">Pesquisar na análise de transações</span>
        <input type="search" placeholder="Pesquisar na tabela" data-search></label></div>
        <div class="table-wrap dash-table-wrap" tabindex="0" role="region" aria-label="Análise individual de transações">
        <table aria-label="Análise individual de transações"><thead><tr>${ledgerColumns.map(([key, title]) =>
            `<th scope="col" data-column="${key}"><button type="button" data-sort="${key}">${title}${icon("chevrons-up-down")}</button></th>`
        ).join("")}</tr></thead><tbody data-entries></tbody></table></div>
        <div class="dash-pagination"><span role="status" data-count></span><div>
        <button type="button" class="btn icon-button" data-previous aria-label="Página anterior">${icon("chevron-left")}</button>
        <button type="button" class="btn icon-button" data-next aria-label="Próxima página">${icon("chevron-right")}</button></div></div></section>`;
}

function searchText(value) {
    return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function bindLedger(root, rows) {
    const limit = 20;
    const search = root.querySelector("[data-search]");
    const previous = root.querySelector("[data-previous]");
    const next = root.querySelector("[data-next]");
    let page = 0;
    let sortKey = "date";
    let direction = -1;

    function update() {
        const term = searchText(search.value.trim());
        const results = rows.filter(row => !term ||
            searchText([dateText(row.date), row.date, row.description, row.category, row.account, row.nature, currency(row.cents)].join(" ")).includes(term)
        );
        results.sort((a, b) => direction * (sortKey === "cents"
            ? a.cents - b.cents : compareText.compare(a[sortKey], b[sortKey])));
        const offset = page * limit;
        const visible = results.slice(offset, offset + limit);
        const entries = visible.map(row => `<tr><td>${escapeHtml(dateText(row.date))}</td>
            <td>${escapeHtml(row.description)}</td><td>${escapeHtml(row.category)}</td><td>${escapeHtml(row.account)}</td>
            <td>${row.nature}</td><td>${currency(row.cents)}</td></tr>`).join("");
        root.querySelector("[data-entries]").innerHTML = entries ||
            '<tr><td colspan="6">Nenhuma transação corresponde à pesquisa.</td></tr>';
        root.querySelector("[data-count]").textContent = results.length
            ? `${offset + 1}–${offset + visible.length} de ${countText(results.length, "transação", "transações")}`
            : "0 transações";
        previous.disabled = page === 0;
        next.disabled = offset + limit >= results.length;
        root.querySelectorAll("[data-column]").forEach(column => {
            if (column.dataset.column === sortKey) {
                column.setAttribute("aria-sort", direction === 1 ? "ascending" : "descending");
            } else {
                column.removeAttribute("aria-sort");
            }
        });
    }

    search.addEventListener("input", () => { page = 0; update(); });
    previous.addEventListener("click", () => { page -= 1; update(); });
    next.addEventListener("click", () => { page += 1; update(); });
    root.querySelectorAll("[data-sort]").forEach(button => {
        button.addEventListener("click", () => {
            direction = sortKey === button.dataset.sort ? -direction : 1;
            sortKey = button.dataset.sort;
            page = 0;
            update();
        });
    });
    update();
}

function chartOptions() {
    return {
        locale: "pt-BR",
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: "#173e32",
                cornerRadius: 5,
                padding: 12,
                usePointStyle: true
            }
        }
    };
}

function axisOptions(isMoney) {
    const options = chartOptions();
    const font = { family: getComputedStyle(document.body).fontFamily, size: 11 };
    options.interaction = { mode: "index", intersect: false };
    options.scales = {
        x: {
            border: { display: false },
            grid: { display: false },
            ticks: { color: "#53655d", font, maxTicksLimit: 7, maxRotation: 0, autoSkip: true, padding: 7 }
        },
        y: {
            beginAtZero: true,
            border: { display: false, dash: [3, 4] },
            grid: { color: "#e4e8df", drawTicks: false },
            ticks: { color: "#53655d", font, maxTicksLimit: 5, padding: 8, precision: 0,
                callback: value => isMoney ? "R$ " + compact.format(value) : compact.format(value) }
        }
    };
    options.plugins.tooltip.callbacks = {
        label: item => item.dataset.label + " · " + (isMoney ? money(item.parsed.y) : item.parsed.y)
    };
    return options;
}

function movementSeries(group, timeline = false) {
    const series = [["Entradas", "income", pine], ["Saídas", "expenses", copper]];
    return series.map(([label, key, color]) => ({
        label,
        data: group.map(entry => timeline ? {x: entry.x, y: entry[key] / 100} : entry[key] / 100),
        borderColor: color,
        backgroundColor: timeline && key === "income" ? "rgba(73, 131, 97, .1)" : color,
        fill: timeline && key === "income",
        borderWidth: timeline ? 2 : 0,
        borderDash: timeline && key === "expenses" ? [5, 3] : [],
        pointRadius: timeline ? context => group[context.dataIndex]?.count ? 2.5 : 0 : 0,
        pointHitRadius: 9,
        pointHoverRadius: 4,
        pointBackgroundColor: color,
        borderRadius: 3,
        maxBarThickness: 24
    }));
}

function datedAxisOptions(isMoney, points) {
    const options = axisOptions(isMoney);
    options.scales.x.type = "linear";
    if (points.length) {
        options.scales.x.min = points[0].x - 1;
        options.scales.x.max = points.at(-1).x + 1;
    }
    options.scales.x.ticks.precision = 0;
    options.scales.x.ticks.callback = day => calendarDay.format(day * dayMilliseconds).replace(" de ", " ");
    options.plugins.tooltip.callbacks.title = items => fullCalendarDate.format(items[0].parsed.x * dayMilliseconds);
    return options;
}

function accountAxisOptions(labels) {
    const options = axisOptions(true);
    const axes = options.scales;
    options.indexAxis = "y";
    options.interaction.axis = "y";
    options.scales = {x: axes.y, y: axes.x};
    options.scales.y.ticks.autoSkip = false;
    options.scales.y.ticks.callback = index => {
        const label = labels[index];
        if (label.length <= 20) return label;
        const identity = label.match(/ \(#\d+\)$/)?.[0] ?? "";
        return label.slice(0, Math.max(1, 19 - identity.length)) + "…" + identity;
    };
    options.plugins.tooltip.callbacks.label = item => item.dataset.label + " · " + money(item.parsed.x);
    return options;
}

function donut(labels, values, colors, isCash) {
    const options = chartOptions();
    options.cutout = "76%";
    options.plugins.tooltip.callbacks = {
        label: item => item.label + " · " + (isCash ? money(item.parsed) : countText(item.parsed, "transação", "transações"))
    };
    return {
        type: "doughnut",
        data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: values.length > 1 ? 2 : 0, borderColor: "#fffefa" }] },
        options
    };
}

function drawCharts(Chart, root, report, slices) {
    const points = datedPoints(report.days);
    const accountLabels = report.accounts.map(account => account.name);
    const configs = {
        cash: { type: "line", data: { datasets: movementSeries(cashTimeline(points), true) }, options: datedAxisOptions(true, points) },
        volume: { type: "bar", data: { datasets: [{ label: "Transações", data: points.map(day => ({x: day.x, y: day.count})),
            backgroundColor: "#71917b", borderRadius: 3, maxBarThickness: 30 }] }, options: datedAxisOptions(false, points) },
        accounts: { type: "bar", data: { labels: accountLabels, datasets: movementSeries(report.accounts) },
            options: accountAxisOptions(accountLabels) },
        categories: donut(slices.map(category => category.name), slices.map(category => category.total / 100),
            palette.slice(0, slices.length), true),
        classification: donut(["Automática", "Manual ou pendente"], [report.classified, report.count - report.classified],
            [pine, "#c6cabe"], false)
    };
    root.querySelectorAll("canvas[data-chart]").forEach(canvas => {
        charts.push(new Chart(canvas, configs[canvas.dataset.chart]));
    });
}

export async function renderDashboard(root, context) {
    const rows = normalizeTransactions(context);
    const months = movementByMonth(rows);

    async function showPeriod(selectedMonth, focusFilter) {
        clearDashboard();
        const version = renderVersion;
        const filtered = selectedMonth ? rows.filter(row => row.date.startsWith(selectedMonth)) : rows;
        const report = calculateDashboard(filtered);
        const slices = categorySlices(report.categories);
        const reports = report.count ? `<div class="dash-overview-grid">${cashFlow(report)}${categoriesPanel(report, slices)}</div>
            ${statistics(report)}${categoryDetail(report)}${monthlyComparison(months, selectedMonth)}${topExpenses(report)}
            ${activityPanels(report)}${ledgerPanel()}` : emptyDashboard(context.accounts.length > 0);
        root.innerHTML = `<div class="dashboard">${heading(months, selectedMonth)}${summary(report)}${reports}</div>`;
        const filter = root.querySelector("[data-period]");
        filter?.addEventListener("change", () => showPeriod(filter.value, true));
        if (focusFilter) {
            filter?.focus();
        }
        if (report.count) {
            bindLedger(root, filtered);
            root.querySelector("[data-category-detail]")?.addEventListener("click", event => {
                event.preventDefault();
                root.querySelector("#dash-category-detail").focus();
            });
            try {
                const Chart = await loadCharts();
                if (version === renderVersion && root.isConnected) {
                    drawCharts(Chart, root, report, slices);
                }
            } catch {
                if (version === renderVersion && root.isConnected) {
                    root.querySelectorAll(".dash-chart").forEach(frame => {
                        frame.classList.add("dash-chart-failed");
                        frame.textContent = "Gráfico indisponível";
                    });
                }
            }
        }
    }
    await showPeriod("", false);
}
