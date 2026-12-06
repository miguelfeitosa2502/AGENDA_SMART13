# Agenda Smart — notificações push

## Estado da configuração

- A tabela `public.push_subscriptions` e a função protegida `public.push_vapid_config()` já foram criadas no Supabase `ixftuedyycrstygcinvd`.
- A Edge Function `enviar-push` já foi publicada (versão 1).
- O frontend já contém o botão **Ativar avisos no dispositivo** no menu de notificações.
- A chave pública VAPID já está configurada em `js/config.js`.
- A chave privada correspondente está no arquivo separado `PUSH_VAPID_PRIVATE_NAO_PUBLICAR.txt`. **Não envie esse arquivo ao GitHub.**

## 1. Guardar as chaves no Supabase Vault

Abra o SQL Editor do projeto Supabase e execute o SQL abaixo, substituindo os três valores indicados. Para `push_vapid_private`, copie o conteúdo do arquivo `PUSH_VAPID_PRIVATE_NAO_PUBLICAR.txt`.

```sql
select vault.create_secret('BKw5m7f2aR3tQQnSdl-BYigLGzvvOQorKxWt0YCjEOIRclS4oXfrOqY4mA4vPpPD5so0k-n8UMPqpw2FihayRkM', 'push_vapid_public');
select vault.create_secret('COLE_A_CHAVE_PRIVADA_DO_ARQUIVO_SEPARADO', 'push_vapid_private');
select vault.create_secret('mailto:SEU_EMAIL_DE_CONTATO', 'push_vapid_subject');
```

O email é usado como contato VAPID. Não coloque a chave privada no `js/config.js`, em HTML, nem em repositório público.

## 2. Agendar o envio automático

O projeto já tem `pg_cron`, `pg_net` e o job de e-mail `enviar-lembretes` a cada minuto. Depois de guardar as três chaves no Vault, execute este SQL para criar um job separado para push:

```sql
select cron.schedule(
  'enviar-push',
  '* * * * *',
  $$
    select net.http_post(
      url := 'https://ixftuedyycrstygcinvd.supabase.co/functions/v1/enviar-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-token', (select decrypted_secret
          from vault.decrypted_secrets
          where name = 'lembretes_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    );
  $$
);
```

## 3. Verificar o agendamento

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname in ('enviar-lembretes', 'enviar-push');
```

Depois, consulte o histórico:

```sql
select j.jobname, r.status, r.start_time, r.return_message
from cron.job_run_details r
join cron.job j on j.jobid = r.jobid
where j.jobname = 'enviar-push'
order by r.start_time desc
limit 10;
```

## 4. Publicar o frontend

Publique os arquivos deste ZIP no mesmo repositório/pasta do GitHub Pages que serve o Agenda Smart. O site precisa estar em HTTPS.

Depois de publicar:
1. Abra o Agenda Smart e entre na sua conta.
2. Clique no sino de notificações.
3. Clique em **Ativar avisos no dispositivo**.
4. Autorize as notificações no navegador.
5. Faça isso em cada computador/celular em que deseja receber avisos.

## Observações

- O navegador precisa oferecer suporte a Push API e permitir notificações.
- No iPhone/iPad, normalmente é necessário adicionar o site à Tela de Início para receber push.
- O navegador ou sistema pode limitar notificações se o aplicativo estiver em economia de bateria ou se as permissões forem bloqueadas.
- A Edge Function processa lembretes `canal = 'app'` com `status = 'pendente'` e `disparar_em` vencido.
- A notificação push é enviada pelo servidor; o site não precisa ficar aberto.
