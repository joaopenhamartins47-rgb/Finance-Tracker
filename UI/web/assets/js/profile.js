import {request} from "./api.js";
import {escapeHtml, passwordField, bindPasswordButtons, bindSubmit, icon} from "./ui.js";

export function renderProfile(root, context) {
  const {user, reload, notify} = context;
  root.innerHTML = `<div class="page-heading"><div><h1>Meu perfil</h1><p class="subtle">Gerencie seus dados de acesso.</p></div></div>
    <div class="profile-grid">
      <form class="panel profile-form" id="details"><h2>Dados pessoais</h2>
        <div class="field"><label for="profile-user">Nome de usuário</label><input id="profile-user" autocomplete="username" name="username" minlength="3" maxlength="50" required value="${escapeHtml(user.username)}"></div>
        <div class="field"><label for="profile-email">E-mail</label><input type="email" id="profile-email" autocomplete="email" name="email" required value="${escapeHtml(user.email)}"></div>
        <div class="form-error" role="alert"></div><button class="btn primary" type="submit">Salvar alterações</button>
      </form>
      <form class="panel profile-form" id="credentials"><h2>Alterar senha</h2>
        ${passwordField("password", "Senha atual", "current-password", 1)}
        ${passwordField("new_password", "Nova senha", "new-password", 6)}
        <div class="form-error" role="alert"></div><button class="btn secondary" type="submit">${icon("lock-keyhole")} Atualizar senha</button>
      </form>
    </div>`;
  bindPasswordButtons(root);
  bindSubmit(root.querySelector("#details"), async form => {
    await request("/users/me", {method:"PUT", body:{username:form.get("username").trim(), email:form.get("email").trim()}});
    notify("Dados pessoais atualizados.");
    await reload();
  });
  bindSubmit(root.querySelector("#credentials"), async form => {
    await request("/users/me/password", {method:"PUT", body:Object.fromEntries(form)});
    root.querySelector("#credentials").reset();
    notify("Senha atualizada.");
  });
}
