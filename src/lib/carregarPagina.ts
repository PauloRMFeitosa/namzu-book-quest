import { lazy, type ComponentType } from "react";

// Página carregada só quando a rota abre (React.lazy).
//
// Depois de uma publicação nova, quem ficou com a aba aberta pede arquivos da
// versão antiga, que não existem mais. O aviso do Vite (vite:preloadError, em
// src/main.tsx) recarrega a página e cancela o erro; nesse caso o import
// termina sem módulo, e o React.lazy quebrava com "Cannot read properties of
// undefined (reading 'default')", mostrando "Algo deu errado" até a recarga.
// Aqui a página fica carregando até o navegador recarregar.

export function esperarModulo<T>(modulo: T | undefined): Promise<T> {
  return modulo ? Promise.resolve(modulo) : new Promise<T>(() => {});
}

export function carregarPagina<T extends ComponentType<any>>(importar: () => Promise<{ default: T }>) {
  return lazy(() => importar().then(esperarModulo));
}
