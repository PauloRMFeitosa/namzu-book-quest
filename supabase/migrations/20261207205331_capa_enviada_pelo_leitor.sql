-- Capa do livro enviada pelo leitor (docs/capa-do-livro.md).
--
-- O leitor fotografa a capa de um livro que está sem capa. A Edge Function
-- `enviar-capa-livro` confere a foto com a IA, guarda o arquivo no bucket
-- `Livros` e grava o endereço em `obras.capa_padrao_url`. A capa fica marcada
-- como provisória (`capa_origem = 'leitor'`): quando o reprocessamento do
-- catálogo acha a capa numa fonte (Google Books, Open Library), ela substitui
-- a foto e a marca some.

alter table public.obras
  add column if not exists capa_origem text,
  add column if not exists capa_enviada_por uuid references auth.users (id) on delete set null,
  add column if not exists capa_enviada_em timestamptz;

alter table public.obras drop constraint if exists obras_capa_origem_check;
alter table public.obras add constraint obras_capa_origem_check check (capa_origem is null or capa_origem = 'leitor');

comment on column public.obras.capa_origem is
  '''leitor'' quando a capa é uma foto enviada por um leitor, ainda não substituída por uma fonte. Nulo nos demais casos.';

-- Registro de cada tentativa de envio: serve para o limite diário por pessoa
-- e para o admin ver o que a conferência recusou.
create table if not exists public.capa_envios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  obra_id uuid not null references public.obras (id) on delete cascade,
  aceita boolean not null,
  motivo text,
  created_at timestamptz not null default now()
);

create index if not exists capa_envios_user_data_idx on public.capa_envios (user_id, created_at desc);

alter table public.capa_envios enable row level security;

-- Só a Edge Function (chave de serviço) grava. O admin lê.
drop policy if exists "Admin le envios de capa" on public.capa_envios;
create policy "Admin le envios de capa" on public.capa_envios
  for select using (public.has_role(auth.uid(), 'admin'::public.app_role));

-- O bucket Livros já existe e é público, mas não tinha limite. A capa chega
-- recortada e reduzida (até 600x900, JPEG), então 1 MB sobra. Não há regra de
-- envio para quem está logado: só a Edge Function grava nele.
update storage.buckets
   set file_size_limit = 1048576,
       allowed_mime_types = array['image/jpeg']
 where id = 'Livros';
