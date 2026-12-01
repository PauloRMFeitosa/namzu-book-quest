import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Download, Instagram, Quote, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { LogoNamzu } from "@/components/LogoNamzu";
import { NomeCuneiforme } from "@/components/sobre/NomeCuneiforme";
import { LinhaDoTempo } from "@/components/sobre/LinhaDoTempo";
import { useAuth } from "@/hooks/useAuth";
import {
  FOTO_ABERTURA,
  IMAGEM_STORIES,
  INSTAGRAM,
  LINK_INSTAGRAM,
  LINK_SOBRE,
  MANIFESTO,
  PERGUNTAS,
  PILARES,
  citacaoDaVisita,
} from "@/lib/sobre";

// Página Sobre (/sobre), aberta sem login: a história do nome, o que o NAMZU
// faz hoje e perguntas rápidas. Conteúdo em src/lib/sobre.ts.

const Olho = ({ children, claro }: { children: React.ReactNode; claro?: boolean }) => (
  <p className={`text-xs font-semibold uppercase tracking-[0.14em] ${claro ? "text-white/70" : "text-[#00875F]"}`}>{children}</p>
);

const Sobre = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const citacao = useMemo(() => citacaoDaVisita(), []);

  useEffect(() => {
    document.title = "Sobre o NAMZU · a história do nome";
  }, []);

  const criarClube = () =>
    user ? navigate("/clubes/novo") : navigate("/signup", { state: { returnTo: "/?criar=1", contexto: { tipo: "criar-clube" } } });

  const compartilhar = async () => {
    const dados = { title: "A história do nome NAMZU", text: "NAMZU quer dizer sabedoria em sumério, a primeira língua escrita. Conheça a história:", url: LINK_SOBRE };
    try {
      if (navigator.share) {
        await navigator.share(dados);
        return;
      }
      await navigator.clipboard.writeText(`${dados.text} ${dados.url}`);
      toast.success("Link copiado. É só colar no WhatsApp ou nas redes.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Não foi possível compartilhar agora.");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-5 pb-10">
        <header className="flex items-center justify-between py-4">
          <Link to={user ? "/" : "/comecar"} className="flex items-center gap-2" aria-label="NAMZU, página inicial">
            <LogoNamzu alt="" className="w-8 h-8" />
            <span className="font-extrabold text-primary tracking-tight text-lg">NAMZU</span>
          </Link>
          <Link to={user ? "/" : "/login"} className="text-sm font-semibold text-primary">
            {user ? "Abrir o app" : "Entrar"}
          </Link>
        </header>

        <section className="pt-6 pb-8">
          <Olho>Sobre o NAMZU</Olho>
          <h1 className="font-display text-[32px] sm:text-4xl font-extrabold leading-[1.12] mt-3">
            Há 5 mil anos, alguém escreveu numa tábua de argila <span className="text-[#00875F]">para o que sabia não se perder.</span>
          </h1>
          <p className="text-muted-foreground text-base sm:text-lg mt-4 leading-relaxed">
            O NAMZU nasceu da mesma vontade: que o que a gente lê, conversa e aprende com um livro continue vivo.
          </p>
          <img
            src={FOTO_ABERTURA.src}
            alt={FOTO_ABERTURA.alt}
            width={1280}
            height={853}
            className="mt-6 w-full aspect-[3/2] object-cover rounded-3xl shadow-elevated bg-muted"
          />
        </section>

        <NomeCuneiforme />

        <section className="pt-10">
          <Olho>Uma história antiga</Olho>
          <h2 className="font-display text-2xl font-extrabold leading-tight mt-2">O desafio continua o mesmo: como não perder o que importa?</h2>
          <LinhaDoTempo />
        </section>

        <section className="pt-10">
          <Olho>O que fazemos hoje</Olho>
          <h2 className="font-display text-2xl font-extrabold leading-tight mt-2">Seu clube de leitura, organizado em um só lugar.</h2>
          <div className="grid gap-3 mt-5 sm:grid-cols-3">
            {PILARES.map((p) => (
              <div key={p.verbo} className="card-soft p-4">
                <p className="font-display text-xl font-extrabold" style={{ color: p.cor }}>{p.verbo}</p>
                <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{p.texto}</p>
              </div>
            ))}
          </div>
        </section>

        <figure className="mt-10 rounded-3xl bg-secondary/60 px-5 py-6">
          <Quote className="w-6 h-6 text-[#00875F]" aria-hidden />
          <blockquote className="font-display text-lg font-semibold leading-snug mt-2">{citacao.texto}</blockquote>
          <figcaption className="text-sm text-muted-foreground mt-2">{citacao.autor}</figcaption>
        </figure>

        <section className="mt-10 rounded-3xl bg-primary text-white px-5 py-7">
          <Olho claro>Manifesto</Olho>
          <div className="mt-3 space-y-2.5">
            {MANIFESTO.map((l) => (
              <p key={l} className="text-white/85 leading-relaxed">{l}</p>
            ))}
          </div>
          <p className="font-display text-xl font-extrabold mt-4">Leia. Compartilhe. Evolua.</p>
        </section>

        <section className="pt-10">
          <Olho>Perguntas rápidas</Olho>
          <Accordion type="single" collapsible className="mt-3 card-soft px-4">
            {PERGUNTAS.map((p, i) => (
              <AccordionItem key={p.pergunta} value={`p${i}`} className={i === PERGUNTAS.length - 1 ? "border-b-0" : undefined}>
                <AccordionTrigger className="text-left text-sm font-semibold">{p.pergunta}</AccordionTrigger>
                <AccordionContent className="text-sm text-muted-foreground leading-relaxed">
                  {p.resposta}
                  {i === PERGUNTAS.length - 1 && (
                    <>
                      {" "}
                      <Link to="/termos" className="text-primary underline underline-offset-2">Ler os termos</Link>
                    </>
                  )}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        <section className="pt-10">
          <Olho>Quem faz</Olho>
          <div className="card-soft p-4 mt-3 flex items-center gap-3">
            <LogoNamzu alt="" className="w-12 h-12" />
            <div className="flex-1">
              <p className="font-semibold">Equipe NAMZU</p>
              <p className="text-sm text-muted-foreground">Feito no Brasil, por quem também organiza clube de leitura.</p>
            </div>
          </div>
          <a
            href={LINK_INSTAGRAM}
            target="_blank"
            rel="noopener noreferrer"
            className="card-soft p-4 mt-2 flex items-center gap-3 hover:bg-muted/40 transition-colors"
          >
            <Instagram className="w-6 h-6 text-[#6A1B6E]" aria-hidden />
            <span className="flex-1 text-sm">
              Siga no Instagram <strong>@{INSTAGRAM}</strong>
            </span>
          </a>
        </section>

        <section className="pt-10">
          <Olho>Gostou da história?</Olho>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <Button variant="outline" onClick={compartilhar} className="h-12 rounded-2xl">
              <Share2 className="w-4 h-4" /> Compartilhar
            </Button>
            <Button variant="outline" asChild className="h-12 rounded-2xl">
              <a href={IMAGEM_STORIES} download="historia-do-nome-namzu.jpg">
                <Download className="w-4 h-4" /> Imagem para stories
              </a>
            </Button>
          </div>
        </section>

        <section className="pt-12 text-center">
          <h2 className="font-display text-2xl font-extrabold">Comece seu clube hoje.</h2>
          <Button onClick={criarClube} className="w-full h-[52px] rounded-2xl text-base font-semibold mt-4">
            Criar meu clube
          </Button>
          <a href="https://blog.namzu.com.br" className="block text-sm font-semibold text-primary py-3">Ler o blog</a>
        </section>

        <footer className="text-center text-xs text-muted-foreground pt-4">
          NAMZU · <Link to="/termos" className="underline underline-offset-2">Termos e Privacidade</Link>
        </footer>
      </div>
    </div>
  );
};

export default Sobre;
