import {request, setToken} from "./api.js";
import {brand, icon, passwordField, bindPasswordButtons, bindSubmit} from "./ui.js";

export function renderAuth(root, register, notify) {
  const title = register ? "Criar sua conta" : "Entrar na sua conta";
  root.innerHTML = `<main id="conteudo" class="auth-layout" tabindex="-1">
    <div class="auth-column">
      <header>${brand("#entrar")}</header>
      <section class="auth-form">
        <h1>${title}</h1>
        <p class="subtle">${register ? "Cadastre-se para organizar suas movimentações." : "Acesse seu painel de finanças pessoais."}</p>
        <form>
          <div class="field"><label for="username">${register ? "Nome de usuário" : "Usuário"}</label>
          <input id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required ${register ? 'minlength="3" maxlength="50"' : ""}></div>
          ${register ? '<div class="field"><label for="email">E-mail</label><input type="email" id="email" name="email" autocomplete="email" required></div>' : ""}
          ${passwordField("password", "Senha", register ? "new-password" : "current-password", register ? 6 : 1)}
          ${register ? '<small class="subtle">Use pelo menos 6 caracteres.</small>' : ""}
          <div role="alert" class="form-error"></div>
          <button class="btn primary auth-submit" type="submit">${register ? "Criar conta" : "Entrar"} ${icon("arrow-right")}</button>
        </form>
        <p class="auth-switch">${register ? 'Já tem uma conta? <a href="#entrar">Entrar</a>' : 'Primeira vez aqui? <a href="#cadastro">Criar conta</a>'}</p>
      </section>
      <footer><a class="docs-link" href="/docs">${icon("code-2")} Documentação da API ${icon("arrow-up-right")}</a></footer>
    </div>
    <aside class="auth-cover" aria-label="Demonstração do painel">
      <picture><source media="(max-width: 700px)" srcset="/app/assets/images/cover-small.webp">
        <img src="/app/assets/images/cover.webp" alt="Cartões verde e dourado sobre um extrato de papel." fetchpriority="high" width="1122" height="1402">
      </picture>
      <a class="demo-link" href="#demonstracao"><span><strong>Ver demonstração</strong><small>Explore o painel com dados fictícios.</small></span><span class="round-arrow">${icon("arrow-up-right")}</span></a>
    </aside></main>`;
  bindPasswordButtons(root);
  bindSubmit(root.querySelector("form"), async form => {
    const username = form.get("username").trim();
    const password = form.get("password");
    if (register) {
      await request("/auth/create-user", {method:"POST", body:{username, password, email:form.get("email").trim()}});
      notify("Conta criada. Entre para acessar seu painel.");
      location.hash = "entrar";
    } else {
      const credentials = await request("/auth/token", {method:"POST", body:new URLSearchParams({username, password})});
      setToken(credentials.access_token);
      location.hash = "dashboard";
    }
  });
}
