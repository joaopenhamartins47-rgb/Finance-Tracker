// Exemplo somente para leitura, exibido em #demonstracao.
const accounts = [
  {id:1, name:"Conta principal", account_type:"checking"},
  {id:2, name:"Cartão de crédito", account_type:"credit_card"},
];
const categories = ["Trabalho", "Moradia", "Alimentação", "Transporte", "Lazer", "Outros"]
  .map((name, index) => ({id:index + 1, name}));
const entries = [
  ["2026-10-02",1,1,6400,"Salário"], ["2026-10-04",1,2,-1690,"Aluguel"],
  ["2026-10-08",2,3,312.45,"Mercado do bairro"], ["2026-10-08",2,3,42.50,"Padaria"],
  ["2026-10-11",2,5,150,"Teatro"],
  ["2026-10-17",1,1,1100,"Projeto freelance"], ["2026-10-21",1,4,-180,"Transporte"],
  ["2026-10-25",2,3,248.90,"Feira e mercado"], ["2026-11-03",1,1,6800,"Salário"],
  ["2026-11-05",1,2,-1690,"Aluguel"], ["2026-11-07",2,3,345.70,"Compras do mês"],
  ["2026-11-07",1,4,-24.90,"Recarga de transporte"], ["2026-11-07",2,5,56,"Livraria"],
  ["2026-11-10",1,4,-160,"Transporte"], ["2026-11-14",2,5,120,"Cinema e jantar"],
  ["2026-11-18",1,1,1350,"Projeto freelance"], ["2026-11-18",1,1,240,"Reembolso de trabalho"],
  ["2026-11-22",2,3,94.80,"Padaria"],
  ["2026-11-26",2,6,79,"Compra no cartão"], ["2026-11-28",1,4,-32.50,"Viagem de aplicativo"],
];

export const demo = {
  user:{username:"Demonstração"}, accounts, categories,
  transactions:entries.map(([transaction_date, account_id, category_id, amount, description], index) => ({
    id:index+1, transaction_date, account_id, category_id, description, amount:String(amount),
    account:accounts[account_id-1], category:categories[category_id-1], is_classified:category_id !== 6,
  })),
};
