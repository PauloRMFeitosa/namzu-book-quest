import { lazy, Suspense } from "react";
import { QueryClient, QueryCache } from "@tanstack/react-query";
import { registrarErro } from "@/services/monitoramento";
import { enderecoDoHost } from "@/lib/enderecoClube";
import { aplicarPadraoDasConsultasDeLeitura } from "@/lib/consultasDeLeitura";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { FontSizeProvider } from "@/hooks/useFontSize";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AdminRoute } from "./components/AdminRoute";
import { FeatureRoute } from "./components/FeatureRoute";
import { SessaoLeituraModal } from "@/components/leituras/SessaoLeituraModal";
import { OnboardingAutoMerge } from "@/components/OnboardingAutoMerge";
import { PaginaCarregando } from "@/components/PaginaCarregando";

// Cada página vira um arquivo próprio, baixado só quando a rota é aberta.
// O que fica no carregamento inicial é a casca do app e a página pública.
const OnboardingInteresses = lazy(() => import("./pages/OnboardingInteresses"));
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const RecuperarSenha = lazy(() => import("./pages/RecuperarSenha"));
const Inicio = lazy(() => import("./pages/Inicio"));
const Busca = lazy(() => import("./pages/Busca"));
const Livros = lazy(() => import("./pages/Livros"));
const Leituras = lazy(() => import("./pages/Leituras"));
const ClubesMarketplace = lazy(() => import("./pages/clubes/Marketplace"));
const ClubeDetalhe = lazy(() => import("./pages/clubes/ClubeDetalhe"));
const CriarClube = lazy(() => import("./pages/clubes/CriarClube"));
const CriarEvento = lazy(() => import("./pages/clubes/CriarEvento"));
const CriarConteudo = lazy(() => import("./pages/clubes/CriarConteudo"));
const CriarAviso = lazy(() => import("./pages/clubes/CriarAviso"));
const AbrirVotacaoData = lazy(() => import("./pages/clubes/AbrirVotacaoData"));
const CriarCanal = lazy(() => import("./pages/clubes/CriarCanal"));
const CriarMicrogrupo = lazy(() => import("./pages/clubes/CriarMicrogrupo"));
const PainelOrganizador = lazy(() => import("./pages/clubes/PainelOrganizador"));
const AdicionarObraTrilha = lazy(() => import("./pages/clubes/AdicionarObraTrilha"));
const Perfil = lazy(() => import("./pages/Perfil"));
const Metas = lazy(() => import("./pages/Metas"));
const Historico = lazy(() => import("./pages/Historico"));
const Notificacoes = lazy(() => import("./pages/Notificacoes"));
const Configuracoes = lazy(() => import("./pages/Configuracoes"));
const TermosDeUso = lazy(() => import("./pages/TermosDeUso"));
const CadastroManual = lazy(() => import("./pages/CadastroManual"));
const ObraDetalhe = lazy(() => import("./pages/ObraDetalhe"));
const AutorDetalhe = lazy(() => import("./pages/AutorDetalhe"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const PaginaPublicaClube = lazy(() => import("./pages/clubes/PaginaPublicaClube"));
const EditarPlano = lazy(() => import("./pages/admin/EditarPlano"));
const Leitores = lazy(() => import("./pages/Leitores"));
const Citacoes = lazy(() => import("./pages/Citacoes"));
const PerfilPublico = lazy(() => import("./pages/PerfilPublico"));
const PerfilLeituraDetalhe = lazy(() => import("./pages/PerfilLeituraDetalhe"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Comecar = lazy(() => import("./pages/Comecar"));
const Convite = lazy(() => import("./pages/Convite"));

const queryClient = new QueryClient({
  // Consulta que falha depois das tentativas vai para o monitoramento de erros.
  queryCache: new QueryCache({ onError: (erro) => registrarErro("consulta", erro) }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: 1,
    },
  },
});

// Exceção ao padrão acima: as telas de leitura buscam de novo ao abrir e ao
// voltar para o app (src/lib/consultasDeLeitura.ts).
aplicarPadraoDasConsultasDeLeitura(queryClient);

const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: "namzu-rq-cache",
});

// Clube do subdomínio, quando o site é aberto por <clube>.namzu.com.br.
const enderecoNoSubdominio = enderecoDoHost(window.location.hostname);

const App = () => (
  <PersistQueryClientProvider
    client={queryClient}
    persistOptions={{
      persister,
      maxAge: 30 * 60 * 1000, // mantém cache por 30 min entre sessões
      buster: "v2",            // incrementar aqui para forçar invalidação do cache
    }}
  >
    <ThemeProvider>
      <FontSizeProvider>
      <TooltipProvider>
        <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<PaginaCarregando />}>
          {enderecoNoSubdominio ? (
            // Aberto por <clube>.namzu.com.br: o site inteiro é a página pública do clube.
            <PaginaPublicaClube enderecoDoSubdominio={enderecoNoSubdominio} />
          ) : (
          <Routes>
            <Route path="/comecar" element={<Comecar />} />
            <Route path="/onboarding" element={<Navigate to="/comecar" replace />} />
            <Route path="/onboarding-interesses" element={<OnboardingInteresses />} />
            <Route path="/convite/:id" element={<Convite />} />
            <Route path="/c/:endereco" element={<PaginaPublicaClube />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/recuperar-senha" element={<RecuperarSenha />} />
            <Route path="/" element={<ProtectedRoute><Inicio /></ProtectedRoute>} />
            <Route path="/busca" element={<ProtectedRoute><FeatureRoute flag="show_busca"><Busca /></FeatureRoute></ProtectedRoute>} />
            <Route path="/livros" element={<ProtectedRoute><FeatureRoute flag="show_livros"><Livros /></FeatureRoute></ProtectedRoute>} />
        <Route path="/leituras" element={<ProtectedRoute><FeatureRoute flag="show_leituras"><Leituras /></FeatureRoute></ProtectedRoute>} />
        <Route path="/leituras/:id" element={<ProtectedRoute><FeatureRoute flag="show_leituras"><Leituras /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><ClubesMarketplace /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/novo" element={<ProtectedRoute><CriarClube /></ProtectedRoute>} />
            <Route path="/clubes/:id" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><ClubeDetalhe /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/painel" element={<ProtectedRoute semLayout><FeatureRoute flag="show_clubes"><PainelOrganizador /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/eventos/novo" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><CriarEvento /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/conteudos/novo" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><CriarConteudo /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/avisos/novo" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><CriarAviso /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/votacao/nova" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><AbrirVotacaoData /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/canais/novo" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><CriarCanal /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/microgrupos/novo" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><CriarMicrogrupo /></FeatureRoute></ProtectedRoute>} />
            <Route path="/clubes/:id/trilha/nova" element={<ProtectedRoute><FeatureRoute flag="show_clubes"><AdicionarObraTrilha /></FeatureRoute></ProtectedRoute>} />
            <Route path="/perfil" element={<ProtectedRoute><Perfil /></ProtectedRoute>} />
            <Route path="/perfis/:id" element={<ProtectedRoute><PerfilPublico /></ProtectedRoute>} />
            <Route path="/perfis/:id/livros/:usuarioLivroId" element={<ProtectedRoute><PerfilLeituraDetalhe /></ProtectedRoute>} />
            <Route path="/leitores" element={<ProtectedRoute><FeatureRoute flag="show_leitores"><Leitores /></FeatureRoute></ProtectedRoute>} />
            <Route path="/citacoes" element={<ProtectedRoute><FeatureRoute flag="show_citacoes"><Citacoes /></FeatureRoute></ProtectedRoute>} />
            <Route path="/metas" element={<ProtectedRoute><FeatureRoute flag="show_metas"><Metas /></FeatureRoute></ProtectedRoute>} />
            <Route path="/historico" element={<ProtectedRoute><FeatureRoute flag="show_historico"><Historico /></FeatureRoute></ProtectedRoute>} />
            <Route path="/notificacoes" element={<ProtectedRoute><FeatureRoute flag="show_notificacoes"><Notificacoes /></FeatureRoute></ProtectedRoute>} />
            <Route path="/configuracoes" element={<ProtectedRoute><Configuracoes /></ProtectedRoute>} />
            <Route path="/termos" element={<TermosDeUso />} />
            <Route path="/cadastro-manual" element={<ProtectedRoute><CadastroManual /></ProtectedRoute>} />
            <Route path="/obras/:id" element={<ProtectedRoute><ObraDetalhe /></ProtectedRoute>} />
            <Route path="/autores/:id" element={<ProtectedRoute><AutorDetalhe /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute semLayout><AdminRoute><Admin /></AdminRoute></ProtectedRoute>} />
            <Route path="/admin/planos/novo" element={<ProtectedRoute semLayout><AdminRoute><EditarPlano /></AdminRoute></ProtectedRoute>} />
            <Route path="/admin/planos/:id" element={<ProtectedRoute semLayout><AdminRoute><EditarPlano /></AdminRoute></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          )}
          </Suspense>
          <SessaoLeituraModal />
          <OnboardingAutoMerge />
        </AuthProvider>
      </BrowserRouter>
      </TooltipProvider>
      </FontSizeProvider>
    </ThemeProvider>
  </PersistQueryClientProvider>
);

export default App;
