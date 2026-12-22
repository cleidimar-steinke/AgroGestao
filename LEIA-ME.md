# AgroGestão — Guia Rápido de primeiro acesso.

> \\\*\\\*Primeiro acesso:\\\*\\\* na primeira vez que abrir o app, entre com o login \\\*\\\*`admin`\\\*\\\* e o PIN inicial \\\*\\\*`0000`\\\*\\\*. Logo em seguida, vá em \\\*\\\*Sistema → Acessos\\\*\\\* e \\\*\\\*altere o PIN\\\*\\\* para proteger sua conta.

Este aplicativo já funciona **offline** no seu navegador (computador ou celular) sem precisar configurar nada. A nuvem e a leitura automática de notas por foto/PDF são opcionais.

\---

\---

# Guia Rápido para Ativar IA (Gemini) e Nuvem (Supabase):

## 1\. Como ativar a API do Gemini

\------

1\. Como ativar a API do Google Gemini (ler foto ou PDF de notas)

1. Acesse o **Google AI Studio**: `https://aistudio.google.com/app/apikey`
2. Entre com a sua conta Google.
3. Clique em **Create API key** (ou **Criar chave de API**) e copie o código gerado.
4. Abra o **AgroGestão** e entre com a conta **admin**.
5. No menu lateral, vá em **Configurações** → **Inteligência Artificial**.
6. Cole a chave no campo **Chave da API do Gemini**, escolha o modelo `gemini-3.5-flash-lite` e clique em **Salvar IA**.
7. Clique em **Testar chave** para confirmar que está tudo certo.

> Dica: se estiver sem internet ou não quiser usar IA, você pode importar o \\\*\\\*XML da NF-e\\\*\\\* ou fazer o lançamento \\\*\\\*Manual\\\*\\\*.

\---

## 2\. Como ativar a sincronização na nuvem (Supabase)

### Passo A — Criar a conta e o projeto

1. Acesse `https://supabase.com` e crie uma conta gratuita.
2. Clique em **New project**, dê um nome para o projeto, defina uma senha para o banco e aguarde a criação terminar.
3. Dentro do projeto, vá em **Project Settings** (ícone de engrenagem) → **API** e copie:

   * **Project URL** (algo como `https://xxxxxxxx.supabase.co`)
   * **Publishable / anon key** (a chave pública do projeto)

### Passo B — Criar a tabela no Supabase

1. No menu esquerdo do Supabase, clique em **SQL Editor**.
2. Clique em **New query**, cole o comando abaixo e clique em **Run**:

```sql
CREATE TABLE IF NOT EXISTS public.agro\\\_sync (
  fazenda\\\_id text PRIMARY KEY,
  dados jsonb NOT NULL,
  updated\\\_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agro\\\_sync ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso livre agro\\\_sync" ON public.agro\\\_sync;
CREATE POLICY "Acesso livre agro\\\_sync" ON public.agro\\\_sync
  FOR ALL TO anon, authenticated
  USING (true)
  WITH CHECK (true);
```

### Passo C — Conectar no AgroGestão

1. Abra o **AgroGestão** como **admin** e vá em **Configurações**.
2. Em **Sincronização em Nuvem (Supabase)**, preencha:

   * **Project URL do Supabase**
   * **Código / ID da Fazenda** (use o **mesmo código** no PC e no celular, ex.: `sua-fazenda`)
   * **Anon / Public Key**
3. Clique em **Salvar e Sincronizar**.

\---

## 3\. Segurança e boas práticas

* **Não publique suas chaves** em repositórios públicos nem envie capturas de tela mostrando a chave completa.
* Faça **Exportar backup (JSON)** de tempos em tempos em **Configurações** ou no menu lateral para ter uma cópia extra fora do navegador.
* Se um dia você trocar de navegador ou limpar os dados do site, basta refazer o login e reconectar a nuvem (ou importar o backup JSON).

