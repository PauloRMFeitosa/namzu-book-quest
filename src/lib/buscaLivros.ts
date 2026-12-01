// Busca de livros (página /busca). Lógica pura, testável sem React.

/** A partir de quantas letras o título ou o autor já disparam a busca sozinhos. */
export const MINIMO_PARA_BUSCAR = 3;
/** Espera depois da última tecla, para não buscar a cada letra. */
export const ESPERA_DA_DIGITACAO_MS = 600;

export interface PedidoDeBusca {
  titulo: string;
  autor: string;
  isbn: string;
}

export const isbnLimpo = (isbn: string) => isbn.replace(/[-\s]/g, "");
export const isbnCompleto = (isbn: string) => /^\d{10}$|^\d{13}$/.test(isbnLimpo(isbn));

/**
 * O que buscar enquanto a pessoa digita: título ou autor com pelo menos 3
 * letras, ou ISBN completo. Devolve null quando ainda não dá para buscar.
 * Campos curtos demais ficam fora do pedido, para não restringir a busca.
 */
export function pedidoAutomatico(campos: PedidoDeBusca): PedidoDeBusca | null {
  const titulo = campos.titulo.trim();
  const autor = campos.autor.trim();
  const isbn = isbnLimpo(campos.isbn);
  const pedido: PedidoDeBusca = {
    titulo: titulo.length >= MINIMO_PARA_BUSCAR ? titulo : "",
    autor: autor.length >= MINIMO_PARA_BUSCAR ? autor : "",
    isbn: isbnCompleto(isbn) ? isbn : "",
  };
  return pedido.titulo || pedido.autor || pedido.isbn ? pedido : null;
}

export const camposVazios = (campos: PedidoDeBusca) => !campos.titulo.trim() && !campos.autor.trim() && !isbnLimpo(campos.isbn);

export const mesmoPedido = (a: PedidoDeBusca | null, b: PedidoDeBusca | null) =>
  !!a && !!b && a.titulo === b.titulo && a.autor === b.autor && a.isbn === b.isbn;
