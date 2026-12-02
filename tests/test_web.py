"""Run with uv run python -m unittest discover -s tests -v."""

import json
import re
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

from browser_server import finance_server


AXE = Path(__file__).parent / "vendor/axe-core/axe.min.js"
PASSWORD = "Finance123!"
PRIVATE_ROUTES = ("dashboard", "transacoes", "importar", "contas", "perfil")


class FinanceBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        resources = ExitStack()
        cls.addClassCleanup(resources.close)
        cls.origin = resources.enter_context(finance_server())
        playwright = resources.enter_context(sync_playwright())
        cls.browser = playwright.chromium.launch()
        resources.callback(cls.browser.close)
        cls.captures = Path(tempfile.mkdtemp(prefix="finance-browser-"))
        print(f"Screenshots and accessibility reports: {cls.captures}", flush=True)

    def setUp(self):
        self.context = self.browser.new_context(base_url=self.origin, locale="pt-BR",
                                                viewport={"width": 1440, "height": 960},
                                                reduced_motion="reduce")
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.set_default_timeout(8000)
        self.page_errors = []
        self.page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        self.request = self.context.request

    def tearDown(self):
        self.assertEqual(self.page_errors, [])

    def visit(self, route):
        self.page.goto(f"/app#{route}")
        self.page.wait_for_url(f"**/app#{route}")
        expect(self.page.locator("main h1:visible")).to_have_count(1)

    def button(self, name):
        return self.page.get_by_role("button", name=name, exact=True)

    def submit(self, label, method, path, status):
        def matches(response):
            return response.request.method == method and urlparse(response.url).path == path

        with self.page.expect_response(matches) as response:
            self.button(label).click()
        result = response.value
        self.assertEqual(result.status, status, f"{method} {path}: {result.text()}")
        return result

    def register_by_api(self, name):
        response = self.request.post("/auth/create-user", data={
            "username": name, "email": f"{name}@example.com", "password": PASSWORD
        })
        self.assertEqual(response.status, 201)
        response = self.request.post("/auth/token", form={"username": name, "password": PASSWORD})
        self.assertEqual(response.status, 200)
        self.headers = {"Authorization": f"Bearer {response.json()['access_token']}"}

    def seed(self, path, payload):
        response = self.request.post(path, data=payload, headers=self.headers)
        self.assertEqual(response.status, 201, response.text())
        return response.json()["id"]

    def login(self, name, password=PASSWORD):
        self.visit("entrar")
        self.page.get_by_label("Usuário", exact=True).fill(name)
        self.page.get_by_label("Senha", exact=True).fill(password)
        self.submit("Entrar", "POST", "/auth/token", 200)
        expect(self.page).to_have_url(re.compile(r"#dashboard$"))
        expect(self.page.get_by_role("heading", name="Visão geral")).to_be_visible()

    def audit(self, name):
        page = self.page
        page.evaluate("document.fonts.ready")
        page.add_script_tag(path=AXE)
        results = page.evaluate("""async () => {
            const report = await axe.run(document, {runOnly: {type: "tag", values:
                ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]}});
            return report.violations.map(({id, nodes}) => ({id, nodes: nodes.map(
                ({target, failureSummary}) => ({target, failureSummary}))}));
        }""")
        (self.captures / f"{name}.json").write_text(
            json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
        page.screenshot(path=self.captures / f"{name}.png", full_page=True, animations="disabled")
        if name.endswith("dashboard"):
            page.screenshot(path=self.captures / f"{name}-viewport.png", animations="disabled")
        self.assertEqual(results, [], name)
        self.assertTrue(page.evaluate(
            "document.documentElement.scrollWidth <= document.documentElement.clientWidth"
        ), f"Page overflows horizontally: {name}")

    def test_registration_profile_and_session(self):
        name = "estudante"
        self.visit("cadastro")
        self.page.get_by_label("Nome de usuário", exact=True).fill(name)
        self.page.get_by_label("E-mail", exact=True).fill(f"{name}@example.com")
        self.page.get_by_label("Senha", exact=True).fill(PASSWORD)
        self.submit("Criar conta", "POST", "/auth/create-user", 201)
        self.visit("entrar")
        self.page.get_by_label("Usuário", exact=True).fill(name)
        self.page.get_by_label("Senha", exact=True).fill("incorrect")
        self.submit("Entrar", "POST", "/auth/token", 401)
        expect(self.page.get_by_text(re.compile("incorret", re.I)).first).to_be_visible()
        self.login(name)
        expect(self.page.get_by_role("heading", name="Nenhuma movimentação ainda")).to_be_visible()
        self.page.reload()
        expect(self.page.get_by_role("heading", name="Visão geral")).to_be_visible()
        self.visit("perfil")
        self.page.get_by_label("E-mail", exact=True).fill("estudante.editado@example.com")
        self.submit("Salvar alterações", "PUT", "/users/me", 200)
        self.page.get_by_label("Senha atual", exact=True).fill("incorreta")
        self.page.get_by_label("Nova senha", exact=True).fill("SenhaNova123")
        self.submit("Atualizar senha", "PUT", "/users/me/password", 401)
        expect(self.page).to_have_url(re.compile(r"#perfil$"))
        self.page.get_by_label("Senha atual", exact=True).fill(PASSWORD)
        self.submit("Atualizar senha", "PUT", "/users/me/password", 200)
        self.button("Sair da conta").click()
        expect(self.page.get_by_role("heading", name="Entrar na sua conta")).to_be_visible()
        self.login(name, "SenhaNova123")
        self.page.route("**/users/me", lambda route: route.fulfill(
            status=401, json={"detail": "Could not validate credentials"}))
        self.page.reload()
        expect(self.page).to_have_url(re.compile(r"#entrar$"))
        self.assertEqual(self.page.evaluate("sessionStorage.length"), 0)

    def test_accounts_transactions_import_and_categories(self):
        self.register_by_api("operacoes")
        self.login("operacoes")
        self.visit("contas")
        self.button("Nova conta").click()
        field = self.page.get_by_label("Nome da conta", exact=True)
        expect(field).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(self.button("Nova conta")).to_be_focused()
        self.button("Nova conta").click()
        field.fill("Conta inicial")
        self.page.get_by_label("Tipo de conta").select_option("checking")
        account = self.submit("Salvar conta", "POST", "/account/", 201).json()["id"]
        self.button("Editar conta Conta inicial").click()
        field.fill("Conta pessoal")
        self.submit("Salvar conta", "PUT", f"/account/{account}", 200)
        self.button("Nova categoria").click()
        self.page.get_by_label("Nome da categoria").fill("Serviços")
        category = self.submit("Salvar categoria", "POST", "/category/", 201).json()["id"]
        self.button("Editar categoria Serviços").click()
        self.page.get_by_label("Nome da categoria").fill("Projetos")
        self.submit("Salvar categoria", "PUT", f"/category/{category}", 200)
        self.button("Editar categoria Outros").click()
        self.page.get_by_label("Nome da categoria").fill("Padrão")
        protected = self.request.get("/category/", headers=self.headers).json()
        default_id = next(item["id"] for item in protected if item["name"] == "Outros")
        self.submit("Salvar categoria", "PUT", f"/category/{default_id}", 400)
        expect(self.page.get_by_role("dialog").get_by_role("alert")).to_contain_text("Categoria padrão")
        self.button("Cancelar").click()

        self.visit("transacoes")
        self.button("Nova transação").click()
        self.page.get_by_label("Descrição", exact=True).fill("Padaria da praça")
        self.page.get_by_label("Valor (R$)", exact=True).fill("32.15")
        self.page.get_by_label("Data", exact=True).fill("2026-09-14")
        self.page.get_by_label("Conta", exact=True).select_option(label="Conta pessoal")
        self.page.get_by_label("Categoria", exact=True).select_option(label="Outros")
        result = self.submit("Salvar transação", "POST", "/transactions/", 201)
        self.assertEqual(result.request.post_data_json["transaction_date"], "2026-09-14")
        transaction = result.json()
        self.assertEqual(transaction["amount"], "-32.15")
        self.button("Alterar categoria de Padaria da praça").click()
        self.page.get_by_label("Nova categoria").select_option(label="Projetos")
        changed = self.submit("Salvar categoria", "PUT", f"/transactions/{transaction['id']}", 200)
        self.assertEqual(changed.json()["category_id"], category)
        response = self.submit("Classificar pendentes", "POST", "/transactions/classify-pending", 200)
        self.assertEqual(response.json(), {"classificadas": 1})
        self.page.get_by_label("Buscar por descrição").fill("Inexistente")
        expect(self.button("Excluir transação Padaria da praça")).to_have_count(0)
        self.page.get_by_label("Buscar por descrição").fill("")
        self.button("Excluir transação Padaria da praça").click()
        self.submit("Excluir transação", "DELETE", f"/transactions/{transaction['id']}", 204)

        self.visit("importar")
        self.page.get_by_label("Conta de destino").select_option(label="Conta pessoal")
        data = 'date,title,amount\n2026-11-01,"Padaria, centro","10,50"\n2026-11-03,Depósito,"-25,99"\n'
        upload = {"name": "extrato.csv", "mimeType": "text/csv", "buffer": data.encode()}
        for imported, duplicates in [(2, 0), (0, 2)]:
            self.page.locator("input[type=file]").set_input_files(upload)
            expect(self.page.get_by_text("Padaria, centro", exact=True)).to_be_visible()
            result = self.submit("Confirmar importação", "POST", "/transactions/import-csv", 200)
            self.assertEqual(result.json(), {"importadas": imported, "duplicadas": duplicates})
        self.assertEqual(len(self.request.get("/transactions/", headers=self.headers).json()), 2)
        self.visit("contas")
        self.button("Excluir categoria Projetos").click()
        self.submit("Excluir categoria", "DELETE", f"/category/{category}", 204)
        self.button("Excluir conta Conta pessoal").click()
        self.submit("Excluir conta", "DELETE", f"/account/{account}", 204)
        self.assertEqual(self.request.get("/transactions/", headers=self.headers).json(), [])

    def test_all_routes_layout_accessibility_and_dashboard(self):
        self.register_by_api("marina")
        checking = self.seed("/account/", {"name": "Conta corrente", "account_type": "checking"})
        credit = self.seed("/account/", {"name": "Cartão de crédito", "account_type": "credit_card"})
        second_card = self.seed("/account/", {"name": "Cartão de crédito", "account_type": "credit_card"})
        categories = self.request.get("/category/", headers=self.headers).json()
        ids = {item["name"]: item["id"] for item in categories}
        records = [
            (checking, "Outros", "2026-09-03", "4800.00", "Salário de setembro"),
            (checking, "Moradia e Contas", "2026-09-10", "-1520.00", "Aluguel"),
            (credit, "Alimentação", "2026-09-21", "315.25", "Restaurante"),
            (checking, "Outros", "2026-11-04", "5000.00", "Salário de novembro"),
            (credit, "Pagamentos/Estornos", "2026-11-11", "-45.50", "Estorno do cartão"),
            (checking, "Saúde", "2026-11-16", "-112.00", "Farmácia"),
            (second_card, "Transporte", "2026-11-22", "78.25", "Passagem"),
            (checking, "Outros", "2026-11-25", "0.00", "Ajuste sem valor"),
        ]
        for account, category, day, amount, description in records:
            self.seed("/transactions/", {"account_id": account, "category_id": ids[category],
                      "transaction_date": day, "amount": amount, "description": description})

        for size, width, height in [("desktop", 1440, 960), ("mobile", 390, 844)]:
            self.page.set_viewport_size({"width": width, "height": height})
            for route in ("entrar", "cadastro"):
                with self.subTest(size=size, route=route):
                    self.visit(route)
                    self.audit(f"{size}-{route}")
            self.login("marina")
            for route in PRIVATE_ROUTES:
                with self.subTest(size=size, route=route):
                    self.visit(route)
                    if route == "dashboard":
                        summary = self.page.get_by_role("region", name="Resumo financeiro")
                        for value in ("7.820,00", "9.845,50", "2.025,50", "79,4%"):
                            expect(summary).to_contain_text(value)
                        self.page.wait_for_function(
                            "window.Chart && Object.keys(window.Chart.instances).length === 5")
                        names = self.page.evaluate("""() =>
                            Chart.getChart(document.querySelector('[data-chart=accounts]')).data.labels""")
                        self.assertIn(f"Cartão de crédito (#{credit})", names)
                        self.assertIn(f"Cartão de crédito (#{second_card})", names)
                        comparison = self.page.get_by_role("table", name=re.compile("Comparativo"))
                        expect(comparison).to_contain_text("setembro")
                        expect(comparison).to_contain_text("novembro")
                    self.audit(f"{size}-{route}")
            if size == "mobile":
                menu = self.button("Abrir menu")
                menu.focus()
                self.page.keyboard.press("Enter")
                expect(self.button("Fechar menu")).to_have_attribute("aria-expanded", "true")
                self.page.keyboard.press("Escape")
                expect(menu).to_be_focused()
                menu.click()
                self.page.get_by_role("navigation", name="Navegação principal").get_by_role(
                    "link", name="Transações"
                ).click()
                expect(self.page.get_by_role("heading", name="Transações", exact=True)).to_be_visible()
                expect(self.button("Abrir menu")).to_have_attribute("aria-expanded", "false")
            self.page.evaluate("sessionStorage.clear()")
            self.page.reload()

        self.page.set_viewport_size({"width": 768, "height": 1024})
        self.login("marina")
        period = self.page.get_by_label("Período do painel")
        period.select_option("2026-11")
        expect(period).to_be_focused()
        expect(self.page.get_by_role("region", name="Resumo financeiro")).to_contain_text("4.855,25")
        self.audit("tablet-dashboard")

    def test_public_demo_uses_sample_data(self):
        self.visit("entrar")
        self.page.set_viewport_size({"width": 390, "height": 700})
        demo_link = self.page.get_by_role("link", name=re.compile("Ver demonstração"))
        expect(demo_link).to_be_in_viewport(ratio=1)
        cover = self.page.locator(".auth-cover img")
        expect(cover).to_have_js_property("complete", True)
        self.assertGreater(cover.evaluate("(image) => image.naturalWidth"), 0)
        self.assertTrue(cover.evaluate("(image) => image.currentSrc.endsWith('cover-small.webp')"))
        api_requests = []
        self.page.on("request", lambda request: api_requests.append(request.url)
                     if urlparse(request.url).path in ("/users/me", "/transactions/", "/account/", "/category/")
                     else None)
        demo_link.click()
        expect(self.page.get_by_text("Dados fictícios", exact=True)).to_be_visible()
        expect(self.page.get_by_role("region", name="Resumo financeiro")).to_be_visible()
        self.page.wait_for_function("window.Chart && Object.keys(window.Chart.instances).length === 5")
        result = self.page.evaluate("""() => {
            const cash = Chart.getChart(document.querySelector('[data-chart=cash]'));
            const volume = Chart.getChart(document.querySelector('[data-chart=volume]'));
            const categories = Chart.getChart(document.querySelector('[data-chart=categories]'));
            const movement = cash.data.datasets[0].data;
            const legend = [...document.querySelectorAll('.dash-series li > span')].map(item => item.textContent);
            const scale = cash.scales.x;
            return {
                dayScale: scale.type,
                volumeScale: volume.scales.x.type,
                peakVolume: Math.max(...volume.data.datasets[0].data.map(day => day.y)),
                paddingDays: scale.max - scale.min - (movement.at(-1).x - movement[0].x),
                gapDay: movement[1].y,
                gapDayOffset: movement[1].x - movement[0].x,
                gapRatio: (scale.getPixelForValue(movement[0].x + 10) - scale.getPixelForValue(movement[0].x))
                    / (scale.getPixelForValue(movement[0].x + 2) - scale.getPixelForValue(movement[0].x)),
                categoryLabels: categories.data.labels,
                categoryTotal: categories.data.datasets[0].data.reduce((total, value) => total + value, 0),
                legend
            };
        }""")
        self.assertEqual(result["dayScale"], "linear")
        self.assertEqual(result["volumeScale"], "linear")
        self.assertEqual(result["peakVolume"], 3)
        self.assertEqual(result["paddingDays"], 2)
        self.assertEqual(result["gapDay"], 0)
        self.assertEqual(result["gapDayOffset"], 1)
        self.assertAlmostEqual(result["gapRatio"], 5)
        self.assertEqual(result["categoryLabels"], result["legend"])
        self.assertIn("Demais categorias (2)", result["legend"])
        self.assertAlmostEqual(result["categoryTotal"], 5226.75)
        self.page.set_viewport_size({"width": 1440, "height": 960})
        self.audit("desktop-demo")
        self.page.set_viewport_size({"width": 320, "height": 760})
        self.audit("mobile-demo")
        self.assertEqual(api_requests, [])
        self.page.get_by_role("link", name="Acessar minha conta").click()
        expect(self.page.get_by_role("heading", name="Entrar na sua conta")).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
