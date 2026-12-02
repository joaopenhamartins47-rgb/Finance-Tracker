const compareNames = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

export function isExpense(rawAmount, accountType) {
    const amount = Number(rawAmount);
    return accountType === "credit_card" ? amount > 0 : amount < 0;
}

export function normalizeTransactions({ transactions, categories, accounts }) {
    const categoryById = new Map(categories.map(category => [String(category.id), category.name]));
    const accountById = new Map(accounts.map(account => [String(account.id), account]));

    return transactions.map(transaction => {
        const account = accountById.get(String(transaction.account_id));
        const accountType = transaction.account?.account_type ?? account?.account_type;
        const amount = Number(transaction.amount);
        const cents = Number.isFinite(amount) ? Math.round(Math.abs(amount) * 100) : 0;
        const expense = isExpense(amount, accountType);
        const categoryId = transaction.category_id ?? transaction.categoryId;
        const category = typeof transaction.category === "string"
            ? transaction.category.trim()
            : transaction.category?.name;

        return {
            date: String(transaction.transaction_date ?? "").slice(0, 10),
            account: transaction.account?.name || account?.name || "Conta desconhecida",
            accountId: transaction.account_id ?? transaction.account?.id,
            category: category || categoryById.get(String(categoryId)) || "Sem categoria",
            description: transaction.description || transaction.title || "Sem descrição",
            classified: transaction.is_classified === true,
            nature: expense ? "Saída" : "Entrada",
            expense,
            cents
        };
    });
}

function groupMovement(groups, key, name, transaction) {
    if (!groups.has(key)) {
        groups.set(key, { name, income: 0, expenses: 0, count: 0 });
    }
    const group = groups.get(key);
    if (transaction.expense) {
        group.expenses += transaction.cents;
    } else {
        group.income += transaction.cents;
    }
    group.count += 1;
}

function tallyCategory(groups, transaction) {
    if (!groups.has(transaction.category)) {
        groups.set(transaction.category, { name: transaction.category, total: 0, count: 0, max: 0 });
    }
    const category = groups.get(transaction.category);
    category.total += transaction.cents;
    category.count += 1;
    category.max = Math.max(category.max, transaction.cents);
}

export function movementByMonth(transactions) {
    const months = new Map();
    for (const transaction of transactions) {
        if (transaction.date) {
            const month = transaction.date.slice(0, 7);
            groupMovement(months, month, month, transaction);
        }
    }
    return [...months.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function calculateDashboard(transactions) {
    const dayGroups = new Map();
    const accountGroups = new Map();
    const categoryGroups = new Map();
    const expenseRows = [];
    let income = 0;
    let expenses = 0;
    let classified = 0;
    let largest = null;
    let smallestExpense = null;

    for (const transaction of transactions) {
        if (transaction.expense) {
            expenses += transaction.cents;
            expenseRows.push(transaction);
            tallyCategory(categoryGroups, transaction);
            if (transaction.cents > 0 && (smallestExpense === null || transaction.cents < smallestExpense)) {
                smallestExpense = transaction.cents;
            }
        } else {
            income += transaction.cents;
        }
        if (!largest || transaction.cents > largest.cents) {
            largest = transaction;
        }
        if (transaction.classified) {
            classified += 1;
        }
        if (transaction.date) {
            groupMovement(dayGroups, transaction.date, transaction.date, transaction);
        }
        const accountKey = String(transaction.accountId ?? transaction.account);
        groupMovement(accountGroups, accountKey, transaction.account, transaction);
    }

    const categories = [...categoryGroups.values()].sort((a, b) => b.total - a.total || compareNames.compare(a.name, b.name));
    const expenseCount = expenseRows.length;
    const frequent = [...categoryGroups.values()].sort((a, b) => b.count - a.count)[0];
    const days = [...dayGroups.values()].sort((a, b) => a.name.localeCompare(b.name));
    const accountNameCounts = new Map();
    for (const account of accountGroups.values()) {
        accountNameCounts.set(account.name, (accountNameCounts.get(account.name) ?? 0) + 1);
    }
    const accounts = [...accountGroups].map(([key, account]) => ({
        ...account,
        name: accountNameCounts.get(account.name) > 1 ? `${account.name} (#${key})` : account.name
    })).sort((a, b) => compareNames.compare(a.name, b.name));
    const topExpenses = expenseRows.sort((a, b) => b.cents - a.cents).slice(0, 5);
    const count = transactions.length;
    const balance = income - expenses;

    return {
        income, expenses, balance, count, expenseCount, classified, days, accounts, categories, largest, topExpenses,
        savingRate: income > 0 ? balance / income : 0,
        average: count ? (income + expenses) / count : 0,
        dailyAverage: days.length ? count / days.length : 0,
        averageExpense: expenseCount ? expenses / expenseCount : 0,
        smallestExpense: smallestExpense ?? 0,
        frequentCategory: frequent?.name,
        largestCategory: categories[0]?.name
    };
}
