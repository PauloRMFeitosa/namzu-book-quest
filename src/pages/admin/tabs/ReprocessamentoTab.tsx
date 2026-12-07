import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LivrosReprocessamento } from "./reprocessamento/LivrosReprocessamento";
import { AutoresReprocessamento } from "./reprocessamento/AutoresReprocessamento";

export const ReprocessamentoTab = () => {
  return (
    <div className="mt-4">
      <Tabs defaultValue="livros" className="w-full">
        <TabsList>
          <TabsTrigger value="livros">Livros</TabsTrigger>
          <TabsTrigger value="autores">Autores</TabsTrigger>
        </TabsList>
        <TabsContent value="livros" className="mt-4">
          <LivrosReprocessamento />
        </TabsContent>
        <TabsContent value="autores" className="mt-4">
          <AutoresReprocessamento />
        </TabsContent>
      </Tabs>
    </div>
  );
};
