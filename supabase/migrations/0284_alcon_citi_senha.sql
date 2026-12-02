-- 0284 — Portal do Citi (boletos da Alcon, usuário PAG3862): a senha nova pedida em "Esqueci minha senha" chega por e-mail
-- (consumedclinicadeolhos@hotmail.com → sistema). O sistema tira a senha do e-mail e guarda aqui, sem ninguém ver.
alter table interno.alcon_portal add column citi_usuario text not null default 'PAG3862', add column citi_senha text, add column citi_senha_em timestamptz;
