import {getToken, setToken, request} from "./api.js";
import {brand, icon, escapeHtml} from "./ui.js";
import {renderAuth} from "./auth.js";

const root = document.getElementById("app");
const feedback = document.getElementById("feedback");
const pages = [
  ["dashboard", "Visão geral", "layout-dashboard"],
  ["transacoes", "Transações", "arrow-left-right"],
  ["importar", "Importar extrato", "file-up"],
  ["contas", "Contas e categorias", "layers-3"],
  ["perfil", "Meu perfil", "user-round"],
];
let renderNumber = 0;
let clearPage;
let toastTimer;

function notify(message) {
  clearTimeout(toastTimer);
  feedback.textContent = message;
  toastTimer = setTimeout(() => { feedback.textContent = ""; }, 6000);
}

function normalizeRoute() {
  const name = location.hash.slice(1);
  if (name === "demonstracao") return name;
  if (!getToken()) return name === "cadastro" ? name : "entrar";
  return pages.some(([key]) => key === name) ? name : "dashboard";
}

function privateShell(name) {
  const links = pages.map(([key, label, symbol]) =>
    `<a href="#${key}" ${key === name ? 'aria-current="page"' : ""}>${icon(symbol)}${label}</a>`
  ).join("");
  root.innerHTML = `<div class="workspace"><aside class="sidebar">
    <div class="nav-brand">${brand("#dashboard")}<button class="btn icon-button menu-button" aria-label="Abrir menu" aria-expanded="false" aria-controls="main-nav">${icon("menu")}</button></div>
    <div class="nav-body" id="main-nav"><nav aria-label="Navegação principal">${links}</nav>
      <div class="nav-footer">
        <a class="docs-link" href="/docs">${icon("code-2")} Documentação da API ${icon("arrow-up-right")}</a>
        <div class="user-line"><span class="avatar" aria-hidden="true">${icon("user-round")}</span>
          <span data-username>Minha conta</span><button class="btn icon-button logout" aria-label="Sair da conta" title="Sair da conta">${icon("log-out")}</button></div>
      </div></div></aside><main class="workspace-page" id="conteudo" tabindex="-1"></main></div>`;
  root.querySelector(".logout").addEventListener("click", () => {
    setToken(null);
    location.hash = "entrar";
  });
  const menu = root.querySelector(".menu-button");
  function toggleMenu(open) {
    root.querySelector(".sidebar").classList.toggle("open", open);
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
    menu.innerHTML = icon(open ? "x" : "menu");
  }
  menu.onclick = () => toggleMenu(menu.getAttribute("aria-expanded") !== "true");
  root.querySelector(".sidebar").addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      toggleMenu(false);
      menu.focus();
    }
  });
}

function demoShell() {
  root.innerHTML = `<header class="demo-header">${brand("#demonstracao")}<span class="demo-tag">Dados fictícios</span>
    <a class="btn secondary" href="${getToken() ? '#dashboard' : '#entrar'}">${getToken() ? "Meu painel" : "Acessar minha conta"} ${icon("arrow-right")}</a></header>
    <main class="workspace-page demo-page" id="conteudo" tabindex="-1"></main>`;
}

async function loadPage(name) {
  let view;
  switch (name) {
    case "dashboard":
    case "demonstracao": {
      const dashboard = await import("./dashboard.js");
      view = {render:dashboard.renderDashboard, cleanup:dashboard.clearDashboard};
      break;
    }
    case "transacoes":
      view = {render:(await import("./transactions.js")).renderTransactions};
      break;
    case "contas":
      view = {render:(await import("./accounts-categories.js")).renderAccounts};
      break;
    case "importar":
      view = {render:(await import("./import-csv.js")).renderImport};
      break;
    case "perfil":
      view = {render:(await import("./profile.js")).renderProfile};
      break;
  }
  return view;
}

async function getData(name) {
  if (name === "demonstracao") return (await import("./demo.js")).demo;
  const needsCatalog = ["contas", "dashboard", "transacoes"].includes(name);
  const [user, accounts, categories, transactions] = await Promise.all([
    request("/users/me"),
    needsCatalog || name === "importar" ? request("/account/") : [],
    needsCatalog ? request("/category/") : [],
    needsCatalog ? request("/transactions/") : [],
  ]);
  return {user, accounts, categories, transactions};
}

async function render() {
  const sequence = ++renderNumber;
  const name = normalizeRoute();
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  if (clearPage) clearPage();
  clearPage = undefined;
  document.title = (pages.find(([key]) => key === name)?.[1] ??
    {entrar:"Entrar", cadastro:"Criar conta", demonstracao:"Demonstração"}[name]) + " · Finance Tracker";

  if (name === "entrar" || name === "cadastro") {
    renderAuth(root, name === "cadastro", notify);
    if (sequence > 1) root.querySelector("h1").setAttribute("tabindex", "-1");
    if (sequence > 1) root.querySelector("h1").focus({preventScroll:true});
  } else {
    if (name === "demonstracao") demoShell();
    else privateShell(name);
    const content = document.getElementById("conteudo");
    content.innerHTML = '<p class="loading" role="status">Carregando painel…</p>';
    try {
      const [view, data] = await Promise.all([loadPage(name), getData(name)]);
      if (sequence === renderNumber) {
        const username = root.querySelector("[data-username]");
        if (username) username.textContent = data.user.username;
        clearPage = view.cleanup;
        content.replaceChildren();
        await view.render(content, {...data, notify, reload:async () => {
          if (sequence === renderNumber) await render();
        }});
        if (sequence > 1 && content.isConnected) content.focus({preventScroll:true});
      }
    } catch (error) {
      if (sequence === renderNumber && content.isConnected) {
        content.innerHTML = `<section class="panel load-error"><h1>Falha ao carregar</h1><p role="alert">${escapeHtml(error.message)}</p><button type="button" class="btn secondary">Tentar novamente</button></section>`;
        content.querySelector("button").onclick = render;
      }
    }
  }
}

document.querySelector(".skip").onclick = event => {
  event.preventDefault();
  document.getElementById("conteudo")?.focus();
};
window.addEventListener("hashchange", () => {
  window.scrollTo(0,0);
  render();
});
window.addEventListener("finance-session-expired", () => {
  notify("Sua sessão expirou. Entre novamente.");
  location.hash = "entrar";
});
render();
